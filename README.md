# Luz

[Español](README.es.md) · English

Windows desktop control for compatible Xiaomi and Yeelight miIO bulbs. Rust handles devices, credentials and persistence; Tauri hosts the local HTML/CSS/JavaScript interface. No Python runtime is required.

## Download and run

Download and run the [Luz Rust 2.0.0 Windows x64 installer](https://github.com/adamrz5/Luz/releases/download/v2.0.0/Luz-Rust-2.0.0-Windows-x64-setup.exe). The [Rust ZIP package](https://github.com/adamrz5/Luz/releases/download/v2.0.0/Luz-Rust-2.0.0-Windows-x64.zip) includes `luz-desktop.exe`, the installer, setup guide and licenses. Microsoft Edge WebView2 is required. Releases numbered 1.x belong to the previous Python application.

If you downloaded the whole repository, `Abrir Luz.cmd` extracts the included package when needed and launches the app.

## Connect your first bulb

The app includes a first-run connection guide, also available through **Help (?)**. Full instructions: [First connection](docs/FIRST-CONNECTION.md).

1. Turn on the bulb and add it to **Xiaomi Home**.
2. Connect the PC and bulb to the same local network. Guest-network isolation can prevent local control.
3. Open **Connect bulb**. Choose **Xiaomi QR**, generate the code, and approve it with Xiaomi Home; choose the appropriate account region. Alternatively, use **Manual** with the bulb's current IP and 32-character miIO token.
4. Check the connection and try the power or brightness control. With an existing bulb, use **+** to add another.

QR setup contacts Xiaomi over the Internet. Device control uses authenticated UDP on the local network. Compatibility depends on the device model, firmware and local-network access; discovery alone does not provide a token.

## Features

- Brightness, white temperature and supported RGB colors, with visual selection and optional HEX/RGB values.
- ASCII bulb artwork, light/dark themes and Spanish/English interface.
- Scenes with live preview; saving or cancelling restores the previous light.
- Rooms, local device names, effects and timers where supported.
- Tray integration, shortcuts, resizable window and F11 fullscreen.

## Project layout

| Path | Purpose |
| --- | --- |
| `crates/luz-core/` | Rust device protocol, models, storage and Xiaomi QR |
| `src-tauri/src/` | Rust desktop integration and IPC |
| `src-tauri/frontend/` | Active local interface embedded in the app |
| `src-tauri/icons/` | Windows application icon |
| `tests/`, `tools/` | Tests and build/development tools |
| `docs/` | Connection and development documentation |
| `licenses/`, `LICENSE` | Required license notices |
| `download/` | Packaged Windows download |

`target/`, `dist/` and test output are generated locally. `config/` contains private development data; release data lives in `%LOCALAPPDATA%/Luz`. Both are excluded from Git. Preserve your profiles when updating. Historical local review files are kept outside the published source in ignored `archivo-local/`.

## Build

Windows x64 requirements: Rust MSVC, Microsoft C++ Build Tools and Windows SDK, PowerShell 7, WebView2, and Node.js for frontend tests. The static frontend needs no npm installation.

```powershell
cargo install tauri-cli --version 2.13.0 --locked
./tools/Build-Rust.ps1 -Installer
```

The build checks Rust formatting, Clippy, Rust tests and frontend behavior, then generates and verifies `dist/windows/` and `dist/Luz-Windows.zip`. See [development documentation](docs/RUST.es.md). CI also builds the Windows distribution.

## Credentials and license

Stored tokens stay in Rust and are protected using Windows DPAPI. Do not publish `config/`, `%LOCALAPPDATA%/Luz`, or tokens. Changing machines or Windows accounts may require reconnecting the bulb.

GPL-3.0-only. The Xiaomi cloud algorithm includes MIT-licensed work attributed in [licenses/xiaomi-tokens-MIT.txt](licenses/xiaomi-tokens-MIT.txt).
