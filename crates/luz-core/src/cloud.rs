//! QR authentication and encrypted Xiaomi API, adapted from the bundled MIT extractor.
use crate::*;
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use reqwest::{
    blocking::Client,
    cookie::{CookieStore, Jar},
    Method,
};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    io::Read,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
pub const REGIONS: [&str; 8] = ["de", "cn", "us", "ru", "tw", "sg", "in", "i2"];
pub fn check_url(raw: &str) -> Result<url::Url> {
    let url = url::Url::parse(raw).map_err(|_| "URL Xiaomi inválida")?;
    let host = url.host_str().unwrap_or("");
    if url.scheme() != "https"
        || url.port().is_some_and(|p| p != 443)
        || !url.username().is_empty()
        || url.password().is_some()
        || !["xiaomi.com", "mi.com"]
            .iter()
            .any(|d| host == *d || host.ends_with(&format!(".{d}")))
    {
        return Err("No se pudo completar la conexión segura con Xiaomi".into());
    }
    Ok(url)
}
pub fn rc4(key: &[u8], data: &[u8]) -> Result<Vec<u8>> {
    if key.is_empty() {
        return Err("Invalid RC4 key".into());
    }
    let mut s = [0u8; 256];
    for (i, v) in s.iter_mut().enumerate() {
        *v = i as u8;
    }
    let mut j = 0usize;
    for i in 0..256 {
        j = (j + s[i] as usize + key[i % key.len()] as usize) % 256;
        s.swap(i, j);
    }
    let (mut i, mut j) = (0usize, 0usize);
    let mut output = Vec::with_capacity(data.len());
    for index in 0..1024 + data.len() {
        i = (i + 1) % 256;
        j = (j + s[i] as usize) % 256;
        s.swap(i, j);
        let byte = s[(s[i] as usize + s[j] as usize) % 256];
        if index >= 1024 {
            output.push(data[index - 1024] ^ byte);
        }
    }
    Ok(output)
}
fn json_response(bytes: &[u8]) -> Result<Value> {
    let text = std::str::from_utf8(bytes).map_err(|_| "Respuesta Xiaomi inválida")?;
    serde_json::from_str(text.strip_prefix("&&&START&&&").unwrap_or(text))
        .map_err(|_| "Respuesta Xiaomi inválida".into())
}
#[derive(Clone, serde::Serialize)]
pub struct CloudDevice {
    pub name: String,
    pub ip: String,
    pub model: String,
    pub mac: String,
    #[serde(skip)]
    pub token: zeroize::Zeroizing<String>,
}
#[derive(Clone, serde::Serialize)]
#[serde(tag = "kind", content = "data", rename_all = "snake_case")]
pub enum Event {
    Qr(String),
    Scanning,
    Devices(Vec<CloudDevice>),
    Error(String),
}
pub struct Session {
    client: Client,
    jar: Arc<Jar>,
    cancelled: Arc<AtomicBool>,
}
impl Session {
    pub fn new(cancelled: Arc<AtomicBool>) -> Result<Self> {
        let jar = Arc::new(Jar::default());
        let client = Client::builder()
            .cookie_provider(jar.clone())
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(3))
            .timeout(Duration::from_secs(3))
            .user_agent("Luz APP/com.xiaomi.mihome APPV/10.5.201")
            .build()
            .map_err(|_| "No se pudo iniciar la sesión Xiaomi")?;
        Ok(Self {
            client,
            jar,
            cancelled,
        })
    }
    fn check(&self) -> Result<()> {
        if self.cancelled.load(Ordering::SeqCst) {
            Err("Cancelado".into())
        } else {
            Ok(())
        }
    }
    fn request(
        &self,
        method: Method,
        raw: &str,
        fields: &[(String, String)],
        cookie: Option<&str>,
    ) -> Result<Vec<u8>> {
        let mut url = check_url(raw)?;
        for redirect in 0..4 {
            self.check()?;
            let mut request = self
                .client
                .request(method.clone(), url.clone())
                .header("Accept-Encoding", "identity");
            if redirect == 0 {
                request = request.query(fields);
            }
            if let Some(cookie) = cookie {
                request = request
                    .header("Cookie", cookie)
                    .header("MIOT-ENCRYPT-ALGORITHM", "ENCRYPT-RC4")
                    .header("x-xiaomi-protocal-flag-cli", "PROTOCAL-HTTP2");
            }
            let response = request.send().map_err(|error| {
                if error.is_timeout() {
                    "Xiaomi timeout"
                } else {
                    "No se pudo conectar con Xiaomi"
                }
            })?;
            if response.status().is_redirection() {
                let location = response
                    .headers()
                    .get("location")
                    .and_then(|s| s.to_str().ok())
                    .ok_or("Redirección inválida")?;
                url = redirect_target(method.as_str(), &url, location, redirect)?;
                continue;
            }
            if !response.status().is_success() {
                return Err("Xiaomi rechazó la solicitud".into());
            }
            return read_response(response, &self.cancelled);
        }
        Err("Demasiadas redirecciones Xiaomi".into())
    }
    fn api(
        &self,
        region: &str,
        path: &str,
        data: Value,
        user: &str,
        security: &str,
        service: &str,
    ) -> Result<Value> {
        self.check()?;
        let root = if region == "cn" {
            String::new()
        } else {
            format!("{region}.")
        };
        let url = format!("https://{root}api.io.mi.com/app{path}");
        let millis = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|_| "Reloj inválido")?
            .as_millis();
        let mut nonce = rand::random::<[u8; 8]>().to_vec();
        nonce.extend(((millis / 60000) as u32).to_be_bytes());
        let nonce = B64.encode(nonce);
        let fields = encrypted_fields(path, &data.to_string(), security, &nonce)?;
        let key = B64
            .decode(signed_nonce(security, &nonce)?)
            .map_err(|_| "Invalid Xiaomi session")?;
        let cookie=format!("userId={user}; yetAnotherServiceToken={service}; serviceToken={service}; locale=en_GB; timezone=GMT+02:00; is_daylight=1; dst_offset=3600000; channel=MI_APP_STORE");
        let reply = self.request(Method::POST, &url, &fields, Some(&cookie))?;
        let encrypted = B64.decode(reply).map_err(|_| "Respuesta Xiaomi inválida")?;
        json_response(&rc4(&key, &encrypted)?)
    }
    pub fn scan(&self, region: &str, emit: impl Fn(Event)) -> Result<Vec<CloudDevice>> {
        if !REGIONS.contains(&region) {
            return Err("Región Xiaomi inválida".into());
        }
        let fields = [
            ("_qrsize", "480"),
            ("qs", "%3Fsid%3Dxiaomiio%26_json%3Dtrue"),
            ("callback", "https://sts.api.io.mi.com/sts"),
            ("_hasLogo", "false"),
            ("sid", "xiaomiio"),
            ("serviceParam", ""),
            ("_locale", "en_GB"),
        ]
        .map(|(k, v)| (k.into(), v.into()));
        let response = json_response(&self.request(
            Method::GET,
            "https://account.xiaomi.com/longPolling/loginUrl",
            &fields,
            None,
        )?)?;
        let qr = response["qr"].as_str().ok_or("No se pudo generar el QR")?;
        let image = self.request(Method::GET, qr, &[], None)?;
        let mime = validate_qr(&image)?;
        emit(Event::Qr(format!(
            "data:{mime};base64,{}",
            B64.encode(image)
        )));
        let lp = response["lp"].as_str().ok_or("No se pudo generar el QR")?;
        let mut timeout = response["timeout"].as_f64().ok_or("QR inválido")?;
        if timeout > 3600.0 {
            timeout /= 1000.0;
        }
        if !timeout.is_finite() || timeout <= 0.0 {
            return Err("QR inválido".into());
        }
        let deadline = Instant::now() + Duration::from_secs_f64(timeout.min(300.0));
        let login = loop {
            self.check()?;
            if Instant::now() >= deadline {
                return Err("El QR ha caducado. Genera otro QR".into());
            }
            match self.request(Method::GET, lp, &[], None) {
                Ok(bytes) => break json_response(&bytes)?,
                Err(error) if error == "Xiaomi timeout" => continue,
                Err(error) => return Err(error),
            }
        };
        let user = zeroize::Zeroizing::new(
            login["userId"]
                .as_str()
                .map(String::from)
                .unwrap_or_else(|| login["userId"].to_string()),
        );
        let security = zeroize::Zeroizing::new(
            login["ssecurity"]
                .as_str()
                .ok_or("QR no autorizado")?
                .to_owned(),
        );
        let location = login["location"].as_str().ok_or("QR no autorizado")?;
        self.request(Method::GET, location, &[], None)?;
        let cookie_url = check_url(location)?;
        let cookies = self
            .jar
            .cookies(&cookie_url)
            .ok_or("Xiaomi no autorizó la sesión")?;
        let cookie_text = cookies.to_str().map_err(|_| "Sesión inválida")?;
        let service = zeroize::Zeroizing::new(
            cookie_text
                .split(';')
                .find_map(|c| c.trim().strip_prefix("serviceToken="))
                .ok_or("Xiaomi no autorizó la sesión")?
                .to_owned(),
        );
        emit(Event::Scanning);
        let homes = self.api(
            region,
            "/v2/homeroom/gethome",
            json!({"fg":true,"fetch_share":true,"fetch_share_dev":true,"limit":300,"app_ver":7}),
            &user,
            &security,
            &service,
        )?;
        let shared = self.api(
            region,
            "/v2/user/get_device_cnt",
            json!({"fetch_own":true,"fetch_share":true}),
            &user,
            &security,
            &service,
        )?;
        let mut targets = Vec::new();
        if let Some(homes) = homes["result"]["homelist"].as_array() {
            for home in homes {
                targets.push((
                    home["id"].clone(),
                    serde_json::from_str::<Value>(&user).unwrap_or(json!(*user)),
                ));
            }
        }
        if let Some(homes) = shared["result"]["share"]["share_family"].as_array() {
            for home in homes {
                targets.push((home["home_id"].clone(), home["home_owner"].clone()));
            }
        }
        let mut devices = Vec::new();
        for (home, owner) in targets.into_iter().take(64) {
            self.check()?;
            let reply=self.api(region,"/v2/home/home_device_list",json!({"home_owner":owner,"home_id":home,"limit":200,"get_split_device":true,"support_smart_home":true}),&user,&security,&service)?;
            if let Some(entries) = reply["result"]["device_info"].as_array() {
                for entry in entries.iter().take(512) {
                    let Some(model) = entry["model"].as_str() else {
                        continue;
                    };
                    let Some(ip) = entry["localip"].as_str() else {
                        continue;
                    };
                    let Some(mac) = entry["mac"].as_str() else {
                        continue;
                    };
                    let Some(token) = entry["token"].as_str() else {
                        continue;
                    };
                    let Ok(p) = Profile::new(ip, mac, model) else {
                        continue;
                    };
                    let address = ip
                        .parse::<std::net::Ipv4Addr>()
                        .map_err(|_| "IP inválida")?;
                    if !address.is_private()
                        || !valid_token(token)
                        || devices.iter().any(|d: &CloudDevice| d.mac == p.mac)
                    {
                        continue;
                    }
                    devices.push(CloudDevice {
                        name: entry["name"]
                            .as_str()
                            .unwrap_or(model)
                            .chars()
                            .take(128)
                            .collect(),
                        ip: ip.into(),
                        model: model.into(),
                        mac: p.mac,
                        token: zeroize::Zeroizing::new(token.into()),
                    });
                    if devices.len() == 256 {
                        break;
                    }
                }
            }
            if devices.len() == 256 {
                break;
            }
        }
        self.check()?;
        Ok(devices)
    }
}
pub fn redirect_target(
    method: &str,
    base: &url::Url,
    location: &str,
    hop: usize,
) -> Result<url::Url> {
    if method != "GET" || hop >= 3 {
        return Err("Redirección Xiaomi no permitida".into());
    }
    check_url(
        base.join(location)
            .map_err(|_| "Redirección inválida")?
            .as_str(),
    )
}
pub fn read_response(reader: impl Read, cancelled: &AtomicBool) -> Result<Vec<u8>> {
    let mut limited = reader.take(2 * 1024 * 1024 + 1);
    let mut bytes = Vec::new();
    let mut buffer = [0u8; 65536];
    loop {
        if cancelled.load(Ordering::SeqCst) {
            return Err("Cancelado".into());
        }
        let count = limited
            .read(&mut buffer)
            .map_err(|_| "No se pudo leer la respuesta Xiaomi")?;
        if cancelled.load(Ordering::SeqCst) {
            return Err("Cancelado".into());
        }
        if count == 0 {
            break;
        }
        bytes.extend_from_slice(&buffer[..count]);
        if bytes.len() > 2 * 1024 * 1024 {
            return Err("Respuesta Xiaomi demasiado grande".into());
        }
    }
    Ok(bytes)
}

pub fn signed_nonce(security: &str, nonce: &str) -> Result<String> {
    if security.is_empty() || nonce.is_empty() {
        return Err("Sesión Xiaomi inválida".into());
    }
    let mut hash = Sha256::new();
    hash.update(B64.decode(security).map_err(|_| "Invalid Xiaomi session")?);
    hash.update(B64.decode(nonce).map_err(|_| "Invalid Xiaomi nonce")?);
    Ok(B64.encode(hash.finalize()))
}
pub fn validate_qr(bytes: &[u8]) -> Result<&'static str> {
    if bytes.len() > 2 * 1024 * 1024 {
        return Err("QR demasiado grande".into());
    }
    let format = image::guess_format(bytes).map_err(|_| "Imagen QR inválida")?;
    let mime = match format {
        image::ImageFormat::Png => "image/png",
        image::ImageFormat::Jpeg => "image/jpeg",
        _ => return Err("Formato QR inválido".into()),
    };
    let mut reader = image::ImageReader::with_format(std::io::Cursor::new(bytes), format);
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(1024);
    limits.max_image_height = Some(1024);
    limits.max_alloc = Some(8 * 1024 * 1024);
    reader.limits(limits);
    let image = reader.decode().map_err(|_| "Imagen QR inválida")?;
    if image.width() == 0 || image.height() == 0 {
        return Err("Imagen QR inválida".into());
    }
    Ok(mime)
}
pub fn encrypted_fields(
    path: &str,
    data: &str,
    security: &str,
    nonce: &str,
) -> Result<Vec<(String, String)>> {
    let signed = signed_nonce(security, nonce)?;
    let key = B64.decode(&signed).map_err(|_| "Invalid Xiaomi session")?;
    let signature = |fields: &[(String, String)]| {
        let mut parts = vec!["POST".to_owned(), path.to_owned()];
        parts.extend(fields.iter().map(|(k, v)| format!("{k}={v}")));
        parts.push(signed.clone());
        B64.encode(sha1::Sha1::digest(parts.join("&").as_bytes()))
    };
    let mut fields = vec![("data".into(), data.to_owned())];
    fields.push(("rc4_hash__".into(), signature(&fields)));
    for (_, value) in &mut fields {
        *value = B64.encode(rc4(&key, value.as_bytes())?);
    }
    fields.push(("signature".into(), signature(&fields)));
    fields.push(("ssecurity".into(), security.into()));
    fields.push(("_nonce".into(), nonce.into()));
    Ok(fields)
}
