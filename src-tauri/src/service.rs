use crate::queue::{push_request, Job, Reply};
use luz_core::{
    cloud,
    controller::{Action, Controller},
    *,
};
use serde_json::{json, Value};
use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Arc, Condvar, Mutex,
    },
    time::Duration,
};
pub(crate) struct Service {
    pub(crate) store: Store,
    pub(crate) queue: Mutex<std::collections::VecDeque<Job>>,
    pub(crate) ready: Condvar,
    pub(crate) admission: Mutex<()>,
    pub(crate) target: Mutex<String>,
    pub(crate) shortcut_status: Mutex<Vec<String>>,
    pub(crate) shortcut_last: Mutex<Vec<Option<u64>>>,
    pub(crate) selecting: AtomicBool,
    pub(crate) cloud_cancel: Mutex<Arc<AtomicBool>>,
    pub(crate) connection_cancel: Mutex<Arc<AtomicBool>>,
    pub(crate) cloud_devices: Mutex<Vec<cloud::CloudDevice>>,
    pub(crate) statuses: Mutex<std::collections::HashMap<String, LightStatus>>,
}
impl Service {
    pub(crate) fn enqueue(&self, request: Value) -> Result<mpsc::Receiver<Result<Value>>> {
        let (tx, rx) = mpsc::channel();
        self.enqueue_reply(request, Reply::Channel(tx))?;
        Ok(rx)
    }
    pub(crate) fn enqueue_reply(&self, mut request: Value, reply: Reply) -> Result<()> {
        let _admission = self.admission.lock().map_err(|_| "Control bloqueado")?;
        let operation = request["op"].as_str().unwrap_or("").to_owned();
        let op = operation.as_str();
        if op == "cloud_select" {
            let current = self.cloud_cancel.lock().map_err(|_| "Sesión ocupada")?;
            if current.load(Ordering::SeqCst) {
                return Err("Conexión cancelada".into());
            }
            let device = self
                .cloud_devices
                .lock()
                .map_err(|_| "Sesión ocupada")?
                .get(request["index"].as_u64().ok_or("Selección inválida")? as usize)
                .cloned()
                .ok_or("Selecciona una bombilla")?;
            let mut queue = self.queue.lock().map_err(|_| "Control bloqueado")?;
            if queue.len() >= 256 {
                return Err("Demasiadas órdenes pendientes".into());
            }
            if self.selecting.swap(true, Ordering::SeqCst) {
                return Err("Ya se está verificando una bombilla".into());
            }
            queue.push_back(Job::CloudSelection(
                device,
                request["room"].as_str().unwrap_or("").into(),
                current.clone(),
                reply,
            ));
            self.ready.notify_one();
            return Ok(());
        }
        if op == "control" && self.selecting.load(Ordering::SeqCst) {
            return Err("Espera a que termine la selección de bombilla".into());
        }
        if ["select", "select_target", "connect", "cloud_select"].contains(&op)
            && self.selecting.swap(true, Ordering::SeqCst)
        {
            return Err("Ya se está verificando una bombilla".into());
        }
        if ["connect", "cloud_select"].contains(&op) {
            let mut flag = self
                .connection_cancel
                .lock()
                .map_err(|_| "Conexión ocupada")?;
            flag.store(true, Ordering::SeqCst);
            *flag = Arc::new(AtomicBool::new(false));
        }
        if op == "control"
            && request.get("mac").is_none()
            && request.get("room").is_none()
            && request.get("all").is_none()
        {
            let target = self
                .target
                .lock()
                .map_err(|_| "Selección bloqueada")?
                .clone();
            if target == "all" {
                request["all"] = true.into();
            } else if let Some(room) = target.strip_prefix("room:") {
                request["room"] = room.into();
            } else {
                let mac = if target.is_empty() {
                    self.store.profiles()?.active
                } else {
                    target
                };
                request["mac"] = mac.into();
            }
        }
        if let Err(error) = push_request(
            &mut *self.queue.lock().map_err(|_| "Control bloqueado")?,
            request,
            reply,
        ) {
            if ["select", "select_target", "connect", "cloud_select"].contains(&op) {
                self.selecting.store(false, Ordering::SeqCst);
            }
            return Err(error);
        }
        self.ready.notify_one();
        Ok(())
    }

    pub(crate) fn select_with(
        &self,
        mac: &str,
        execute: impl FnOnce(&Profile) -> Result<LightStatus>,
    ) -> Result<Value> {
        let profiles = self.store.profiles()?;
        let p = profiles
            .devices
            .iter()
            .find(|p| p.mac == mac)
            .ok_or("Bombilla no encontrada")?;
        let status = execute(p)?;
        let mut all = self.store.profiles()?;
        all.active = mac.into();
        self.store.write_profiles(&all)?;
        self.statuses
            .lock()
            .map_err(|_| "Estado bloqueado")?
            .insert(mac.into(), status.clone());
        *self.target.lock().map_err(|_| "Selección bloqueada")? = mac.into();
        Ok(json!(status))
    }
    pub(crate) fn cloud_selection(
        &self,
        device: cloud::CloudDevice,
        room: &str,
        cancelled: &AtomicBool,
    ) -> Result<Value> {
        if cancelled.load(Ordering::SeqCst) {
            return Err("Conexión cancelada".into());
        }
        let p = Controller {
            store: self.store.clone(),
        }
        .connect_with_cancel(
            &device.ip,
            &device.token,
            &device.name,
            room,
            Some(cancelled),
        )?;
        *self.target.lock().map_err(|_| "Selección bloqueada")? = p.mac.clone();
        Ok(json!(p))
    }
    pub(crate) fn reconcile_target(&self, profiles: &Profiles) -> Result<()> {
        let mut target = self.target.lock().map_err(|_| "Selección bloqueada")?;
        let valid = if *target == "all" {
            !profiles.devices.is_empty()
        } else if let Some(room) = target.strip_prefix("room:") {
            profiles.devices.iter().any(|p| p.room == room)
        } else {
            profiles.devices.iter().any(|p| p.mac == *target)
        };
        if !valid {
            *target = profiles.active.clone();
        }
        self.statuses
            .lock()
            .map_err(|_| "Estado bloqueado")?
            .retain(|mac, _| profiles.devices.iter().any(|p| &p.mac == mac));
        Ok(())
    }
    pub(crate) fn snapshot(&self) -> Result<Value> {
        Ok(
            json!({"hidden_startup":std::env::args().any(|a|a=="--oculto"),"profiles":self.store.profiles()?,"scenes":self.store.scenes()?,"preferences":self.store.preferences()?,"legacy_available":self.store.legacy_connection()?.is_some(),"shortcut_status":*self.shortcut_status.lock().map_err(|_|"Estado bloqueado")?,"shortcut_last":*self.shortcut_last.lock().map_err(|_|"Estado bloqueado")?,"statuses":*self.statuses.lock().map_err(|_|"Estado bloqueado")?}),
        )
    }
    pub(crate) fn action(&self, request: Value) -> Result<Value> {
        let profiles = self.store.profiles()?;
        let op = request["op"].as_str().ok_or("Operación inválida")?;
        match op {
            "snapshot" => self.snapshot(),
            "migrate_legacy" => {
                let (ip, token) = self
                    .store
                    .legacy_connection()?
                    .ok_or("No hay configuración antigua")?;
                let p = Controller {
                    store: self.store.clone(),
                }
                .connect(&ip, &token, "", "")?;
                Ok(json!(p))
            }
            "connect" => {
                let cancelled = self
                    .connection_cancel
                    .lock()
                    .map_err(|_| "Conexión ocupada")?
                    .clone();
                let ip = request["ip"].as_str().ok_or("IP inválida")?;
                let token = zeroizing_token(&request)?;
                let p = Controller {
                    store: self.store.clone(),
                }
                .connect_with_cancel(
                    ip,
                    &token,
                    request["name"].as_str().unwrap_or(""),
                    request["room"].as_str().unwrap_or(""),
                    Some(&cancelled),
                )?;
                *self.target.lock().map_err(|_| "Selection locked")? = p.mac.clone();
                Ok(json!(p))
            }
            "select" => self.select_with(request["mac"].as_str().ok_or("Perfil inválido")?, |p| {
                Controller {
                    store: self.store.clone(),
                }
                .execute(p, &Action::Status, Duration::from_secs(8))
            }),
            "select_target" => {
                let target = request["target"].as_str().ok_or("Selección inválida")?;
                if target != "all" && !target.starts_with("room:") {
                    return Err("Selección inválida".into());
                }
                let selected = profiles
                    .devices
                    .iter()
                    .filter(|p| {
                        target == "all" || Some(p.room.as_str()) == target.strip_prefix("room:")
                    })
                    .cloned()
                    .collect::<Vec<_>>();
                if selected.is_empty() {
                    return Err("Habitación vacía".into());
                }
                *self.target.lock().map_err(|_| "Selección bloqueada")? = target.into();
                Ok(json!(true))
            }
            "rename" => {
                let mut all = profiles;
                let p = all
                    .devices
                    .iter_mut()
                    .find(|p| Some(p.mac.as_str()) == request["mac"].as_str())
                    .ok_or("Perfil inválido")?;
                p.name = request["name"]
                    .as_str()
                    .ok_or("Nombre inválido")?
                    .trim()
                    .into();
                p.room = request["room"]
                    .as_str()
                    .ok_or("Habitación inválida")?
                    .trim()
                    .into();
                p.validate()?;
                self.store.write_profiles(&all)?;
                self.reconcile_target(&all)?;
                Ok(json!(true))
            }
            "remove" => {
                let mut all = profiles;
                all.devices
                    .retain(|p| Some(p.mac.as_str()) != request["mac"].as_str());
                if !all.devices.iter().any(|p| p.mac == all.active) {
                    all.active = all
                        .devices
                        .first()
                        .map(|p| p.mac.clone())
                        .unwrap_or_default();
                }
                self.store.write_profiles(&all)?;
                self.reconcile_target(&all)?;
                Ok(json!(true))
            }
            "control" => {
                let action: Action = serde_json::from_value(request["action"].clone())
                    .map_err(|_| "Orden inválida")?;
                let room = request["room"].as_str();
                let selected = profiles
                    .devices
                    .iter()
                    .filter(|p| {
                        if request["all"].as_bool() == Some(true) {
                            true
                        } else if let Some(room) = room {
                            p.room == room
                        } else {
                            Some(p.mac.as_str())
                                == request["mac"].as_str().or(Some(profiles.active.as_str()))
                        }
                    })
                    .cloned()
                    .collect::<Vec<_>>();
                if selected.is_empty() {
                    return Err("Conecta o selecciona una bombilla".into());
                }
                let outcomes = Controller {
                    store: self.store.clone(),
                }
                .group(&selected, &action);
                for outcome in &outcomes {
                    if let Some(status) = &outcome.status {
                        self.statuses
                            .lock()
                            .map_err(|_| "Estado bloqueado")?
                            .insert(outcome.mac.clone(), status.clone());
                    } else if outcome.error.is_some() {
                        self.statuses
                            .lock()
                            .map_err(|_| "Estado bloqueado")?
                            .remove(&outcome.mac);
                    }
                }
                Ok(json!(outcomes))
            }
            "save_scenes" => {
                let scenes: Vec<Scene> = serde_json::from_value(request["scenes"].clone())
                    .map_err(|_| "Escenas inválidas")?;
                self.store.save_scenes(&scenes)?;
                Ok(json!(true))
            }
            "import_scenes" => {
                let text = request["text"].as_str().ok_or("Archivo inválido")?;
                if text.len() > 65536 {
                    return Err("Archivo demasiado grande".into());
                }
                let scenes: Vec<Scene> =
                    serde_json::from_str(text).map_err(|_| "Escenas inválidas")?;
                self.store.save_scenes(&scenes)?;
                Ok(json!(scenes))
            }
            "diagnostic" => {
                let count = profiles.devices.len();
                Ok(
                    json!({"application":"Luz Rust","version":env!("CARGO_PKG_VERSION"),"platform":"Windows x64","devices":count,"models":profiles.devices.iter().map(|p|&p.model).collect::<Vec<_>>(),"credential_storage":"Windows DPAPI","transport":"miIO UDP authenticated","events":self.store.diagnostic_events()}),
                )
            }
            "discover" => Ok(json!(miio::discover()?)),
            _ => Err("Operación desconocida".into()),
        }
    }
}
fn zeroizing_token(request: &Value) -> Result<String> {
    let token = request["token"].as_str().ok_or("Token inválido")?;
    if !valid_token(token) {
        return Err("El token debe tener 32 caracteres hexadecimales".into());
    }
    Ok(token.into())
}
