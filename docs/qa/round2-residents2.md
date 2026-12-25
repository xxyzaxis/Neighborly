# Residents, second round (residents2)
Accounts: residents2-ana (English, 1280), -bob (Slovak, phone 390), -cyr (stranger), -dana, all @example.test; looked as martin, zuzana, jozef, lucia, admin.
Screenshots: residents2/ (names below). The browser was driven by scripts.

New findings: P0 0, P1 0, P2 4, P3 5.
Old findings (71 checked): 54 fixed, 15 partly, 2 not fixed. None got worse by itself, but one fix caused a new problem (N1).

## Old findings
### newcomer.md
| # | Result | Evidence |
|---|---|---|
| 1 Going looks chosen | fixed | Neutral buttons, fill at once after click, full event says "Join the waitlist". a-ev0, b-ev1 |
| 2 Unconfirmed email enters building | fixed | "One step left: confirm your email". Posts, events, help, members and documents all refused by direct address; opens by itself after confirming. a-priv |
| 3 LIPOVÁ12 refused | fixed | Works on /join and in onboarding; a wrong code stays in the field. b-join-bad |
| 4 Public events empty | fixed | Three public events listed. a-pubev |
| 5 Wanted shown as for sale | partly | "Up to €15" now, but Discover still has no word "Wanted". m-disc2 |
| 6 Different email erases form | fixed | Everything kept. diff. (Refreshing that page not retried) |
| 7 Private buildings listed | fixed | Hidden from an unconfirmed account; wording on /explore now matches |
| 8 Example code works | fixed | "For example AB10 CD01". a-s2 |
| 9 Comment lost on refresh | fixed | Kept on an event |
| 10 Slovak homepage in English | partly | All pictures Slovak now, but see N3 |
| 11 Slovak reader, English building | partly | Notice now says it is in English and translation is unavailable; the feed is still English |
| 12 Send it again | fixed | Sends from the bar and from Home |
| 13 Two names for saved | fixed | "Saved" everywhere I looked |
| 14 Event order | fixed | "Featured by Lipová District"; repeats shown once with "11 more dates" |
| 15 Saturday on a Sunday | fixed | Saturday, January 2 |
| 16 Place must be picked | not fixed | Type "ruzinov", press Escape: Continue is grey, no reason, clicking the field does not reopen the list. Twice. a-place2 |
| 17 Four steps, five bars | fixed | Four bars |
| 18 Join twice | fixed | "You are joining Lipová District", joined after confirming. n-reg, d-end |

### residents.md
| # | Result | Evidence |
|---|---|---|
| 1 Slovak water search | fixed | All five phrasings find the notice; "odstávka vody" puts the street repair first. j-voda |
| 2 Read notice disappears | fixed | Stays as one line after reload. b-h3 |
| 3 Bell stays unread | fixed | Zuzana 4, then 3 after opening the notice, 2 after the event. Case (c), replying in a question, not retried |
| 4 One chat per person | fixed | One conversation per listing. a-chat2. Caused N1 |
| 5 Childcare | fixed | All three words find Detský klub Gombík |
| 6 Kids this weekend | fixed | "Nothing for this weekend. This is what comes next." |
| 7 Text at 200% | partly | Four of five pages fit; Events 397 px wide at 390. Still no text size setting. j200 |
| 8 bycicle | fixed | |
| 9 Price limit | fixed | "bike, up to €150". See N7 |
| 10 Sold tells nobody | fixed | Ana, who saved it, was notified |
| 11 Slow badge | partly | 12 s in one timed run (was 40) |
| 12 Reply without title | fixed | |
| 13 "You asked" | fixed | Only real questions listed |
| 14 Own reply counts | fixed | "1 answer" (the profile list still says "2 comments") |
| 15 Loan wording | fixed | "Withdraw this request?" |

### privacy.md
| # | Result | Evidence |
|---|---|---|
| 1 Content stranded after leaving | fixed | Keep or delete choice; listings end, event place freed; own post opens; "Delete everything I posted here" removed post, listings and comment for others too. a-leave, a-leftc. Leftover: N5 |
| 2 Message cannot be reported | fixed | Menu visible at 1280 and 390; staff see the message text; a conversation report lets you tick messages. rep-m, a-convrep, ad-esc |
| 3 Code verifies anyone | fixed | Member is "Resident", not verified; administrator gets "New members today: 2" |
| 4 Profile photo public | partly | Signed out: 404, cache private. A signed-in stranger with no shared community still gets the picture by its address (200, twice), though the policy says they see only the name |
| 5 Everyone / requests | fixed | Message button appears; requests, accept and decline exist. See N2 |
| 6 Evidence after blocking | partly | Works with one conversation, fails with several (N1). Report still does not offer Block, nor Block a report |
| 7 No note when asking | partly | Dialog with entrance, flat and note; note editable while waiting. The onboarding button was not retried |
| 8 Declined is a dead end | fixed | Reason, date, "Write to the administrators and ask again". c-decl |
| 9 Claim has no next step | partly | Status page has date, document, withdraw, support, but nothing links to it (N8) |
| 10 Photo errors | fixed | Names the file, the megapixels, and the empty file |
| 11 Draft after sign-out | fixed | Browser storage empty |
| 12 Charged after cancelling | partly | FAQ now covers a wrong charge. Subscriptions has no link to it and the form gives no reply time |
| 13 Private listed wording | fixed | |
| 14 Counts reveal a block | fixed | 13 against 14 going, matching the list |
| 15 Restricted can write | partly | Marked in Create post, reason linked under posts; other forms not (N6) |
| 16 Hiding posts announced | fixed | "Nothing here yet" |
| 17 Nobody | fixed | Existing conversation stays reachable |
| 18 "No conversations yet" | fixed | |
| 19 Suggest a business | fixed | Said up front |
| 20 Followers, export | partly | Privacy page now says nobody is told; export not rechecked |

### design.md
| # | Result | Evidence |
|---|---|---|
| 1 Wrong community in Create | fixed | Right in five starts, including from an event page; "To Lipová District" beside Publish |
| 2 Switcher contradicts page | fixed | "Lipová 12, On this page"; Home returns to the earlier choice; Manage right too. m-dist |
| 3 No composer | fixed | |
| 5 Notices fill Home | fixed | One card and one-line rows. m-home, mm-home |
| 6 Marketing pictures | fixed | Phone captures. L-, L-for-organizations |
| 7 Announcement offered | fixed | Gone for martin |
| 8 Offering now | fixed | "Looking for" |
| 9 Digest says Read | fixed | "Confirmed" and "Not confirmed yet" |
| 11 Event at 1024 | fixed | Phone layout used. sheet |
| 12 Jumping columns | partly | 14 of 15 pages start at 309 px; Notifications at 501, Help title 30 px |
| 13 Photo stand-ins | partly | Digest fixed; Discover still shows a price tag, Marketplace a category icon |
| 14 Colors and icons | fixed | Lost chip brick in feed and list; community icons on Communities |
| 15 Slow switch | fixed | Name after 0.1 s |
| 16 Map controls on pins | partly | Attribution collapsed, themed; an event pin still touches the zoom control, light and dark. b-map, dk3 |
| 17 Featured event | fixed | |
| 18 Cancelled | fixed | The word is there |
| 22 Avatars cut | fixed | |
| 23 Words vary | not fixed | "could use a hand" and "Needs help"; "how far it has got"; "I have seen it" about Micka; "07:30" beside "5:00 PM"; "Featured" on a business |

Number 10 (filters) was not in my list. Design 4 looks fixed (green bars, amber for the weak one).

## New findings

### N1. After blocking, "See messages" opens the wrong conversation and the threat is lost (P2, side effect)
- Page: Settings > Blocked people; the blocked person's profile
- Steps: Boris writes a threat from Ana's profile. Later they also have a chat about his bike. Ana blocks him and presses "See messages".
- Expected: every conversation with him, or a choice.
- Actual: only the newest opens, about the bike, holding just Ana's own message. Report there offers no messages to attach. The threat still exists at its old address but nothing links to it; Messages is empty. Same from Settings and from "See your conversation" on the profile.
- Screenshots: a-evid.png, a-evid2.png
- Fix: list all conversations with that person; let a report tick messages from any of them.

### N2. "If you decline, they are not told", but they are told within seconds (P2, privacy)
- Page: /messages, request from a stranger
- Steps: Cyril sends a request; Martin declines. Repeated with Ana.
- Expected: the sender notices nothing.
- Actual: "You can no longer write in this conversation" replaces his text field, on the open page after 4 s. A new request answers "This person is not taking messages from you". Someone declining an unpleasant stranger relies on that promise.
- Screenshots: m-req.png, c-after.png, c-told.png, c-again.png
- Fix: keep showing "Waiting for ... to accept", or change the promise.

### N3. The first picture on the Slovak homepage is half translated (P2)
- Page: / in Slovak, 390 px
- Actual: "Topoľová je medzi školou a lekárňou uzavretá pre autá do piatka evening. The..." in the red card, on the first thing a Slovak visitor scrolls to.
- Screenshot: L-crop.png
- Fix: correct the text and retake the picture; check the desktop version, which I did not view.

### N4. Nobody can find the waste collection (P2)
- Page: /search, member of Lipová 12
- Steps: "kedy je zvoz odpadu", "smeti"; English "trash".
- Expected: the "Waste collection calendar" shortcut on the building page and Discover.
- Actual: nothing for both Slovak searches; "trash" suggests a tram stop consultation as "similar spelling".
- Fix: search community shortcuts, add waste words.

### N5. Renew and Edit are offered for listings in a community you left, then refused (P3)
- Page: /market/mine, listing > edit. "Renew" and the full edit form lead to "This is only available to members of the community."
- Screenshots: a-renew.png, a-ledit.png
- Fix: offer only Delete there.

### N6. A person stopped from posting learns it too late in three forms (P3)
- Page: /help/new, /market/new, /events/new. The community is listed without the mark that Create post has. Help and listing were refused only on publishing (event not sent).
- Screenshot: b-rhelp.png
- Fix: same mark in every form.

### N7. A price limit with no match does not say so (P3)
- Page: /search. "bike under 100 euros", "bicykel do 100 eur": plain "Nothing found", although a bike for €140 exists.
- Fix: "Nothing up to €100, the nearest is €140", as events do for a weekend.

### N8. The claim status page has no link (P3)
- Page: a business you claimed. It says "We are checking your request" without a link; date, document, and withdraw are only at /claim, which I opened by typing the address.
- Screenshot: c-claim.png
- Fix: link "See your request".

### N9. "You are going" and "Cancelled" look alike in Lipová 12 (P3)
- Page: /events on the phone with Lipová 12 chosen. Both chips are pale red, because the building's brick color is used for good news.
- Screenshot: mm-ev.png
- Fix: green for "going" in every community.

## Tasks
Times are impressions of the steps, not measured with people.
| Task | Result | About |
|---|---|---|
| Register, confirm, join building (EN, SK phone) | done | 3 min |
| Join from a public page | done, very smooth | 2 min |
| RSVP, comment, post with photo, listing | done | 1 min each |
| Leave and clear up what I left | done | 1 min |
| Stranger's request: send, decline | done, promise broken (N2) | 1 min |
| Accept a request | not done | |
| Report a threat | done, staff see the text | under 1 min |
| Block, then find the evidence | failed with two conversations (N1) | |
| Slovak search | mostly; waste fails | seconds |
| Bell and notices | done | |
| Create from pages of different communities | done, always right | |
| Buy, sell, borrow, withdraw | done | 1 to 2 min |

## Confusing
- Choosing another community while on a community page takes you to Home, not to that community's page (seen once).
- "Expired" next to "Listed now" on listings ended by leaving.

## Missing
Text size setting; "Block" right after "Report sent"; Slovak content or translation in the building.

## Keep
The confirm-your-email step, the leaving dialog, reporting with chosen messages, "On this page" in the switcher, "Not confirmed yet", photo errors that say what to do, reasons on declined requests.

## Left behind
My accounts and items titled [residents2]: Ana's free clothes, Boris's sold bike, a ladder question, comments, one business page (claim withdrawn), one report with the platform. Boris is stopped from posting in Lipová 12 for a day. Zuzana's hot water and punch notifications are now read. Milan got a drill request that was withdrawn.

## Verdict
Most fixes are real, and the building's front door is now shut. I would let residents in after N1 and N2, because both fail people dealing with someone unpleasant.
