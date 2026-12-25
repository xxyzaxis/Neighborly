import SwiftUI

struct StreetView: View {
	private struct Building {
		let left: CGFloat
		let width: CGFloat
		let wall: CGFloat
		let roof: CGFloat
		let columns: Int
		let rows: Int
	}

	private let buildings = [
		Building(left: 8, width: 58, wall: 34, roof: 24, columns: 2, rows: 1),
		Building(left: 78, width: 62, wall: 104, roof: 0, columns: 3, rows: 5),
		Building(left: 152, width: 54, wall: 42, roof: 22, columns: 2, rows: 1),
		Building(left: 218, width: 74, wall: 74, roof: 0, columns: 4, rows: 3),
		Building(left: 304, width: 48, wall: 32, roof: 20, columns: 2, rows: 1),
	]

	var body: some View {
		Canvas { context, size in
			context.scaleBy(x: size.width / 360, y: size.width / 360)
			context.fill(windows, with: .color(Color("WindowDark")))
			context.stroke(outline, with: .color(Color("Brand")), style: StrokeStyle(lineWidth: 2.4, lineCap: .round, lineJoin: .round))
		}
		.aspectRatio(360 / 112, contentMode: .fit)
		.accessibilityHidden(true)
	}

	private var outline: Path {
		Path { path in
			for building in buildings {
				let top = 110 - building.wall
				let right = building.left + building.width
				path.move(to: CGPoint(x: building.left, y: 110))
				path.addLine(to: CGPoint(x: building.left, y: top))
				if building.roof > 0 {
					path.addLine(to: CGPoint(x: building.left + building.width / 2, y: top - building.roof))
				}
				path.addLine(to: CGPoint(x: right, y: top))
				path.addLine(to: CGPoint(x: right, y: 110))
			}
			path.move(to: CGPoint(x: 1.2, y: 110))
			path.addLine(to: CGPoint(x: 358.8, y: 110))
		}
	}

	private var windows: Path {
		Path { path in
			for building in buildings {
				let cell = building.width / (CGFloat(building.columns) + 0.5)
				for row in 0..<building.rows {
					for column in 0..<building.columns {
						let frame = CGRect(
							x: building.left + cell * (CGFloat(column) + 0.5),
							y: 121 - building.wall + CGFloat(row) * 18,
							width: cell * 0.5,
							height: 10
						)
						path.addRoundedRect(in: frame, cornerSize: CGSize(width: 1.5, height: 1.5))
					}
				}
			}
		}
	}
}
