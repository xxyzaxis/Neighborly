use std::{
	fs, io,
	path::{Path, PathBuf},
	process::{Command, Stdio},
};

use updater_core::{Health, Version, replace_path, write_atomic};

use crate::{
	settings::{Setup, version},
	view::Shared,
};

#[cfg_attr(target_os = "linux", path = "system/linux.rs")]
#[cfg_attr(target_os = "macos", path = "system/macos.rs")]
#[cfg_attr(windows, path = "system/windows.rs")]
mod platform;

pub use platform::{default_root, explain_requirement, has_autostart, integrate, missing_requirement, set_autostart};

#[allow(dead_code)]
#[derive(Clone, Copy)]
pub enum Requirement {
	Folder,
	WebView,
}

pub fn start_problem(health: &Health) -> &'static str {
	platform::start_problem(health).unwrap_or("start")
}

fn same_file(left: &Path, right: &Path) -> bool {
	matches!((left.canonicalize(), right.canonicalize()), (Ok(left), Ok(right)) if left == right)
}

fn installed_version(setup: &Setup, home: &Path) -> Option<Version> {
	if !home.exists() {
		return None;
	}
	Version::parse(fs::read_to_string(setup.root.join("launcher-version")).ok()?.trim()).ok()
}

pub fn launcher_home(setup: &Setup) -> Option<PathBuf> {
	setup.is_adopting().then(|| platform::launcher_home(setup)).flatten()
}

pub fn launcher_program(setup: &Setup) -> Option<PathBuf> {
	launcher_home(setup).map(|home| platform::program(&home)).or_else(|| std::env::current_exe().ok())
}

pub fn adopt(setup: &Setup) -> Option<PathBuf> {
	let home = launcher_home(setup)?;
	let current = platform::package(&std::env::current_exe().ok()?);
	if same_file(&current, &home) {
		return None;
	}
	if installed_version(setup, &home).is_none_or(|installed| installed < version()) {
		let fresh = setup.root.join("launcher.new");
		let outcome = platform::copy(&current, &fresh).and_then(|()| replace_path(&home, &fresh).map_err(io::Error::other));
		if let Err(error) = outcome {
			setup.log(&format!("cannot install the launcher: {error}"));
			return None;
		}
		let _ = write_atomic(&setup.root.join("launcher-version"), version().to_string().as_bytes());
	}
	Some(platform::program(&home))
}

pub fn start_launcher(program: &Path, arguments: &[String]) -> bool {
	Command::new(program).args(arguments).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().is_ok()
}

pub fn restart_launcher(shared: &Shared) {
	if let Some(program) = launcher_program(&shared.setup) {
		let mut arguments = shared.links.lock().unwrap().clone();
		arguments.push("--replacing".into());
		start_launcher(&program, &arguments);
	}
}

pub fn is_working_launcher(entry: &Path, expected: &Version) -> bool {
	let mut command = Command::new(entry);
	command.arg("--self-check").stdin(Stdio::null()).stderr(Stdio::null());
	command.output().is_ok_and(|output| output.status.success() && String::from_utf8_lossy(&output.stdout).trim() == expected.to_string())
}

pub fn swap_launcher(home: &Path, entry: &Path, inner: &str, fresh_version: &Version) -> updater_core::Result<()> {
	let staged_root = entry.ancestors().nth(inner.split('/').count()).unwrap_or(entry);
	let fresh = staged_root.join(inner.split('/').next().unwrap_or(inner));
	replace_path(home, &fresh)?;
	let _ = fs::remove_dir_all(staged_root);
	let root = staged_root.parent().unwrap_or(staged_root);
	write_atomic(&root.join("launcher-version"), fresh_version.to_string().as_bytes())
}

fn remove(path: &Path) -> io::Result<()> {
	let outcome = match fs::symlink_metadata(path) {
		Ok(info) if info.is_dir() => fs::remove_dir_all(path),
		Ok(_) => fs::remove_file(path),
		Err(error) => Err(error),
	};
	match outcome {
		Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
		_ => Ok(()),
	}
}

pub fn uninstall(setup: &Setup, is_profile_included: bool) -> io::Result<()> {
	platform::unregister(setup);
	for name in ["versions", "downloads", "staging", "staging-launcher", "health", "state.json", "settings.json"] {
		remove(&setup.root.join(name))?;
	}
	if is_profile_included && let Some(profile) = platform::profile() {
		remove(&profile)?;
	}
	Ok(())
}

pub fn finish_uninstall(setup: &Setup) {
	platform::finish_uninstall(setup);
}
