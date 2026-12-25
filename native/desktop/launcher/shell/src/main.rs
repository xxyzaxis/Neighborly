#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod flow;
mod settings;
mod system;
mod view;
mod window;

use std::sync::{Arc, mpsc::channel};

use tauri::{RunEvent, WindowEvent};
use updater_core::{Claim, claim};

use crate::{settings::Setup, view::Shared};

fn main() {
	let arguments: Vec<String> = std::env::args().skip(1).collect();
	if arguments.iter().any(|argument| argument == "--self-check") {
		println!("{}", settings::version());
		return;
	}
	let setup = Setup::read();
	if let Some(problem) = system::missing_requirement() {
		system::explain_requirement(problem);
		return;
	}
	let is_replacing = arguments.iter().any(|argument| argument == "--replacing");
	let mut outcome = claim(&setup.root, &arguments);
	for _ in 0..50 {
		if !is_replacing || !matches!(outcome, Ok(Claim::Second { .. })) {
			break;
		}
		std::thread::sleep(std::time::Duration::from_millis(200));
		outcome = claim(&setup.root, &arguments);
	}
	let instance = match outcome {
		Ok(Claim::First(instance)) => instance,
		Ok(Claim::Second { .. }) => return,
		Err(error) => {
			setup.log(&format!("cannot use {}: {error}", setup.root.display()));
			system::explain_requirement(system::Requirement::Folder);
			return;
		}
	};
	if let Some(home) = system::adopt(&setup) {
		instance.release();
		if !system::start_launcher(&home, &arguments) {
			setup.log("the installed launcher did not start");
		}
		return;
	}
	system::integrate(&setup);

	let (sender, receiver) = channel();
	let shared = Arc::new(Shared::new(setup, sender));
	let listening = shared.clone();
	if let Err(error) = instance.listen(move |arguments| flow::receive(&listening, arguments)) {
		shared.setup.log(&format!("cannot listen: {error}"));
	}

	let for_setup = shared.clone();
	let mut context = tauri::generate_context!();
	context.config_mut().app.windows.clear();
	let app = tauri::Builder::default()
		.manage(shared.clone())
		.invoke_handler(tauri::generate_handler![window::read_view, window::act])
		.setup(move |app| {
			let _ = for_setup.app.set(app.handle().clone());
			if let Some(view) = settings::preview() {
				for_setup.update(|current| *current = view);
				window::open(&for_setup);
			} else {
				std::thread::spawn(move || flow::run(&for_setup, &receiver, arguments));
			}
			Ok(())
		})
		.build(context)
		.expect("the window system is available");
	app.run(move |_, event| match event {
		RunEvent::ExitRequested { code: None, api, .. } => api.prevent_exit(),
		RunEvent::WindowEvent { event: WindowEvent::CloseRequested { api, .. }, .. } => {
			api.prevent_close();
			window::close(&shared);
		}
		#[cfg(target_os = "macos")]
		RunEvent::Opened { urls } => flow::receive(&shared, urls.iter().map(ToString::to_string).collect()),
		#[cfg(target_os = "macos")]
		RunEvent::Reopen { .. } => flow::receive(&shared, Vec::new()),
		_ => {}
	});
	drop(instance);
}
