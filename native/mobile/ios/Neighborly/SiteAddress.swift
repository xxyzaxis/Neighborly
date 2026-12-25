import Foundation

struct SiteAddress {
	let host: String

	var home: URL { onSite(path: "home", query: nil, fragment: nil) }

	func isInternal(_ url: URL) -> Bool {
		url.scheme == "https" && url.host?.lowercased() == host.lowercased() && url.port == nil && url.user == nil
	}

	func isExternalAllowed(_ url: URL) -> Bool {
		["https", "http", "mailto", "tel", "sms", "maps"].contains(url.scheme?.lowercased() ?? "")
	}

	func fromLink(_ url: URL) -> URL? {
		guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
		if url.scheme?.lowercased() == "neighborly" {
			let path = [parts.percentEncodedHost ?? "", parts.percentEncodedPath].joined(separator: "/")
			return onSite(path: path, query: parts.percentEncodedQuery, fragment: parts.percentEncodedFragment)
		}
		guard isInternal(url) else { return nil }
		return onSite(path: parts.percentEncodedPath, query: parts.percentEncodedQuery, fragment: parts.percentEncodedFragment)
	}

	private func onSite(path: String, query: String?, fragment: String?) -> URL {
		var parts = URLComponents()
		parts.scheme = "https"
		parts.host = host
		parts.percentEncodedPath = "/" + path.split(separator: "/", omittingEmptySubsequences: true).joined(separator: "/")
		parts.percentEncodedQuery = query
		parts.percentEncodedFragment = fragment
		return parts.url ?? URL(string: "https://\(host)/")!
	}
}
