fn main() -> std::io::Result<()> {
    println!("cargo:rustc-check-cfg=cfg(fixed_webview2)");
    println!("cargo:rerun-if-changed=tauri.windows.conf.json");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let config = std::fs::read_to_string("tauri.windows.conf.json")?;
        if config.contains("\"fixedRuntime\"") {
            assert!(config.contains("update-fixed-webview2.json"), "missing fixed updater");
            println!("cargo:rustc-cfg=fixed_webview2");
        }
    }

    #[cfg(feature = "clippy")]
    {
        println!("cargo:warning=Skipping tauri_build during Clippy");
    }

    #[cfg(not(feature = "clippy"))]
    tauri_build::build();
    Ok(())
}
