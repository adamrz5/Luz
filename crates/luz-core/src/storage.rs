use crate::*;
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
};
use zeroize::Zeroizing;
#[derive(Clone)]
pub struct Store {
    pub directory: PathBuf,
}
impl Store {
    pub fn new(directory: PathBuf) -> Self {
        Self { directory }
    }
    pub fn standard() -> Result<Self> {
        let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
        let override_path = std::env::var_os("LUZ_STATE_DIR").map(PathBuf::from);
        let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
        Ok(Self::new(state_directory(
            override_path.as_deref(),
            cfg!(debug_assertions),
            &root,
            local.as_deref(),
        )?))
    }
    pub fn read(&self, name: &str, limit: u64) -> Result<Option<Vec<u8>>> {
        let file = match fs::File::open(self.directory.join(name)) {
            Ok(f) => f,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(_) => return Err("No se pudo leer el archivo local".into()),
        };
        let mut bytes = Vec::new();
        file.take(limit + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| "No se pudo leer el archivo local")?;
        if bytes.len() as u64 > limit {
            return Err("Archivo demasiado grande".into());
        }
        Ok(Some(bytes))
    }
    pub fn atomic(&self, name: &str, bytes: &[u8]) -> Result<()> {
        fs::create_dir_all(&self.directory).map_err(|_| "No se pudo crear la carpeta de datos")?;
        let mut f = tempfile::NamedTempFile::new_in(&self.directory)
            .map_err(|_| "No se pudo guardar el archivo")?;
        f.write_all(bytes)
            .and_then(|_| f.as_file().sync_all())
            .map_err(|_| "No se pudo guardar el archivo")?;
        f.persist(self.directory.join(name))
            .map_err(|_| "No se pudo reemplazar el archivo")?;
        Ok(())
    }
    pub fn profiles(&self) -> Result<Profiles> {
        let Some(bytes) = self.read("bombilla.json", 1024 * 1024)? else {
            return Ok(Profiles::default());
        };
        let v: serde_json::Value =
            serde_json::from_slice(&bytes).map_err(|_| "Archivo de bombillas inválido")?;
        let mut p = if v.get("devices").is_some() {
            serde_json::from_value::<Profiles>(v).map_err(|_| "Archivo de bombillas inválido")?
        } else {
            let p: Profile = serde_json::from_value(v).map_err(|_| "Perfil inválido")?;
            Profiles {
                active: p.mac.clone(),
                devices: vec![p],
            }
        };
        normalize_profiles(&mut p)?;
        Ok(p)
    }
    pub fn legacy_connection(&self) -> Result<Option<(String, Zeroizing<String>)>> {
        if self.read("bombilla.json", 1024 * 1024)?.is_some() {
            return Ok(None);
        }
        let Some(ip) = self.read("bombilla-ip.txt", 128)? else {
            return Ok(None);
        };
        let Some(token) = self.read("bombilla-token.dpapi", 65536)? else {
            return Ok(None);
        };
        let ip = std::str::from_utf8(&ip)
            .map_err(|_| "IP antigua inválida")?
            .trim()
            .parse::<std::net::Ipv4Addr>()
            .map_err(|_| "IP antigua inválida")?
            .to_string();
        let encrypted = B64
            .decode(
                std::str::from_utf8(&token)
                    .map_err(|_| "Token antiguo inválido")?
                    .trim(),
            )
            .map_err(|_| "Token antiguo inválido")?;
        let clear = Zeroizing::new(dpapi(&encrypted, None, true)?);
        let token = Zeroizing::new(
            String::from_utf8(clear.to_vec()).map_err(|_| "Token antiguo inválido")?,
        );
        if !valid_token(&token) {
            return Err("Token antiguo inválido".into());
        }
        Ok(Some((ip, token)))
    }
    pub fn update_address(
        &self,
        previous: &Profile,
        new_ip: &str,
        device_id: Option<String>,
    ) -> Result<()> {
        let mut all = self.profiles()?;
        if let Some(p) = all
            .devices
            .iter_mut()
            .find(|p| p.mac == previous.mac && p.model == previous.model && p.ip == previous.ip)
        {
            p.ip = new_ip.into();
            p.device_id = device_id;
            self.write_profiles(&all)?;
        }
        Ok(())
    }
    pub fn write_profiles(&self, p: &Profiles) -> Result<()> {
        let mut p = p.clone();
        normalize_profiles(&mut p)?;
        let mut value = serde_json::to_value(&p).map_err(|_| "Perfil inválido")?;
        for (entry, d) in value["devices"]
            .as_array_mut()
            .ok_or("Perfil inválido")?
            .iter_mut()
            .zip(&p.devices)
        {
            d.validate()?;
            entry["token"] = d.token.clone().into();
        }
        let bytes = serde_json::to_vec_pretty(&value).map_err(|_| "Perfil inválido")?;
        if bytes.len() > 1024 * 1024 {
            return Err("Archivo demasiado grande".into());
        }
        self.atomic("bombilla.json", &bytes)
    }
    pub fn save_device(&self, p: &mut Profile, token: &str) -> Result<()> {
        if !valid_token(token) {
            return Err("El token debe tener 32 caracteres hexadecimales".into());
        }
        p.mac = normalized_mac(&p.mac)?;
        p.validate()?;
        p.version = 2;
        p.token = B64.encode(dpapi(token.as_bytes(), Some(&p.context()), false)?);
        let mut all = self.profiles()?;
        all.devices.retain(|x| x.mac != p.mac);
        all.devices.push(p.clone());
        all.active = p.mac.clone();
        self.write_profiles(&all)
    }
    pub fn token(&self, p: &Profile) -> Result<Zeroizing<String>> {
        p.validate()?;
        let encrypted = B64.decode(&p.token).map_err(|_| "Credencial inválida")?;
        let context = p.context();
        let bytes = Zeroizing::new(dpapi(
            &encrypted,
            if p.version == 2 { Some(&context) } else { None },
            true,
        )?);
        let token =
            Zeroizing::new(String::from_utf8(bytes.to_vec()).map_err(|_| "Credencial inválida")?);
        if !valid_token(&token) {
            return Err("Credencial inválida".into());
        }
        Ok(token)
    }
    pub fn scenes(&self) -> Result<Vec<Scene>> {
        let Some(bytes) = self.read("escenas.json", 65536)? else {
            return Ok(Scene::defaults());
        };
        let entries: Vec<Option<Scene>> =
            serde_json::from_slice(&bytes).map_err(|_| "Escenas inválidas")?;
        if entries.len() != 3 {
            return Err("Se esperaban tres escenas".into());
        }
        let scenes = entries
            .into_iter()
            .map(|s| {
                s.unwrap_or(Scene {
                    name: "Blanco".into(),
                    mode: "white".into(),
                    level: Level::White(4000),
                    brightness: 100,
                })
            })
            .collect::<Vec<_>>();
        for s in &scenes {
            s.validate()?;
        }
        Ok(scenes)
    }
    pub fn save_scenes(&self, scenes: &[Scene]) -> Result<()> {
        if scenes.len() != 3 {
            return Err("Se esperaban tres escenas".into());
        }
        for s in scenes {
            s.validate()?;
        }
        self.atomic(
            "escenas.json",
            &serde_json::to_vec_pretty(scenes).map_err(|_| "Escena inválida")?,
        )
    }
    pub fn preferences(&self) -> Result<Preferences> {
        if let Some(bytes) = self.read("preferencias-rust.json", 65536)? {
            let p: Preferences =
                serde_json::from_slice(&bytes).map_err(|_| "Preferencias inválidas")?;
            p.validate()?;
            return Ok(p);
        }
        let mut p = Preferences::default();
        if let Some(bytes) = self.read("preferencias.ini", 65536)? {
            let ini = String::from_utf8_lossy(&bytes);
            let mut section = "";
            let mut schema = 0;
            for line in ini.lines() {
                let line = line.trim();
                if line.starts_with('[') && line.ends_with(']') {
                    section = &line[1..line.len() - 1];
                    continue;
                }
                if let Some((key, value)) = line.split_once('=') {
                    let key = key.trim();
                    let value = value.trim().trim_matches('"');
                    if section == "hotkey" {
                        if let Ok(index) = key.parse::<usize>() {
                            if index < 8 {
                                p.shortcuts[index] = value.into();
                            }
                        }
                        continue;
                    }
                    match key {
                        "theme" => p.light = value == "light",
                        "tray" => p.close_to_tray = value == "true",
                        "inicio_windows" => p.startup = value == "true",
                        "language" if ["es", "en"].contains(&value) => p.language = value.into(),
                        "brightness_step" => {
                            if let Ok(step) = value.parse() {
                                if [5, 10, 15].contains(&step) {
                                    p.brightness_step = step;
                                }
                            }
                        }
                        "hotkey_schema" | "hotkeys_schema" => schema = value.parse().unwrap_or(0),
                        key if key.starts_with("hotkey\\") => {
                            if let Ok(index) = key[7..].parse::<usize>() {
                                if index < 8 {
                                    p.shortcuts[index] = value.into();
                                }
                            }
                        }
                        _ => {}
                    }
                }
            }
            if schema < 2 {
                let legacy = [
                    "Ctrl+Alt+Shift+L",
                    "Ctrl+Alt+Shift+1",
                    "Ctrl+Alt+Shift+2",
                    "Ctrl+Alt+Shift+3",
                    "Ctrl+Alt+Num8",
                    "Ctrl+Alt+Num2",
                    "Ctrl+Alt+Num6",
                    "Ctrl+Alt+Num4",
                ];
                let temperature = p.shortcuts[6..] == legacy[6..];
                let defaults = Preferences::default();
                let occupied = p
                    .shortcuts
                    .iter()
                    .enumerate()
                    .filter(|(i, key)| {
                        !key.is_empty()
                            && !(schema < 1 && *i < 6 && **key == legacy[*i])
                            && !(temperature && *i >= 6)
                    })
                    .filter_map(|(_, key)| shortcut_parts(key).ok())
                    .collect::<std::collections::HashSet<_>>();
                for (index, old) in legacy.iter().enumerate() {
                    if ((schema < 1 && index < 6) || (temperature && index >= 6))
                        && p.shortcuts[index] == *old
                        && !occupied.contains(&shortcut_parts(&defaults.shortcuts[index])?)
                    {
                        p.shortcuts[index] = defaults.shortcuts[index].clone();
                    }
                }
            }
        }
        p.validate()?;
        Ok(p)
    }
    pub fn save_preferences(&self, p: &Preferences) -> Result<()> {
        p.validate()?;
        self.atomic(
            "preferencias-rust.json",
            &serde_json::to_vec_pretty(p).map_err(|_| "Preferencias inválidas")?,
        )
    }
    pub fn export(&self, path: &Path, bytes: &[u8]) -> Result<()> {
        let parent = path
            .parent()
            .ok_or("Ruta inválida")?
            .canonicalize()
            .map_err(|_| "Carpeta inválida")?;
        if parent
            == self
                .directory
                .canonicalize()
                .map_err(|_| "Carpeta de datos inválida")?
        {
            return Err("No exportes sobre los datos internos de Luz".into());
        }
        let mut f = tempfile::NamedTempFile::new_in(parent).map_err(|_| "No se pudo exportar")?;
        f.write_all(bytes).map_err(|_| "No se pudo exportar")?;
        f.persist(path).map_err(|_| "No se pudo exportar")?;
        Ok(())
    }
    pub fn diagnostic_events(&self) -> Vec<DiagnosticRecord> {
        self.read("diagnostico-rust.json", 65536)
            .ok()
            .flatten()
            .and_then(|bytes| serde_json::from_slice::<Vec<DiagnosticRecord>>(&bytes).ok())
            .unwrap_or_default()
            .into_iter()
            .rev()
            .take(40)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect()
    }
    pub fn record_event(&self, event: DiagnosticEvent) -> Result<()> {
        let mut events = self.diagnostic_events();
        events.push(DiagnosticRecord {
            timestamp: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_err(|_| "Reloj inválido")?
                .as_secs(),
            event,
        });
        if events.len() > 40 {
            events.remove(0);
        }
        self.atomic(
            "diagnostico-rust.json",
            &serde_json::to_vec(&events).map_err(|_| "Diagnóstico inválido")?,
        )
    }
}
#[cfg(windows)]
pub fn dpapi(data: &[u8], entropy: Option<&[u8]>, decrypt: bool) -> Result<Vec<u8>> {
    use windows_sys::Win32::{
        Foundation::LocalFree,
        Security::Cryptography::{CryptProtectData, CryptUnprotectData, CRYPT_INTEGER_BLOB},
    };
    let source = CRYPT_INTEGER_BLOB {
        cbData: data.len() as u32,
        pbData: data.as_ptr() as *mut u8,
    };
    let scope = entropy.map(|v| CRYPT_INTEGER_BLOB {
        cbData: v.len() as u32,
        pbData: v.as_ptr() as *mut u8,
    });
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };
    let ok = unsafe {
        if decrypt {
            CryptUnprotectData(
                &source,
                std::ptr::null_mut(),
                scope.as_ref().map_or(std::ptr::null(), |p| p),
                std::ptr::null(),
                std::ptr::null(),
                1,
                &mut output,
            )
        } else {
            CryptProtectData(
                &source,
                std::ptr::null(),
                scope.as_ref().map_or(std::ptr::null(), |p| p),
                std::ptr::null(),
                std::ptr::null(),
                1,
                &mut output,
            )
        }
    };
    if ok == 0 {
        return Err("Windows no pudo descifrar o proteger la credencial".into());
    }
    let result =
        unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec() };
    unsafe {
        std::ptr::write_bytes(output.pbData, 0, output.cbData as usize);
        LocalFree(output.pbData.cast());
    }
    Ok(result)
}
#[cfg(not(windows))]
pub fn dpapi(_: &[u8], _: Option<&[u8]>, _: bool) -> Result<Vec<u8>> {
    Err("DPAPI requiere Windows".into())
}

fn state_directory(
    override_path: Option<&Path>,
    development: bool,
    workspace: &Path,
    local_app_data: Option<&Path>,
) -> Result<PathBuf> {
    if let Some(path) = override_path {
        if !path.is_absolute() {
            return Err("LUZ_STATE_DIR debe ser absoluta".into());
        }
        return Ok(path.into());
    }
    if development {
        return Ok(workspace.join("config"));
    }
    Ok(local_app_data
        .ok_or("LOCALAPPDATA no disponible")?
        .join("Luz"))
}
fn normalize_profiles(p: &mut Profiles) -> Result<()> {
    if !p.active.is_empty() {
        p.active = normalized_mac(&p.active)?;
    }
    if p.devices.len() > 256 || (p.devices.is_empty() && !p.active.is_empty()) {
        return Err("Perfil activo inválido".into());
    }
    let mut seen = std::collections::HashSet::new();
    for d in &mut p.devices {
        d.mac = normalized_mac(&d.mac)?;
        d.validate()?;
        if !seen.insert(d.mac.clone()) {
            return Err("Perfil duplicado".into());
        }
    }
    if !p.devices.is_empty() && !seen.contains(&p.active) {
        return Err("Perfil activo inválido".into());
    }
    Ok(())
}
#[cfg(test)]
mod directory_tests {
    use super::*;
    #[test]
    fn development_state_survives_python_removal() {
        let d = tempfile::tempdir().unwrap();
        assert_eq!(
            state_directory(None, true, d.path(), None).unwrap(),
            d.path().join("config")
        );
        assert!(state_directory(Some(Path::new("relative")), true, d.path(), None).is_err());
        assert_eq!(
            state_directory(Some(d.path()), false, Path::new("unused"), None).unwrap(),
            d.path()
        );
        assert!(state_directory(None, false, d.path(), None).is_err());
    }
}
