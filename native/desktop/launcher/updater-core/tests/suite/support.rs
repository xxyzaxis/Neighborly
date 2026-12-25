use std::{
	collections::BTreeMap,
	io::{BufRead, BufReader, Write},
	net::{Ipv4Addr, TcpListener},
	path::Path,
	sync::{Arc, Mutex},
	thread,
	time::Duration,
};

use base64::{Engine, engine::general_purpose::STANDARD};
use ed25519_dalek::{Signer, SigningKey};
use sha2::{Digest, Sha256};
use tar::{Builder, EntryType, Header};
use updater_core::{Artifact, Client, Config, Manifest, Release, Updater, Version, platforms};

#[derive(Default)]
pub struct Site {
	pub files: BTreeMap<String, Vec<u8>>,
	pub cut_after: Option<usize>,
	pub ignores_range: bool,
	pub stalls: bool,
	pub status: Option<u16>,
	pub requests: Vec<(String, Option<u64>)>,
}

pub struct Server {
	pub site: Arc<Mutex<Site>>,
	pub url: String,
}

pub fn serve() -> Server {
	let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
	let url = format!("http://127.0.0.1:{}/", listener.local_addr().unwrap().port());
	let site = Arc::new(Mutex::new(Site::default()));
	let shared = site.clone();
	thread::spawn(move || {
		for mut stream in listener.incoming().flatten() {
			let shared = shared.clone();
			thread::spawn(move || {
				let mut lines = BufReader::new(stream.try_clone().unwrap()).lines().map_while(Result::ok);
				let Some(first) = lines.next() else { return };
				let path = first.split(' ').nth(1).unwrap().trim_start_matches('/').to_owned();
				let range = lines.take_while(|line| !line.is_empty()).find_map(|line| {
					let line = line.to_lowercase();
					line.strip_prefix("range: bytes=").map(|rest| rest.trim_end_matches('-').parse::<u64>().unwrap())
				});
				let (head, body, stalls) = {
					let mut site = shared.lock().unwrap();
					site.requests.push((path.clone(), range));
					let Some(bytes) = site.files.get(&path).cloned() else {
						let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
						return;
					};
					if let Some(status) = site.status {
						let _ = write!(stream, "HTTP/1.1 {status} Nope\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
						return;
					}
					let from = if site.ignores_range { 0 } else { range.unwrap_or(0) as usize };
					let mut body = bytes[from..].to_vec();
					let head = if from > 0 {
						format!("HTTP/1.1 206 Partial\r\nContent-Range: bytes {from}-{}/{}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", bytes.len() - 1, bytes.len(), body.len())
					} else {
						format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len())
					};
					let is_archive = !path.ends_with(".signed");
					let mut stalls = false;
					if is_archive && let Some(cut) = site.cut_after.take() {
						body.truncate(cut);
						stalls = site.stalls;
					}
					(head, body, stalls)
				};
				let _ = stream.write_all(head.as_bytes());
				let _ = stream.write_all(&body);
				if stalls {
					thread::sleep(Duration::from_secs(5));
				}
			});
		}
	});
	Server { site, url }
}

pub enum Item<'a> {
	File(&'a str, &'a [u8]),
	Folder(&'a str),
	Link(&'a str, &'a str),
	Hard(&'a str, &'a str),
}

pub fn pack(items: &[Item]) -> Vec<u8> {
	let mut builder = Builder::new(Vec::new());
	for item in items {
		let mut header = Header::new_ustar();
		header.set_mode(0o4755);
		let (name, kind, bytes, target): (&str, _, &[u8], _) = match item {
			Item::File(name, bytes) => (name, EntryType::Regular, bytes, None),
			Item::Folder(name) => (name, EntryType::Directory, &[], None),
			Item::Link(name, target) => (name, EntryType::Symlink, &[], Some(target)),
			Item::Hard(name, target) => (name, EntryType::Link, &[], Some(target)),
		};
		header.as_old_mut().name[..name.len()].copy_from_slice(name.as_bytes());
		if let Some(target) = target {
			header.as_old_mut().linkname[..target.len()].copy_from_slice(target.as_bytes());
		}
		header.set_entry_type(kind);
		header.set_size(bytes.len() as u64);
		header.set_cksum();
		builder.append(&header, bytes).unwrap();
	}
	let bytes = builder.into_inner().unwrap();
	ruzstd::encoding::compress_to_vec(&bytes[..], ruzstd::encoding::CompressionLevel::Fastest)
}

pub fn noise(length: usize) -> Vec<u8> {
	let mut seed = 0x9e37_79b9_7f4a_7c15u64;
	(0..length)
		.map(|_| {
			seed ^= seed << 13;
			seed ^= seed >> 7;
			seed ^= seed << 17;
			seed as u8
		})
		.collect()
}

pub fn signing_key(seed: u8) -> SigningKey {
	SigningKey::from_bytes(&[seed; 32])
}

pub fn sign(manifest: &Manifest, key: &SigningKey) -> Vec<u8> {
	let body = serde_json::to_vec(manifest).unwrap();
	let mut envelope = format!("neighborly-signed-1 {}\n", STANDARD.encode(key.sign(&body).to_bytes())).into_bytes();
	envelope.extend(body);
	envelope
}

pub fn release(server: &Server, version: &str) -> Release {
	let extra = noise(600_000);
	let archive = pack(&[Item::File("app.bin", version.as_bytes()), Item::File("data/extra.bin", &extra)]);
	let url = format!("files/{version}.tar.zst");
	let artifact = Artifact {
		url: url.clone(),
		size: archive.len() as u64,
		sha256: Sha256::digest(&archive).iter().map(|byte| format!("{byte:02x}")).collect(),
		unpacked_size: (version.len() + extra.len()) as u64,
		files: 2,
		entry: "app.bin".into(),
	};
	server.site.lock().unwrap().files.insert(url, archive);
	Release { version: Version::parse(version).unwrap(), rollout: 100, artifacts: BTreeMap::from([(platforms()[0].to_owned(), artifact)]) }
}

pub fn manifest(releases: Vec<Release>, issued_at: u64) -> Manifest {
	Manifest { format: 1, product: "neighborly".into(), channel: "stable".into(), issued_at, expires_at: 10_000, minimum: None, releases, launcher: None }
}

pub fn publish(server: &Server, manifest: &Manifest) {
	server.site.lock().unwrap().files.insert("stable.signed".into(), sign(manifest, &signing_key(7)));
}

pub fn updater(server: &Server, root: &Path) -> Updater {
	let mut updater = Updater::open(Config {
		root: root.to_owned(),
		manifest_url: format!("{}stable.signed", server.url).parse().unwrap(),
		keys: vec![signing_key(7).verifying_key()],
		channel: "stable".into(),
		launcher_version: Version::new(1, 0, 0),
	})
	.unwrap();
	updater.clock = || 5_000;
	updater.client = Client::default().with_stall(Duration::from_secs(1));
	updater
}
