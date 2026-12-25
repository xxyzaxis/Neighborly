use std::{collections::BTreeSet, fs, path::Path};

use semver::Version;
use serde::{Deserialize, Serialize};

use crate::{Result, files::random_hex, manifest::Artifact, write_atomic};

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase", default)]
pub struct State {
	pub install_id: String,
	pub issued_at: u64,
	pub highest: Option<Version>,
	pub minimum: Option<Version>,
	pub current: Option<Version>,
	pub is_confirmed: bool,
	pub attempts: u32,
	pub previous: Option<Version>,
	pub updated_from: Option<Version>,
	pub bad: BTreeSet<Version>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub(crate) struct Installed {
	pub version: Version,
	pub artifact: Artifact,
}

pub(crate) fn read_installed(root: &Path, version: &Version) -> Option<Installed> {
	let bytes = fs::read(root.join("versions").join(version.to_string()).join("release.json")).ok()?;
	serde_json::from_slice::<Installed>(&bytes).ok().filter(|installed| installed.version == *version && installed.artifact.validate().is_ok())
}

impl State {
	pub(crate) fn load(root: &Path) -> Self {
		let mut state = fs::read(root.join("state.json")).ok().and_then(|bytes| serde_json::from_slice::<Self>(&bytes).ok()).unwrap_or_default();
		if state.install_id.len() != 32 {
			state.install_id = random_hex(16);
		}
		let has = |version: &Option<Version>| version.as_ref().is_some_and(|version| read_installed(root, version).is_some());
		if !has(&state.previous) {
			state.previous = None;
		}
		if !has(&state.current) {
			let mut found: Vec<Version> = fs::read_dir(root.join("versions"))
				.into_iter()
				.flatten()
				.flatten()
				.filter_map(|entry| Version::parse(&entry.file_name().to_string_lossy()).ok())
				.filter(|version| !state.bad.contains(version) && read_installed(root, version).is_some())
				.collect();
			found.sort();
			state.current = found.pop();
			state.previous = found.pop();
			state.is_confirmed = false;
			state.attempts = 0;
			state.updated_from = None;
		}
		if state.highest < state.current {
			state.highest = state.current.clone();
		}
		state
	}

	pub(crate) fn save(&self, root: &Path) -> Result<()> {
		let bytes = serde_json::to_vec_pretty(self).expect("state serializes");
		write_atomic(&root.join("state.json"), &bytes)
	}
}
