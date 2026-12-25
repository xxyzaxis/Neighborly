import type { Translate } from "@/i18n";
import type { MeaningfulWeek } from "@/server/services/metrics";
import { FormatDate } from "@/ui/time";

import { ColumnChart, type Column } from "./charts";

export function WeekColumn(T: Translate, Week: string, Value: number, Parts?: Column["Parts"]): Column {
	const Start = new Date(`${Week}T12:00:00Z`);
	return { Label: T("Week of {date}", { date: FormatDate(Start, T.Language) }), Short: FormatDate(Start, T.Language, { day: "numeric", month: "numeric" }), Value, Text: Value.toLocaleString(T.Language), Parts };
}

export function NorthStar(Props: { T: Translate; Weeks: MeaningfulWeek[] }) {
	const { T } = Props;
	const Data = Props.Weeks.map((Row) => WeekColumn(T, Row.Week, Row.Total, [
		{ Label: T("Questions answered"), Text: Row.Answered.toLocaleString(T.Language) },
		{ Label: T("Event visits"), Text: Row.Attended.toLocaleString(T.Language) },
		{ Label: T("Help completed"), Text: Row.Helped.toLocaleString(T.Language) },
		{ Label: T("Things exchanged"), Text: Row.Exchanged.toLocaleString(T.Language) },
		{ Label: T("Announcements read"), Text: Row.Read.toLocaleString(T.Language) },
	]));
	return <ColumnChart Title={T("Meaningful interactions per week")} Summary={T("Answers, event visits, completed help, exchanges, and announcements read. This week is still running.")} Data={Data} ValueLabel={T("Total")} />;
}
