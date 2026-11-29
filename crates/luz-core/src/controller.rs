use crate::*;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::time::{Duration, Instant};
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value", rename_all = "snake_case")]
pub enum Action {
    Status,
    Toggle,
    Power(bool),
    Brightness(u8),
    White(u16),
    Color([u8; 3]),
    Scene(Scene),
    RelativeBrightness(i16),
    RelativeWhite(i16),
    RelativeBrightnessSteps(Vec<i16>),
    RelativeWhiteSteps(Vec<i16>),
    Flow(String),
    Timer(u32),
}
#[derive(Clone, Serialize)]
pub struct Outcome {
    pub mac: String,
    pub status: Option<LightStatus>,
    pub error: Option<String>,
    pub retry: Option<Action>,
}
pub struct Controller {
    pub store: Store,
}
impl Controller {
    pub fn connect(&self, ip: &str, token: &str, name: &str, room: &str) -> Result<Profile> {
        self.connect_with_cancel(ip, token, name, room, None)
    }
    pub fn connect_with_cancel(
        &self,
        ip: &str,
        token: &str,
        name: &str,
        room: &str,
        cancelled: Option<&std::sync::atomic::AtomicBool>,
    ) -> Result<Profile> {
        let mut device = miio::Device::new(ip, token, None, Duration::from_secs(8))?;
        let mut p = device.identify()?;
        device.status(&p)?;
        p.name = name.trim().into();
        p.room = room.trim().into();
        p.validate()?;
        if cancelled.is_some_and(|c| c.load(std::sync::atomic::Ordering::SeqCst)) {
            return Err("Conexión cancelada".into());
        }
        self.store.save_device(&mut p, token)?;
        Ok(p)
    }
    pub fn execute(&self, p: &Profile, action: &Action, budget: Duration) -> Result<LightStatus> {
        let (status, confirmed) = self.execute_detailed(p, action, budget, &mut None)?;
        if !confirmed {
            return Err("La bombilla no confirmó el cambio. Vuelve a intentarlo".into());
        }
        Ok(status)
    }
    fn execute_detailed(
        &self,
        p: &Profile,
        action: &Action,
        budget: Duration,
        planned: &mut Option<Action>,
    ) -> Result<(LightStatus, bool)> {
        if matches!(action,Action::RelativeBrightnessSteps(steps)|Action::RelativeWhiteSteps(steps) if steps.len()>2048)
        {
            return Err("Demasiados pasos relativos".into());
        }
        let deadline = Instant::now() + budget;
        let token = self.store.token(p)?;
        let mut d = miio::Device::new(&p.ip, &token, p.device_id.as_deref(), budget)?;
        if let Err(initial) = d.verify(p) {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining < Duration::from_millis(100) {
                return Err(initial);
            }
            let mut candidates = miio::discover_for(remaining.min(Duration::from_millis(750)))
                .unwrap_or_default()
                .into_iter()
                .filter(|c| p.device_id.as_ref().is_none_or(|id| *id == c.device_id))
                .map(|c| c.ip)
                .collect::<Vec<_>>();
            candidates.extend(neighbor_addresses(
                &p.mac,
                deadline.saturating_duration_since(Instant::now()),
            ));
            let mut match_device = None;
            let mut tried = std::collections::HashSet::from([p.ip.clone()]);
            let mut count = 0;
            for ip in candidates {
                if !tried.insert(ip.clone()) {
                    continue;
                }
                let remaining = deadline.saturating_duration_since(Instant::now());
                if count >= 4 || remaining < Duration::from_millis(100) {
                    if match_device.is_some() {
                        return Err(
                            "Hay varias IP posibles. Comprueba la dirección manualmente".into()
                        );
                    }
                    break;
                }
                count += 1;
                let mut candidate =
                    miio::Device::new(&ip, &token, p.device_id.as_deref(), remaining)?;
                if candidate.verify(p).is_ok() {
                    if match_device.is_some() {
                        return Err(
                            "Hay varias IP posibles. Comprueba la dirección manualmente".into()
                        );
                    }
                    match_device = Some((ip, candidate));
                }
            }
            if let Some((ip, candidate)) = match_device {
                let _ = self
                    .store
                    .update_address(p, &ip, Some(candidate.identifier()));
                d = candidate;
            } else {
                return Err(initial);
            }
        }
        self.apply(&mut d, p, action, planned)
    }
    fn apply(
        &self,
        d: &mut miio::Device,
        p: &Profile,
        action: &Action,
        planned: &mut Option<Action>,
    ) -> Result<(LightStatus, bool)> {
        *planned = Some(action.clone());
        let f = capabilities(&p.model)?;
        let initial = d.status(p)?;
        let resolved = match action {
            Action::RelativeBrightness(delta) => {
                Action::Brightness(
                    relative_value(initial.brightness as i32, 1, 100, &[*delta]) as u8
                )
            }
            Action::RelativeBrightnessSteps(steps) => {
                Action::Brightness(relative_value(initial.brightness as i32, 1, 100, steps) as u8)
            }
            Action::RelativeWhite(delta) => Action::White(relative_value(
                initial.color_temp.unwrap_or(4000) as i32,
                f.minimum as i32,
                f.maximum as i32,
                &[*delta],
            ) as u16),
            Action::RelativeWhiteSteps(steps) => Action::White(relative_value(
                initial.color_temp.unwrap_or(4000) as i32,
                f.minimum as i32,
                f.maximum as i32,
                steps,
            ) as u16),
            _ => action.clone(),
        };
        *planned = Some(resolved.clone());
        let action = &resolved;
        let mut expected_power = None;
        let mut expected_brightness = None;
        let mut expected_white = None;
        let mut expected_rgb = None;
        let mut expected_flow = None;
        let mut expected_timer = None;
        let mut send =
            |method: &str, params: serde_json::Value| d.request(method, params).map(|_| ());
        let power = |on| json!([if on { "on" } else { "off" }]);
        match action {
            Action::Status => return Ok((initial, true)),
            Action::Toggle => {
                *planned = Some(Action::Power(!initial.is_on));
                expected_power = Some(!initial.is_on);
                send("set_power", power(!initial.is_on))?;
            }
            Action::Power(on) => {
                expected_power = Some(*on);
                send("set_power", power(*on))?;
            }
            Action::Brightness(v) => {
                if !(1..=100).contains(v) {
                    return Err("Brillo inválido".into());
                }
                if !initial.is_on {
                    send("set_power", power(true))?;
                }
                send("set_bright", json!([v]))?;
                expected_power = Some(true);
                expected_brightness = Some(*v);
            }
            Action::RelativeBrightness(_)
            | Action::RelativeWhite(_)
            | Action::RelativeBrightnessSteps(_)
            | Action::RelativeWhiteSteps(_) => unreachable!("relative actions resolved above"),
            Action::White(v) => {
                if f.minimum == f.maximum {
                    return Err("Este modelo tiene blanco fijo".into());
                }
                let value = (*v).clamp(f.minimum, f.maximum);
                if !initial.is_on {
                    send("set_power", power(true))?;
                }
                send("set_ct_abx", json!([value, "smooth", 500]))?;
                expected_power = Some(true);
                expected_white = Some(value);
            }
            Action::Color(rgb) => {
                if !f.rgb {
                    return Err("Este modelo no admite RGB".into());
                }
                if !initial.is_on {
                    send("set_power", power(true))?;
                }
                let value = ((rgb[0] as u32) << 16) | ((rgb[1] as u32) << 8) | rgb[2] as u32;
                send("set_rgb", json!([value]))?;
                expected_rgb = Some(*rgb);
                expected_power = Some(true);
            }
            Action::Scene(scene) => {
                scene.validate()?;
                if scene.mode == "color" && !f.rgb {
                    return Err("Este modelo no admite RGB".into());
                }
                send("set_power", power(true))?;
                match scene.level {
                    Level::Color(rgb) => {
                        let value =
                            ((rgb[0] as u32) << 16) | ((rgb[1] as u32) << 8) | rgb[2] as u32;
                        send("set_rgb", json!([value]))?;
                        expected_rgb = Some(rgb);
                    }
                    Level::White(v) if f.minimum < f.maximum => {
                        let v = v.clamp(f.minimum, f.maximum);
                        send("set_ct_abx", json!([v, "smooth", 500]))?;
                        expected_white = Some(v);
                    }
                    _ => {}
                }
                send("set_bright", json!([scene.brightness]))?;
                expected_brightness = Some(scene.brightness);
                expected_power = Some(true);
            }
            Action::Flow(name) => {
                if !f.effects {
                    return Err("Efecto no validado para este modelo".into());
                }
                if name.is_empty() {
                    send("stop_cf", json!([]))?;
                    expected_flow = Some(false);
                } else {
                    let expression = match name.as_str() {
                        "Ciclo de color" => {
                            "2400,1,16733559,40,2400,1,6669567,40,2400,1,11832831,40"
                        }
                        "Océano" => "2800,1,1662463,42,3200,1,2610378,47,2800,1,4799451,36",
                        "Atardecer" => "4000,1,16732684,38,4000,1,16755280,52,4000,1,13838677,33",
                        "Respiración" => "3300,1,7824895,55,3300,1,7824895,12",
                        _ => return Err("Efecto desconocido".into()),
                    };
                    send("set_power", power(true))?;
                    send("start_cf", json!([0, 0, expression]))?;
                    expected_flow = Some(true);
                }
            }
            Action::Timer(minutes) => {
                if !f.effects || *minutes > 1440 {
                    return Err("Temporizador no válido".into());
                }
                if *minutes == 0 {
                    send("cron_del", json!([0]))?;
                } else {
                    send("cron_add", json!([0, minutes]))?;
                }
                expected_timer = Some(*minutes);
            }
        }
        let matches = |observed: &LightStatus| {
            !(expected_power.is_some_and(|v| v != observed.is_on)
                || expected_brightness.is_some_and(|v| v != observed.brightness)
                || expected_white.is_some_and(|v| Some(v) != observed.color_temp)
                || expected_rgb.is_some_and(|v| Some(v) != observed.rgb)
                || expected_flow
                    .is_some_and(|v| !observed.flow_valid || v != observed.color_flowing)
                || expected_timer.is_some_and(|v| {
                    if !observed.timer_valid {
                        true
                    } else if v == 0 {
                        observed.delay_off != 0
                    } else {
                        observed.delay_off < v.saturating_sub(1).max(1) || observed.delay_off > v
                    }
                }))
        };
        // White commands use a 500ms transition; poll readback without repeating mutations.
        let settling_deadline = Instant::now() + Duration::from_millis(650);
        let mut observed = d.status(p)?;
        while expected_white.is_some() && !matches(&observed) {
            let remaining = settling_deadline
                .saturating_duration_since(Instant::now())
                .min(d.remaining_budget());
            if remaining.is_zero() {
                break;
            }
            std::thread::sleep(remaining.min(Duration::from_millis(100)));
            if Instant::now() >= settling_deadline || d.remaining_budget().is_zero() {
                break;
            }
            observed = d.status(p)?;
        }
        let confirmed = matches(&observed);
        Ok((observed, confirmed))
    }
    pub fn group(&self, profiles: &[Profile], action: &Action) -> Vec<Outcome> {
        let deadline = Instant::now() + Duration::from_secs(12);
        profiles
            .iter()
            .map(|p| {
                let remaining = deadline
                    .saturating_duration_since(Instant::now())
                    .min(Duration::from_secs(if profiles.len() == 1 { 8 } else { 3 }));
                let mut planned = None;
                let result = if remaining.is_zero() {
                    Err("Se agotó el tiempo de la habitación".into())
                } else {
                    self.execute_detailed(p, action, remaining, &mut planned)
                };
                match result {
                    Ok((status, confirmed)) => Outcome {
                        mac: p.mac.clone(),
                        status: Some(status),
                        retry: if confirmed {
                            None
                        } else {
                            planned.or_else(|| Some(action.clone()))
                        },
                        error: if confirmed {
                            None
                        } else {
                            Some("La bombilla no confirmó el cambio. Vuelve a intentarlo".into())
                        },
                    },
                    Err(error) => Outcome {
                        mac: p.mac.clone(),
                        status: None,
                        error: Some(error),
                        retry: planned.or_else(|| Some(action.clone())),
                    },
                }
            })
            .collect()
    }
}
#[cfg(windows)]
fn neighbor_addresses(mac: &str, budget: Duration) -> Vec<String> {
    if budget.is_zero() {
        return vec![];
    }
    use std::{
        io::Read,
        os::windows::process::CommandExt,
        process::{Command, Stdio},
    };
    let Ok(mac) = normalized_mac(mac) else {
        return vec![];
    };
    let mac = mac
        .as_bytes()
        .chunks(2)
        .map(|c| std::str::from_utf8(c).unwrap())
        .collect::<Vec<_>>()
        .join("-");
    let executable =
        std::path::PathBuf::from(std::env::var_os("SystemRoot").unwrap_or("C:\\Windows".into()))
            .join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let script=format!("Get-NetNeighbor -AddressFamily IPv4 | Where-Object LinkLayerAddress -eq '{mac}' | Select-Object -ExpandProperty IPAddress -Unique");
    let Ok(mut child) = Command::new(executable)
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .creation_flags(0x08000000)
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    else {
        return vec![];
    };
    let deadline = Instant::now() + budget.min(Duration::from_secs(2));
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(20)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return vec![];
            }
        }
    }
    let mut output = String::new();
    if let Some(stdout) = child.stdout.take() {
        let _ = stdout.take(65536).read_to_string(&mut output);
    }
    output
        .lines()
        .filter_map(|line| line.trim().parse::<std::net::Ipv4Addr>().ok())
        .filter(|ip| ip.is_private() || ip.is_link_local())
        .take(2)
        .map(|ip| ip.to_string())
        .collect()
}
#[cfg(not(windows))]
fn neighbor_addresses(_: &str, _: Duration) -> Vec<String> {
    vec![]
}

fn relative_value(mut value: i32, minimum: i32, maximum: i32, steps: &[i16]) -> i32 {
    for step in steps {
        value = (value + *step as i32).clamp(minimum, maximum);
    }
    value
}
#[cfg(test)]
mod relative_tests {
    use super::*;
    #[test]
    fn extreme_steps_clamp_without_overflow() {
        assert_eq!(relative_value(100, 1, 100, &[i16::MAX]), 100);
        assert_eq!(relative_value(1, 1, 100, &[i16::MIN]), 1);
        assert_eq!(relative_value(95, 1, 100, &[10, -10]), 90);
    }
}
