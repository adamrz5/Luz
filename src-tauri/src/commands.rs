use crate::{desktop::update_tray, queue::Job, service::Service};
use luz_core::{cloud, *};
use serde_json::{json, Value};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    mpsc, Arc,
};
use tauri::Emitter;
use tauri_plugin_dialog::DialogExt;
#[tauri::command]
pub(crate) async fn call(
    app: tauri::AppHandle,
    service: tauri::State<'_, Arc<Service>>,
    request: Value,
) -> Result<Value> {
    let service = service.inner().clone();
    let refresh_tray = tray_needs_refresh(request["op"].as_str().unwrap_or(""));
    let receiver = service.enqueue(request)?;
    let result = tauri::async_runtime::spawn_blocking(move || {
        receiver
            .recv()
            .map_err(|_| "Control detenido".to_string())
            .and_then(|r| r)
    })
    .await
    .map_err(|_| "La operación no pudo completarse")?;
    if result.is_ok() && refresh_tray {
        update_tray(&app);
    }
    result
}
fn tray_needs_refresh(op: &str) -> bool {
    matches!(op, "save_scenes" | "import_scenes")
}
#[cfg(test)]
mod tray_tests {
    use super::*;
    #[test]
    fn controls_and_snapshots_do_not_rebuild_tray() {
        assert_eq!(
            (0..100)
                .filter(|i| tray_needs_refresh(if i % 2 == 0 { "control" } else { "snapshot" }))
                .count(),
            0
        );
        assert!(tray_needs_refresh("save_scenes"));
        assert!(tray_needs_refresh("import_scenes"));
    }
}
#[tauri::command]
pub(crate) fn cancel_cloud(service: tauri::State<'_, Arc<Service>>) {
    if let Ok(cancel) = service.connection_cancel.lock() {
        cancel.store(true, Ordering::SeqCst);
    }
    if let Ok(cancel) = service.cloud_cancel.lock() {
        cancel.store(true, Ordering::SeqCst);
    }
    if let Ok(mut devices) = service.cloud_devices.lock() {
        devices.clear();
    }
}
#[tauri::command]
pub(crate) fn start_cloud(
    app: tauri::AppHandle,
    service: tauri::State<'_, Arc<Service>>,
    region: String,
    epoch: u64,
) -> Result<()> {
    if !cloud::REGIONS.contains(&region.as_str()) {
        return Err("Región inválida".into());
    }
    let service = service.inner().clone();
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut previous = service.cloud_cancel.lock().map_err(|_| "Sesión ocupada")?;
        previous.store(true, Ordering::SeqCst);
        *previous = cancel.clone();
        service
            .cloud_devices
            .lock()
            .map_err(|_| "Sesión ocupada")?
            .clear();
    }
    std::thread::spawn(move || {
        let result = cloud::Session::new(cancel.clone()).and_then(|session| {
            session.scan(&region, |event| {
                if let Ok(current) = service.cloud_cancel.lock() {
                    if Arc::ptr_eq(&current, &cancel) && !cancel.load(Ordering::SeqCst) {
                        let _ = app.emit("cloud", json!({"epoch":epoch,"event":event}));
                    }
                }
            })
        });
        let Ok(current) = service.cloud_cancel.lock() else {
            return;
        };
        if !Arc::ptr_eq(&current, &cancel) || cancel.load(Ordering::SeqCst) {
            return;
        }
        match result {
            Ok(devices) => {
                if let Ok(mut saved) = service.cloud_devices.lock() {
                    *saved = devices.clone();
                }
                let _ = app.emit(
                    "cloud",
                    json!({"epoch":epoch,"event":cloud::Event::Devices(devices)}),
                );
            }
            Err(error) => {
                let _ = app.emit(
                    "cloud",
                    json!({"epoch":epoch,"event":cloud::Event::Error(error)}),
                );
            }
        }
    });
    Ok(())
}
#[tauri::command]
pub(crate) async fn save_preferences(
    app: tauri::AppHandle,
    service: tauri::State<'_, Arc<Service>>,
    preferences: Preferences,
) -> Result<()> {
    preferences.validate()?;
    let (tx, rx) = mpsc::channel();
    {
        let _admission = service.admission.lock().map_err(|_| "Control bloqueado")?;
        service
            .queue
            .lock()
            .map_err(|_| "Control bloqueado")?
            .push_back(Job::Preferences(app, preferences, tx));
        service.ready.notify_one();
    }
    tauri::async_runtime::spawn_blocking(move || {
        rx.recv()
            .map_err(|_| "Control detenido".to_string())
            .and_then(|r| r)
            .map(|_| ())
    })
    .await
    .map_err(|_| "No se pudieron guardar preferencias")?
}
#[tauri::command]
pub(crate) async fn export_file(
    app: tauri::AppHandle,
    service: tauri::State<'_, Arc<Service>>,
    kind: String,
) -> Result<bool> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (name, bytes) = match kind.as_str() {
            "scenes" => (
                "luz-escenas.json",
                serde_json::to_vec_pretty(&service.store.scenes()?)
                    .map_err(|_| "Escenas inválidas")?,
            ),
            "diagnostic" => (
                "luz-diagnostico.json",
                serde_json::to_vec_pretty(&service.action(json!({"op":"diagnostic"}))?)
                    .map_err(|_| "Diagnóstico inválido")?,
            ),
            _ => return Err("Exportación inválida".into()),
        };
        let Some(path) = app
            .dialog()
            .file()
            .set_file_name(name)
            .add_filter("JSON", &["json"])
            .blocking_save_file()
        else {
            return Ok(false);
        };
        let path = path.into_path().map_err(|_| "Ruta inválida")?;
        service.store.export(&path, &bytes)?;
        Ok(true)
    })
    .await
    .map_err(|_| "No se pudo exportar")?
}
