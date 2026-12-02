fn main() {
    println!("cargo:rerun-if-changed=icons/luz.ico");
    tauri_build::build()
}
