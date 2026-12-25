import Network
import SwiftUI
import UserNotifications
import WebKit

struct SiteTheme: Equatable {
	let canvas: Color
	let isDark: Bool
}

struct FinishedDownload: Identifiable {
	let id = UUID()
	let file: URL
}

@MainActor
final class SiteModel: NSObject, ObservableObject {
	@Published private(set) var problem: Problem?
	@Published private(set) var theme: SiteTheme?
	@Published private(set) var canGoBack = false
	@Published private(set) var canGoForward = false
	@Published private(set) var isLoading = false
	@Published private(set) var progress = 0.0
	@Published var download: FinishedDownload?

	let webView: WKWebView
	private let address: SiteAddress
	private let network = NWPathMonitor()
	private var failedURL: URL?
	private var downloads: [ObjectIdentifier: URL] = [:]

	override init() {
		let info = Bundle.main.infoDictionary ?? [:]
		address = SiteAddress(host: info["SiteHost"] as? String ?? "")
		let configuration = WKWebViewConfiguration()
		configuration.applicationNameForUserAgent = "NeighborlyApp/\(info["CFBundleShortVersionString"] as? String ?? "0") (ios; NoPurchases)"
		configuration.allowsInlineMediaPlayback = true
		configuration.userContentController.addUserScript(WKUserScript(source: Self.script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
		webView = WKWebView(frame: .zero, configuration: configuration)
		super.init()
		configuration.userContentController.add(MessageRelay(self), name: "Neighborly")
		prepareWebView()
		watchNetwork()
		openHome()
	}

	deinit {
		network.cancel()
	}

	func openHome() {
		webView.load(URLRequest(url: address.home))
	}

	func open(_ url: URL) {
		guard let target = address.fromLink(url) else { return }
		webView.load(URLRequest(url: target))
	}

	func reload() {
		if problem != nil { retry() } else { webView.reload() }
	}

	func retry() {
		webView.load(URLRequest(url: failedURL ?? address.home))
	}

	private func prepareWebView() {
		webView.navigationDelegate = self
		webView.uiDelegate = self
		webView.allowsBackForwardNavigationGestures = true
		webView.isOpaque = false
		webView.backgroundColor = .clear
		webView.scrollView.backgroundColor = .clear
		#if DEBUG
		webView.isInspectable = true
		#endif
		let refresh = UIRefreshControl()
		refresh.addAction(UIAction { [weak self] _ in self?.reload() }, for: .valueChanged)
		webView.scrollView.refreshControl = refresh
		webView.publisher(for: \.canGoBack).assign(to: &$canGoBack)
		webView.publisher(for: \.canGoForward).assign(to: &$canGoForward)
		webView.publisher(for: \.isLoading).assign(to: &$isLoading)
		webView.publisher(for: \.estimatedProgress).assign(to: &$progress)
	}

	private func watchNetwork() {
		network.pathUpdateHandler = { [weak self] path in
			guard path.status == .satisfied else { return }
			Task { @MainActor in
				if self?.problem == .offline { self?.retry() }
			}
		}
		network.start(queue: DispatchQueue(label: "app.neighborly.network"))
	}

	private func openOutside(_ url: URL) {
		guard address.isExternalAllowed(url) else { return }
		UIApplication.shared.open(url)
	}

	private func fail(_ failure: Problem, at url: URL?) {
		failedURL = url
		problem = failure
		webView.scrollView.refreshControl?.endRefreshing()
	}

	private func fail(_ error: Error) {
		let failure = error as NSError
		guard failure.domain == NSURLErrorDomain, failure.code != NSURLErrorCancelled else { return }
		fail(Problem(URLError.Code(rawValue: failure.code)), at: failure.userInfo[NSURLErrorFailingURLErrorKey] as? URL)
	}

	fileprivate func receive(_ message: WKScriptMessage) {
		guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == address.host, let body = message.body as? [String: Any] else { return }
		switch body["Type"] as? String {
		case "Theme":
			guard let canvas = Color(hex: body["Canvas"] as? String ?? "") else { return }
			theme = SiteTheme(canvas: canvas, isDark: body["IsDark"] as? Bool ?? false)
		case "RequestNotifications":
			Task { await requestNotifications() }
		default:
			break
		}
	}

	private func requestNotifications() async {
		let isGranted = (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])) ?? false
		_ = try? await webView.callAsyncJavaScript(
			"window.dispatchEvent(new CustomEvent('neighborly:notifications', { detail: { IsGranted } })); return true;",
			arguments: ["IsGranted": isGranted],
			contentWorld: .page
		)
	}

	private static let script = """
	(() => {
		const ReportTheme = () => {
			const Root = document.documentElement;
			const Canvas = getComputedStyle(Root).getPropertyValue("--canvas").trim();
			if (Canvas) window.webkit.messageHandlers.Neighborly.postMessage({ Type: "Theme", Canvas, IsDark: Root.dataset.theme === "dark" });
		};
		document.addEventListener("DOMContentLoaded", () => {
			ReportTheme();
			new MutationObserver(ReportTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
		});
		window.addEventListener("load", ReportTheme);
	})();
	"""
}

extension SiteModel: WKNavigationDelegate {
	func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
		guard let url = action.request.url else { return decisionHandler(.cancel) }
		if action.shouldPerformDownload { return decisionHandler(address.isInternal(url) ? .download : .cancel) }
		if address.isInternal(url) || url.scheme == "about" { return decisionHandler(.allow) }
		if action.targetFrame?.isMainFrame == false { return decisionHandler(url.scheme == "https" ? .allow : .cancel) }
		openOutside(url)
		decisionHandler(.cancel)
	}

	func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
		guard let http = response.response as? HTTPURLResponse else { return decisionHandler(.allow) }
		if response.isForMainFrame, (502...504).contains(http.statusCode) {
			fail(.unavailable, at: http.url)
			return decisionHandler(.cancel)
		}
		let isAttachment = http.value(forHTTPHeaderField: "Content-Disposition")?.lowercased().hasPrefix("attachment") == true
		decisionHandler(isAttachment || !response.canShowMIMEType ? .download : .allow)
	}

	func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
		download.delegate = self
	}

	func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
		download.delegate = self
	}

	func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
		problem = nil
		failedURL = nil
	}

	func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
		webView.scrollView.refreshControl?.endRefreshing()
	}

	func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
		fail(error)
	}

	func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
		webView.scrollView.refreshControl?.endRefreshing()
	}

	func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
		webView.reload()
	}
}

extension SiteModel: WKUIDelegate {
	func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
		guard let url = action.request.url else { return nil }
		if address.isInternal(url) { webView.load(action.request) } else { openOutside(url) }
		return nil
	}

	func webView(
		_ webView: WKWebView,
		requestMediaCapturePermissionFor origin: WKSecurityOrigin,
		initiatedByFrame frame: WKFrameInfo,
		type: WKMediaCaptureType,
		decisionHandler: @escaping (WKPermissionDecision) -> Void
	) {
		decisionHandler(.deny)
	}

	func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
		present(message, onCancel: nil, onConfirm: completionHandler)
	}

	func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
		present(message, onCancel: { completionHandler(false) }, onConfirm: { completionHandler(true) })
	}

	private func present(_ message: String, onCancel: (() -> Void)?, onConfirm: @escaping () -> Void) {
		var presenter = webView.window?.rootViewController
		while let next = presenter?.presentedViewController { presenter = next }
		guard let presenter else { return (onCancel ?? onConfirm)() }
		let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
		if let onCancel {
			alert.addAction(UIAlertAction(title: String(localized: "Cancel"), style: .cancel) { _ in onCancel() })
		}
		alert.addAction(UIAlertAction(title: String(localized: "OK"), style: .default) { _ in onConfirm() })
		presenter.present(alert, animated: true)
	}
}

extension SiteModel: WKDownloadDelegate {
	func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
		let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
		do {
			try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
		} catch {
			return completionHandler(nil)
		}
		let file = folder.appendingPathComponent((suggestedFilename as NSString).lastPathComponent)
		downloads[ObjectIdentifier(download)] = file
		completionHandler(file)
	}

	func downloadDidFinish(_ download: WKDownload) {
		guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
		self.download = FinishedDownload(file: file)
	}

	func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
		downloads.removeValue(forKey: ObjectIdentifier(download))
		present(String(localized: "This file could not be downloaded."), onCancel: nil, onConfirm: {})
	}
}

@MainActor
private final class MessageRelay: NSObject, WKScriptMessageHandler {
	private weak var target: SiteModel?

	init(_ target: SiteModel) {
		self.target = target
	}

	func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
		target?.receive(message)
	}
}

extension Color {
	init?(hex: String) {
		guard hex.count == 7, hex.hasPrefix("#"), let value = UInt32(hex.dropFirst(), radix: 16) else { return nil }
		self.init(
			red: Double(value >> 16 & 0xFF) / 255,
			green: Double(value >> 8 & 0xFF) / 255,
			blue: Double(value & 0xFF) / 255
		)
	}
}
