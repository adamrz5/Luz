# Luz

Windows desktop control for Xiaomi and Yeelight miIO bulbs, built with Rust, Tauri and a local HTML/CSS/canvas interface. Light and dark themes, Spanish and English, scenes, rooms, RGB/HEX, shortcuts and tray integration.

Install PowerShell 7, Rust 1.100.1 MSVC, Microsoft C++ Build Tools with the Windows SDK, WebView2 and Node 24 for tests. The static frontend requires no npm installation.

```powershell
./tools/Run-Rust.ps1
./tools/Test-Rust.ps1
cargo install tauri-cli --version 2.13.0 --locked
./tools/Build-Rust.ps1 -Installer
```

The final delivery is **dist/windows/**: `luz-desktop.exe`, the NSIS installer, GPL and MIT notices, and `SHA256SUMS.txt`. Build-Rust checks Rust formatting, warnings, Rust tests and all frontend tests, then copies and verifies the delivery. CI uploads the same directory.

On first launch, the connection guide can be postponed. Connect manually using the bulb IP and miIO token, or explicitly generate a Xiaomi QR and approve it in Xiaomi Home. Generating a QR uses the Internet; local control uses authenticated UDP on your network. Stored tokens remain in Rust and are protected by Windows DPAPI. Light state remains confirmed while a command is pending.

Development state lives in `config/`; release state lives in `%LOCALAPPDATA%/Luz`. `LUZ_STATE_DIR` overrides this with an absolute path. Preserve these files when updating: existing profiles, scenes and legacy INI/DPAPI data remain readable. Reopening Luz activates the instance using the same state directory; `--oculto` remains silent.

For isolated QA use a new temporary state directory and `LUZ_DISABLE_DESKTOP=1`. See [the Spanish guide](docs/RUST.es.md) for safe loopback fixtures, capabilities and validation limits, and [the review record](docs/revision-v2/ejecucion.md) for evidence. Hardware, real Xiaomi login, clean installation and Windows 10 1809 remain separate from synthetic tests.

GPL-3.0-only; the cloud algorithm adapts the MIT-licensed Xiaomi tokens extractor. Its notice is preserved in [licenses/xiaomi-tokens-MIT.txt](licenses/xiaomi-tokens-MIT.txt).
