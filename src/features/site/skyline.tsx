export function Skyline() {
	const Lit = (X: number, Y: number) => ((X * 7 + Y * 13) % 11) % 3 === 0;
	const Block = (Left: number, Top: number, Columns: number, Rows: number) =>
		Array.from({ length: Columns * Rows }, (_Unused, Position) => {
			const [Column, Row] = [Position % Columns, Math.floor(Position / Columns)];
			return <rect key={`${Left}-${Position}`} x={Left + 12 + Column * 26} y={Top + 14 + Row * 27} width="13" height="15" fill={Lit(Left + Column, Row) ? "#f4bc52" : "#2c5b4b"} />;
		});
	return (
		<svg className="site-skyline" viewBox="0 0 1440 200" preserveAspectRatio="xMidYMax slice" aria-hidden>
			<g className="fill-(--foot) stroke-(--foot)" strokeWidth="1">
				<path d="M0 200V120h52l34-34 34 34h30v80Z" /><path d="M150 200V48h172v152Z" /><path d="M322 200v-62h40l46-38 46 38h40v62Z" /><path d="M494 200V20h144v180Z" /><path d="M638 200v-88l44-34 44 34 44-34 44 34v88Z" /><path d="M814 200V66h224v134Z" /><path d="M1038 200v-54h50l40-36 40 36h32v54Z" /><path d="M1200 200V34h118v166Z" /><path d="M1318 200v-74l40-34 40 34h42v74Z" />
				<path d="M196 48V26h20v22ZM556 20V4h6v16ZM900 66V44h28v22ZM1246 34V14h5v20Z" />
			</g>
			{Block(150, 48, 6, 5)}{Block(494, 20, 5, 6)}{Block(814, 66, 8, 4)}{Block(1200, 34, 4, 5)}
			<g fill="#f4bc52"><rect x="78" y="136" width="16" height="18" /><rect x="400" y="146" width="16" height="18" /><rect x="674" y="124" width="15" height="17" /><rect x="1120" y="156" width="15" height="17" /><rect x="1350" y="140" width="15" height="17" /></g>
		</svg>
	);
}
