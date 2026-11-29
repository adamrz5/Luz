use crate::*;
use aes::cipher::{block_padding::Pkcs7, BlockDecryptMut, BlockEncryptMut, KeyIvInit};
use md5::{Digest, Md5};
use serde_json::{json, Value};
use std::{
    net::{Ipv4Addr, SocketAddrV4, UdpSocket},
    time::{Duration, Instant},
};
fn keys(token: &[u8; 16]) -> ([u8; 16], [u8; 16]) {
    let key: [u8; 16] = Md5::digest(token).into();
    let mut hasher = Md5::new();
    hasher.update(key);
    hasher.update(token);
    (key, hasher.finalize().into())
}
pub fn encode(token: &[u8; 16], device: u32, timestamp: u32, payload: &Value) -> Result<Vec<u8>> {
    let (key, iv) = keys(token);
    let mut bytes = serde_json::to_vec(payload).map_err(|_| "Orden inválida")?;
    bytes.push(0);
    let encrypted = cbc::Encryptor::<aes::Aes128>::new(&key.into(), &iv.into())
        .encrypt_padded_vec_mut::<Pkcs7>(&bytes);
    let mut packet = vec![0; 32];
    packet[..2].copy_from_slice(&[0x21, 0x31]);
    packet[2..4].copy_from_slice(&((32 + encrypted.len()) as u16).to_be_bytes());
    packet[8..12].copy_from_slice(&device.to_be_bytes());
    packet[12..16].copy_from_slice(&timestamp.to_be_bytes());
    packet[16..32].copy_from_slice(token);
    packet.extend(encrypted);
    let hash = Md5::digest(&packet);
    packet[16..32].copy_from_slice(&hash);
    Ok(packet)
}
pub fn decode(
    token: &[u8; 16],
    packet: &[u8],
    device: u32,
    id: u32,
    timestamp: u32,
) -> Result<Value> {
    if packet.len() <= 32
        || packet.len() > 4096
        || packet[..2] != [0x21, 0x31]
        || u16::from_be_bytes([packet[2], packet[3]]) as usize != packet.len()
    {
        return Err("Respuesta miIO inválida".into());
    }
    if u32::from_be_bytes(packet[8..12].try_into().unwrap()) != device
        || u32::from_be_bytes(packet[12..16].try_into().unwrap()) < timestamp
    {
        return Err("Identidad o tiempo miIO inválido".into());
    }
    let mut authenticated = packet.to_vec();
    authenticated[16..32].copy_from_slice(token);
    let expected = Md5::digest(&authenticated);
    let difference = expected
        .iter()
        .zip(&packet[16..32])
        .fold(0u8, |a, (x, y)| a | (x ^ y));
    if difference != 0 {
        return Err("La bombilla no autenticó la respuesta".into());
    }
    let (key, iv) = keys(token);
    let decrypted = cbc::Decryptor::<aes::Aes128>::new(&key.into(), &iv.into())
        .decrypt_padded_vec_mut::<Pkcs7>(&packet[32..])
        .map_err(|_| "Respuesta miIO inválida")?;
    let end = decrypted.iter().rposition(|b| *b != 0).map_or(0, |i| i + 1);
    let value: Value =
        serde_json::from_slice(&decrypted[..end]).map_err(|_| "Respuesta miIO inválida")?;
    if value["id"].as_u64() != Some(id as u64) {
        return Err("Identificador miIO inválido".into());
    }
    if value.get("error").is_some() {
        return Err("La bombilla rechazó la orden".into());
    }
    Ok(value)
}
pub struct Device {
    peer: SocketAddrV4,
    token: zeroize::Zeroizing<[u8; 16]>,
    device: u32,
    timestamp: u32,
    id: u32,
    expected: Option<u32>,
    deadline: Instant,
}
impl Device {
    pub fn new(ip: &str, token: &str, expected: Option<&str>, budget: Duration) -> Result<Self> {
        if !valid_token(token) {
            return Err("Token inválido".into());
        }
        let token = hex::decode(token).map_err(|_| "Token inválido")?;
        Ok(Self {
            peer: SocketAddrV4::new(ip.parse().map_err(|_| "IP inválida")?, 54321),
            token: zeroize::Zeroizing::new(token.try_into().map_err(|_| "Token inválido")?),
            device: 0,
            timestamp: 0,
            id: rand::random::<u32>() % 1_000_000 + 1,
            expected: expected
                .map(|s| u32::from_str_radix(s, 16).map_err(|_| "Identificador inválido"))
                .transpose()?,
            deadline: Instant::now() + budget,
        })
    }
    fn socket(&self) -> Result<UdpSocket> {
        let remaining = self
            .deadline
            .saturating_duration_since(Instant::now())
            .min(Duration::from_secs(2));
        if remaining.is_zero() {
            return Err("La bombilla no respondió a tiempo".into());
        }
        let s = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0))
            .map_err(|_| "No se pudo abrir la conexión local")?;
        s.connect(self.peer)
            .map_err(|_| "No se pudo conectar con la bombilla")?;
        s.set_read_timeout(Some(remaining))
            .map_err(|_| "No se pudo configurar la conexión")?;
        Ok(s)
    }
    pub fn handshake(&mut self) -> Result<()> {
        let s = self.socket()?;
        let mut hello = [0xff; 32];
        hello[..4].copy_from_slice(&[0x21, 0x31, 0, 32]);
        s.send(&hello)
            .map_err(|_| "No se pudo buscar la bombilla")?;
        let mut response = [0u8; 1024];
        let n = s
            .recv(&mut response)
            .map_err(|_| "La bombilla no respondió a tiempo")?;
        if n != 32 || response[..4] != hello[..4] || response[8..12] == [255; 4] {
            return Err("Saludo miIO inválido".into());
        }
        self.device = u32::from_be_bytes(response[8..12].try_into().unwrap());
        if self.expected.is_some_and(|d| d != self.device) {
            return Err("La identidad de la bombilla no coincide".into());
        }
        self.timestamp = u32::from_be_bytes(response[12..16].try_into().unwrap());
        Ok(())
    }
    pub fn identifier(&self) -> String {
        format!("{:08x}", self.device)
    }
    pub(crate) fn remaining_budget(&self) -> Duration {
        self.deadline.saturating_duration_since(Instant::now())
    }
    pub fn request(&mut self, method: &str, params: Value) -> Result<Value> {
        let mut last = "La bombilla no respondió a tiempo".to_string();
        for _ in 0..2 {
            if self.device == 0 {
                self.handshake()?;
            }
            self.id = self.id.checked_add(1).ok_or("Identificador agotado")?;
            let packet = encode(
                &self.token,
                self.device,
                self.timestamp.saturating_add(1),
                &json!({"id":self.id,"method":method,"params":params}),
            )?;
            let socket = self.socket()?;
            socket
                .send(&packet)
                .map_err(|_| "No se pudo enviar la orden")?;
            let mut response = [0u8; 4097];
            match socket.recv(&mut response) {
                Ok(n) => {
                    let reply = decode(
                        &self.token,
                        &response[..n],
                        self.device,
                        self.id,
                        self.timestamp,
                    )?;
                    self.timestamp = u32::from_be_bytes(response[12..16].try_into().unwrap());
                    return Ok(reply.get("result").cloned().unwrap_or(reply));
                }
                Err(_) => {
                    self.device = 0;
                    last = "La bombilla no respondió a tiempo".into();
                }
            }
        }
        Err(last)
    }
    pub fn identify(&mut self) -> Result<Profile> {
        let value = self.request("miIO.info", json!([]))?;
        let model = value["model"].as_str().ok_or("Modelo no válido")?;
        let mac = value["mac"].as_str().ok_or("MAC no válida")?;
        let mut p = Profile::new(&self.peer.ip().to_string(), mac, model)?;
        p.device_id = Some(self.identifier());
        Ok(p)
    }
    pub fn verify(&mut self, p: &Profile) -> Result<()> {
        let observed = self.identify()?;
        if observed.mac != p.mac || observed.model != p.model {
            return Err("La MAC o el modelo no coinciden".into());
        }
        Ok(())
    }
    pub fn status(&mut self, p: &Profile) -> Result<LightStatus> {
        let f = capabilities(&p.model)?;
        let mut keys = vec!["power", "bright", "color_mode"];
        if f.maximum > f.minimum {
            keys.push("ct");
        }
        if f.rgb {
            keys.extend(["rgb", "hue", "sat"]);
        }
        if f.effects {
            keys.extend(["flowing", "delayoff"]);
        }
        let values = self.request("get_prop", json!(keys))?;
        let entries = values.as_array().ok_or("Estado inválido")?;
        if entries.len() != keys.len() {
            return Err("Estado incompleto de la bombilla".into());
        }
        let map = keys
            .into_iter()
            .zip(entries)
            .collect::<std::collections::HashMap<_, _>>();
        let number = |k: &str, default: i64| {
            map.get(k)
                .and_then(|v| v.as_i64().or_else(|| v.as_str()?.parse().ok()))
                .unwrap_or(default)
        };
        let power = map
            .get("power")
            .and_then(|v| v.as_str())
            .ok_or("Estado de encendido inválido")?;
        if !["on", "off"].contains(&power) {
            return Err("Estado de encendido inválido".into());
        }
        let mode = number("color_mode", 0);
        let brightness = number("bright", -1);
        if !(1..=100).contains(&brightness) {
            return Err("Estado de brillo inválido".into());
        }
        let rgb = number("rgb", -1);
        let temperature = number("ct", 0);
        Ok(LightStatus {
            is_on: power == "on",
            brightness: brightness as u8,
            color_temp: if mode != 1
                && mode != 3
                && temperature >= f.minimum as i64
                && temperature <= f.maximum as i64
            {
                Some(temperature as u16)
            } else {
                None
            },
            rgb: if f.rgb && mode == 1 && (0..=0xffffff).contains(&rgb) {
                Some([(rgb >> 16) as u8, (rgb >> 8) as u8, rgb as u8])
            } else {
                None
            },
            hsv: if f.rgb && mode == 3 {
                Some([
                    number("hue", 0).rem_euclid(360) as u16,
                    number("sat", 0).clamp(0, 100) as u16,
                    number("bright", 1).clamp(1, 100) as u16,
                ])
            } else {
                None
            },
            color_flowing: number("flowing", 0) > 0,
            delay_off: number("delayoff", 0).max(0) as u32,
            flow_valid: matches!(number("flowing", -1), 0 | 1),
            timer_valid: number("delayoff", -1) >= 0,
        })
    }
}
#[derive(serde::Serialize)]
pub struct Discovery {
    pub ip: String,
    pub device_id: String,
}
pub fn discover() -> Result<Vec<Discovery>> {
    discover_for(Duration::from_secs(3))
}
pub fn discover_for(timeout: Duration) -> Result<Vec<Discovery>> {
    let s =
        UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).map_err(|_| "No se pudo iniciar búsqueda")?;
    s.set_broadcast(true)
        .map_err(|_| "No se pudo iniciar búsqueda")?;
    let mut hello = [0xff; 32];
    hello[..4].copy_from_slice(&[0x21, 0x31, 0, 32]);
    let mut targets = std::collections::BTreeSet::from([Ipv4Addr::BROADCAST]);
    for adapter in if_addrs::get_if_addrs().unwrap_or_default() {
        if let if_addrs::IfAddr::V4(address) = adapter.addr {
            if !address.ip.is_loopback() {
                if let Some(broadcast) = address.broadcast {
                    targets.insert(broadcast);
                }
            }
        }
    }
    let mut sent = false;
    for target in targets {
        for _ in 0..3 {
            sent |= s.send_to(&hello, (target, 54321)).is_ok();
        }
    }
    if !sent {
        return Err("No se pudo buscar en la red".into());
    }
    let deadline = Instant::now() + timeout;
    let mut found = std::collections::BTreeMap::new();
    while Instant::now() < deadline && found.len() < 128 {
        s.set_read_timeout(Some(deadline.saturating_duration_since(Instant::now())))
            .map_err(|_| "Búsqueda interrumpida")?;
        let mut bytes = [0; 1024];
        if let Ok((n, peer)) = s.recv_from(&mut bytes) {
            if n == 32
                && peer.port() == 54321
                && bytes[..4] == hello[..4]
                && bytes[8..12] != [255; 4]
            {
                found.insert(peer.ip().to_string(), hex::encode(&bytes[8..12]));
            }
        } else {
            break;
        }
    }
    Ok(found
        .into_iter()
        .map(|(ip, device_id)| Discovery { ip, device_id })
        .collect())
}
