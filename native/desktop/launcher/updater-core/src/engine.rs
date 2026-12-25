use std::{
	collections::BTreeSet,
	ffi::OsString,
	fs::{self, File},
	io::{self, BufReader},
	path::{Path, PathBuf},
	time::{SystemTime, UNIX_EPOCH},
};

use ed25519_dalek::VerifyingKey;
use semver::Version;
use sha2::{Digest, Sha256};
use url::Url;

use crate::{
	Artifact, Client, Error, Limits, Manifest, Release, Result, Start, State, download,
	files::{random_hex, remove_any, rename_patiently, sibling},
	hash_file,
	manifest::pick,
	open_signed,
	state::{Installed, read_installed},
	unpack, write_atomic,
};

pub struct Config {
	pub root: PathBuf,
	pub manifest_url: Url,
	pub keys: Vec<VerifyingKey>,
	pub channel: String,
	pub launcher_version: Version,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
	Downloading,
	Verifying,
	Installing,
}

#[derive(Clone, Copy, Debug)]
pub struct Progress {
	pub phase: Phase,
	pub done: u64,
	pub total: u64,
}

#[derive(Debug)]
pub struct LauncherUpdate {
	pub version: Version,
	pub is_required: bool,
	pub artifact: Artifact,
}

#[derive(Debug)]
pub struct Check {
	pub release: Option<Release>,
	pub launcher: Option<LauncherUpdate>,
}

pub struct Updater {
	pub config: Config,
	pub client: Client,
	pub free_space: fn(&Path) -> io::Result<u64>,
	pub clock: fn() -> u64,
	state: State,
}

fn now() -> u64 {
	SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |elapsed| elapsed.as_secs())
}

fn bucket(install_id: &str, version: &Version) -> u8 {
	let hash = Sha256::digest(format!("{install_id}:{version}"));
	(u16::from_be_bytes([hash[0], hash[1]]) % 100) as u8
}

impl Updater {
	pub fn open(config: Config) -> Result<Self> {
		fs::create_dir_all(config.root.join("versions"))?;
		let state = State::load(&config.root);
		state.save(&config.root)?;
		let updater = Self { config, client: Client::default(), free_space: |path| fs4::available_space(path), clock: now, state };
		for name in ["staging", "staging-launcher", "health"] {
			let _ = remove_any(&updater.config.root.join(name));
		}
		updater.collect_garbage(None);
		Ok(updater)
	}

	pub fn state(&self) -> &State {
		&self.state
	}

	pub fn installed(&self) -> Option<&Version> {
		self.state.current.as_ref()
	}

	pub fn must_update(&self) -> bool {
		self.state.current.is_none() || self.state.current < self.state.minimum
	}

	fn save(&self) -> Result<()> {
		self.state.save(&self.config.root)
	}

	pub fn check(&mut self) -> Result<Check> {
		let manifest = open_signed(&self.client.fetch(&self.config.manifest_url, 256 * 1024)?, &self.config.keys)?;
		self.accept(manifest)
	}

	fn accept(&mut self, manifest: Manifest) -> Result<Check> {
		if manifest.format != 1 || manifest.product != "neighborly" || manifest.channel != self.config.channel {
			return Err(Error::Format("wrong product or channel".into()));
		}
		if manifest.expires_at <= (self.clock)() {
			return Err(Error::Expired);
		}
		let mut releases = manifest.releases;
		releases.sort_by(|left, right| right.version.cmp(&left.version));
		let newest = releases.first().map(|release| release.version.clone());
		if manifest.issued_at < self.state.issued_at || newest < self.state.highest {
			return Err(Error::Downgrade);
		}
		for artifact in releases.iter().flat_map(|release| release.artifacts.values()).chain(manifest.launcher.iter().flat_map(|launcher| launcher.artifacts.values())) {
			artifact.validate()?;
		}
		self.state.issued_at = manifest.issued_at;
		self.state.minimum = manifest.minimum;
		self.save()?;
		let is_required = self.must_update();
		let release = releases.into_iter().find(|release| {
			let is_newer = self.state.current.as_ref().is_none_or(|current| release.version > *current);
			let is_chosen = release.rollout > 0 && (is_required && self.state.current.is_some() || bucket(&self.state.install_id, &release.version) < release.rollout);
			is_newer && is_chosen && !self.state.bad.contains(&release.version) && pick(&release.artifacts).is_some()
		});
		if release.is_none() && self.state.current.is_none() {
			return Err(Error::NoRelease);
		}
		let launcher = manifest.launcher.filter(|launcher| launcher.version > self.config.launcher_version).and_then(|launcher| {
			let is_required = launcher.minimum.as_ref().is_some_and(|minimum| self.config.launcher_version < *minimum);
			pick(&launcher.artifacts).cloned().map(|artifact| LauncherUpdate { version: launcher.version, is_required, artifact })
		});
		Ok(Check { release, launcher })
	}

	fn obtain(&self, artifact: &Artifact, folder: &Path, progress: &mut dyn FnMut(Progress) -> bool) -> Result<()> {
		let downloads = self.config.root.join("downloads");
		fs::create_dir_all(&downloads)?;
		let part = downloads.join(format!("{}.part", artifact.sha256));
		let ready = fs::metadata(&part).map_or(0, |info| info.len());
		let needed = artifact.size.saturating_sub(ready) + artifact.unpacked_size + (64 << 20);
		let available = (self.free_space)(&self.config.root)?;
		if available < needed {
			return Err(Error::Space { needed, available });
		}
		let url = self.config.manifest_url.join(&artifact.url).map_err(|error| Error::Format(error.to_string()))?;
		let (size, unpacked) = (artifact.size, artifact.unpacked_size);
		download(&self.client, &url, size, &part, &mut |done| progress(Progress { phase: Phase::Downloading, done, total: size }))?;
		if hash_file(&part, &mut |done| progress(Progress { phase: Phase::Verifying, done, total: size }))? != artifact.sha256 {
			fs::remove_file(&part)?;
			return Err(Error::Corrupt);
		}
		let limits = Limits { bytes: artifact.unpacked_size, files: artifact.files };
		unpack(BufReader::with_capacity(1 << 20, File::open(&part)?), folder, limits, &mut |done| progress(Progress { phase: Phase::Installing, done, total: unpacked }))?;
		if !folder.join(&artifact.entry).is_file() {
			return Err(Error::Format("the program is missing from the archive".into()));
		}
		let _ = remove_any(&downloads);
		Ok(())
	}

	pub fn install(&mut self, release: &Release, running: Option<&Version>, progress: &mut dyn FnMut(Progress) -> bool) -> Result<()> {
		let artifact = pick(&release.artifacts).ok_or(Error::NoRelease)?;
		artifact.validate()?;
		let home = self.config.root.join("versions").join(release.version.to_string());
		let is_repair = self.state.current.as_ref() == Some(&release.version);
		if is_repair || read_installed(&self.config.root, &release.version).is_none_or(|installed| installed.artifact.sha256 != artifact.sha256) {
			let staging = self.config.root.join("staging").join(random_hex(8));
			let outcome = self.obtain(artifact, &staging.join("app"), progress).and_then(|()| {
				let record = Installed { version: release.version.clone(), artifact: artifact.clone() };
				write_atomic(&staging.join("release.json"), &serde_json::to_vec_pretty(&record).expect("record serializes"))?;
				if fs::symlink_metadata(&home).is_ok() {
					rename_patiently(&home, &sibling(&home, "old"))?;
				}
				rename_patiently(&staging, &home)
			});
			let _ = remove_any(&self.config.root.join("staging"));
			outcome?;
		}
		if !is_repair {
			if self.state.is_confirmed {
				self.state.previous = self.state.current.take();
			}
			self.state.updated_from = self.state.previous.clone();
			self.state.current = Some(release.version.clone());
		}
		self.state.is_confirmed = false;
		self.state.attempts = 0;
		self.state.highest = self.state.highest.take().max(Some(release.version.clone()));
		self.save()?;
		self.collect_garbage(running);
		Ok(())
	}

	pub fn repair_release(&mut self) -> Result<Release> {
		let current = self.state.current.clone().ok_or(Error::NoRelease)?;
		let manifest = open_signed(&self.client.fetch(&self.config.manifest_url, 256 * 1024)?, &self.config.keys)?;
		let same = manifest.releases.iter().find(|release| release.version == current).cloned();
		match self.accept(manifest)?.release {
			Some(release) => Ok(release),
			None => same.ok_or(Error::NoRelease),
		}
	}

	pub fn obtain_launcher(&self, update: &LauncherUpdate, progress: &mut dyn FnMut(Progress) -> bool) -> Result<PathBuf> {
		let staging = self.config.root.join("staging-launcher");
		remove_any(&staging)?;
		if let Err(error) = self.obtain(&update.artifact, &staging, progress) {
			let _ = remove_any(&staging);
			return Err(error);
		}
		Ok(staging.join(&update.artifact.entry))
	}

	pub fn begin_start(&mut self) -> Result<Start> {
		if !self.state.is_confirmed && self.state.attempts >= 2 && self.state.previous.is_some() {
			self.fail_start()?;
		}
		let version = self.state.current.clone().ok_or(Error::NoRelease)?;
		let installed = read_installed(&self.config.root, &version).ok_or(Error::NoRelease)?;
		if !self.state.is_confirmed {
			self.state.attempts += 1;
			self.save()?;
		}
		let token = random_hex(16);
		let folder = self.config.root.join("health");
		fs::create_dir_all(&folder)?;
		let marker = folder.join(format!("{token}.json"));
		let mut arguments = vec![argument("--health-marker=", &marker), OsString::from(format!("--health-token={token}"))];
		if !self.state.is_confirmed
			&& let Some(from) = &self.state.updated_from
		{
			arguments.push(format!("--updated-from={from}").into());
		}
		let entry = self.config.root.join("versions").join(version.to_string()).join("app").join(&installed.artifact.entry);
		Ok(Start { version, entry, marker, token, arguments })
	}

	pub fn confirm_start(&mut self, version: &Version) -> Result<()> {
		if self.state.current.as_ref() == Some(version) && !self.state.is_confirmed {
			self.state.is_confirmed = true;
			self.state.attempts = 0;
			self.state.updated_from = None;
			self.save()?;
		}
		Ok(())
	}

	pub fn fail_start(&mut self) -> Result<Option<Version>> {
		if self.state.is_confirmed || self.state.previous.is_none() {
			return Ok(None);
		}
		if let Some(failed) = self.state.current.take() {
			self.state.bad.insert(failed);
		}
		self.state.current = self.state.previous.take();
		self.state.is_confirmed = true;
		self.state.attempts = 0;
		self.state.updated_from = None;
		self.save()?;
		self.collect_garbage(None);
		Ok(self.state.current.clone())
	}

	fn collect_garbage(&self, running: Option<&Version>) {
		let keep: BTreeSet<String> = [self.state.current.as_ref(), self.state.previous.as_ref(), running].into_iter().flatten().map(Version::to_string).collect();
		for entry in fs::read_dir(self.config.root.join("versions")).into_iter().flatten().flatten() {
			if !keep.contains(&*entry.file_name().to_string_lossy()) {
				let _ = remove_any(&entry.path());
			}
		}
	}

	pub fn uninstall(self) -> Result<()> {
		for name in ["versions", "downloads", "staging", "staging-launcher", "health", "state.json"] {
			remove_any(&self.config.root.join(name))?;
		}
		Ok(())
	}
}

fn argument(name: &str, path: &Path) -> OsString {
	let mut text = OsString::from(name);
	text.push(path);
	text
}
