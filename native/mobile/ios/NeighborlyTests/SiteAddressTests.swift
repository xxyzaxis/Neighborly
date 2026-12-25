import XCTest

@testable import Neighborly

final class SiteAddressTests: XCTestCase {
	private let address = SiteAddress(host: "neighborly.example")

	private func link(_ text: String) -> String? {
		URL(string: text).flatMap(address.fromLink)?.absoluteString
	}

	private func isInternal(_ text: String) -> Bool {
		URL(string: text).map(address.isInternal) ?? false
	}

	func testAcceptsOnlyOurOrigin() {
		XCTAssertTrue(isInternal("https://neighborly.example/home"))
		XCTAssertTrue(isInternal("https://NEIGHBORLY.example/"))
		XCTAssertFalse(isInternal("http://neighborly.example/home"))
		XCTAssertFalse(isInternal("https://neighborly.example.evil.test/"))
		XCTAssertFalse(isInternal("https://neighborly.example:8443/"))
		XCTAssertFalse(isInternal("https://neighborly.example@evil.test/"))
		XCTAssertFalse(isInternal("javascript:alert(1)"))
	}

	func testMapsLinksToSite() {
		XCTAssertEqual(link("https://neighborly.example/c/oak?tab=events#top"), "https://neighborly.example/c/oak?tab=events#top")
		XCTAssertEqual(link("neighborly://c/oak?tab=events"), "https://neighborly.example/c/oak?tab=events")
		XCTAssertEqual(link("neighborly:///messages/12"), "https://neighborly.example/messages/12")
	}

	func testLinksCannotLeaveSite() {
		XCTAssertNil(link("https://evil.test/home"))
		XCTAssertNil(link("file:///etc/hosts"))
		XCTAssertEqual(link("https://neighborly.example//evil.test/a"), "https://neighborly.example/evil.test/a")
	}

	func testLimitsOutsideLinks() throws {
		XCTAssertTrue(address.isExternalAllowed(try XCTUnwrap(URL(string: "mailto:a@b.test"))))
		XCTAssertFalse(address.isExternalAllowed(try XCTUnwrap(URL(string: "javascript:alert(1)"))))
	}

	func testSortsErrors() {
		XCTAssertEqual(Problem(.notConnectedToInternet), .offline)
		XCTAssertEqual(Problem(.serverCertificateUntrusted), .insecure)
		XCTAssertEqual(Problem(.badServerResponse), .unavailable)
	}
}
