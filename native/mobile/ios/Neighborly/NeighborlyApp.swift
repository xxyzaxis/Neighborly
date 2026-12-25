import SwiftUI

@main
struct NeighborlyApp: App {
	var body: some Scene {
		WindowGroup {
			SiteScreen()
		}
		.commands {
			SiteCommands()
		}
	}
}

struct SiteCommands: Commands {
	@FocusedObject private var site: SiteModel?

	var body: some Commands {
		CommandGroup(after: .toolbar) {
			Button("Reload") { site?.reload() }
				.keyboardShortcut("r")
				.disabled(site == nil)
			Button("Back") { site?.webView.goBack() }
				.keyboardShortcut("[")
				.disabled(site?.canGoBack != true)
			Button("Forward") { site?.webView.goForward() }
				.keyboardShortcut("]")
				.disabled(site?.canGoForward != true)
			Button("Home") { site?.openHome() }
				.keyboardShortcut("h", modifiers: [.command, .shift])
				.disabled(site == nil)
		}
	}
}
