use crate::Result;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Capabilities {
    pub rgb: bool,
    pub minimum: u16,
    pub maximum: u16,
    pub effects: bool,
}
pub fn capabilities(model: &str) -> Result<Capabilities> {
    let family = model
        .strip_prefix("yeelink.light.")
        .ok_or("Modelo no compatible")?;
    let rgb = [
        "color", "color1", "color2", "color3", "color4", "color5", "color7", "colorc",
    ]
    .contains(&family);
    if !rgb && !["ct_bulb", "ct2", "mono1", "mono5", "monob"].contains(&family) {
        return Err("Modelo no compatible".into());
    }
    let fixed = ["mono1", "mono5", "monob"].contains(&family);
    Ok(Capabilities {
        rgb,
        minimum: if fixed || ["color2", "colorc", "ct_bulb", "ct2"].contains(&family) {
            2700
        } else {
            1700
        },
        maximum: if fixed { 2700 } else { 6500 },
        effects: family == "color5",
    })
}
pub fn normalized_mac(value: &str) -> Result<String> {
    let mac = value.replace([':', '-'], "").to_uppercase();
    if mac.len() != 12 || !mac.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("MAC inválida".into());
    }
    Ok(mac)
}
pub fn valid_token(value: &str) -> bool {
    value.len() == 32 && value.bytes().all(|b| b.is_ascii_hexdigit())
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(untagged)]
pub enum Level {
    White(u16),
    Color([u8; 3]),
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Scene {
    pub name: String,
    pub mode: String,
    pub level: Level,
    pub brightness: u8,
}
impl Scene {
    pub fn defaults() -> Vec<Self> {
        vec![
            Self {
                name: "Lectura".into(),
                mode: "white".into(),
                level: Level::White(4400),
                brightness: 85,
            },
            Self {
                name: "Cine".into(),
                mode: "color".into(),
                level: Level::Color([106, 67, 255]),
                brightness: 22,
            },
            Self {
                name: "Noche".into(),
                mode: "white".into(),
                level: Level::White(2000),
                brightness: 12,
            },
        ]
    }
    pub fn validate(&self) -> Result<()> {
        if self.name.trim().is_empty()
            || self.name.chars().count() > 32
            || !(1..=100).contains(&self.brightness)
        {
            return Err("Escena inválida".into());
        }
        match (&self.level, self.mode.as_str()) {
            (Level::White(v), "white") if (1700..=6500).contains(v) => Ok(()),
            (Level::Color(_), "color") => Ok(()),
            _ => Err("Escena inválida".into()),
        }
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Profile {
    #[serde(default = "v1")]
    pub version: u8,
    pub ip: String,
    pub mac: String,
    pub model: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub room: String,
    #[serde(default)]
    pub xiaomi_name: String,
    #[serde(default)]
    pub device_id: Option<String>,
    #[serde(default, skip_serializing)]
    pub token: String,
}
fn v1() -> u8 {
    1
}
impl Profile {
    pub fn new(ip: &str, mac: &str, model: &str) -> Result<Self> {
        let p = Self {
            version: 2,
            ip: ip.into(),
            mac: normalized_mac(mac)?,
            model: model.into(),
            name: String::new(),
            room: String::new(),
            xiaomi_name: String::new(),
            device_id: None,
            token: String::new(),
        };
        p.validate()?;
        Ok(p)
    }
    pub fn validate(&self) -> Result<()> {
        self.ip
            .parse::<std::net::Ipv4Addr>()
            .map_err(|_| "IP inválida")?;
        normalized_mac(&self.mac)?;
        capabilities(&self.model)?;
        if ![1, 2].contains(&self.version) {
            return Err("Versión de perfil incompatible".into());
        }
        if self.name.chars().count() > 128 || self.room.chars().count() > 128 {
            return Err("Nombre demasiado largo".into());
        }
        Ok(())
    }
    pub fn label(&self) -> String {
        if !self.name.is_empty() {
            self.name.clone()
        } else if !self.xiaomi_name.is_empty() {
            self.xiaomi_name.clone()
        } else {
            self.model.clone()
        }
    }
    pub fn context(&self) -> Vec<u8> {
        format!(
            "Luz/miIO/v2/{}/{}",
            normalized_mac(&self.mac).unwrap_or_default(),
            self.model
        )
        .into_bytes()
    }
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Profiles {
    pub active: String,
    pub devices: Vec<Profile>,
}
#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum DiagnosticEvent {
    ConnectionOk,
    ConnectionFailed,
    CommandOk,
    CommandFailed,
    Discovery,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct DiagnosticRecord {
    pub timestamp: u64,
    pub event: DiagnosticEvent,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct LightStatus {
    pub is_on: bool,
    pub brightness: u8,
    pub color_temp: Option<u16>,
    pub rgb: Option<[u8; 3]>,
    pub hsv: Option<[u16; 3]>,
    pub color_flowing: bool,
    pub delay_off: u32,
    #[serde(skip)]
    pub flow_valid: bool,
    #[serde(skip)]
    pub timer_valid: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Preferences {
    pub light: bool,
    pub language: String,
    pub startup: bool,
    pub close_to_tray: bool,
    pub brightness_step: u8,
    pub shortcuts: Vec<String>,
}
impl Default for Preferences {
    fn default() -> Self {
        Self {
            light: false,
            language: "es".into(),
            startup: false,
            close_to_tray: true,
            brightness_step: 10,
            shortcuts: [
                "Ctrl+Alt+F5",
                "Ctrl+Alt+F6",
                "Ctrl+Alt+F7",
                "Ctrl+Alt+F8",
                "Ctrl+Alt+8",
                "Ctrl+Alt+9",
                "Ctrl+Alt+F9",
                "Ctrl+Alt+F10",
            ]
            .map(String::from)
            .to_vec(),
        }
    }
}
impl Preferences {
    pub fn validate(&self) -> Result<()> {
        if !["es", "en"].contains(&self.language.as_str())
            || ![5, 10, 15].contains(&self.brightness_step)
            || self.shortcuts.len() != 8
        {
            return Err("Preferencias inválidas".into());
        }
        let mut used = std::collections::HashSet::new();
        for key in self.shortcuts.iter().filter(|s| !s.is_empty()) {
            let normalized = shortcut_parts(key)?;
            if !used.insert(normalized) {
                return Err("Atajos duplicados".into());
            }
        }
        Ok(())
    }
}
pub fn shortcut_parts(sequence: &str) -> Result<(u32, u32)> {
    let parts = sequence
        .split('+')
        .map(|p| p.trim().to_ascii_uppercase())
        .collect::<Vec<_>>();
    if parts.len() < 2 {
        return Err("Usa Ctrl o Alt con letra, número o F1–F11".into());
    }
    let mut modifiers = 0;
    for part in &parts[..parts.len() - 1] {
        let flag = match part.as_str() {
            "ALT" => 1,
            "CTRL" => 2,
            "SHIFT" => 4,
            _ => return Err("Modificador de atajo inválido".into()),
        };
        if modifiers & flag != 0 {
            return Err("Modificador repetido".into());
        }
        modifiers |= flag;
    }
    if modifiers & 3 == 0 {
        return Err("Usa Ctrl o Alt".into());
    }
    let key = parts.last().unwrap();
    let code = if key.len() == 1 && key.as_bytes()[0].is_ascii_alphanumeric() {
        key.as_bytes()[0] as u32
    } else if let Some(num) = key.strip_prefix("NUM") {
        if num.len() != 1 || !num.as_bytes()[0].is_ascii_digit() {
            return Err("Tecla inválida".into());
        }
        0x60 + num.parse::<u32>().map_err(|_| "Tecla inválida")?
    } else if let Some(num) = key.strip_prefix('F') {
        let number = num.parse::<u32>().map_err(|_| "Tecla inválida")?;
        if !(1..=11).contains(&number) {
            return Err("Usa F1–F11".into());
        }
        0x6f + number
    } else {
        return Err("Tecla de atajo inválida".into());
    };
    Ok((modifiers, code))
}
#[cfg(windows)]
pub fn altgr_conflict(sequence: &str) -> bool {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        GetKeyboardLayout, MapVirtualKeyExW, ToUnicodeEx,
    };
    let Ok((modifiers, key)) = shortcut_parts(sequence) else {
        return false;
    };
    if modifiers & 7 != 3 || !(0x30..=0x5a).contains(&key) {
        return false;
    }
    let mut state = [0u8; 256];
    for key in [0x11, 0x12, 0xa2, 0xa5] {
        state[key] = 0x80;
    }
    let mut output = [0u16; 8];
    unsafe {
        let layout = GetKeyboardLayout(0);
        let scan = MapVirtualKeyExW(key, 0, layout);
        ToUnicodeEx(key, scan, state.as_ptr(), output.as_mut_ptr(), 8, 4, layout) != 0
    }
}
#[cfg(not(windows))]
pub fn altgr_conflict(_: &str) -> bool {
    false
}
#[cfg(windows)]
pub fn shortcut_held(sequence: &str) -> bool {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
    let Ok((modifiers, key)) = shortcut_parts(sequence) else {
        return false;
    };
    unsafe {
        GetAsyncKeyState(key as i32) < 0
            && (modifiers & 1 == 0 || GetAsyncKeyState(0x12) < 0)
            && (modifiers & 2 == 0 || GetAsyncKeyState(0x11) < 0)
            && (modifiers & 4 == 0 || GetAsyncKeyState(0x10) < 0)
    }
}
#[cfg(not(windows))]
pub fn shortcut_held(_: &str) -> bool {
    false
}
