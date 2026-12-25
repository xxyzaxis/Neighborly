use std::{fs, io::Write, path::Path, thread, time::Duration};

fn main() {
	let arguments: Vec<String> = std::env::args().skip(1).collect();
	let folder = std::env::current_exe().unwrap().parent().unwrap().to_path_buf();
	let version = fs::read_to_string(folder.join("version.txt")).unwrap_or_default();
	let value = |name: &str| arguments.iter().find_map(|argument| argument.strip_prefix(name));
	if let Ok(log) = std::env::var("NEIGHBORLY_STUB_LOG") {
		let mut file = fs::OpenOptions::new().create(true).append(true).open(log).unwrap();
		writeln!(file, "{} {}", version.trim(), arguments.join(" ")).unwrap();
	}
	if folder.join("crash").exists() {
		std::process::exit(3);
	}
	if std::env::var_os("NEIGHBORLY_STUB_QUITS").is_some() {
		return;
	}
	if let (Some(marker), Some(token)) = (value("--health-marker="), value("--health-token=")) {
		let draft = format!("{marker}.tmp");
		fs::write(&draft, format!("{{\"Token\":\"{token}\",\"State\":\"Ready\",\"Version\":\"{}\"}}", version.trim())).unwrap();
		fs::rename(draft, Path::new(marker)).unwrap();
	} else {
		return;
	}
	let life = std::env::var("NEIGHBORLY_STUB_SECONDS").ok().and_then(|text| text.parse().ok()).unwrap_or(2);
	thread::sleep(Duration::from_secs(life));
}
