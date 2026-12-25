use std::{
	fs::{self, File, OpenOptions, TryLockError},
	io::{BufRead, BufReader, Read, Write},
	net::{Ipv4Addr, TcpListener, TcpStream},
	path::Path,
	time::Duration,
};

use serde::{Deserialize, Serialize};

use crate::{Result, files::random_hex, write_atomic};

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Door {
	port: u16,
	token: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Message {
	token: String,
	arguments: Vec<String>,
}

pub struct Instance {
	lock: File,
	listener: TcpListener,
	token: String,
}

pub enum Claim {
	First(Instance),
	Second { is_delivered: bool },
}

pub fn claim(root: &Path, arguments: &[String]) -> Result<Claim> {
	fs::create_dir_all(root)?;
	let lock = OpenOptions::new().create(true).truncate(false).write(true).open(root.join("launcher.lock"))?;
	match lock.try_lock() {
		Ok(()) => {}
		Err(TryLockError::WouldBlock) => return Ok(Claim::Second { is_delivered: deliver(root, arguments).is_some() }),
		Err(TryLockError::Error(error)) => return Err(error.into()),
	}
	let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
	let door = Door { port: listener.local_addr()?.port(), token: random_hex(16) };
	let path = root.join("launcher.door");
	write_atomic(&path, &serde_json::to_vec(&door).expect("door serializes"))?;
	#[cfg(unix)]
	{
		use std::os::unix::fs::PermissionsExt;
		fs::set_permissions(&path, fs::Permissions::from_mode(0o600))?;
	}
	Ok(Claim::First(Instance { lock, listener, token: door.token }))
}

fn deliver(root: &Path, arguments: &[String]) -> Option<()> {
	let door: Door = serde_json::from_slice(&fs::read(root.join("launcher.door")).ok()?).ok()?;
	let mut stream = TcpStream::connect_timeout(&(Ipv4Addr::LOCALHOST, door.port).into(), Duration::from_secs(2)).ok()?;
	stream.set_read_timeout(Some(Duration::from_secs(3))).ok()?;
	let mut line = serde_json::to_vec(&Message { token: door.token, arguments: arguments.to_vec() }).ok()?;
	line.push(b'\n');
	stream.write_all(&line).ok()?;
	let mut answer = [0u8; 2];
	stream.read_exact(&mut answer).ok()?;
	(&answer == b"ok").then_some(())
}

impl Instance {
	pub fn listen(&self, receive: impl Fn(Vec<String>) + Send + 'static) -> Result<()> {
		let listener = self.listener.try_clone()?;
		let token = self.token.clone();
		std::thread::spawn(move || {
			for mut stream in listener.incoming().flatten() {
				let _ = stream.set_read_timeout(Some(Duration::from_secs(1)));
				let mut line = String::new();
				if BufReader::new((&stream).take(16 * 1024)).read_line(&mut line).is_err() {
					continue;
				}
				let Ok(message) = serde_json::from_str::<Message>(&line) else { continue };
				if message.token != token {
					continue;
				}
				let _ = stream.write_all(b"ok");
				receive(message.arguments);
			}
		});
		Ok(())
	}

	pub fn release(self) {
		let _ = self.lock.unlock();
	}
}
