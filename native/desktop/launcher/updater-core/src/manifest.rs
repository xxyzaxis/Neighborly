use std::collections::BTreeMap;

use base64::{Engine, engine::general_purpose::STANDARD};
use ed25519_dalek::{Signature, VerifyingKey};
use semver::Version;
use serde::{Deserialize, Serialize};

use crate::{Error, Result};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Manifest {
	pub format: u32,
	pub product: String,
	pub channel: String,
	pub issued_at: u64,
	pub expires_at: u64,
	pub minimum: Option<Version>,
	pub releases: Vec<Release>,
	pub launcher: Option<LauncherRelease>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Release {
	pub version: Version,
	pub rollout: u8,
	pub artifacts: BTreeMap<String, Artifact>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct LauncherRelease {
	pub version: Version,
	pub minimum: Option<Version>,
	pub artifacts: BTreeMap<String, Artifact>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Artifact {
	pub url: String,
	pub size: u64,
	pub sha256: String,
	pub unpacked_size: u64,
	pub files: u64,
	pub entry: String,
}

impl Artifact {
	pub(crate) fn validate(&self) -> Result<()> {
		if self.sha256.len() != 64 || !self.sha256.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f')) {
			return Err(Error::Format("hash".into()));
		}
		if self.size == 0 || self.size > 4 << 30 || self.unpacked_size > 16 << 30 || self.files > 200_000 {
			return Err(Error::Format("size".into()));
		}
		crate::archive::safe_path(&self.entry).map(|_| ())
	}
}

pub(crate) fn pick(artifacts: &BTreeMap<String, Artifact>) -> Option<&Artifact> {
	platforms().iter().find_map(|name| artifacts.get(*name))
}

pub fn platforms() -> &'static [&'static str] {
	match (std::env::consts::OS, std::env::consts::ARCH) {
		("macos", "aarch64") => &["macos-arm64", "macos-universal"],
		("macos", _) => &["macos-x64", "macos-universal"],
		("windows", "aarch64") => &["windows-arm64", "windows-x64"],
		("windows", _) => &["windows-x64"],
		(_, "aarch64") => &["linux-arm64"],
		(_, "x86_64") => &["linux-x64"],
		_ => &[],
	}
}

pub fn parse_key(text: &str) -> Result<VerifyingKey> {
	let bytes = STANDARD.decode(text.trim()).map_err(|_| Error::Signature)?;
	let bytes: [u8; 32] = bytes.try_into().map_err(|_| Error::Signature)?;
	let key = VerifyingKey::from_bytes(&bytes).map_err(|_| Error::Signature)?;
	if key.is_weak() { Err(Error::Signature) } else { Ok(key) }
}

pub fn open_signed(envelope: &[u8], keys: &[VerifyingKey]) -> Result<Manifest> {
	let end = envelope.iter().take(256).position(|byte| *byte == b'\n').ok_or(Error::Signature)?;
	let header = std::str::from_utf8(&envelope[..end]).map_err(|_| Error::Signature)?;
	let encoded = header.strip_prefix("neighborly-signed-1 ").ok_or(Error::Signature)?;
	let signature = STANDARD.decode(encoded).map_err(|_| Error::Signature)?;
	let signature = Signature::from_slice(&signature).map_err(|_| Error::Signature)?;
	let body = &envelope[end + 1..];
	if !keys.iter().any(|key| key.verify_strict(body, &signature).is_ok()) {
		return Err(Error::Signature);
	}
	serde_json::from_slice(body).map_err(|error| Error::Format(error.to_string()))
}
