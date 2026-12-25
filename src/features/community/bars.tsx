export function Bars(Props: { Label: string; Rows: { Key: string; Label: string; Value: number; Text: string; Href?: string }[]; Ceiling?: number }) {
	const Highest = Math.max(1, Props.Ceiling ?? 0, ...Props.Rows.map((Row) => Row.Value));
	return (
		<ul aria-label={Props.Label} className="mt-3 space-y-3">
			{Props.Rows.map((Row) => (
				<li key={Row.Key} className="text-sm">
					<div className="flex items-baseline justify-between gap-4">{Row.Href ? <a href={Row.Href} className="min-w-0 truncate hover:underline">{Row.Label}</a> : <span className="min-w-0 truncate">{Row.Label}</span>}<span className="shrink-0 tabular-nums">{Row.Text}</span></div>
					<span aria-hidden className="mt-1 block h-2"><span className="block h-full rounded-r-sm bg-brand" style={{ width: `${Math.max(Row.Value > 0 ? 0.75 : 0, (Row.Value / Highest) * 100)}%` }} /></span>
				</li>
			))}
		</ul>
	);
}
