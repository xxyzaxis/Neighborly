use std::{
	fs, io,
	os::windows::{ffi::OsStrExt, process::CommandExt},
	path::{Path, PathBuf},
	process::Command,
};

use updater_core::Health;
use windows::{
	Win32::{
		Foundation::HWND,
		Storage::EnhancedStorage::PKEY_AppUserModel_ID,
		System::Com::{CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize, IPersistFile, StructuredStorage::PROPVARIANT},
		UI::{
			Shell::{IShellLinkW, PropertiesSystem::IPropertyStore, ShellExecuteW, ShellLink},
			WindowsAndMessaging::{IDOK, MB_ICONINFORMATION, MB_ICONWARNING, MB_OK, MB_OKCANCEL, MessageBoxW, SW_SHOWNORMAL},
		},
	},
	core::{HSTRING, Interface, PCWSTR},
};
use winreg::{RegKey, enums::HKEY_CURRENT_USER};

use super::{Requirement, launcher_program, remove};
use crate::settings::{Setup, version};

fn folder(name: &str) -> PathBuf {
	std::env::var_os(name).map_or_else(std::env::temp_dir, PathBuf::from)
}

fn shortcut() -> PathBuf {
	folder("APPDATA").join("Microsoft\\Windows\\Start Menu\\Programs\\Neighborly.lnk")
}

fn wide(path: &Path) -> Vec<u16> {
	path.as_os_str().encode_wide().chain([0]).collect()
}

pub fn default_root() -> PathBuf {
	folder("LOCALAPPDATA").join("Neighborly")
}

pub fn profile() -> Option<PathBuf> {
	std::env::var_os("APPDATA").map(|path| PathBuf::from(path).join("Neighborly"))
}

pub fn launcher_home(setup: &Setup) -> Option<PathBuf> {
	Some(setup.root.join("launcher\\Neighborly.exe"))
}

pub fn program(home: &Path) -> PathBuf {
	home.to_owned()
}

pub fn package(program: &Path) -> PathBuf {
	program.to_owned()
}

pub fn copy(from: &Path, to: &Path) -> io::Result<()> {
	fs::copy(from, to).map(|_| ())
}

fn write_shortcut(program: &Path) -> windows::core::Result<()> {
	unsafe {
		CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
		let outcome = (|| {
			let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
			let target = wide(program);
			link.SetPath(PCWSTR(target.as_ptr()))?;
			link.SetIconLocation(PCWSTR(target.as_ptr()), 0)?;
			let store: IPropertyStore = link.cast()?;
			store.SetValue(&PKEY_AppUserModel_ID, &PROPVARIANT::from("com.neighborly.desktop"))?;
			store.Commit()?;
			let file: IPersistFile = link.cast()?;
			file.Save(PCWSTR(wide(&shortcut()).as_ptr()), true)
		})();
		CoUninitialize();
		outcome
	}
}

fn write_registry(program: &Path, root: &Path) -> io::Result<()> {
	let user = RegKey::predef(HKEY_CURRENT_USER);
	let program = program.display();
	let (scheme, _) = user.create_subkey("Software\\Classes\\neighborly")?;
	scheme.set_value("", &"URL:Neighborly")?;
	scheme.set_value("URL Protocol", &"")?;
	let (command, _) = user.create_subkey("Software\\Classes\\neighborly\\shell\\open\\command")?;
	command.set_value("", &format!("\"{program}\" \"%1\""))?;
	let (entry, _) = user.create_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Neighborly")?;
	entry.set_value("DisplayName", &"Neighborly")?;
	entry.set_value("DisplayIcon", &program.to_string())?;
	entry.set_value("DisplayVersion", &version().to_string())?;
	entry.set_value("Publisher", &"Neighborly")?;
	entry.set_value("InstallLocation", &root.display().to_string())?;
	entry.set_value("UninstallString", &format!("\"{program}\" --uninstall"))?;
	entry.set_value("NoModify", &1u32)?;
	entry.set_value("NoRepair", &1u32)
}

pub fn integrate(setup: &Setup) {
	if !setup.is_adopting() {
		return;
	}
	let Some(program) = launcher_program(setup) else { return };
	if !shortcut().exists()
		&& let Err(error) = write_shortcut(&program)
	{
		setup.log(&format!("no shortcut: {error}"));
	}
	if let Err(error) = write_registry(&program, &setup.root) {
		setup.log(&format!("not registered: {error}"));
	}
	for entry in fs::read_dir(setup.root.join("launcher")).into_iter().flatten().flatten() {
		if entry.file_name().to_string_lossy().starts_with(".Neighborly.exe.old") {
			let _ = fs::remove_file(entry.path());
		}
	}
}

fn run_key() -> io::Result<RegKey> {
	RegKey::predef(HKEY_CURRENT_USER).create_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Run").map(|(key, _)| key)
}

pub fn has_autostart() -> bool {
	run_key().is_ok_and(|key| key.get_value::<String, _>("Neighborly").is_ok())
}

pub fn set_autostart(setup: &Setup, is_on: bool) -> io::Result<()> {
	let key = run_key()?;
	if !is_on {
		return match key.delete_value("Neighborly") {
			Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
			_ => Ok(()),
		};
	}
	let program = launcher_program(setup).ok_or(io::ErrorKind::NotFound)?;
	key.set_value("Neighborly", &format!("\"{}\" --hidden", program.display()))
}

pub fn unregister(setup: &Setup) {
	let _ = set_autostart(setup, false);
	if !setup.is_adopting() {
		return;
	}
	let _ = remove(&shortcut());
	let user = RegKey::predef(HKEY_CURRENT_USER);
	let _ = user.delete_subkey_all("Software\\Classes\\neighborly");
	let _ = user.delete_subkey_all("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Neighborly");
}

pub fn finish_uninstall(setup: &Setup) {
	let root = setup.root.display();
	let _ = Command::new("cmd.exe").raw_arg(format!("/D /C \"ping -n 4 127.0.0.1 >NUL & rmdir /S /Q \"{root}\"\"")).current_dir(std::env::temp_dir()).creation_flags(0x0800_0000).spawn();
}

pub fn missing_requirement() -> Option<Requirement> {
	tauri::webview_version().is_err().then_some(Requirement::WebView)
}

pub fn explain_requirement(requirement: Requirement) {
	let title = HSTRING::from("Neighborly");
	unsafe {
		match requirement {
			Requirement::Folder => {
				let text = HSTRING::from("Neighborly cannot use its folder. Check that your disk is not full, then try again.");
				MessageBoxW(None, &text, &title, MB_OK | MB_ICONWARNING);
			}
			Requirement::WebView => {
				let text = HSTRING::from("Neighborly needs Microsoft Edge WebView2, a free part of Windows that is missing on this computer. Select OK to open the download page, install it, then start Neighborly again.");
				if MessageBoxW(None, &text, &title, MB_OKCANCEL | MB_ICONINFORMATION) == IDOK {
					ShellExecuteW(None::<HWND>, &HSTRING::from("open"), &HSTRING::from("https://go.microsoft.com/fwlink/p/?LinkId=2124703"), None, None, SW_SHOWNORMAL);
				}
			}
		}
	}
}

pub fn start_problem(_health: &Health) -> Option<&'static str> {
	None
}
