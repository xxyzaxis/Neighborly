import SwiftUI
import WebKit

struct SiteScreen: View {
	@StateObject private var site = SiteModel()
	@Environment(\.colorScheme) private var colorScheme

	var body: some View {
		ZStack(alignment: .top) {
			barColor.ignoresSafeArea()
			SiteView(webView: site.webView)
				.ignoresSafeArea(.keyboard)
				.opacity(site.problem == nil ? 1 : 0)
				.accessibilityHidden(site.problem != nil)
			if let problem = site.problem {
				ProblemView(problem: problem, canGoBack: site.canGoBack, retry: site.retry, goBack: { site.webView.goBack() })
			} else if site.isLoading {
				ProgressView(value: site.progress)
					.progressViewStyle(.linear)
					.tint(Color("Brand"))
					.accessibilityHidden(true)
			}
		}
		.focusedSceneObject(site)
		.onOpenURL(perform: site.open)
		.onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
			if let url = activity.webpageURL { site.open(url) }
		}
		.sheet(item: $site.download) { download in
			ShareSheet(items: [download.file])
		}
	}

	private var barColor: Color {
		guard site.problem == nil, let theme = site.theme, theme.isDark == (colorScheme == .dark) else { return Color("Canvas") }
		return theme.canvas
	}
}

struct SiteView: UIViewRepresentable {
	let webView: WKWebView

	func makeUIView(context: Context) -> WKWebView { webView }

	func updateUIView(_ view: WKWebView, context: Context) {}
}

struct ShareSheet: UIViewControllerRepresentable {
	let items: [Any]

	func makeUIViewController(context: Context) -> UIActivityViewController {
		UIActivityViewController(activityItems: items, applicationActivities: nil)
	}

	func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
