use std::{
	path::PathBuf,
	sync::{Mutex, OnceLock, mpsc::Sender},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::{
	settings::{Setup, version},
	system,
};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum Stage {
	#[default]
	Checking,
	Downloading,
	Verifying,
	Installing,
	Launching,
	Current,
	UpdateReady,
	Offline,
	Restored,
	Failed,
	Removing,
	Removed,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase", default)]
pub struct View {
	pub stage: Stage,
	pub installed: Option<String>,
	pub target: Option<String>,
	pub done: u64,
	pub total: u64,
	pub speed: f64,
	pub remaining: Option<u64>,
	pub code: Option<String>,
	pub needed: u64,
	pub available: u64,
	pub launcher: String,
	pub language: String,
	pub autostart: bool,
	pub platform: String,
	pub theme: Option<String>,
	pub is_settings_open: bool,
}

pub enum Command {
	Retry,
	Check,
	Repair,
	Restart,
	Uninstall { is_profile_included: bool },
	Exited(Option<i32>),
}

pub struct Shared {
	pub setup: Setup,
	pub app: OnceLock<AppHandle>,
	pub commands: Mutex<Sender<Command>>,
	pub running: Mutex<Option<PathBuf>>,
	pub links: Mutex<Vec<String>>,
	view: Mutex<View>,
}

impl Shared {
	pub fn new(setup: Setup, commands: Sender<Command>) -> Self {
		let view = View {
			launcher: version().to_string(),
			language: setup.language(),
			autostart: system::has_autostart(),
			platform: std::env::consts::OS.into(),
			..View::default()
		};
		Self { setup, app: OnceLock::new(), commands: Mutex::new(commands), running: Mutex::new(None), links: Mutex::new(Vec::new()), view: Mutex::new(view) }
	}

	pub fn view(&self) -> View {
		self.view.lock().unwrap().clone()
	}

	pub fn update(&self, change: impl FnOnce(&mut View)) {
		let view = {
			let mut view = self.view.lock().unwrap();
			change(&mut view);
			view.clone()
		};
		if let Some(app) = self.app.get() {
			let _ = app.emit("view", view);
		}
	}

	pub fn show(&self, stage: Stage) {
		self.setup.log(&format!("stage {stage:?}"));
		self.update(|view| {
			view.stage = stage;
			view.code = None;
			view.done = 0;
			view.total = 0;
			view.speed = 0.0;
			view.remaining = None;
		});
	}

	pub fn send(&self, command: Command) {
		let _ = self.commands.lock().unwrap().send(command);
	}
}
