//! Local activation is independent of the writer lock. No payload or network is used.
use luz_core::Result;
use std::{
    path::Path,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
};
use tauri::Manager;
use windows_sys::Win32::{
    Foundation::{CloseHandle, HANDLE, WAIT_OBJECT_0},
    System::Threading::{
        CreateEventW, OpenEventW, SetEvent, WaitForSingleObject, EVENT_MODIFY_STATE,
    },
};

pub(crate) fn activation_event_name(state_dir: &Path) -> Result<String> {
    let canonical = state_dir
        .canonicalize()
        .map_err(|_| "Carpeta de datos inválida")?;
    let mut hash = 0xcbf29ce484222325u64;
    for unit in canonical
        .as_os_str()
        .to_string_lossy()
        .to_lowercase()
        .encode_utf16()
    {
        for byte in unit.to_le_bytes() {
            hash ^= byte as u64;
            hash = hash.wrapping_mul(0x100000001b3);
        }
    }
    // Preserve a stable Windows-wide representation; no profiles or tokens are read.
    let name = format!("Local\\Luz.Activate.{hash:016x}");
    Ok(name)
}
fn wide(name: &str) -> Vec<u16> {
    name.encode_utf16().chain(Some(0)).collect()
}
struct Event(HANDLE);
// Windows synchronization handles support cross-thread waiting/signaling.
unsafe impl Send for Event {}
unsafe impl Sync for Event {}
impl Drop for Event {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.0);
        }
    }
}
impl Event {
    fn create(directory: &Path) -> Result<Self> {
        let name = wide(&activation_event_name(directory)?);
        let handle = unsafe { CreateEventW(std::ptr::null(), 0, 0, name.as_ptr()) };
        if handle.is_null() {
            Err("No se pudo crear la activación local".into())
        } else {
            Ok(Self(handle))
        }
    }
    fn signal(&self) {
        unsafe {
            SetEvent(self.0);
        }
    }
    fn wait(&self, milliseconds: u32) -> bool {
        unsafe { WaitForSingleObject(self.0, milliseconds) == WAIT_OBJECT_0 }
    }
}
pub(crate) fn signal_existing(directory: &Path, hidden: bool) -> Result<()> {
    if hidden {
        return Ok(());
    }
    let name = wide(&activation_event_name(directory)?);
    for _ in 0..20 {
        let handle = unsafe { OpenEventW(EVENT_MODIFY_STATE, 0, name.as_ptr()) };
        if !handle.is_null() {
            let event = Event(handle);
            event.signal();
            return Ok(());
        }
        std::thread::sleep(std::time::Duration::from_millis(25));
    }
    Err("No se pudo activar la instancia de Luz".into())
}
pub(crate) struct Activation {
    event: Arc<Event>,
    stop: Arc<AtomicBool>,
    thread: Mutex<Option<std::thread::JoinHandle<()>>>,
}
impl Activation {
    pub(crate) fn create(directory: &Path) -> Result<Self> {
        Ok(Self {
            event: Arc::new(Event::create(directory)?),
            stop: Arc::new(AtomicBool::new(false)),
            thread: Mutex::new(None),
        })
    }
    pub(crate) fn listen(&self, app: tauri::AppHandle) {
        let event = self.event.clone();
        let stop = self.stop.clone();
        let thread = std::thread::spawn(move || {
            while !stop.load(Ordering::SeqCst) {
                if event.wait(1000) && !stop.load(Ordering::SeqCst) {
                    let handle = app.clone();
                    let _ = app.run_on_main_thread(move || {
                        if let Some(window) = handle.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    });
                }
            }
        });
        *self.thread.lock().unwrap() = Some(thread);
    }
}
impl Drop for Activation {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        self.event.signal();
        if let Some(thread) = self.thread.lock().unwrap().take() {
            let _ = thread.join();
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn canonical_names_isolate_state_directories() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        assert_eq!(
            activation_event_name(a.path()).unwrap(),
            activation_event_name(&a.path().join(".")).unwrap()
        );
        assert_ne!(
            activation_event_name(a.path()).unwrap(),
            activation_event_name(b.path()).unwrap()
        );
    }
    #[test]
    fn early_signal_is_retained_and_hidden_does_not_signal() {
        let dir = tempfile::tempdir().unwrap();
        let event = Event::create(dir.path()).unwrap();
        signal_existing(dir.path(), true).unwrap();
        assert!(!event.wait(0));
        signal_existing(dir.path(), false).unwrap();
        assert!(event.wait(0));
        assert!(!event.wait(0));
    }
}
