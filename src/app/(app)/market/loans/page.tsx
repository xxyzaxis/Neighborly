import { Handshake } from "lucide-react";
import type { Metadata } from "next";

import { LoanRow } from "@/features/market/loans";
import { GetT } from "@/server/i18n";
import { ListMyLoans, LocalDay } from "@/server/services/loans";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Empty, PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Loans") };
}

export default async function LoansPage() {
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	const Loans = await ListMyLoans(Viewer);
	const IsOpen = (Status: string) => ["requested", "approved", "lent"].includes(Status);
	const IsAgreed = (Status: string) => Status === "approved" || Status === "lent";
	const Asked = Loans.filter((Loan) => Loan.Status === "requested");
	const Groups = [
		...(Asked.length > 0 ? [{ Heading: T("Waiting for an answer"), Items: Asked, None: "" }] : []),
		{ Heading: T("You are borrowing"), Items: Loans.filter((Loan) => Loan.BorrowerId === Viewer.Id && IsAgreed(Loan.Status)), None: T("Nothing borrowed right now.") },
		{ Heading: T("You are lending"), Items: Loans.filter((Loan) => Loan.LenderId === Viewer.Id && IsAgreed(Loan.Status)), None: T("Nothing lent right now.") },
	];
	const Past = Loans.filter((Loan) => !IsOpen(Loan.Status));
	return (
		<>
			<PageHeader Title={T("Loans")} Description={T("What you borrowed, what you lent, and when it goes back.")} Back={{ Href: "/market", Label: T("Marketplace") }} Actions={<LinkButton href="/market?type=borrow">{T("Things to borrow")}</LinkButton>} />
			{Loans.length === 0 ? (
				<Empty Icon={<Handshake />} Title={T("Borrow instead of buying")} Text={T("A drill is used for minutes a year. See what neighbors lend, or offer something of yours.")} Action={<><LinkButton href="/market?type=borrow" Kind="primary">{T("Things to borrow")}</LinkButton><LinkButton href="/market/new?type=borrow">{T("Lend something")}</LinkButton></>} />
			) : (
				<div className="max-w-3xl space-y-8">
					{Groups.map((Group) => (
						<section key={Group.Heading}>
							<h2 className="border-b border-line pb-2 text-lg">{Group.Heading}</h2>
							{Group.Items.length === 0 ? <p className="py-4 text-muted">{Group.None}</p> : <div className="divide-y divide-line">{Group.Items.map((Loan) => <LoanRow key={Loan.Id} Loan={Loan} ViewerId={Viewer.Id} Today={LocalDay()} />)}</div>}
						</section>
					))}
					{Past.length > 0 && (
						<details>
							<summary className="min-h-11 content-center text-muted hover:text-ink">{T("Earlier loans ({n})", { n: Past.length })}</summary>
							<div className="divide-y divide-line border-t border-line">{Past.map((Loan) => <LoanRow key={Loan.Id} Loan={Loan} ViewerId={Viewer.Id} Today={LocalDay()} />)}</div>
						</details>
					)}
				</div>
			)}
		</>
	);
}
