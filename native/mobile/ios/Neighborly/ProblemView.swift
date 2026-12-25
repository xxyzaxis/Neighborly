import SwiftUI

struct ProblemView: View {
	let problem: Problem
	let canGoBack: Bool
	let retry: () -> Void
	let goBack: () -> Void

	var body: some View {
		GeometryReader { space in
			ScrollView {
				VStack(alignment: .leading, spacing: 0) {
					StreetView()
						.padding(.bottom, 32)
					Text(title)
						.font(.title.weight(.semibold))
						.foregroundColor(Color("Ink"))
						.accessibilityAddTraits(.isHeader)
					Text(message)
						.foregroundColor(Color("Muted"))
						.padding(.top, 10)
					Button(action: retry) {
						Text("Try again")
							.fontWeight(.semibold)
							.frame(maxWidth: .infinity, minHeight: 52)
							.foregroundColor(Color("OnBrand"))
							.background(Color("Brand"), in: RoundedRectangle(cornerRadius: 8))
					}
					.hoverEffect()
					.padding(.top, 32)
					if canGoBack {
						Button(action: goBack) {
							Text("Back")
								.fontWeight(.semibold)
								.frame(maxWidth: .infinity, minHeight: 52)
								.foregroundColor(Color("Brand"))
								.contentShape(Rectangle())
						}
						.hoverEffect()
						.padding(.top, 4)
					}
				}
				.frame(maxWidth: 440)
				.padding(24)
				.frame(maxWidth: .infinity, minHeight: space.size.height)
			}
		}
		.background(Color("Canvas").ignoresSafeArea())
	}

	private var title: LocalizedStringKey {
		switch problem {
		case .offline: return "No connection"
		case .unavailable: return "Neighborly is not answering"
		case .insecure: return "This connection is not secure"
		}
	}

	private var message: LocalizedStringKey {
		switch problem {
		case .offline: return "We will load the page again as soon as you are back online."
		case .unavailable: return "The problem is on our side. Please try again in a few minutes."
		case .insecure: return "We stopped loading to protect your account. Check the date on this device or try another network."
		}
	}
}
