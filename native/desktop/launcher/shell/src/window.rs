use std::sync::Arc;

use tauri::{Manager, State, WebviewUrl, WebviewWindowBuilder, window::Color};

use crate::{
	system,
	view::{Command, Shared, Stage, View},
};

pub fn open(shared: &Shared) {
	let Some(app) = shared.app.get() else { return };
	if let Some(window) = app.get_webview_window("main") {
		let _ = window.unminimize();
		let _ = window.show();
		let _ = window.set_focus();
		return;
	}
	#[cfg(target_os = "macos")]
	let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);
	let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
		.title("Neighborly")
		.inner_size(640.0, 420.0)
		.min_inner_size(640.0, 420.0)
		.resizable(false)
		.maximizable(false)
		.center()
		.visible(false)
		.data_directory(shared.setup.root.join("webview"))
		.incognito(true)
		.on_navigation(|url| url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost"));
	#[cfg(target_os = "macos")]
	let builder = builder.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
	#[cfg(not(target_os = "macos"))]
	let builder = builder.decorations(false).shadow(true);
	match builder.build() {
		Ok(window) => {
			let is_dark = matches!(window.theme(), Ok(tauri::Theme::Dark));
			let _ = window.set_background_color(Some(if is_dark { Color(19, 22, 20, 255) } else { Color(250, 248, 244, 255) }));
		}
		Err(error) => shared.setup.log(&format!("no window: {error}")),
	}
}

pub fn hide(shared: &Shared) {
	let Some(app) = shared.app.get() else { return };
	if let Some(window) = app.get_webview_window("main") {
		let _ = window.destroy();
	}
	#[cfg(target_os = "macos")]
	let _ = app.set_activation_policy(tauri::ActivationPolicy::Accessory);
}

pub fn close(shared: &Shared) {
	let stage = shared.view().stage;
	if shared.running.lock().unwrap().is_some() || matches!(stage, Stage::Launching | Stage::Restored) {
		hide(shared);
	} else if stage != Stage::Removing {
		exit(shared);
	}
}

pub fn exit(shared: &Shared) {
	shared.setup.log("exit");
	match shared.app.get() {
		Some(app) => app.exit(0),
		None => std::process::exit(0),
	}
}

#[tauri::command]
pub fn read_view(shared: State<'_, Arc<Shared>>) -> View {
	shared.view()
}

#[tauri::command]
pub async fn act(shared: State<'_, Arc<Shared>>, action: String, value: Option<String>) -> Result<(), ()> {
	let value = value.unwrap_or_default();
	match action.as_str() {
		"Shown" => {
			if let Some(window) = shared.app.get().and_then(|app| app.get_webview_window("main")) {
				let _ = window.show();
				let _ = window.set_focus();
			}
		}
		"Close" => close(&shared),
		"Minimize" => {
			if let Some(window) = shared.app.get().and_then(|app| app.get_webview_window("main")) {
				let _ = window.minimize();
			}
		}
		"Retry" => shared.send(Command::Retry),
		"Check" => shared.send(Command::Check),
		"Repair" => shared.send(Command::Repair),
		"Restart" => shared.send(Command::Restart),
		"Uninstall" => shared.send(Command::Uninstall { is_profile_included: value == "Everything" }),
		"Language" if matches!(value.as_str(), "sk" | "en") => {
			shared.setup.save_language(&value);
			shared.update(|view| view.language = value);
		}
		"Autostart" => {
			if let Err(error) = system::set_autostart(&shared.setup, value == "On") {
				shared.setup.log(&format!("start on login: {error}"));
			}
			shared.update(|view| view.autostart = system::has_autostart());
		}
		_ => {}
	}
	Ok(())
}
