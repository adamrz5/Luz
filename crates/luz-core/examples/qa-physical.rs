//! Explicit local hardware QA: credentials stay DPAPI encrypted on disk.
use luz_core::{
    controller::{Action, Controller},
    LightStatus, Result, Store,
};
use sha2::{Digest, Sha256};
use std::{path::PathBuf, time::Duration};

fn run() -> Result<()> {
    let mut args = std::env::args().skip(1);
    if args.next().as_deref() != Some("--authorized-hardware") {
        return Err("Explicit hardware authorization flag required".into());
    }
    let source = Store::new(PathBuf::from(
        args.next().ok_or("Missing source directory")?,
    ));
    let destination = PathBuf::from(args.next().ok_or("Missing NEW TEMP directory")?);
    if !destination.is_absolute() || destination.exists() {
        return Err("Destination must be a NEW absolute TEMP directory".into());
    }
    let parent = destination
        .parent()
        .ok_or("Missing parent")?
        .canonicalize()
        .map_err(|_| "Invalid parent")?;
    let temp = std::env::temp_dir()
        .canonicalize()
        .map_err(|_| "Invalid TEMP")?;
    if !parent.starts_with(temp) {
        return Err("Destination outside TEMP".into());
    }
    let profiles = source.profiles()?;
    let profile = profiles
        .devices
        .iter()
        .find(|p| p.mac == profiles.active)
        .or_else(|| profiles.devices.first())
        .ok_or("No saved bulb")?;
    let token = source.token(profile)?;
    let expected_digest = args.next().ok_or("Missing image credential fingerprint")?;
    if format!("{:x}", Sha256::digest(token.as_bytes())) != expected_digest {
        return Err(
            "Saved credential differs from supplied image; no hardware request sent".into(),
        );
    }
    std::fs::create_dir(&destination).map_err(|_| "Cannot create TEMP state")?;
    let isolated = Store::new(destination);
    isolated.write_profiles(&profiles)?;
    let controller = Controller { store: isolated };
    if let Some(mode) = args.next() {
        if mode != "--restore" {
            return Err("Unknown QA mode".into());
        }
        let path = PathBuf::from(args.next().ok_or("Missing initial state file")?)
            .canonicalize()
            .map_err(|_| "Invalid initial state file")?;
        let temp = std::env::temp_dir()
            .canonicalize()
            .map_err(|_| "Invalid TEMP")?;
        if !path.starts_with(temp)
            || std::fs::metadata(&path)
                .map_err(|_| "Cannot inspect initial state")?
                .len()
                > 8192
        {
            return Err("Initial state must be a small TEMP file".into());
        }
        let original: LightStatus =
            serde_json::from_slice(&std::fs::read(path).map_err(|_| "Cannot read initial state")?)
                .map_err(|_| "Invalid initial state")?;
        if original.color_flowing || original.delay_off != 0 {
            return Err("Cannot restore a running effect or timer with this helper".into());
        }
        let color = if let Some(temperature) = original.color_temp {
            Action::White(temperature)
        } else if let Some(rgb) = original.rgb {
            Action::Color(rgb)
        } else {
            return Err("Initial color mode cannot be restored".into());
        };
        let mut failures = Vec::new();
        for action in [
            color,
            Action::Brightness(original.brightness),
            Action::Power(original.is_on),
        ] {
            if let Err(error) = controller.execute(profile, &action, Duration::from_secs(8)) {
                failures.push(error);
            }
        }
        std::thread::sleep(Duration::from_millis(700));
        let actual = controller.execute(profile, &Action::Status, Duration::from_secs(8))?;
        let restored = actual.is_on == original.is_on
            && actual.brightness == original.brightness
            && actual.color_temp == original.color_temp
            && actual.rgb == original.rgb;
        println!(
            "{}",
            serde_json::json!({"restored":restored,"status":actual,"errors":failures})
        );
        return if restored {
            Ok(())
        } else {
            Err("Initial hardware state was not restored".into())
        };
    }
    let status = controller.execute(profile, &Action::Status, Duration::from_secs(12))?;
    println!(
        "{}",
        serde_json::json!({"authenticated":true,"model":profile.model,"status":status,"isolated_state_ready":true})
    );
    Ok(())
}
fn main() {
    if let Err(error) = run() {
        eprintln!("Hardware QA: {error}");
        std::process::exit(1);
    }
}
