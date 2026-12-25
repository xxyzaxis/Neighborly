export function Cx(...Parts: (string | false | null | undefined)[]) {
	return Parts.filter(Boolean).join(" ");
}
