# Role: business (bicycle repair shop owner)
Screenshots: business/. Shop: /directory/cyklo-bicykel-business-qa (`U` below). Desktop 1280 px, plus five pages at 390 px.
Counts: P0 0, P1 3, P2 9, P3 5.

## Findings

### 1. P1: A verified business can rename itself to anything and keeps the verified mark
- Page: U/manage/details
- Steps: get a claim approved as a bike shop. Change Name to "Lipová Town Office - Official (business QA)" and Description to "OFFICIAL NOTICE: water is unsafe, buy filters here". Save. Open the page and /directory as another resident.
- Expected: a new name is reviewed, or the mark is dropped until it is.
- Actual: live at once with "Verified business", in the directory too. Platform audit log (area business) has no entry for the edit, so staff cannot see it. Renamed three times, same result.
- Screenshots: 55-fakeofficial.png, 56-dirfake.png, 86-audit.png
- Fix: re-check on name change, block names of official communities, log old and new name.

### 2. P1: The same rename defeats the review of sponsored posts
- Page: /discover, as residents martin and tomas
- Steps: get an honest sponsorship approved and paid. Then rename the business to "Lipová Town Office (business QA)".
- Expected: the ad shows what staff approved.
- Actual: the running ad is now signed "Lipová Town Office", under its real community card. A sponsorship with a similar claim in its headline had just been declined. The ad also shows the cover photo; I did not test swapping it.
- Screenshot: 68-ad-renamed.png
- Fix: freeze name and image at approval, or pause the ad on change.

### 3. P1: One click on the map button makes the shop disappear from the directory
- Page: U/manage/details, for a shop without a pin
- Steps: press "Use the middle of the map" without moving the map, then Save.
- Expected: the map starts at the address or my neighborhood, or I am warned.
- Actual: it starts in woodland far from the shop. "Saved" appears, and the shop is gone from /directory for residents (17 businesses become 16). Removing the pin brings it back. Repeated twice. The map on /directory/new starts correctly in Ružinov.
- Screenshots: 83-pinform.png, 81-pinned.png, compare 84-newmap.png
- Fix: same start point as the new form; warn when the pin is outside the owner's area.

### 4. P2: No lunch break in opening hours
- Page: U/manage/details
- Steps: tick a day, look for a second interval.
- Expected: 8:30-12:00 and 13:00-17:00.
- Actual: one interval a day. I must claim to be open over lunch or hide my afternoon. Sunday works.
- Screenshot: 28-hours1.png
- Fix: "Add another interval".

### 5. P2: No exceptions for holidays or vacation
- Page: U/manage/details and the public page
- Expected: a way to close for a date.
- Actual: none. On December 25 the page showed "Friday (today) 08:30-12:00" and "opens at 08:30".
- Screenshot: 34-public.png
- Fix: dated exceptions, public holidays offered in advance.

### 6. P2: "News for people nearby" reaches nobody
- Page: /pricing against the Updates tab of a Pro business (milan)
- Steps: publish an update as Milan; look as nina, a member of the same district, at home, latest, discover, directory, notifications, and his page.
- Expected: neighbors see it somewhere, as /pricing and /for-business say.
- Actual: only on his own page. The tab itself says "It appears on your page". Tried with one update, since deleted.
- Screenshots: 70-update.png, 73-milanpub.png
- Fix: show it in Discover or to people who saved the business, or change the promise.

### 7. P2: A sponsorship has no price
- Page: U/manage/sponsorships, /pricing, /for-business
- Expected: a price or a range before I apply.
- Actual: "after approval we agree on the price". No figure anywhere, and no preview of the ad.
- Screenshot: 58-newspons.png
- Fix: show a price per week and a preview.

### 8. P2: A running sponsorship cannot be stopped
- Page: U/manage/sponsorships; /platform/sponsorships, Approved
- Expected: owner and staff can stop it.
- Actual: no button on a running ad for either. The declined one still offers "Withdraw". With finding 2, staff have no direct way on this page to pull a misleading ad.
- Screenshots: 85-running.png, 87-adminrunning.png
- Fix: "Stop" for both; no Withdraw on declined ones.

### 9. P2: "Be found by the people who walk past every day", but only members can see the page
- Page: U signed out
- Expected: a public page, or a clear statement that it is not.
- Actual: the page and /directory redirect to sign-in. I cannot send customers a link or be found by search. /for-business does not say so.
- Fix: optional public business page, or say it plainly.

### 10. P2: Competing claims are not flagged to staff
- Page: /platform/businesses
- Steps: claim "Bicykle pri trati" while Jana Sedláková's claim for it is waiting.
- Expected: both grouped or marked.
- Actual: separate rows with another business between them and no warning. Whoever is approved first wins.
- Fix: group claims, show "2 people claim this".

### 11. P2: Reports of reviews lack the context to judge them
- Page: /platform/escalations
- Steps: report my 1-star review as the owner.
- Expected: which business it is about, and that the reporter owns it.
- Actual: neither is shown in the row or the decision dialog.
- Screenshot: 63-decide.png (dialog)
- Fix: link the business, label the reporter "owner".

### 12. P2: A shop owner can review a direct competitor
- Page: /directory/bicykle-pri-trati as nina, by then owner of another repair shop
- Actual: "Write a review" is offered, with no block or disclosure. I did not publish one.
- Fix: block within the same category, or label the reviewer.

### 13. P3: Extra gallery photos are dropped silently
- U/manage/photos. Choose four photos with a limit of three: three stay, no message. Repeated twice. 33-photos.png. Fix: say how many were left out.

### 14. P3: A resident's post titled "OFFICIAL: ... notice from the town office" publishes without friction
- /create, category Safety, account minutes old. It has no official styling, and real announcements are correctly refused to me. Tried once, deleted. 76-fakepost.png. Fix: a prompt or a review for new accounts using such words.

### 15. P3: Prices are free text without a currency
- U/manage/services. "55,50" and "free beer" are shown as typed. 34-public.png. Fix: add the euro sign to plain numbers.

### 16. P3: Phone error is misleading
- /directory/new. "Enter a phone number with digits only", but "+421 900 000 123" is accepted. 13-badphone.png. Fix: "for example +421 900 000 123".

### 17. P3: A new reply appears about 1 to 2 seconds after "Reply published"
- U. For a moment the review still offers Reply. Seen twice. 46-replied.png. Fix: show it at once.

## Tasks
I drove the site with scripts, so I have no honest human times.
| Task | Result |
|---|---|
| Understand the offer, compare plans | Done; sponsorship price missing |
| Register, onboarding | Done; "Add your business" is remembered through sign-up and onboarding |
| Add shop, claim with a document, approve as admin | Done |
| Photos, services | Done |
| Hours | Sunday done, lunch not possible |
| Updates | Not available on free; tried on Milan's Pro page |
| Receive two reviews, reply | Done |
| Customer message and answer | Done |
| Statistics | Not on free; seen on Milan's page |
| Subscribe | Not done: "Paid plans are not open yet", stated clearly |
| Sponsored post | Done after admin approval and recorded payment; shown in home and Discover, labeled, can be hidden |

## Cheating
- Review my own shop: no button for the owner. Accounts under a week old cannot review. Reviewing first and claiming later removes the review on approval.
- Remove a bad review: only a report. I closed it as staff and the review stayed.
- Take a rival's page: needs staff approval. Adding a duplicate with the same name is refused.
- Look official: announcements refused, headline declined by hand, but renaming works (findings 1 and 2).

## What confused me
"Suggest a business" as the heading for adding my own. The way back to my shop is Discover, then Directory; the account menu does not list it. How the featured place is shared if several Pro businesses are in one category (I saw one per list).

## Missing
Lunch and holiday hours, public link, sponsorship price and preview, any visit number on free, message count in Pro statistics, a visible way to close or hand over a listing.

## Keep
Clear free plan. Evidence document was refused to a resident and to a signed-out visitor, and gone after the decision. Decline reasons reach the applicant word for word. Reviews nobody can buy away. Honest "Sponsored" label with an explanation. Messages tied to the business. No sideways scrolling on a phone.

## Worth 12 euros a month?
Not yet, and it cannot be bought yet. The free page covers what a small repair shop needs. Pro adds photos and services I would not fill, statistics, and news that only people already on my page see. The featured place is the one real benefit, and nothing says how often I would get it. I would reconsider if updates reached neighbors.

## Left behind
Selfpraise Bikes and Selfpraise Two (owned by nina), my shop with martin's and nina's reviews, accounts business-owner@ and business-second@example.test, and the running "Winter bike check" sponsorship, which I could not stop.
