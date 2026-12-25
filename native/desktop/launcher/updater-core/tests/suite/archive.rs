use std::fs;

use super::support::{Item, noise, pack};
use updater_core::{Error, Limits, unpack};

fn extract(items: &[Item], bytes: u64) -> (tempfile::TempDir, updater_core::Result<()>) {
	let home = tempfile::tempdir().unwrap();
	let root = home.path().join("root");
	let archive = pack(items);
	let outcome = unpack(&archive[..], &root, Limits { bytes, files: items.len() as u64 }, &mut |_| true);
	(home, outcome)
}

#[test]
fn extracts_files_folders_and_modes() {
	let (home, outcome) = extract(&[Item::Folder("bin/"), Item::File("bin/run", b"hello"), Item::File("deep/er/file.txt", b"x")], 6);
	outcome.unwrap();
	assert_eq!(fs::read(home.path().join("root/bin/run")).unwrap(), b"hello");
	#[cfg(unix)]
	{
		use std::os::unix::fs::PermissionsExt;
		assert_eq!(fs::metadata(home.path().join("root/bin/run")).unwrap().permissions().mode() & 0o7000, 0);
	}
}

#[test]
fn refuses_paths_that_leave_the_folder() {
	for name in ["../evil", "a/../../evil", "/etc/evil", "a//b", "./a", "c:evil", "a\\..\\evil", "CON", "nul.txt", "a/com1.log", "dots.", "space "] {
		let (home, outcome) = extract(&[Item::File(name, b"x")], 1);
		assert!(matches!(outcome, Err(Error::Unsafe(_))), "{name}");
		assert!(!home.path().join("evil").exists());
	}
}

#[test]
fn refuses_hard_links_duplicates_and_case_tricks() {
	let (_home, outcome) = extract(&[Item::File("a", b"x"), Item::Hard("b", "a")], 1);
	assert!(matches!(outcome, Err(Error::Unsafe(_))));
	let (_home, outcome) = extract(&[Item::File("a", b"x"), Item::File("A", b"y")], 2);
	assert!(matches!(outcome, Err(Error::Unsafe(_))));
}

#[cfg(unix)]
#[test]
fn keeps_inner_links_and_refuses_escaping_ones() {
	let (home, outcome) = extract(&[Item::File("versions/a/lib", b"x"), Item::Link("versions/current", "a"), Item::Link("lib", "versions/current/lib")], 1);
	outcome.unwrap();
	assert_eq!(fs::read(home.path().join("root/lib")).unwrap(), b"x");
	for target in ["..", "../outside", "/etc/passwd", "missing", "a/../../x"] {
		let (_home, outcome) = extract(&[Item::File("a/b", b"x"), Item::Link("link", target)], 1);
		assert!(matches!(outcome, Err(Error::Unsafe(_))), "{target}");
	}
	let (_home, outcome) = extract(&[Item::File("a/b/c", b"x"), Item::Link("a/up", "b"), Item::Link("out", "a/up/../../..")], 1);
	assert!(matches!(outcome, Err(Error::Unsafe(_))));
	let (home, outcome) = extract(&[Item::Link("door", "."), Item::File("door/file", b"x")], 1);
	assert!(outcome.is_err());
	assert!(!home.path().join("root/file").exists());
}

#[test]
fn enforces_announced_sizes() {
	let bytes = noise(5000);
	let (_home, outcome) = extract(&[Item::File("a", &bytes)], 4999);
	assert!(matches!(outcome, Err(Error::Unsafe(_))));
	let (_home, outcome) = extract(&[Item::File("a", &bytes)], 5001);
	assert!(matches!(outcome, Err(Error::Corrupt)));
	let archive = pack(&[Item::File("a", b"x"), Item::File("b", b"y")]);
	let home = tempfile::tempdir().unwrap();
	assert!(matches!(unpack(&archive[..], home.path(), Limits { bytes: 2, files: 1 }, &mut |_| true), Err(Error::Unsafe(_))));
}

#[test]
fn damaged_archives_fail_without_panicking() {
	let whole = pack(&[Item::File("a", &noise(200_000))]);
	for cut in [0, 3, 10, 1000, whole.len() / 2] {
		let home = tempfile::tempdir().unwrap();
		assert!(unpack(&whole[..cut], home.path(), Limits { bytes: 200_000, files: 1 }, &mut |_| true).is_err());
	}
}
