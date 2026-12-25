use std::{
	fs, io,
	path::{Path, PathBuf},
	process::Command,
};

use updater_core::{Health, write_atomic};

use super::{Requirement, launcher_program, remove};
use crate::settings::Setup;

fn home() -> PathBuf {
	std::env::var_os("HOME").map_or_else(std::env::temp_dir, PathBuf::from)
}

fn agent() -> PathBuf {
	home().join("Library/LaunchAgents/com.neighborly.launcher.plist")
}

pub fn default_root() -> PathBuf {
	home().join("Library/Application Support/Neighborly Launcher")
}

pub fn profile() -> Option<PathBuf> {
	Some(home().join("Library/Application Support/Neighborly"))
}

pub fn package(program: &Path) -> PathBuf {
	program.ancestors().find(|path| path.extension().is_some_and(|end| end == "app")).unwrap_or(program).to_owned()
}

pub fn program(home: &Path) -> PathBuf {
	home.join("Contents/MacOS/neighborly-launcher")
}

pub fn launcher_home(setup: &Setup) -> Option<PathBuf> {
	let current = package(&std::env::current_exe().ok()?);
	if current.extension().is_none_or(|end| end != "app") {
		return None;
	}
	let shared = PathBuf::from("/Applications/Neighborly.app");
	let personal = home().join("Applications/Neighborly.app");
	if current == shared {
		let probe = Path::new("/Applications").join(format!(".neighborly-{}", std::process::id()));
		let is_writable = fs::create_dir(&probe).is_ok() && fs::remove_dir(&probe).is_ok();
		return is_writable.then_some(shared);
	}
	let is_shared_installed = shared.exists() && setup.root.join("launcher-version").exists();
	Some(if is_shared_installed { shared } else { personal })
}

pub fn copy(from: &Path, to: &Path) -> io::Result<()> {
	remove(to)?;
	let is_copied = Command::new("/usr/bin/ditto").arg(from).arg(to).status()?.success();
	if !is_copied {
		return Err(io::Error::other("ditto failed"));
	}
	let _ = Command::new("/usr/bin/xattr").args(["-dr", "com.apple.quarantine"]).arg(to).status();
	Ok(())
}

pub fn integrate(_setup: &Setup) {}

pub fn has_autostart() -> bool {
	agent().exists()
}

pub fn set_autostart(setup: &Setup, is_on: bool) -> io::Result<()> {
	if !is_on {
		return remove(&agent());
	}
	let program = launcher_program(setup).ok_or(io::ErrorKind::NotFound)?;
	let program = program.to_string_lossy().replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
	let text = format!(
		"<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\"><dict><key>Label</key><string>com.neighborly.launcher</string><key>ProgramArguments</key><array><string>{program}</string><string>--hidden</string></array><key>RunAtLoad</key><true/><key>ProcessType</key><string>Interactive</string></dict></plist>\n"
	);
	write_atomic(&agent(), text.as_bytes()).map_err(io::Error::other)
}

pub fn unregister(_setup: &Setup) {
	let _ = remove(&agent());
}

pub fn finish_uninstall(setup: &Setup) {
	let _ = remove(&setup.root);
	if let Some(home) = super::launcher_home(setup)
		&& let Ok(current) = std::env::current_exe()
		&& package(&current) == home
	{
		let _ = remove(&home);
	}
}

pub fn missing_requirement() -> Option<Requirement> {
	None
}

pub fn explain_requirement(_requirement: Requirement) {
	let text = "display alert \"Neighborly cannot use its folder\" message \"Check that your disk is not full and that you can write to your Library folder.\"";
	let _ = Command::new("/usr/bin/osascript").args(["-e", text]).status();
}

pub fn start_problem(_health: &Health) -> Option<&'static str> {
	None
}
