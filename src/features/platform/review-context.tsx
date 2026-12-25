import Link from "next/link";

import { RatingText } from "@/features/business/parts";
import type { Translate } from "@/i18n";
import { ReportReasons } from "@/lib/catalog";
import type { ModerationCase } from "@/server/services/moderation";
import { FormatDate } from "@/ui/time";

export function ReviewContext(Props: { Review: NonNullable<ModerationCase["Review"]>; T: Translate }) {
	const { Review, T } = Props;
	const { Author } = Review;
	return (
		<dl className="mt-3 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
			<div><dt className="text-muted">{T("Rating of the business")}</dt><dd><RatingText Sum={Review.Business.RatingSum} Count={Review.Business.RatingCount} T={T} /></dd></div>
			<div><dt className="text-muted">{T("Written")}</dt><dd>{FormatDate(Review.CreatedAt, T.Language, { dateStyle: "medium" })}</dd></div>
			{Review.Reply && <div className="sm:col-span-2"><dt className="text-muted">{T("Reply from the business")}</dt><dd className="break-words whitespace-pre-line">{Review.Reply}</dd></div>}
			<div className="sm:col-span-2">
				<dt className="text-muted">{T("Earlier reports of this review")}</dt>
				<dd>{Review.EarlierReports.length === 0 ? T("None") : <ul>{Review.EarlierReports.map((Item) => <li key={Item.Id}>{FormatDate(Item.CreatedAt, T.Language)}: {T(ReportReasons[Item.Reason as keyof typeof ReportReasons] ?? "Something else")}, {Item.Status === "dismissed" ? T("closed without action") : Item.Status === "resolved" ? T("action taken") : T("still open")}{Item.Note && <span className="text-muted">. {Item.Note}</span>}</li>)}</ul>}</dd>
			</div>
			<div className="sm:col-span-2">
				<dt className="text-muted">{T("What the author reviewed")}</dt>
				<dd>
					<p>{T.Count(Author.Total, "{n} review", "{n} reviews")}, {T("{n} stars on average", { n: Author.Average.toLocaleString(T.Language, { maximumFractionDigits: 1 }) })}{Author.Removed > 0 && `, ${T("{n} removed", { n: Author.Removed })}`}. {T("Account since {date}", { date: FormatDate(Author.Since, T.Language, { month: "long", year: "numeric" }) })}</p>
					{Author.Others.length > 0 && <ul className="mt-1 space-y-1">{Author.Others.map((Item) => <li key={Item.Id}><Link href={`/directory/${Item.Slug}`} className="font-medium underline-offset-2 hover:underline">{Item.Name}</Link>, {T.Count(Item.Rating, "{n} star", "{n} stars")}, {FormatDate(Item.CreatedAt, T.Language)}{Item.IsRemoved && ` (${T("removed")})`}{Item.Body && <span className="block break-words text-muted">{Item.Body}</span>}</li>)}</ul>}
				</dd>
			</div>
		</dl>
	);
}
