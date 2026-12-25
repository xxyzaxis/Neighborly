import type { Translate } from "@/i18n";

export function BuildFaq(T: Translate): { Title: string; Items: [string, string][] }[] {
	return [
		{ Title: T("Getting started"), Items: [
			[T("Is it really free?"), T("Yes for residents, with no trial that runs out. Communities and businesses can pay for extra tools.")],
			[T("How do I get into my building's community?"), T("With the code from the poster in the entrance or a link from a neighbor. After you sign in, you can also find it by town and ask to join. An administrator then decides.")],
			[T("My building is not here. What now?"), T("Start it. It takes about two minutes, it is free, and we prepare a poster with a code for the entrance.")],
			[T("Do I have to install something?"), T("No. It works in the browser on a phone, tablet, or computer. You can add it to your home screen, where it opens like an app.")],
			[T("Can children use it?"), T("No. You need to be 18 or older.")],
		] },
		{ Title: T("Privacy"), Items: [
			[T("Can neighbors see my address?"), T("No. They see the name and photo you choose and the communities you share. Only the administrators of your building see a flat number, if you or they noted one. Places on the map are approximate.")],
			[T("Who sees what I write?"), T("Members of the community where you posted, and nobody else. Public events and business pages are the only exceptions, and they are marked.")],
			[T("Can I hide from one person?"), T("Yes. Muting hides their posts from you. Blocking hides you from each other completely. They are not told in either case.")],
			[T("How do I get or delete my data?"), T("Under Settings, Your data. The download starts right away. Deleting is immediate and permanent.")],
			[T("Do you use artificial intelligence?"), T("Only when you tap something like Translate or Summarize, and only if the service is switched on. The text you chose is sent to our provider to do that one job. People, not machines, decide about removing content.")],
		] },
		{ Title: T("Running a community"), Items: [
			[T("Who can remove a post?"), T("Its author, and the moderators and administrators of that community. The author gets the reason and can appeal. Every such step is recorded.")],
			[T("Are polls a legal vote of owners?"), T("No. They show what people think. A vote of owners has rules set by law and needs a different procedure.")],
			[T("What if our administrator moves away?"), T("They can hand the community over to someone else. An account that is the only owner cannot be deleted before that, so nobody is left without a key.")],
			[T("Something is wrong with a payment. What now?"), T("Invoices and the end date of a plan are under Billing. If they do not match what you were charged, write to support under Payments and invoices and add the invoice number. A person checks it.")],
			[T("How do you verify that someone lives here?"), T("By a code from the building, an email domain, or an administrator who knows them. We do not ask for documents.")],
		] },
		{ Title: T("Buying, selling, and safety"), Items: [
			[T("Do you handle payments between neighbors?"), T("No. Pay in person when you pick the thing up. Anyone who sends you a link for a courier or a card payment is not from Neighborly.")],
			[T("Something looks wrong. What should I do?"), T("Tap the three dots and Report. In danger, call 112 first. Neighborly is not an emergency service.")],
			[T("Why do I see an ad?"), T("A local business paid for a short offer in your area. It is marked as sponsored, and you can hide it.")],
		] },
	];
}
