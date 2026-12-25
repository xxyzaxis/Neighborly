use std::{
	fs::{self, OpenOptions},
	io::Write,
	path::PathBuf,
	time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use updater_core::{Config, Version, parse_key, write_atomic};

use crate::{system, view::View};

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase", default)]
struct Saved {
	language: Option<String>,
}

pub struct Setup {
	pub root: PathBuf,
	manifest_url: String,
	keys: String,
}

fn debug_value(name: &str) -> Option<String> {
	if cfg!(debug_assertions) { std::env::var(name).ok() } else { None }
}

pub fn version() -> Version {
	Version::parse(option_env!("NEIGHBORLY_LAUNCHER_VERSION").unwrap_or(env!("CARGO_PKG_VERSION"))).expect("the launcher version is semantic")
}

pub fn preview() -> Option<View> {
	debug_value("NEIGHBORLY_PREVIEW").map(|text| serde_json::from_str(&text).expect("the preview is readable"))
}

impl Setup {
	pub fn read() -> Self {
		Self {
			root: debug_value("NEIGHBORLY_ROOT").map_or_else(system::default_root, PathBuf::from),
			manifest_url: debug_value("NEIGHBORLY_UPDATE_URL").or(option_env!("NEIGHBORLY_UPDATE_URL").map(str::to_owned)).unwrap_or_else(|| "http://localhost:8787/channels/stable.signed".into()),
			keys: debug_value("NEIGHBORLY_UPDATE_KEYS").or(option_env!("NEIGHBORLY_UPDATE_KEYS").map(str::to_owned)).unwrap_or_default(),
		}
	}

	pub fn config(&self) -> updater_core::Result<Config> {
		Ok(Config {
			root: self.root.clone(),
			manifest_url: self.manifest_url.parse().map_err(|_| updater_core::Error::Format("the update address".into()))?,
			keys: self.keys.split(',').filter(|key| !key.trim().is_empty()).map(parse_key).collect::<updater_core::Result<_>>()?,
			channel: "stable".into(),
			launcher_version: version(),
		})
	}

	pub fn is_adopting(&self) -> bool {
		!cfg!(debug_assertions) || debug_value("NEIGHBORLY_ADOPT").is_some()
	}

	pub fn app_arguments(&self) -> Vec<std::ffi::OsString> {
		debug_value("NEIGHBORLY_APP_ARGUMENTS").iter().flat_map(|text| text.split_whitespace()).map(Into::into).collect()
	}

	pub fn free_space(&self) -> Option<fn(&std::path::Path) -> std::io::Result<u64>> {
		debug_value("NEIGHBORLY_NO_SPACE").map(|_| (|_: &std::path::Path| Ok(1 << 20)) as fn(&std::path::Path) -> std::io::Result<u64>)
	}

	pub fn language(&self) -> String {
		let saved = fs::read(self.root.join("settings.json")).ok().and_then(|bytes| serde_json::from_slice::<Saved>(&bytes).ok()).unwrap_or_default();
		saved.language.filter(|language| matches!(language.as_str(), "sk" | "en")).unwrap_or_else(|| {
			let locale = sys_locale::get_locale().unwrap_or_default().to_lowercase();
			if locale.starts_with("sk") || locale.starts_with("cs") { "sk".into() } else { "en".into() }
		})
	}

	pub fn save_language(&self, language: &str) {
		let saved = Saved { language: Some(language.to_owned()) };
		let _ = write_atomic(&self.root.join("settings.json"), &serde_json::to_vec_pretty(&saved).expect("settings serialize"));
	}

	pub fn log(&self, text: &str) {
		let path = self.root.join("launcher.log");
		if fs::metadata(&path).is_ok_and(|info| info.len() > 256 * 1024) {
			let _ = fs::rename(&path, self.root.join("launcher.old.log"));
		}
		let time = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |elapsed| elapsed.as_secs());
		if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
			let _ = writeln!(file, "{time} {text}");
		}
	}
}
