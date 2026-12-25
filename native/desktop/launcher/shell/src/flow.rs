use std::{
	ffi::OsString,
	process::Child,
	sync::{
		Arc,
		atomic::{AtomicBool, Ordering},
		mpsc::{Receiver, RecvTimeoutError},
	},
	thread,
	time::{Duration, Instant},
};

use updater_core::{Error, Health, LauncherUpdate, Phase, Progress, Start, Updater, Version, spawn_app, wait_healthy};

use crate::{
	system,
	view::{Command, Shared, Stage},
	window,
};

struct Meter<'a> {
	shared: &'a Shared,
	phase: Option<Phase>,
	drawn: Instant,
	sampled: Instant,
	sample: u64,
	speed: f64,
}

impl<'a> Meter<'a> {
	fn new(shared: &'a Shared) -> Self {
		let now = Instant::now();
		Self { shared, phase: None, drawn: now, sampled: now, sample: 0, speed: 0.0 }
	}

	fn draw(&mut self, progress: Progress) {
		let now = Instant::now();
		if self.phase != Some(progress.phase) {
			self.phase = Some(progress.phase);
			self.sampled = now;
			self.sample = progress.done;
			self.speed = 0.0;
			self.shared.show(match progress.phase {
				Phase::Downloading => Stage::Downloading,
				Phase::Verifying => Stage::Verifying,
				Phase::Installing => Stage::Installing,
			});
		} else if now - self.drawn < Duration::from_millis(100) && progress.done < progress.total {
			return;
		}
		self.drawn = now;
		if progress.done < self.sample {
			self.sample = progress.done;
			self.sampled = now;
		}
		let elapsed = (now - self.sampled).as_secs_f64();
		if elapsed >= 0.5 {
			let fresh = (progress.done - self.sample) as f64 / elapsed;
			self.speed = if self.speed == 0.0 { fresh } else { self.speed * 0.7 + fresh * 0.3 };
			self.sample = progress.done;
			self.sampled = now;
		}
		let speed = self.speed;
		self.shared.update(|view| {
			view.done = progress.done;
			view.total = progress.total;
			view.speed = speed;
			view.remaining = (speed > 1024.0).then(|| (progress.total.saturating_sub(progress.done) as f64 / speed).ceil() as u64);
		});
	}
}

struct Running {
	version: Version,
	has_exited: Arc<AtomicBool>,
}

enum Next {
	Start,
	Leave,
}

pub fn receive(shared: &Arc<Shared>, arguments: Vec<String>) {
	let mut links: Vec<String> = arguments.iter().filter(|argument| argument.starts_with("neighborly://")).cloned().collect();
	if arguments.iter().any(|argument| argument == "--uninstall") {
		shared.update(|view| view.is_settings_open = true);
		window::open(shared);
		return;
	}
	if arguments.iter().any(|argument| argument == "--check") {
		window::open(shared);
		shared.send(Command::Check);
		return;
	}
	let running = {
		let running = shared.running.lock().unwrap();
		if running.is_none() {
			shared.links.lock().unwrap().append(&mut links);
		}
		running.clone()
	};
	match running {
		Some(entry) => {
			let mut all: Vec<OsString> = shared.setup.app_arguments();
			all.extend(links.into_iter().map(OsString::from));
			tell(shared, &entry, &all);
		}
		None => {
			if !arguments.iter().any(|argument| argument == "--hidden") {
				window::open(shared);
			}
		}
	}
}

fn tell(shared: &Shared, entry: &std::path::Path, arguments: &[OsString]) {
	match spawn_app(entry, arguments) {
		Ok(mut child) => {
			thread::spawn(move || child.wait());
		}
		Err(error) => shared.setup.log(&format!("cannot reach the app: {error}")),
	}
}

fn tell_running(shared: &Shared, argument: String) {
	if let Some(entry) = shared.running.lock().unwrap().clone() {
		let mut all = shared.setup.app_arguments();
		all.push(argument.into());
		tell(shared, &entry, &all);
	}
}

fn fail(shared: &Shared, code: &str, error: Option<&Error>) {
	shared.show(Stage::Failed);
	shared.setup.log(&format!("failed {code}{}", error.map_or(String::new(), |error| format!(": {error}"))));
	let (needed, available) = if let Some(Error::Space { needed, available }) = error { (*needed, *available) } else { (0, 0) };
	shared.update(|view| {
		view.code = Some(code.to_owned());
		view.needed = needed;
		view.available = available;
	});
}

fn refresh(shared: &Shared, updater: &mut Updater, running: Option<&Running>, is_visible: bool) -> updater_core::Result<Option<Version>> {
	if is_visible {
		shared.show(Stage::Checking);
	}
	let check = updater.check()?;
	let mut meter = Meter::new(shared);
	let mut progress = |progress: Progress| {
		if is_visible {
			meter.draw(progress);
		}
		running.is_none_or(|running| !running.has_exited.load(Ordering::Relaxed))
	};
	if let Some(update) = &check.launcher
		&& (update.is_required || running.is_some())
	{
		match renew_launcher(shared, updater, update, &mut progress) {
			Ok(true) if running.is_none() => {
				system::restart_launcher(shared);
				return Err(Error::Canceled);
			}
			Ok(_) => {}
			Err(error) => shared.setup.log(&format!("launcher update: {error}")),
		}
	}
	let Some(release) = check.release else { return Ok(None) };
	shared.update(|view| view.target = Some(release.version.to_string()));
	updater.install(&release, running.map(|running| &running.version), &mut progress)?;
	shared.setup.log(&format!("installed {}", release.version));
	Ok(Some(release.version))
}

fn renew_launcher(shared: &Shared, updater: &mut Updater, update: &LauncherUpdate, progress: &mut dyn FnMut(Progress) -> bool) -> updater_core::Result<bool> {
	let Some(target) = system::launcher_home(&shared.setup) else { return Ok(false) };
	let entry = updater.obtain_launcher(update, progress)?;
	if !system::is_working_launcher(&entry, &update.version) {
		return Err(Error::Format("the new launcher does not run".into()));
	}
	system::swap_launcher(&target, &entry, &update.artifact.entry, &update.version)?;
	updater.config.launcher_version = update.version.clone();
	shared.setup.log(&format!("launcher {}", update.version));
	Ok(true)
}

fn sync_installed(shared: &Shared, updater: &Updater) {
	let installed = updater.installed().map(ToString::to_string);
	shared.update(|view| view.installed = installed);
}

pub fn run(shared: &Arc<Shared>, commands: &Receiver<Command>, arguments: Vec<String>) {
	let is_hidden = arguments.iter().any(|argument| argument == "--hidden");
	let mut is_checking = arguments.iter().any(|argument| argument == "--check");
	shared.links.lock().unwrap().extend(arguments.iter().filter(|argument| argument.starts_with("neighborly://")).cloned());
	let mut updater = loop {
		match shared.setup.config().and_then(Updater::open) {
			Ok(updater) => break updater,
			Err(error) => {
				window::open(shared);
				fail(shared, error.code(), Some(&error));
				if !wait(shared, commands) {
					return;
				}
			}
		}
	};
	if let Some(limited) = shared.setup.free_space() {
		updater.free_space = limited;
	}
	sync_installed(shared, &updater);
	if arguments.iter().any(|argument| argument == "--uninstall") {
		shared.update(|view| view.is_settings_open = true);
		shared.show(Stage::Current);
		window::open(shared);
		is_checking = false;
		if !wait(shared, commands) {
			return;
		}
	}
	if !is_hidden || updater.installed().is_none() {
		window::open(shared);
	}
	loop {
		if updater.must_update() || is_checking {
			is_checking = false;
			let is_installed = updater.installed().is_some();
			if is_installed && !is_hidden {
				window::open(shared);
			}
			match refresh(shared, &mut updater, None, true) {
				Ok(_) => sync_installed(shared, &updater),
				Err(Error::Canceled) => return window::exit(shared),
				Err(error) if is_installed => {
					shared.setup.log(&format!("starting the installed version: {error}"));
					if matches!(error, Error::Offline(_) | Error::Server(_)) {
						shared.show(Stage::Offline);
						thread::sleep(Duration::from_millis(1800));
					}
				}
				Err(error) => {
					fail(shared, error.code(), Some(&error));
					if !wait(shared, commands) {
						return;
					}
					continue;
				}
			}
		}
		match launch(shared, &mut updater, commands, is_hidden) {
			Next::Start => {}
			Next::Leave => return window::exit(shared),
		}
	}
}

fn wait(shared: &Arc<Shared>, commands: &Receiver<Command>) -> bool {
	loop {
		match commands.recv() {
			Ok(Command::Retry | Command::Check | Command::Repair) => return true,
			Ok(Command::Uninstall { is_profile_included }) => {
				remove(shared, is_profile_included);
				return false;
			}
			Ok(_) => {}
			Err(_) => return false,
		}
	}
}

fn launch(shared: &Arc<Shared>, updater: &mut Updater, commands: &Receiver<Command>, is_hidden: bool) -> Next {
	if shared.view().stage != Stage::Restored {
		shared.show(Stage::Launching);
	}
	let start = match updater.begin_start() {
		Ok(start) => start,
		Err(error) => {
			fail(shared, error.code(), Some(&error));
			return after_failure(shared, updater, commands);
		}
	};
	let mut arguments = shared.setup.app_arguments();
	arguments.extend(start.arguments.iter().cloned());
	arguments.push(format!("--launcher-pid={}", std::process::id()).into());
	if let Some(home) = system::launcher_program(&shared.setup) {
		let mut text = OsString::from("--launcher=");
		text.push(home);
		arguments.push(text);
	}
	if is_hidden {
		arguments.push("--hidden".into());
	}
	arguments.extend(shared.links.lock().unwrap().drain(..).map(OsString::from));
	shared.setup.log(&format!("start {}", start.version));
	let outcome = spawn_app(&start.entry, &arguments).map(|mut child| {
		let health = wait_healthy(&mut child, &start, Duration::from_secs(60));
		(child, health)
	});
	match outcome {
		Ok((child, health @ (Health::Ready | Health::HandedOver))) => {
			shared.setup.log(&format!("{health:?} {}", start.version));
			if health == Health::Ready
				&& let Err(error) = updater.confirm_start(&start.version)
			{
				shared.setup.log(&format!("cannot save: {error}"));
			}
			accompany(shared, updater, commands, child, &start, health == Health::Ready)
		}
		Ok((_, Health::Exited(Some(75)))) => Next::Start,
		Ok((_, Health::Exited(Some(0)))) => {
			shared.setup.log(&format!("closed while starting {}", start.version));
			Next::Leave
		}
		outcome => {
			let code = match &outcome {
				Ok((_, health)) => {
					shared.setup.log(&format!("{health:?} {}", start.version));
					system::start_problem(health)
				}
				Err(error) => {
					shared.setup.log(&format!("cannot start {}: {error}", start.version));
					"start"
				}
			};
			match updater.fail_start() {
				Ok(Some(version)) => {
					sync_installed(shared, updater);
					shared.update(|view| view.target = Some(start.version.to_string()));
					shared.show(Stage::Restored);
					shared.setup.log(&format!("rolled back to {version}"));
					thread::sleep(Duration::from_millis(2500));
					Next::Start
				}
				_ => {
					window::open(shared);
					fail(shared, code, None);
					after_failure(shared, updater, commands)
				}
			}
		}
	}
}

fn after_failure(shared: &Arc<Shared>, updater: &mut Updater, commands: &Receiver<Command>) -> Next {
	loop {
		match commands.recv() {
			Ok(Command::Retry | Command::Check) => return Next::Start,
			Ok(Command::Repair) => {
				if repair(shared, updater) {
					return Next::Start;
				}
			}
			Ok(Command::Uninstall { is_profile_included }) => {
				remove(shared, is_profile_included);
				return Next::Leave;
			}
			Ok(_) => {}
			Err(_) => return Next::Leave,
		}
	}
}

fn repair(shared: &Shared, updater: &mut Updater) -> bool {
	shared.show(Stage::Checking);
	let mut meter = Meter::new(shared);
	let outcome = updater.repair_release().and_then(|release| {
		updater.install(&release, None, &mut |progress| {
			meter.draw(progress);
			true
		})
	});
	sync_installed(shared, updater);
	match outcome {
		Ok(()) => true,
		Err(error) => {
			fail(shared, error.code(), Some(&error));
			false
		}
	}
}

fn accompany(shared: &Arc<Shared>, updater: &mut Updater, commands: &Receiver<Command>, mut child: Child, start: &Start, is_parent: bool) -> Next {
	let waiting: Vec<String> = {
		let mut running = shared.running.lock().unwrap();
		*running = Some(start.entry.clone());
		shared.links.lock().unwrap().drain(..).collect()
	};
	if !waiting.is_empty() {
		let mut all = shared.setup.app_arguments();
		all.extend(waiting.into_iter().map(OsString::from));
		tell(shared, &start.entry, &all);
	}
	window::hide(shared);
	shared.update(|view| view.stage = Stage::Current);
	let running = Running { version: start.version.clone(), has_exited: Arc::new(AtomicBool::new(false)) };
	if is_parent {
		let (shared, has_exited) = (shared.clone(), running.has_exited.clone());
		thread::spawn(move || {
			let code = child.wait().ok().and_then(|status| status.code());
			has_exited.store(true, Ordering::Relaxed);
			shared.send(Command::Exited(code));
		});
	}
	let quick = cfg!(debug_assertions) && std::env::var_os("NEIGHBORLY_QUICK").is_some();
	let mut due = Instant::now() + Duration::from_secs(if quick { 0 } else { 8 });
	let next = loop {
		let command = match commands.recv_timeout(due.saturating_duration_since(Instant::now())) {
			Ok(command) => command,
			Err(RecvTimeoutError::Timeout) => {
				let outcome = refresh(shared, updater, Some(&running), false);
				due = Instant::now() + Duration::from_secs(if outcome.is_ok() { 6 * 3600 } else { 1800 } + u64::from(std::process::id() % 1800));
				match outcome {
					Ok(Some(version)) => tell_running(shared, format!("--update-ready={version}")),
					Ok(None) => shared.setup.log("no update"),
					Err(error) => shared.setup.log(&format!("background check: {error}")),
				}
				if !is_parent {
					break Next::Leave;
				}
				continue;
			}
			Err(RecvTimeoutError::Disconnected) => break Next::Leave,
		};
		match command {
			Command::Exited(Some(75)) => break Next::Start,
			Command::Exited(_) => break Next::Leave,
			Command::Check | Command::Retry => match refresh(shared, updater, Some(&running), true) {
				Ok(_) if updater.installed() != Some(&running.version) => {
					let version = updater.installed().map(ToString::to_string).unwrap_or_default();
					shared.show(Stage::UpdateReady);
					shared.update(|view| view.target = Some(version.clone()));
					tell_running(shared, format!("--update-ready={version}"));
				}
				Ok(_) => shared.show(Stage::Current),
				Err(Error::Canceled) => {}
				Err(error) => fail(shared, error.code(), Some(&error)),
			},
			Command::Restart => tell_running(shared, "--quit-for-update".into()),
			Command::Repair | Command::Uninstall { .. } => {
				tell_running(shared, "--quit".into());
				let deadline = Instant::now() + Duration::from_secs(10);
				while is_parent && !running.has_exited.load(Ordering::Relaxed) && Instant::now() < deadline {
					thread::sleep(Duration::from_millis(100));
				}
				while commands.try_recv().is_ok() {}
				if let Command::Uninstall { is_profile_included } = command {
					remove(shared, is_profile_included);
					break Next::Leave;
				}
				break if repair(shared, updater) { Next::Start } else { after_failure(shared, updater, commands) };
			}
		}
	};
	*shared.running.lock().unwrap() = None;
	if matches!(next, Next::Start) {
		sync_installed(shared, updater);
		window::open(shared);
	}
	next
}

fn remove(shared: &Shared, is_profile_included: bool) {
	shared.show(Stage::Removing);
	*shared.running.lock().unwrap() = None;
	let outcome = system::uninstall(&shared.setup, is_profile_included);
	match outcome {
		Ok(()) => {
			shared.update(|view| {
				view.stage = Stage::Removed;
				view.is_settings_open = false;
			});
			thread::sleep(Duration::from_secs(4));
			system::finish_uninstall(&shared.setup);
			if let Some(app) = shared.app.get() {
				app.exit(0);
			}
		}
		Err(error) => fail(shared, "disk", Some(&Error::Io(error))),
	}
}
