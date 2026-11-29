use crate::service::Service;
use luz_core::{controller::Action, *};
use serde_json::{json, Value};
use std::{
    sync::{atomic::Ordering, Arc},
    time::Duration,
};
use tauri::{
    menu::{Menu, MenuItem},
    Emitter, Manager,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
static REPEATING: [std::sync::atomic::AtomicBool; 8] =
    [const { std::sync::atomic::AtomicBool::new(false) }; 8];
pub(crate) fn desktop_action(app: &tauri::AppHandle, index: usize) {
    let service = app.state::<Arc<Service>>().inner().clone();
    let app = app.clone();
    if service.selecting.load(Ordering::SeqCst) {
        return;
    }
    let action = if index == 0 {
        Action::Toggle
    } else if index <= 3 {
        match service.store.scenes().and_then(|s| {
            s.get(index - 1)
                .cloned()
                .ok_or("Escena no encontrada".into())
        }) {
            Ok(scene) => Action::Scene(scene),
            Err(e) => {
                let _ = app.emit("desktop-error", e);
                return;
            }
        }
    } else {
        let step = service
            .store
            .preferences()
            .map(|p| p.brightness_step)
            .unwrap_or(5) as i16;
        match index {
            4 => Action::RelativeBrightness(step),
            5 => Action::RelativeBrightness(-step),
            6 => Action::RelativeWhite(250),
            _ => Action::RelativeWhite(-250),
        }
    };
    if let Err(error) = service.enqueue_reply(
        json!({"op":"control","action":action}),
        crate::queue::Reply::Desktop(app.clone()),
    ) {
        let _ = app.emit("desktop-error", error);
        return;
    }
    if let Ok(mut activations) = service.shortcut_last.lock() {
        activations[index] = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .ok()
            .map(|d| d.as_millis() as u64);
    };
}

#[derive(Clone, Copy, PartialEq)]
pub(crate) enum RegistrationMode {
    Startup,
    Transactional,
}
fn register_slots(
    prefs: &Preferences,
    mode: RegistrationMode,
    conflict: impl Fn(&str) -> bool,
    mut register: impl FnMut(usize, &str) -> Result<()>,
) -> (Vec<String>, Result<()>) {
    let mut statuses = prefs
        .shortcuts
        .iter()
        .map(|key| {
            if key.is_empty() {
                "disabled".into()
            } else {
                "unregistered".into()
            }
        })
        .collect::<Vec<String>>();
    let mut failure = None;
    for (index, key) in prefs.shortcuts.iter().enumerate() {
        if key.is_empty() {
            continue;
        }
        let result = if conflict(key) {
            statuses[index] = "AltGr".into();
            Err(format!(
                "El atajo {key} está reservado para escribir con AltGr"
            ))
        } else {
            register(index, key)
        };
        match result {
            Ok(()) => statuses[index] = "registered".into(),
            Err(error) => {
                if statuses[index] != "AltGr" {
                    statuses[index] = "occupied".into();
                }
                failure = Some(error);
                if mode == RegistrationMode::Transactional {
                    break;
                }
            }
        }
    }
    (statuses, failure.map_or(Ok(()), Err))
}
pub(crate) fn register_shortcuts(
    app: &tauri::AppHandle,
    prefs: &Preferences,
    mode: RegistrationMode,
) -> Result<()> {
    let service = app.state::<Arc<Service>>();
    *service
        .shortcut_status
        .lock()
        .map_err(|_| "Estado bloqueado")? = prefs
        .shortcuts
        .iter()
        .map(|key| {
            if key.is_empty() {
                "disabled".into()
            } else {
                "unregistered".into()
            }
        })
        .collect();
    if std::env::var_os("LUZ_DISABLE_DESKTOP").is_some() {
        return Ok(());
    }
    app.global_shortcut()
        .unregister_all()
        .map_err(|_| "No se pudieron liberar los atajos")?;
    let (statuses, result) = register_slots(prefs, mode, altgr_conflict, |index, key| {
        let normalized = key.to_ascii_uppercase().replace("NUM", "Numpad");
        let sequence = key.to_owned();
        let registration =
            app.global_shortcut()
                .on_shortcut(normalized.as_str(), move |app, _, event| {
                    if event.state() == ShortcutState::Pressed {
                        desktop_action(app, index);
                        if index >= 4 && !REPEATING[index].swap(true, Ordering::SeqCst) {
                            let app = app.clone();
                            let sequence = sequence.clone();
                            std::thread::spawn(move || {
                                std::thread::sleep(Duration::from_millis(350));
                                while shortcut_held(&sequence) {
                                    let current =
                                        app.state::<Arc<Service>>().store.preferences().ok();
                                    if current.as_ref().and_then(|p| p.shortcuts.get(index))
                                        != Some(&sequence)
                                    {
                                        break;
                                    }
                                    desktop_action(&app, index);
                                    std::thread::sleep(Duration::from_millis(110));
                                }
                                REPEATING[index].store(false, Ordering::SeqCst);
                            });
                        }
                    }
                });
        registration.map_err(|_| format!("No se pudo registrar el atajo {key}"))
    });
    *service
        .shortcut_status
        .lock()
        .map_err(|_| "Estado bloqueado")? = statuses;
    result
}
pub(crate) fn persist_preferences(
    app: &tauri::AppHandle,
    service: &Service,
    preferences: &Preferences,
) -> Result<Value> {
    preferences.validate()?;
    let old = service.store.preferences()?;
    apply_preferences(
        &old,
        preferences,
        |p, mode| register_shortcuts(app, p, mode),
        set_startup,
        |p| service.store.save_preferences(p),
    )?;
    if old.language != preferences.language {
        update_tray(app);
    }
    Ok(json!(true))
}
fn apply_preferences(
    old: &Preferences,
    preferences: &Preferences,
    mut register: impl FnMut(&Preferences, RegistrationMode) -> Result<()>,
    mut startup: impl FnMut(bool) -> Result<()>,
    mut save: impl FnMut(&Preferences) -> Result<()>,
) -> Result<()> {
    let shortcuts_changed = old.shortcuts != preferences.shortcuts;
    if let Err(error) = if shortcuts_changed {
        register(preferences, RegistrationMode::Transactional)
    } else {
        Ok(())
    } {
        let _ = register(old, RegistrationMode::Startup);
        return Err(error);
    }
    if let Err(error) = (if old.startup != preferences.startup {
        startup(preferences.startup)
    } else {
        Ok(())
    })
    .and_then(|_| save(preferences))
    {
        if shortcuts_changed {
            let _ = register(old, RegistrationMode::Startup);
        }
        if old.startup != preferences.startup {
            let _ = startup(old.startup);
        }
        return Err(error);
    }
    Ok(())
}
#[cfg(windows)]
fn set_startup(enabled: bool) -> Result<()> {
    if std::env::var_os("LUZ_DISABLE_DESKTOP").is_some() {
        return Ok(());
    }
    use std::os::windows::process::CommandExt;
    let exe = std::env::current_exe().map_err(|_| "No se pudo localizar Luz")?;
    let mut command = std::process::Command::new("reg.exe");
    command.creation_flags(0x08000000);
    if enabled {
        command.args([
            "add",
            "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
            "/v",
            "Luz",
            "/t",
            "REG_SZ",
            "/d",
            &format!("\"{}\" --oculto", exe.display()),
            "/f",
        ]);
    } else {
        command.args([
            "delete",
            "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
            "/v",
            "Luz",
            "/f",
        ]);
    }
    let output = command
        .output()
        .map_err(|_| "No se pudo actualizar inicio Windows")?;
    if enabled && !output.status.success() {
        return Err("No se pudo activar inicio Windows".into());
    }
    Ok(())
}
#[cfg(not(windows))]
fn set_startup(_: bool) -> Result<()> {
    Err("Requiere Windows".into())
}
pub(crate) fn tray_menu(app: &tauri::AppHandle) -> Result<Menu<tauri::Wry>> {
    let service = app.state::<Arc<Service>>();
    let en = service
        .store
        .preferences()
        .map(|p| p.language == "en")
        .unwrap_or(false);
    let scenes = service.store.scenes().unwrap_or_else(|_| Scene::defaults());
    let make = |id: &str, text: &str| {
        MenuItem::with_id(app, id, text, true, None::<&str>)
            .map_err(|_| "No se pudo crear el menú".to_string())
    };
    let open = make("open", if en { "Open Luz" } else { "Abrir Luz" })?;
    let toggle = make(
        "toggle",
        if en {
            "Toggle power"
        } else {
            "Encender / apagar"
        },
    )?;
    let s1 = make("scene1", &scenes[0].name)?;
    let s2 = make("scene2", &scenes[1].name)?;
    let s3 = make("scene3", &scenes[2].name)?;
    let quit = make("quit", if en { "Quit" } else { "Salir" })?;
    Menu::with_items(app, &[&open, &toggle, &s1, &s2, &s3, &quit])
        .map_err(|_| "No se pudo crear el menú".into())
}
pub(crate) fn update_tray(app: &tauri::AppHandle) {
    if let (Some(tray), Ok(menu)) = (app.tray_by_id("luz"), tray_menu(app)) {
        let _ = tray.set_menu(Some(menu));
    }
}
#[cfg(test)]
mod registration_tests {
    use super::*;
    #[test]
    fn preference_only_change_preserves_partial_shortcut_registration() {
        let old = Preferences::default();
        let mut next = old.clone();
        next.light = true;
        next.language = "en".into();
        let mut saved = false;
        apply_preferences(
            &old,
            &next,
            |_, _| Err("occupied existing slot".into()),
            |_| panic!("startup unchanged"),
            |_| {
                saved = true;
                Ok(())
            },
        )
        .unwrap();
        assert!(saved);
    }
    #[test]
    fn failed_shortcut_edit_restores_previous_registration_without_saving() {
        let old = Preferences::default();
        let mut next = old.clone();
        next.shortcuts[0] = "Ctrl+Shift+F1".into();
        let mut registrations = vec![];
        assert!(apply_preferences(
            &old,
            &next,
            |p, mode| {
                registrations.push(p.shortcuts.clone());
                if mode == RegistrationMode::Transactional {
                    Err("occupied".into())
                } else {
                    Ok(())
                }
            },
            |_| Ok(()),
            |_| panic!("must not save partial preferences")
        )
        .is_err());
        assert_eq!(registrations, vec![next.shortcuts, old.shortcuts]);
    }
    #[test]
    fn startup_continues_after_occupied_slots_transaction_stops() {
        let prefs = Preferences::default();
        for failed in [0, 4] {
            let mut attempts = vec![];
            let (status, result) = register_slots(
                &prefs,
                RegistrationMode::Startup,
                |_| false,
                |i, _| {
                    attempts.push(i);
                    if i == failed {
                        Err("occupied".into())
                    } else {
                        Ok(())
                    }
                },
            );
            assert!(result.is_err());
            assert_eq!(attempts, (0..8).collect::<Vec<_>>());
            assert_eq!(status[failed], "occupied");
            attempts.clear();
            let (_, result) = register_slots(
                &prefs,
                RegistrationMode::Transactional,
                |_| false,
                |i, _| {
                    attempts.push(i);
                    if i == failed {
                        Err("occupied".into())
                    } else {
                        Ok(())
                    }
                },
            );
            assert!(result.is_err());
            assert_eq!(attempts, (0..=failed).collect::<Vec<_>>());
        }
    }
    #[test]
    fn startup_skips_disabled_and_altgr_without_stopping() {
        let mut prefs = Preferences::default();
        prefs.shortcuts[0] = "Ctrl+Alt+A".into();
        prefs.shortcuts[1].clear();
        let mut attempts = vec![];
        let (status, result) = register_slots(
            &prefs,
            RegistrationMode::Startup,
            |key| key == "Ctrl+Alt+A",
            |i, _| {
                attempts.push(i);
                Ok(())
            },
        );
        assert!(result.is_err());
        assert_eq!(status[0], "AltGr");
        assert_eq!(status[1], "disabled");
        assert_eq!(attempts, (2..8).collect::<Vec<_>>());
    }
}
