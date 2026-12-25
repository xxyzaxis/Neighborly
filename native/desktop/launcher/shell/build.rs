fn main() {
	for name in ["NEIGHBORLY_UPDATE_URL", "NEIGHBORLY_UPDATE_KEYS", "NEIGHBORLY_LAUNCHER_VERSION"] {
		println!("cargo:rerun-if-env-changed={name}");
	}
	let is_release = std::env::var("PROFILE").is_ok_and(|profile| profile == "release");
	if is_release && (std::env::var("NEIGHBORLY_UPDATE_URL").is_err() || std::env::var("NEIGHBORLY_UPDATE_KEYS").is_err()) {
		panic!("Set NEIGHBORLY_UPDATE_URL and NEIGHBORLY_UPDATE_KEYS before a release build. See docs/DESKTOP.md.");
	}
	tauri_build::build();
}
