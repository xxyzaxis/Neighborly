use std::{
	fs::{self, File, OpenOptions},
	io::{Read, Seek, SeekFrom, Write},
	path::Path,
	sync::mpsc::{Receiver, RecvTimeoutError, sync_channel},
	thread,
	time::{Duration, Instant},
};

use sha2::{Digest, Sha256};
use ureq::{
	Agent,
	tls::{RootCerts, TlsConfig},
};
use url::Url;

use crate::{Error, Result, files::to_hex};

#[derive(Clone)]
pub struct Client {
	secure: Agent,
	local: Agent,
	stall: Duration,
}

enum Piece {
	Head { status: u16, range: Option<String> },
	Data(Vec<u8>),
	End,
	Failed(Error),
}

fn is_local(url: &Url) -> bool {
	cfg!(debug_assertions) && url.scheme() == "http" && matches!(url.host_str(), Some("localhost" | "127.0.0.1"))
}

fn classify(error: ureq::Error) -> Error {
	match error {
		ureq::Error::RequireHttpsOnly(url) => Error::Insecure(url),
		ureq::Error::StatusCode(status) => Error::Server(status),
		other => Error::Offline(other.to_string()),
	}
}

impl Default for Client {
	fn default() -> Self {
		let base = || {
			Agent::config_builder()
				.http_status_as_error(false)
				.max_redirects(5)
				.user_agent("neighborly-launcher")
				.timeout_connect(Some(Duration::from_secs(10)))
				.timeout_recv_response(Some(Duration::from_secs(20)))
		};
		Self {
			secure: base().https_only(true).tls_config(TlsConfig::builder().root_certs(RootCerts::PlatformVerifier).build()).build().into(),
			local: base().max_redirects(0).proxy(None).build().into(),
			stall: Duration::from_secs(20),
		}
	}
}

impl Client {
	pub fn with_stall(mut self, stall: Duration) -> Self {
		self.stall = stall;
		self
	}

	fn agent(&self, url: &Url) -> Result<&Agent> {
		match url.scheme() {
			"https" => Ok(&self.secure),
			_ if is_local(url) => Ok(&self.local),
			_ => Err(Error::Insecure(url.to_string())),
		}
	}

	pub fn fetch(&self, url: &Url, limit: u64) -> Result<Vec<u8>> {
		let response = self
			.agent(url)?
			.get(url.as_str())
			.header("Cache-Control", "no-cache")
			.config()
			.timeout_global(Some(Duration::from_secs(20)))
			.build()
			.call()
			.map_err(classify)?;
		if response.status() != 200 {
			return Err(Error::Server(response.status().as_u16()));
		}
		let mut bytes = Vec::new();
		response.into_body().into_reader().take(limit + 1).read_to_end(&mut bytes).map_err(|error| Error::Offline(error.to_string()))?;
		if bytes.len() as u64 > limit { Err(Error::Format("too large".into())) } else { Ok(bytes) }
	}

	fn stream(&self, url: &Url, from: u64) -> Result<Receiver<Piece>> {
		let agent = self.agent(url)?.clone();
		let address = url.to_string();
		let (sender, receiver) = sync_channel(16);
		thread::spawn(move || {
			let mut request = agent.get(&address);
			if from > 0 {
				request = request.header("Range", format!("bytes={from}-"));
			}
			let response = match request.call() {
				Ok(response) => response,
				Err(error) => {
					let _ = sender.send(Piece::Failed(classify(error)));
					return;
				}
			};
			let range = response.headers().get("content-range").and_then(|value| value.to_str().ok()).map(str::to_owned);
			if sender.send(Piece::Head { status: response.status().as_u16(), range }).is_err() {
				return;
			}
			let mut reader = response.into_body().into_reader();
			loop {
				let mut buffer = vec![0u8; 64 * 1024];
				let piece = match reader.read(&mut buffer) {
					Ok(0) => Piece::End,
					Ok(count) => {
						buffer.truncate(count);
						Piece::Data(buffer)
					}
					Err(error) => Piece::Failed(Error::Offline(error.to_string())),
				};
				let is_last = !matches!(piece, Piece::Data(_));
				if sender.send(piece).is_err() || is_last {
					return;
				}
			}
		});
		Ok(receiver)
	}
}

fn is_expected_range(range: Option<&str>, from: u64, size: u64) -> bool {
	range.is_some_and(|range| range.strip_prefix(&format!("bytes {from}-")).is_some_and(|rest| rest.ends_with(&format!("/{size}"))))
}

pub fn download(client: &Client, url: &Url, size: u64, path: &Path, progress: &mut dyn FnMut(u64) -> bool) -> Result<()> {
	if let Some(parent) = path.parent() {
		fs::create_dir_all(parent)?;
	}
	let mut file = OpenOptions::new().create(true).truncate(false).write(true).open(path)?;
	let mut best = file.metadata()?.len();
	let mut failures = 0u32;
	loop {
		if file.metadata()?.len() > size {
			file.set_len(0)?;
		}
		let error = match attempt(client, url, size, &mut file, progress) {
			Ok(()) => {
				file.sync_all()?;
				return Ok(());
			}
			Err(error @ Error::Offline(_)) => error,
			Err(error @ Error::Server(status)) if status == 429 || status >= 500 => error,
			Err(error) => return Err(error),
		};
		let reached = file.metadata()?.len();
		if reached > best {
			best = reached;
			failures = 0;
		}
		failures += 1;
		if failures > 4 {
			return Err(error);
		}
		let resume = Instant::now() + Duration::from_millis(250 << failures);
		while Instant::now() < resume {
			if !progress(reached) {
				return Err(Error::Canceled);
			}
			thread::sleep(Duration::from_millis(100));
		}
	}
}

fn attempt(client: &Client, url: &Url, size: u64, file: &mut File, progress: &mut dyn FnMut(u64) -> bool) -> Result<()> {
	let mut done = file.metadata()?.len();
	if done == size {
		return if progress(done) { Ok(()) } else { Err(Error::Canceled) };
	}
	file.seek(SeekFrom::Start(done))?;
	let pieces = client.stream(url, done)?;
	let mut heard = Instant::now();
	loop {
		if !progress(done) {
			return Err(Error::Canceled);
		}
		let piece = match pieces.recv_timeout(Duration::from_millis(200)) {
			Ok(piece) => piece,
			Err(RecvTimeoutError::Timeout) if heard.elapsed() < client.stall => continue,
			Err(_) => return Err(Error::Offline("the connection stalled".into())),
		};
		heard = Instant::now();
		match piece {
			Piece::Head { status: 206, range } if is_expected_range(range.as_deref(), done, size) => {}
			Piece::Head { status: 200, .. } => {
				file.set_len(0)?;
				file.seek(SeekFrom::Start(0))?;
				done = 0;
			}
			Piece::Head { status: 206 | 416, .. } => {
				file.set_len(0)?;
				return Err(Error::Offline("the server restarted the download".into()));
			}
			Piece::Head { status, .. } => return Err(Error::Server(status)),
			Piece::Data(bytes) => {
				done += bytes.len() as u64;
				if done > size {
					file.set_len(0)?;
					return Err(Error::Corrupt);
				}
				file.write_all(&bytes)?;
			}
			Piece::End if done == size => {
				progress(done);
				return Ok(());
			}
			Piece::End => return Err(Error::Offline("the connection ended early".into())),
			Piece::Failed(error) => return Err(error),
		}
	}
}

pub fn hash_file(path: &Path, progress: &mut dyn FnMut(u64) -> bool) -> Result<String> {
	let mut file = File::open(path)?;
	let mut hasher = Sha256::new();
	let mut buffer = vec![0u8; 256 * 1024];
	let mut done = 0;
	loop {
		let count = file.read(&mut buffer)?;
		if count == 0 {
			return Ok(to_hex(&hasher.finalize()));
		}
		hasher.update(&buffer[..count]);
		done += count as u64;
		if !progress(done) {
			return Err(Error::Canceled);
		}
	}
}
