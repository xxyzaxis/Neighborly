use std::{
	fs::{self, File},
	io::Write,
	path::{Path, PathBuf},
	thread,
	time::Duration,
};

use crate::Result;

pub(crate) fn random_hex(bytes: usize) -> String {
	let mut buffer = vec![0u8; bytes];
	getrandom::fill(&mut buffer).expect("the operating system provides randomness");
	to_hex(&buffer)
}

pub(crate) fn to_hex(bytes: &[u8]) -> String {
	bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

pub(crate) fn sync_parent(path: &Path) {
	#[cfg(unix)]
	if let Some(parent) = path.parent()
		&& let Ok(directory) = File::open(parent)
	{
		let _ = directory.sync_all();
	}
	#[cfg(not(unix))]
	let _ = path;
}

pub(crate) fn rename_patiently(from: &Path, to: &Path) -> Result<()> {
	let mut attempt = 0;
	loop {
		match fs::rename(from, to) {
			Ok(()) => {
				sync_parent(to);
				return Ok(());
			}
			Err(_) if cfg!(windows) && attempt < 20 => {
				attempt += 1;
				thread::sleep(Duration::from_millis(100));
			}
			Err(error) => return Err(error.into()),
		}
	}
}

pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<()> {
	if let Some(parent) = path.parent() {
		fs::create_dir_all(parent)?;
	}
	let draft = sibling(path, "tmp");
	let mut file = File::create(&draft)?;
	file.write_all(bytes)?;
	file.sync_all()?;
	drop(file);
	rename_patiently(&draft, path)
}

pub(crate) fn sibling(path: &Path, tag: &str) -> PathBuf {
	let name = path.file_name().unwrap_or_default().to_string_lossy();
	path.with_file_name(format!(".{name}.{tag}-{}", random_hex(4)))
}

pub(crate) fn remove_any(path: &Path) -> std::io::Result<()> {
	match fs::symlink_metadata(path) {
		Ok(info) if info.is_dir() => fs::remove_dir_all(path),
		Ok(_) => fs::remove_file(path),
		Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
		Err(error) => Err(error),
	}
}

pub fn replace_path(target: &Path, fresh: &Path) -> Result<()> {
	if fs::symlink_metadata(target).is_err() {
		if let Some(parent) = target.parent() {
			fs::create_dir_all(parent)?;
		}
		return rename_patiently(fresh, target);
	}
	let old = sibling(target, "old");
	rename_patiently(target, &old)?;
	if let Err(error) = rename_patiently(fresh, target) {
		let _ = rename_patiently(&old, target);
		return Err(error);
	}
	let _ = remove_any(&old);
	Ok(())
}
