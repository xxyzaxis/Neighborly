use std::{fs, io::Write, time::Duration};

use super::support::{manifest, publish, release, serve, sign, signing_key, updater};
use updater_core::{Claim, Client, Error, LauncherRelease, Phase, State, Version, claim, download, open_signed};

fn version(text: &str) -> Version {
	Version::parse(text).unwrap()
}

#[test]
fn installs_updates_and_keeps_one_previous_version() {
	let (server, home) = (serve(), tempfile::tempdir().unwrap());
	let mut subject = updater(&server, home.path());
	for (index, name) in ["1.0.0", "1.1.0", "1.2.0"].into_iter().enumerate() {
		publish(&server, &manifest(vec![release(&server, name)], 100 + index as u64));
		let found = subject.check().unwrap().release.unwrap();
		let mut phases = Vec::new();
		subject
			.install(&found, None, &mut |progress| {
				if phases.last() != Some(&progress.phase) {
					phases.push(progress.phase);
				}
				true
			})
			.unwrap();
		assert_eq!(phases, [Phase::Downloading, Phase::Verifying, Phase::Installing]);
		let start = subject.begin_start().unwrap();
		assert_eq!(fs::read_to_string(&start.entry).unwrap(), name);
		let has_origin = start.arguments.iter().any(|argument| argument.to_string_lossy().starts_with("--updated-from="));
		assert_eq!(has_origin, index > 0);
		subject.confirm_start(&start.version).unwrap();
		assert!(subject.check().unwrap().release.is_none());
	}
	let mut names: Vec<_> = fs::read_dir(home.path().join("versions")).unwrap().map(|entry| entry.unwrap().file_name().into_string().unwrap()).collect();
	names.sort();
	assert_eq!(names, ["1.1.0", "1.2.0"]);
	assert!(!home.path().join("downloads").exists());
}

#[test]
fn refuses_wrong_and_altered_signatures() {
	let server = serve();
	let good = manifest(vec![release(&server, "1.0.0")], 1);
	let keys = [signing_key(7).verifying_key()];
	assert!(open_signed(&sign(&good, &signing_key(7)), &keys).is_ok());
	assert!(matches!(open_signed(&sign(&good, &signing_key(8)), &keys), Err(Error::Signature)));
	let mut altered = sign(&good, &signing_key(7));
	altered.push(b' ');
	assert!(matches!(open_signed(&altered, &keys), Err(Error::Signature)));
	for junk in [&b""[..], b"\n", b"neighborly-signed-1 \n{}", b"<html></html>\n"] {
		assert!(matches!(open_signed(junk, &keys), Err(Error::Signature)));
	}
	assert!(open_signed(&sign(&good, &signing_key(8)), &[keys[0], signing_key(8).verifying_key()]).is_ok());
}

#[test]
fn refuses_replayed_older_expired_and_foreign_manifests() {
	let (server, home) = (serve(), tempfile::tempdir().unwrap());
	let mut subject = updater(&server, home.path());
	let (one, two) = (release(&server, "1.0.0"), release(&server, "2.0.0"));
	publish(&server, &manifest(vec![two.clone()], 200));
	let found = subject.check().unwrap().release.unwrap();
	subject.install(&found, None, &mut |_| true).unwrap();
	publish(&server, &manifest(vec![two.clone()], 199));
	assert!(matches!(subject.check(), Err(Error::Downgrade)));
	publish(&server, &manifest(vec![one], 300));
	assert!(matches!(subject.check(), Err(Error::Downgrade)));
	let mut stale = manifest(vec![two.clone()], 400);
	stale.expires_at = 5_000;
	publish(&server, &stale);
	assert!(matches!(subject.check(), Err(Error::Expired)));
	let mut foreign = manifest(vec![two], 400);
	foreign.channel = "beta".into();
	publish(&server, &foreign);
	assert!(matches!(subject.check(), Err(Error::Format(_))));
	drop(subject);
	assert_eq!(updater(&server, home.path()).state().issued_at, 200);
}

#[test]
fn resumes_after_a_cut_and_after_a_stall() {
	for stalls in [false, true] {
		let (server, home) = (serve(), tempfile::tempdir().unwrap());
		let mut subject = updater(&server, home.path());
		publish(&server, &manifest(vec![release(&server, "1.0.0")], 1));
		{
			let mut site = server.site.lock().unwrap();
			site.cut_after = Some(200_000);
			site.stalls = stalls;
		}
		let found = subject.check().unwrap().release.unwrap();
		subject.install(&found, None, &mut |_| true).unwrap();
		let site = server.site.lock().unwrap();
		assert!(site.requests.iter().any(|(_, range)| *range == Some(200_000)), "{:?}", site.requests);
	}
}

#[test]
fn resumes_in_a_later_session() {
	let (server, home) = (serve(), tempfile::tempdir().unwrap());
	publish(&server, &manifest(vec![release(&server, "1.0.0")], 1));
	let mut subject = updater(&server, home.path());
	let found = subject.check().unwrap().release.unwrap();
	let outcome = subject.install(&found, None, &mut |progress| progress.done < 300_000);
	assert!(matches!(outcome, Err(Error::Canceled)));
	assert!(subject.installed().is_none());
	drop(subject);
	let mut subject = updater(&server, home.path());
	let mut first = None;
	subject
		.install(&found, None, &mut |progress| {
			first.get_or_insert(progress.done);
			true
		})
		.unwrap();
	assert!(first.unwrap() >= 300_000);
}

#[test]
fn copes_with_servers_that_ignore_ranges() {
	let (server, home) = (serve(), tempfile::tempdir().unwrap());
	let body = super::support::noise(400_000);
	{
		let mut site = server.site.lock().unwrap();
		site.files.insert("file".into(), body.clone());
		site.ignores_range = true;
	}
	let path = home.path().join("part");
	fs::File::create(&path).unwrap().write_all(&[1; 1000]).unwrap();
	download(&Client::default(), &format!("{}file", server.url).parse().unwrap(), 400_000, &path, &mut |_| true).unwrap();
	assert_eq!(fs::read(&path).unwrap(), body);
}

#[test]
fn refuses_corrupt_files_and_recovers() {
	let (server, home) = (serve(), tempfile::tempdir().unwrap());
	let mut subject = updater(&server, home.path());
	publish(&server, &manifest(vec![release(&server, "1.0.0")], 1));
	let good = {
		let mut site = server.site.lock().unwrap();
		let file = site.files.get_mut("files/1.0.0.tar.zst").unwrap();
		let good = file.clone();
		file[1000] ^= 1;
		good
	};
	let found = subject.check().unwrap().release.unwrap();
	assert!(matches!(subject.install(&found, None, &mut |_| true), Err(Error::Corrupt)));
	assert!(subject.installed().is_none());
	server.site.lock().unwrap().files.insert("files/1.0.0.tar.zst".into(), good);
	subject.install(&found, None, &mut |_| true).unwrap();
	assert_eq!(subject.installed(), Some(&version("1.0.0")));
}

#[test]
fn a_version_that_fails_to_start_is_rolled_back_and_never_offered_again() {
	let (server, home) = (serve(), tempfile::tempdir().unwrap());
	let mut subject = updater(&server, home.path());
	publish(&server, &manifest(vec![release(&server, "1.0.0")], 1));
	let found = subject.check().unwrap().release.unwrap();
	subject.install(&found, None, &mut |_| true).unwrap();
	assert_eq!(subject.fail_start().unwrap(), None);
	subject.confirm_start(&version("1.0.0")).unwrap();
	publish(&server, &manifest(vec![release(&server, "2.0.0")], 2));
	let found = subject.check().unwrap().release.unwrap();
	subject.install(&found, None, &mut |_| true).unwrap();
	subject.begin_start().unwrap();
	assert_eq!(subject.fail_start().unwrap(), Some(version("1.0.0")));
	assert!(subject.check().unwrap().release.is_none());
	assert!(!home.path().join("versions/2.0.0").exists());
	publish(&server, &manifest(vec![release(&server, "2.0.1")], 3));
	assert_eq!(subject.check().unwrap().release.unwrap().version, version("2.0.1"));
}

#[test]
fn repeated_silent_failures_also_roll_back() {
	let (server, home) = (serve(), tempfile::tempdir().unwrap());
	let mut subject = updater(&server, home.path());
	for (name, issued) in [("1.0.0", 1), ("2.0.0", 2)] {
		publish(&server, &manifest(vec![release(&server, name)], issued));
		let found = subject.check().unwrap().release.unwrap();
		subject.install(&found, None, &mut |_| true).unwrap();
		if issued == 1 {
			subject.confirm_start(&version(name)).unwrap();
		}
	}
	for expected in ["2.0.0", "2.0.0", "1.0.0"] {
		subject = updater(&server, home.path());
		assert_eq!(subject.begin_start().unwrap().version, version(expected));
	}
}

#[test]
fn rollout_reaches_some_people_and_new_installs_get_the_wide_release() {
	let server = serve();
	let mut next = release(&server, "2.0.0");
	next.rollout = 30;
	publish(&server, &manifest(vec![next, release(&server, "1.0.0")], 1));
	let mut early = 0;
	for _ in 0..200 {
		let home = tempfile::tempdir().unwrap();
		let found = updater(&server, home.path()).check().unwrap().release.unwrap();
		early += u32::from(found.version == version("2.0.0"));
	}
	assert!((30..=95).contains(&early), "{early}");
}

#[test]
fn a_minimum_version_overrides_the_rollout() {
	let (server, home) = (serve(), tempfile::tempdir().unwrap());
	let mut subject = updater(&server, home.path());
	publish(&server, &manifest(vec![release(&server, "1.0.0")], 1));
	let found = subject.check().unwrap().release.unwrap();
	subject.install(&found, None, &mut |_| true).unwrap();
	assert!(!subject.must_update());
	let mut next = release(&server, "2.0.0");
	next.rollout = 1;
	let mut urgent = manifest(vec![next], 2);
	urgent.minimum = Some(version("2.0.0"));
	publish(&server, &urgent);
	assert_eq!(subject.check().unwrap().release.unwrap().version, version("2.0.0"));
	assert!(subject.must_update());
}

#[test]
fn reports_missing_space_and_missing_connection() {
	let (server, home) = (serve(), tempfile::tempdir().unwrap());
	let mut subject = updater(&server, home.path());
	publish(&server, &manifest(vec![release(&server, "1.0.0")], 1));
	let found = subject.check().unwrap().release.unwrap();
	subject.free_space = |_| Ok(1000);
	assert!(matches!(subject.install(&found, None, &mut |_| true), Err(Error::Space { available: 1000, .. })));
	subject.config.manifest_url = "http://127.0.0.1:9/stable.signed".parse().unwrap();
	assert!(matches!(subject.check(), Err(Error::Offline(_))));
	subject.config.manifest_url = "http://example.com/stable.signed".parse().unwrap();
	assert!(matches!(subject.check(), Err(Error::Insecure(_))));
}

#[test]
fn survives_a_lost_or_damaged_state_file() {
	let (server, home) = (serve(), tempfile::tempdir().unwrap());
	let mut subject = updater(&server, home.path());
	publish(&server, &manifest(vec![release(&server, "1.0.0")], 1));
	let found = subject.check().unwrap().release.unwrap();
	subject.install(&found, None, &mut |_| true).unwrap();
	fs::write(home.path().join("state.json"), b"{ half").unwrap();
	let subject = updater(&server, home.path());
	assert_eq!(subject.installed(), Some(&version("1.0.0")));
	let state: State = serde_json::from_slice(&fs::read(home.path().join("state.json")).unwrap()).unwrap();
	assert_eq!(state.highest, Some(version("1.0.0")));
}

#[test]
fn launcher_updates_use_the_same_signed_channel() {
	let (server, home) = (serve(), tempfile::tempdir().unwrap());
	let mut subject = updater(&server, home.path());
	let next = release(&server, "1.4.0");
	let mut both = manifest(vec![release(&server, "1.0.0")], 1);
	both.launcher = Some(LauncherRelease { version: next.version, minimum: Some(version("1.1.0")), artifacts: next.artifacts });
	publish(&server, &both);
	let update = subject.check().unwrap().launcher.unwrap();
	assert!(update.is_required);
	let fresh = subject.obtain_launcher(&update, &mut |_| true).unwrap();
	let target = home.path().join("launcher-binary");
	fs::write(&target, b"old").unwrap();
	updater_core::replace_path(&target, &fresh).unwrap();
	assert_eq!(fs::read(&target).unwrap(), b"1.4.0");
	subject.config.launcher_version = version("1.4.0");
	assert!(subject.check().unwrap().launcher.is_none());
}

#[test]
fn only_one_instance_runs_and_later_ones_pass_their_arguments() {
	let home = tempfile::tempdir().unwrap();
	let Claim::First(first) = claim(home.path(), &[]).unwrap() else { panic!() };
	let (sender, receiver) = std::sync::mpsc::channel();
	first.listen(move |arguments| sender.send(arguments).unwrap()).unwrap();
	let link = vec!["neighborly://events".to_owned()];
	assert!(matches!(claim(home.path(), &link).unwrap(), Claim::Second { is_delivered: true }));
	assert_eq!(receiver.recv_timeout(Duration::from_secs(2)).unwrap(), link);
	first.release();
	assert!(matches!(claim(home.path(), &[]).unwrap(), Claim::First(_)));
}

#[test]
fn uninstall_removes_everything_it_made() {
	let (server, home) = (serve(), tempfile::tempdir().unwrap());
	let mut subject = updater(&server, home.path());
	publish(&server, &manifest(vec![release(&server, "1.0.0")], 1));
	let found = subject.check().unwrap().release.unwrap();
	subject.install(&found, None, &mut |_| true).unwrap();
	subject.uninstall().unwrap();
	assert_eq!(fs::read_dir(home.path()).unwrap().count(), 0);
}
