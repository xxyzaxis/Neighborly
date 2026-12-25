declare module "pg/lib/result" {
	export default class Result {
		constructor(Mode?: string, Types?: unknown);
		command: string;
		rowCount: number | null;
		rows: unknown[];
		addFields(Fields: { name: string; dataTypeID: number; format: string }[]): void;
		parseRow(Row: (string | null)[]): unknown;
		addRow(Row: unknown): void;
	}
}
declare module "pg/lib/utils" {
	export function prepareValue(Value: unknown): unknown;
}
