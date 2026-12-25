import QRCode from "qrcode";

export function QrCode(Props: { Text: string; Label: string; className?: string }) {
	const { modules: Grid } = QRCode.create(Props.Text, { errorCorrectionLevel: "M" });
	let Path = "";
	for (let Row = 0; Row < Grid.size; Row++) {
		for (let Column = 0; Column < Grid.size; Column++) {
			if (!Grid.get(Row, Column)) continue;
			const Start = Column;
			while (Column + 1 < Grid.size && Grid.get(Row, Column + 1)) Column++;
			Path += `M${Start} ${Row}h${Column - Start + 1}v1H${Start}z`;
		}
	}
	return (
		<svg viewBox={`-3 -3 ${Grid.size + 6} ${Grid.size + 6}`} role="img" aria-label={Props.Label} shapeRendering="crispEdges" className={Props.className}>
			<rect x="-3" y="-3" width="100%" height="100%" rx="1" className="fill-white" />
			<path d={Path} className="fill-black" />
		</svg>
	);
}
