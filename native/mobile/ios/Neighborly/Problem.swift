import Foundation

enum Problem: CaseIterable {
	case offline
	case unavailable
	case insecure

	init(_ error: URLError.Code) {
		switch error {
		case .notConnectedToInternet, .networkConnectionLost, .cannotFindHost, .cannotConnectToHost, .dnsLookupFailed, .timedOut, .dataNotAllowed, .internationalRoamingOff:
			self = .offline
		case .secureConnectionFailed, .serverCertificateUntrusted, .serverCertificateHasBadDate, .serverCertificateNotYetValid, .serverCertificateHasUnknownRoot, .appTransportSecurityRequiresSecureConnection:
			self = .insecure
		default:
			self = .unavailable
		}
	}
}
