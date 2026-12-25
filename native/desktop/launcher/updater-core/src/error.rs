use std::{fmt, io};

pub type Result<T> = std::result::Result<T, Error>;

#[derive(Debug)]
pub enum Error {
	Offline(String),
	Server(u16),
	Insecure(String),
	Signature,
	Expired,
	Downgrade,
	Format(String),
	NoRelease,
	Corrupt,
	Unsafe(String),
	Space { needed: u64, available: u64 },
	Canceled,
	Io(io::Error),
}

impl Error {
	pub fn code(&self) -> &'static str {
		match self {
			Self::Offline(_) => "offline",
			Self::Server(_) => "server",
			Self::Insecure(_) => "insecure",
			Self::Signature => "signature",
			Self::Expired => "expired",
			Self::Downgrade => "downgrade",
			Self::Format(_) => "format",
			Self::NoRelease => "no_release",
			Self::Corrupt => "corrupt",
			Self::Unsafe(_) => "unsafe",
			Self::Space { .. } => "space",
			Self::Canceled => "canceled",
			Self::Io(_) => "disk",
		}
	}
}

impl fmt::Display for Error {
	fn fmt(&self, out: &mut fmt::Formatter<'_>) -> fmt::Result {
		match self {
			Self::Offline(reason) => write!(out, "no connection: {reason}"),
			Self::Server(status) => write!(out, "the server answered {status}"),
			Self::Insecure(url) => write!(out, "refused an insecure address: {url}"),
			Self::Signature => out.write_str("the update signature is not valid"),
			Self::Expired => out.write_str("the update information has expired"),
			Self::Downgrade => out.write_str("the server offered older update information"),
			Self::Format(reason) => write!(out, "unreadable update information: {reason}"),
			Self::NoRelease => out.write_str("no release for this computer"),
			Self::Corrupt => out.write_str("the download does not match its signed hash"),
			Self::Unsafe(reason) => write!(out, "unsafe archive: {reason}"),
			Self::Space { needed, available } => write!(out, "not enough space: {needed} needed, {available} available"),
			Self::Canceled => out.write_str("canceled"),
			Self::Io(error) => write!(out, "disk: {error}"),
		}
	}
}

impl std::error::Error for Error {}

impl From<io::Error> for Error {
	fn from(error: io::Error) -> Self {
		match error.kind() {
			io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded => Self::Space { needed: 0, available: 0 },
			_ => Self::Io(error),
		}
	}
}
