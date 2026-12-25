import type { Translate } from "@/i18n";

export type LegalPart = { Id: string; Title: string; Body: (string | string[])[] };

export function BuildPrivacy(T: Translate): LegalPart[] {
	return [
		{ Id: "who", Title: T("Who is responsible"), Body: [
			T("[Company name], [registered address], [company ID] runs Neighborly and is the controller of your personal data. Write to [privacy email] about anything in this policy. If a data protection officer is appointed: [name and contact]."),
			T("Administrators of a community see its members and what is posted there. When an organization, such as a property manager or a town, processes data through Neighborly for its own purposes, it is responsible for that part."),
		] },
		{ Id: "what", Title: T("What we keep"), Body: [
			T("We collect what the service needs and nothing for later."),
			[
				T("Account: name, email, a protected form of your password, or the link to your Google or Apple account."),
				T("Profile, if you fill it in: photo, a sentence about you, interests, and the town you chose."),
				T("Flat and entrance, optional: you or an administrator of your building can note them for that community. Your street address is not asked for."),
				T("What you do here: posts, comments, reactions, messages, events, listings, help requests, votes, bookings, reviews, reports, and memberships in communities."),
				T("Notifications: your choices and, if you allow them, the address of your browser for push messages."),
				T("Security: signed-in devices with IP address and browser type, and short-lived counters that stop abuse."),
				T("Payments, only if you pay for a plan: the plan, amounts, and invoices. Stripe has the card details, we do not."),
				T("Messages to support, and documents you send to prove that a business is yours or attach to an announcement."),
			],
		] },
		{ Id: "location", Title: T("Location"), Body: [T("If you tap Use my current location, your device sends an approximate position once. We find the nearest town and discard the position. A point you place on a map, for example for an issue, is rounded to about 100 meters. We never show where you live and never follow your movement.")] },
		{ Id: "why", Title: T("Why, and on what basis"), Body: [
			[
				T("To run your account and the communities you join: our contract with you."),
				T("To keep people safe, prevent abuse, handle reports and appeals, and fix errors: our legitimate interest, and our duties under the EU Digital Services Act."),
				T("To send push messages and to link usage data to your account: your consent, which you can withdraw in Settings at any time."),
				T("To keep invoices: accounting and tax law."),
			],
			T("We do not make decisions about you by machine alone. A program can put reports in order of urgency. A person decides."),
		] },
		{ Id: "who-sees", Title: T("Who sees your data"), Body: [
			[
				T("Members of a community see what you post there, your name, photo, and the communities you share. Other people see only your name. They see your photo too if you write to each other, plan a public event, or review a business."),
				T("The person you write to sees your messages. We open messages only when someone in the conversation reports one, or when the law requires it."),
				T("Your flat and entrance are visible only to you and to the people who run that community, never to other members."),
				T("Documents attached to an announcement, such as PDF minutes of a meeting, can be opened and saved by members of that community."),
				T("Moderators see reported content and earlier decisions in their community."),
				T("Everyone, also without an account, sees public events, business pages, and the description of open communities."),
			],
			T("Other people never see your email or the time you were last online, and neighbors never see your flat. We do not sell data and do not give it to advertisers. Businesses that pay for a promotion learn only how many times it was shown and opened."),
		] },
		{ Id: "partners", Title: T("Companies that work for us"), Body: [
			T("They may use the data only for the job we give them."),
			[
				T("Hosting, database, and backups: [hosting provider and country]."),
				T("Sending email: [email provider and country]."),
				T("Payments: Stripe Payments Europe, Ireland."),
				T("Maps: OpenFreeMap. Your browser loads map tiles directly, so it receives your IP address."),
				T("Push messages: the service of your browser or phone maker, such as Apple, Google, or Mozilla."),
				T("Translation, summaries, and drafting, only when someone taps the button: Anthropic, United States. It receives the text concerned, not who you are."),
				T("Sign-in with Google or Apple, only if you choose it."),
			],
			T("If data leaves the European Economic Area, we rely on an adequacy decision or the standard contractual clauses. [Confirm for each provider.]"),
		] },
		{ Id: "how-long", Title: T("How long"), Body: [
			[
				T("Your account and what you wrote: until you delete it."),
				T("Flat and entrance: until you or an administrator remove them, or your membership ends."),
				T("A deleted post or comment: hidden right away. Its record is erased with your account."),
				T("Reports and decisions about content: for as long as the reported account exists. If it is deleted, we keep them without the name for 12 months after they are closed."),
				T("Signed-in devices: 30 days from last use."),
				T("Read notifications: 180 days. Emails we sent: 14 days. Error records without the content of messages: 60 days."),
				T("Photos that were uploaded but not used: 48 hours. Documents proving a business: 30 days after the decision."),
				T("Invoices: 10 years, as the law requires. [Confirm with an accountant.]"),
				T("Backups: [number] days, then overwritten."),
			],
		] },
		{ Id: "deletion", Title: T("What happens when you delete your account"), Body: [
			T("It happens at once. Your profile, sign-in details, posts, comments, listings, help requests, reviews, votes, and photos are erased."),
			T("Some things stay without your name: messages in the other person's inbox, official announcements, issue reports, past events, invoices, and the log of administrator actions."),
			T("If somebody reported something of yours, the report stays with the reported text and photos until a person decides it and for 12 months after that. So do decisions made about you. Only the people who review reports see them, and the person who sent the report sees the outcome. The basis is our legitimate interest in keeping people safe and our duties under the EU Digital Services Act."),
		] },
		{ Id: "rights", Title: T("Your rights"), Body: [
			T("You can see, correct, download, and delete your data yourself in Settings. You can also ask us to limit how we use it, object to it, or withdraw a consent. We reply within one month, free of charge."),
			T("If you think we handle data wrongly, you can complain to the Office for Personal Data Protection of the Slovak Republic, dataprotection.gov.sk, or to the authority where you live."),
		] },
		{ Id: "security", Title: T("How we protect it"), Body: [T("Connections are encrypted. Passwords are stored so that we cannot read them. Photos lose their hidden location data when you upload them. Access by our staff is limited and recorded. If a leak puts you at risk, we tell you and the authority.")] },
		{ Id: "age", Title: T("Age"), Body: [T("Neighborly is for people 18 and older. If we learn that an account belongs to someone younger, we close it.")] },
		{ Id: "changes", Title: T("Changes"), Body: [T("If we change something important, we tell you in the app or by email at least 15 days ahead.")] },
	];
}

export function BuildTerms(T: Translate): LegalPart[] {
	return [
		{ Id: "about", Title: T("About these terms"), Body: [T("They are an agreement between you and [company name], [registered address], [company ID], which runs Neighborly. By creating an account you accept them, together with the community guidelines.")] },
		{ Id: "account", Title: T("Your account"), Body: [[
			T("You need to be 18 or older."),
			T("Use the name your neighbors know you by, and do not pretend to be someone else or an official body."),
			T("One person, one account. Keep your password to yourself and tell us if someone else gets in."),
			T("A business or an organization is represented by a person with their own account."),
		]] },
		{ Id: "service", Title: T("What Neighborly does"), Body: [
			T("We provide a place for communities to talk, plan, and exchange things. We are not a party to what you agree with other people. We do not check who they are beyond the badges shown, do not handle payments between neighbors, and do not guarantee things or services they offer."),
			T("Neighborly is not an emergency service. In danger, call 112."),
			T("Polls are not a legal vote of owners. Announcements here do not replace a notice the law requires in another form."),
		] },
		{ Id: "content", Title: T("What you post"), Body: [
			T("It stays yours. You allow us to store it, show it to the people it is meant for, resize photos, and translate or summarize it when someone in the community asks. This permission is free and ends when the content is deleted, except in backups until they are overwritten."),
			T("Post only what you have the right to post. Do not publish other people's private data, such as addresses, phone numbers, or photos of them without their agreement."),
		] },
		{ Id: "communities", Title: T("Communities and their administrators"), Body: [T("Administrators set the rules of their community, approve members, and can remove content or members. They must act fairly, give a reason, and use member data only to run the community. An administrator is not our employee. If a community is abused, we can step in.")] },
		{ Id: "moderation", Title: T("Removing content and restricting accounts"), Body: [
			T("We or the moderators can remove content, limit posting, exclude someone from a community, or suspend an account if these terms, the guidelines, or the law are broken. We look at how serious it is, whether it happened before, and the context."),
			T("Programs help to order reports. A person makes the decision. You receive the reason and can appeal for six months under Settings, Decisions and appeals. Someone other than the person who decided reviews it where possible."),
			T("You can report illegal content with the Report button, or without an account through the support page. If you often report things that are clearly false, or often post illegal content, we may stop dealing with your reports or suspend you for a time after a warning."),
			T("You can also turn to a court or to a certified out-of-court dispute settlement body."),
		] },
		{ Id: "order", Title: T("How posts are ordered"), Body: [T("Latest is ordered by time. For you takes into account how new a post is, safety, events that start soon, your interests, the people and discussions you follow, replies, unanswered questions and open requests for help, and whether it comes from your building. You can switch between them at any time. Paid promotion never changes the order of posts. It appears separately and is marked as sponsored.")] },
		{ Id: "paid", Title: T("Paid plans"), Body: [
			T("Residents use Neighborly free of charge. Plans for communities, organizations, and businesses are paid monthly or yearly in advance, and the price with tax is shown before you order. They renew until you cancel."),
			T("You can cancel under Billing at any time. The plan runs until the end of the paid period. If a payment fails, the plan keeps working for up to 14 days while we try again."),
			T("If you buy as a consumer, you can withdraw within 14 days without giving a reason. Write to [billing email]. If you asked us to start right away, we may keep a part of the price for the days used. [Confirm the withdrawal procedure and form.]"),
			T("We announce a price change at least 30 days ahead. It applies from the next period, and you can cancel before it."),
		] },
		{ Id: "business", Title: T("Businesses and reviews"), Body: [T("Information on a business page must be true, and the business is responsible for it. Reviews come from people with an account, one from each. We do not check whether the person was a customer. We remove a review only if it breaks the rules, never for payment.")] },
		{ Id: "liability", Title: T("Our responsibility"), Body: [T("We try to keep Neighborly running and correct, but we cannot promise that it will never fail. We are responsible for damage we cause by breaking our duties, as the law sets out. Nothing here limits the rights you have as a consumer or our responsibility for harm to health or damage caused on purpose.")] },
		{ Id: "ending", Title: T("Ending the agreement"), Body: [T("You can delete your account at any time under Settings. We can end the agreement with 30 days' notice, or at once if you seriously break these terms. If we ever close the service, we tell you at least 60 days ahead so that you can download your data.")] },
		{ Id: "law", Title: T("Law and disputes"), Body: [
			T("Slovak law applies. If you are a consumer living in another EU country, you keep the protection of its mandatory rules."),
			T("Write to us first at [support email], we usually find a solution. Consumers can also turn to an alternative dispute resolution body, such as the Slovak Trade Inspection, soi.sk."),
			T("Contact point for authorities and users under the Digital Services Act: [email], in Slovak and English."),
		] },
		{ Id: "changes", Title: T("Changes"), Body: [T("If we change something important, we tell you in the app or by email at least 15 days ahead. If you do not agree, you can delete your account before it applies.")] },
	];
}

export function BuildCookies(T: Translate): LegalPart[] {
	return [
		{ Id: "short", Title: T("In short"), Body: [T("We use only what the app needs to work. No advertising cookies, no trackers of other companies, and so no banner to click away.")] },
		{ Id: "cookies", Title: T("Cookies we set"), Body: [[
			T("better-auth.session_token: keeps you signed in, for 30 days from last use."),
			T("better-auth.state: protects sign-in with Google or Apple, for a few minutes."),
			T("language: remembers the language you chose, for one year."),
			T("community: remembers which community you are looking at, for one year."),
			T("onboarding: remembers where you stopped when setting up, for 30 days."),
		]] },
		{ Id: "storage", Title: T("What stays in your browser"), Body: [
			T("An unfinished post is saved on your device so that you do not lose it. It is removed when you publish or discard it."),
			T("Parts of the app, such as icons and styles, are stored to load faster. Signing out clears them."),
		] },
		{ Id: "others", Title: T("Other companies"), Body: [T("Map tiles come from OpenFreeMap and set no cookies. If you pay for a plan, you continue to Stripe, which uses its own cookies on its own page.")] },
		{ Id: "control", Title: T("Your control"), Body: [T("You can delete cookies in your browser at any time. You will be signed out, and nothing else is lost.")] },
	];
}

export function BuildGuidelines(T: Translate): LegalPart[] {
	return [
		{ Id: "neighbor", Title: T("Write as if you will meet tomorrow"), Body: [T("You probably will. Disagree with the idea, not the person. No insults, threats, or pressure, and no attacks on people for who they are, where they come from, or what they believe.")] },
		{ Id: "real", Title: T("Be yourself"), Body: [T("Use the name people know. Do not pretend to be a neighbor, an authority, or a business you do not represent.")] },
		{ Id: "privacy", Title: T("Leave other people's privacy alone"), Body: [T("No addresses, phone numbers, license plates, or photos of people without their agreement. No lists of who owes what. If you need to describe an incident, describe what happened, not who you suspect.")] },
		{ Id: "safety", Title: T("Be careful with warnings"), Body: [T("Call 112 first. Then write what you saw, where, and when. Do not guess, and do not describe someone only by skin color, origin, or appearance. False alarms take attention from real ones.")] },
		{ Id: "local", Title: T("Keep it local"), Body: [T("Post where it belongs and once. Campaigning, chain messages, and repeated advertising do not belong here. Businesses have their own page.")] },
		{ Id: "trade", Title: T("Sell honestly"), Body: [
			T("Say what is worn or broken. Mark things as reserved or gone. Pay in person, and do not open links for couriers or card payments."),
			T("Not allowed: weapons, drugs, medicine, tobacco and alcohol, live animals for profit, counterfeits, stolen goods, and anything the law forbids."),
		] },
		{ Id: "reports", Title: T("If something is wrong"), Body: [
			T("Tap the three dots and Report. The person is not told who reported them. Moderators of the community look at it first. Serious things also come to us."),
			T("The usual steps are a reminder, removal of the post, a limit on posting, and exclusion from the community. For threats, fraud, or illegal content we can act at once. You always learn the reason and can appeal."),
		] },
		{ Id: "administrators", Title: T("For moderators and administrators"), Body: [T("Judge the post, not the person. Do not decide about a dispute you are part of. Always give a reason in plain words. Every decision is recorded, and repeated abuse means losing the role.")] },
	];
}
