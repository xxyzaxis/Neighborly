use std::{
	fs, io,
	os::unix::fs::PermissionsExt,
	path::{Path, PathBuf},
	process::{Command, Stdio},
};

use updater_core::{Health, write_atomic};

use super::{Requirement, launcher_program, remove};
use crate::settings::Setup;

fn home() -> PathBuf {
	std::env::var_os("HOME").map_or_else(std::env::temp_dir, PathBuf::from)
}

fn folder(name: &str, fallback: &str) -> PathBuf {
	std::env::var_os(name).map(PathBuf::from).filter(|path| path.is_absolute()).unwrap_or_else(|| home().join(fallback))
}

fn data() -> PathBuf {
	folder("XDG_DATA_HOME", ".local/share")
}

fn menu_entry() -> PathBuf {
	data().join("applications/Neighborly.desktop")
}

fn icon() -> PathBuf {
	data().join("icons/hicolor/256x256/apps/neighborly-launcher.png")
}

fn autostart_entry() -> PathBuf {
	folder("XDG_CONFIG_HOME", ".config").join("autostart/Neighborly.desktop")
}

fn entry(program: &Path, arguments: &str) -> Vec<u8> {
	let program = program.to_string_lossy().replace('\\', "\\\\\\\\").replace('"', "\\\\\"").replace('`', "\\\\`").replace('$', "\\\\$").replace('%', "%%");
	include_str!("../../linux/neighborly.desktop")
		.replace("{{comment}}", "Your neighborhood in one place")
		.replace("{{exec}} %u", &format!("\"{program}\" {arguments}"))
		.replace("{{icon}}", "neighborly-launcher")
		.into_bytes()
}

fn quietly(program: &str, arguments: &[&str]) {
	let _ = Command::new(program).args(arguments).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
}

pub fn default_root() -> PathBuf {
	data().join("neighborly")
}

pub fn profile() -> Option<PathBuf> {
	Some(folder("XDG_CONFIG_HOME", ".config").join("Neighborly"))
}

pub fn launcher_home(setup: &Setup) -> Option<PathBuf> {
	Some(setup.root.join("launcher/neighborly-launcher"))
}

pub fn program(home: &Path) -> PathBuf {
	home.to_owned()
}

pub fn package(program: &Path) -> PathBuf {
	program.to_owned()
}

pub fn copy(from: &Path, to: &Path) -> io::Result<()> {
	fs::copy(from, to)?;
	fs::set_permissions(to, fs::Permissions::from_mode(0o755))
}

pub fn integrate(setup: &Setup) {
	if !setup.is_adopting() {
		return;
	}
	let Some(program) = launcher_program(setup) else { return };
	let entry = entry(&program, "%u");
	if fs::read(menu_entry()).is_ok_and(|current| current == entry) {
		return;
	}
	let _ = write_atomic(&icon(), include_bytes!("../../icons/128x128@2x.png"));
	if write_atomic(&menu_entry(), &entry).is_ok() {
		quietly("update-desktop-database", &["-q", &data().join("applications").to_string_lossy()]);
		quietly("xdg-mime", &["default", "Neighborly.desktop", "x-scheme-handler/neighborly"]);
	}
}

pub fn has_autostart() -> bool {
	autostart_entry().exists()
}

pub fn set_autostart(setup: &Setup, is_on: bool) -> io::Result<()> {
	if !is_on {
		return remove(&autostart_entry());
	}
	let program = launcher_program(setup).ok_or(io::ErrorKind::NotFound)?;
	write_atomic(&autostart_entry(), &entry(&program, "--hidden")).map_err(io::Error::other)
}

pub fn unregister(setup: &Setup) {
	let _ = remove(&autostart_entry());
	if setup.is_adopting() {
		let _ = remove(&menu_entry());
		let _ = remove(&icon());
		quietly("update-desktop-database", &["-q", &data().join("applications").to_string_lossy()]);
	}
}

pub fn finish_uninstall(setup: &Setup) {
	let _ = remove(&setup.root);
}

pub fn missing_requirement() -> Option<Requirement> {
	None
}

pub fn explain_requirement(_requirement: Requirement) {
	eprintln!("Neighborly cannot use its folder in {}.", default_root().display());
}

pub fn start_problem(health: &Health) -> Option<&'static str> {
	if *health == Health::Exited(Some(127)) {
		return Some("libraries");
	}
	let is_restricted = fs::read_to_string("/proc/sys/kernel/apparmor_restrict_unprivileged_userns").is_ok_and(|text| text.trim() == "1");
	(matches!(health, Health::Exited(_)) && is_restricted && !Path::new("/etc/apparmor.d/neighborly").exists()).then_some("sandbox")
}
