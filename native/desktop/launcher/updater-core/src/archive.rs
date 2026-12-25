use std::{
	collections::HashSet,
	fs::{self, OpenOptions},
	io::{Read, Write},
	path::{Path, PathBuf},
};

use tar::{Archive, EntryType};

use crate::{Error, Result};

#[derive(Clone, Copy, Debug)]
pub struct Limits {
	pub bytes: u64,
	pub files: u64,
}

pub(crate) fn safe_path(text: &str) -> Result<PathBuf> {
	let refuse = || Error::Unsafe(format!("path {text:?}"));
	let text = text.strip_suffix('/').unwrap_or(text);
	if text.is_empty() || text.len() > 1024 {
		return Err(refuse());
	}
	let mut path = PathBuf::new();
	for part in text.split('/') {
		let stem = part.split('.').next().unwrap_or_default().trim_end().to_ascii_uppercase();
		let is_device = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
			|| (stem.len() == 4 && (stem.starts_with("COM") || stem.starts_with("LPT")) && stem.ends_with(|end: char| end.is_ascii_digit()));
		if part.is_empty() || part.starts_with("..") && part.trim_matches('.').is_empty() || part == "." || part.ends_with(['.', ' ']) || is_device {
			return Err(refuse());
		}
		if part.chars().any(|letter| letter.is_control() || matches!(letter, '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')) {
			return Err(refuse());
		}
		path.push(part);
	}
	Ok(path)
}

fn check_link(path: &Path, target: &str) -> Result<()> {
	let refuse = || Error::Unsafe(format!("link {} -> {target:?}", path.display()));
	if target.is_empty() || target.starts_with('/') || target.contains(['\\', ':']) || target.chars().any(char::is_control) {
		return Err(refuse());
	}
	let mut depth = path.components().count() as i64 - 1;
	for part in target.split('/') {
		match part {
			".." => depth -= 1,
			"" | "." => {}
			_ => depth += 1,
		}
		if depth < 0 {
			return Err(refuse());
		}
	}
	Ok(())
}

fn make_folder(root: &Path, relative: &Path) -> Result<()> {
	let mut path = root.to_path_buf();
	for part in relative.components() {
		path.push(part);
		match fs::symlink_metadata(&path) {
			Ok(info) if info.is_dir() => {}
			Ok(_) => return Err(Error::Unsafe(format!("{} is not a folder", relative.display()))),
			Err(_) => fs::create_dir(&path)?,
		}
	}
	Ok(())
}

pub fn unpack(source: impl Read, root: &Path, limits: Limits, progress: &mut dyn FnMut(u64) -> bool) -> Result<()> {
	fs::create_dir_all(root)?;
	let decoder = ruzstd::decoding::StreamingDecoder::new(source).map_err(|error| Error::Unsafe(error.to_string()))?;
	let ceiling = limits.bytes.saturating_add(limits.files.saturating_mul(4096)).saturating_add(1 << 20);
	let mut archive = Archive::new(decoder.take(ceiling));
	let mut seen = HashSet::new();
	let mut links = Vec::new();
	let mut written = 0u64;
	let mut buffer = vec![0u8; 256 * 1024];
	for entry in archive.entries()? {
		let mut entry = entry?;
		let name = String::from_utf8(entry.path_bytes().into_owned()).map_err(|_| Error::Unsafe("a name is not text".into()))?;
		let relative = safe_path(&name)?;
		if seen.len() as u64 >= limits.files {
			return Err(Error::Unsafe("too many files".into()));
		}
		if !seen.insert(relative.to_string_lossy().to_lowercase()) {
			return Err(Error::Unsafe(format!("{name:?} appears twice")));
		}
		match entry.header().entry_type() {
			EntryType::Directory => make_folder(root, &relative)?,
			EntryType::Regular => {
				make_folder(root, relative.parent().unwrap_or(Path::new("")))?;
				if entry.size() > limits.bytes - written {
					return Err(Error::Unsafe("larger than announced".into()));
				}
				let mut options = OpenOptions::new();
				options.write(true).create_new(true);
				#[cfg(unix)]
				{
					use std::os::unix::fs::OpenOptionsExt;
					options.mode(if entry.header().mode()? & 0o111 != 0 { 0o755 } else { 0o644 });
				}
				let mut file = options.open(root.join(&relative))?;
				let expected = entry.size();
				let mut copied = 0;
				loop {
					let count = entry.read(&mut buffer)?;
					if count == 0 {
						break;
					}
					file.write_all(&buffer[..count])?;
					copied += count as u64;
					written += count as u64;
					if !progress(written) {
						return Err(Error::Canceled);
					}
				}
				if copied != expected {
					return Err(Error::Corrupt);
				}
				file.sync_all()?;
			}
			EntryType::Symlink if cfg!(unix) => {
				let target = entry.link_name_bytes().and_then(|bytes| String::from_utf8(bytes.into_owned()).ok()).ok_or_else(|| Error::Unsafe("a link has no target".into()))?;
				check_link(&relative, &target)?;
				links.push((relative, target));
			}
			other => return Err(Error::Unsafe(format!("{name:?} has type {other:?}"))),
		}
	}
	if written != limits.bytes || seen.len() as u64 != limits.files {
		return Err(Error::Corrupt);
	}
	place_links(root, &links)
}

#[cfg(unix)]
fn place_links(root: &Path, links: &[(PathBuf, String)]) -> Result<()> {
	for (path, target) in links {
		make_folder(root, path.parent().unwrap_or(Path::new("")))?;
		std::os::unix::fs::symlink(target, root.join(path))?;
	}
	let home = root.canonicalize()?;
	for (path, target) in links {
		let is_inside = root.join(path).canonicalize().is_ok_and(|real| real.starts_with(&home));
		if !is_inside {
			return Err(Error::Unsafe(format!("link {} -> {target:?}", path.display())));
		}
	}
	Ok(())
}

#[cfg(not(unix))]
fn place_links(_root: &Path, _links: &[(PathBuf, String)]) -> Result<()> {
	Ok(())
}
