use std::{
	ffi::OsString,
	fs,
	path::{Path, PathBuf},
	process::{Child, Command, Stdio},
	thread,
	time::{Duration, Instant},
};

use semver::Version;
use serde::Deserialize;

use crate::Result;

#[derive(Clone, Debug)]
pub struct Start {
	pub version: Version,
	pub entry: PathBuf,
	pub marker: PathBuf,
	pub token: String,
	pub arguments: Vec<OsString>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Health {
	Ready,
	HandedOver,
	Exited(Option<i32>),
	TimedOut,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Marker {
	token: String,
	state: String,
}

pub fn spawn_app(entry: &Path, arguments: &[OsString]) -> Result<Child> {
	let mut command = Command::new(entry);
	command.args(arguments).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
	if let Some(folder) = entry.parent() {
		command.current_dir(folder);
	}
	#[cfg(unix)]
	{
		use std::os::unix::process::CommandExt;
		command.process_group(0);
	}
	Ok(command.spawn()?)
}

fn read_marker(start: &Start) -> Option<Health> {
	let marker: Marker = serde_json::from_slice(&fs::read(&start.marker).ok()?).ok()?;
	if marker.token != start.token {
		return None;
	}
	match marker.state.as_str() {
		"Ready" => Some(Health::Ready),
		"HandedOver" => Some(Health::HandedOver),
		_ => None,
	}
}

pub fn wait_healthy(child: &mut Child, start: &Start, limit: Duration) -> Health {
	let deadline = Instant::now() + limit;
	let health = loop {
		if let Some(health) = read_marker(start) {
			break health;
		}
		if let Ok(Some(status)) = child.try_wait() {
			break read_marker(start).unwrap_or(Health::Exited(status.code()));
		}
		if Instant::now() >= deadline {
			let _ = child.kill();
			let _ = child.wait();
			break Health::TimedOut;
		}
		thread::sleep(Duration::from_millis(100));
	};
	let _ = fs::remove_file(&start.marker);
	health
}
