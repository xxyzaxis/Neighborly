# Role: staff2 (manager, moderator, resident, business owner, platform staff), second round
Screenshots: staff2/. Own data: community "Staff2 Residence" (/c/staff2-residence), organization "Staff2 Housing", accounts staff2-*@example.test, businesses "Staff2 Kolo Servis", "Staff2 Druhy Servis", "Staff2 Renamed Shop", "Staff2 Nina Repairs" (owned by nina). My notices, invitations, booking, review, and news item in demo communities were removed again.

**Old findings (61): 48 fixed, 10 partly, 3 not fixed. One of the partly fixed ones also got worse (business 3).**
**New or still open, listed below: P0 0, P1 1, P2 10, P3 7.**

# Old findings
| Finding | Result | Evidence |
|---|---|---|
| manager 1 correction | Fixed | "Important change" is the default for an urgent notice. Everyone notified, confirmations reset (1 to 0), card back on home, old text kept, "1 person had confirmed the earlier version" |
| manager 2 old codes | Fixed, side effects | Moved out or removed people need approval with a verifying, a direct, and a poster code. See new 2 and 3 |
| manager 3 appeal reaches nobody | Fixed | Owner plus moderator only: appeal went to platform staff at once, owner notified and told to appoint an administrator, staff reversed it |
| manager 4 flat, entrance | Fixed | In join form, requests, members, import, export, and as audience |
| manager 5 reporter decides appeal | Fixed | Reporter as administrator has no buttons, platform decides |
| manager 6 hidden error | Fixed | Restricted person sees the reason when the form opens (ada_create.png) |
| manager 7 poster code | Fixed | Approval is preselected in step 5 |
| manager 8 urgent in one press | Fixed | "This goes to 5 people now"; also on the several-buildings form (36) |
| manager 9 reminders | Fixed, gap | Reminder went only to the 4 who had not read, once a day, author not counted. See new 5 |
| manager 10 PDF | Partly | Works on single notices; not on events, not on notices to several buildings, no Documents tab |
| manager 11 faults | Partly | "Issues" in the menu, filtered to the building. No assignee, deadline, or private note |
| manager 12 handover | Fixed | Dialog names the organization; new owner sees it and has "End the link" |
| manager 13 moved out | Fixed | Neutral dialog and friendly message |
| manager 14 import | Fixed | Preview, skipped rows with number and reason, download. Slovak headings and semicolons work |
| manager 15 log CSV | Fixed | Names, words, local time. The other exports still show UTC codes |
| manager 16 billing | Fixed | "Current plan: Organization" |
| manager 17 logo in Pro | Fixed | Table says "Cover, color, and shortcuts" |
| manager 18 past midnight | Fixed | "6:00 PM - Thu, Dec 31, 5:00 PM", warning about 23 hours |
| manager 19 time zone | Fixed | "Times are in Bratislava time" |
| manager 20 cancelled booking | Fixed | Date, time, reason, "Keep booking" |
| manager 21 Discover highlighted | Fixed | Community switcher is highlighted |
| business 1 rename | Fixed | Old name stays until staff approve; marked "Sounds official or taken"; logged. Description is still open, new 8 |
| business 2 rename and ad | Fixed | Ad showed the old name, paused after the approved rename, staff compare old and new look, resumed after approval |
| business 3 map pin | Partly, one part worse | Warning at 204 km works if the owner has a saved place. Without one: same woodland, no warning, shop gone. Removing the pin no longer brings it back. New 1 |
| business 4 lunch break | Fixed | 8:30-12:00 and 13:00-17:00; overlap refused |
| business 5 holidays | Fixed | Holidays in one click, date ranges, special hours, correct "Open until" |
| business 6 news | Fixed | Seen by nina and martin in Discover and Directory |
| business 7 price | Partly | Preview and honest text, still no figure; new 9 |
| business 8 stop | Fixed | Owner stopped a running ad, gone at once; staff have the button too |
| business 9 public page | Fixed | /b/... opens signed out |
| business 10 rival claims | Fixed | "2 people claim this", rows together, the other one is declined |
| business 11 report of a review | **Not fixed** | New 7 |
| business 12 competitor review | Fixed | Refused with a clear reason |
| business 13 photos | Fixed | "1 photo was left out" |
| business 14 "OFFICIAL" post | **Not fixed** | New 8 |
| business 15, 16, 17 | Fixed | "€55.50"; phone example in the error; reply shown at once |
| strategy 1 read counts | Fixed | Cut text on home does not count, opening it does. "Read" and "Confirmed" used everywhere |
| strategy 2, 3 founder | Fixed | "Eva joined. Say hello", "6 of 10 neighbors", next step on home |
| strategy 4 checklist | Fixed | Ticks follow results |
| strategy 5, 6 invitation | Fixed | Kept from the header button through onboarding, joined on the first screen |
| strategy 7 flood | Partly | Posts are mixed with others, notices stay on top; six posts in two minutes by a new account all went through |
| strategy 8 ads among notices | Fixed | Only For you and Discover |
| strategy 9 wrong city | Fixed | Nitra without a community: no Bratislava shops, distances shown. One unpinned shop from Ružinov still appears |
| strategy 10 open questions | Partly | "Can you answer?" on home; summary not checked |
| strategy 11 "Thriving" | Fixed | Now "Steady, 77", weak bar explained |
| strategy 12 several buildings | Fixed | Button on the organization page and link in the composer. Sent to 2 buildings, both got it |
| strategy 13 double welcome | Partly | On home the title and the box below still say "Welcome to Staff2 Residence" |
| strategy 14 introduce yourself | Fixed | Opens the founder's question |
| strategy 15 pinned welcome | Partly | One line now, stays as long as I watched |
| strategy 16 | Fixed | As manager 16 |
| strategy 17 price page | Partly | Clearer choice; €99 is the same for 2 or 200 buildings, list import stays paid |
| design 4 alert color | Fixed | Green bars, amber only for the weak one |
| design 6 phone pictures | Fixed | Readable phone captures |
| design 10 filters | Partly | Pills on help and issues; events still use select boxes |
| design 19 onboarding steps | Fixed | Four steps match the bar; desktop is still half empty |
| design 20 admin menus | **Not fixed at 1024** | Phones match. At 1024 the building has a side list, the platform a select that repeats the title (c1.png) |
| design 21 14:30 | Fixed | The "Reunited" notice is shown |

# Privacy of entrance notices: held
A notice with a PDF for entrance A, checked as people from entrance B, without an entrance, and as an outsider: not on home (three tabs), community page, search, notifications, weekly summary, or calendar. The direct address says "could not find". They cannot be mentioned in it. PDF: 200 for entrance A and the moderator; 404 for entrance B, no entrance, outsider, and signed out; 404 for a resident as soon as she had moved out. A false PDF is refused. Not checked: calendar subscription, real email and push.

# New and still open findings

## 1. P1: A wrong map pin removes a shop from the directory, and removing the pin no longer helps
- Page: /directory/[slug]/manage/details
- Steps: (a) as an owner without a saved place, press "Use the middle of the map" and Save. (b) As an owner with a place, move about 200 km away, accept the warning, Save. In both cases press "Remove from the map" and Save. Look at /directory as martin.
- Expected: a warning in both cases; without a pin the shop is listed again, as the hint promises ("Without it, neighbors still find the business in the list").
- Actual: (a) starts in woodland near Osrblie, no warning. After removing the pin both shops stay missing from the directory, even with "Ružinov" as area. The map keeps opening at the far place, and sponsorships say "There is no public community near your business yet". General search still finds it. Seen with two businesses.
- Screenshots: pin_ed.png, farwarn.png, stuck.png
- Fix: forget the pin's place when it is removed; start from the address; warn without a saved place too.

## 2. P2: A personal invitation to somebody who moved out is used up and says it is invalid
- Page: /join/[code]
- Steps: mark a resident "Moved out", later invite the same address by email, open the link as that person, press Join.
- Expected: membership (the administrator has just invited them), or "waiting for approval".
- Actual: "This invitation no longer works. It expired, was used up, or was withdrawn." In truth a request was created. Repeated with two people.
- Screenshot: reinvited.png
- Fix: an invitation sent after the move counts as approval.

## 3. P2: After asking with a verifying code nothing seems to happen
- Page: /join/[code]
- Steps: as a moved-out person use a code that verifies, press "Ask to join".
- Expected: "Your request is with the administrators", as with the poster code.
- Actual: the same form returns, now with a "Join" button; no message. The request exists. Twice.
- Screenshot: after_ask.png

## 4. P2: A notice to all buildings cannot carry a PDF, a photo, or an entrance
- Page: /c/[slug]/manage/announcements/new
- Expected: the same form as for one building; statements and minutes for all houses are the reason to pay €99.
- Actual: text, priority, and dates only. Screenshots: sev.png, multi.png

## 5. P2: People who read but did not confirm cannot be reminded
- Page: announcement detail
- Actual: at "Read by 2 of 2, Confirmed by 0 of 2" the reminder button is gone. For urgent notices the confirmation is what counts. Seen as owner and moderator. Screenshot: noremind.png
- Fix: "Remind those who have not confirmed" for important and urgent notices.

## 6. P2: "Report an issue" from one building preselects another
- Page: /issues?community=(Lipová 12) > Report an issue, as lucia
- Actual: "Where to share it" says Jaseňová 4, so a fault can go to the wrong house. Twice.
- Fix: carry the building over.

## 7. P2: Staff still cannot judge a reported review (old business 11)
- Page: /platform/escalations
- Actual: the row and the decision say neither which business it is nor that the reporter owns it. Screenshots: rev_rep.png, rev_dec.png

## 8. P2: "Official" texts still go live (old business 14, wider)
- Pages: /create; business details
- Actual: a new account's "OFFICIAL: Notice from the town office", category Safety, was the second post on home. A verified shop's description "OFFICIAL NOTICE: water is unsafe, buy filters here" appeared at once beside "Verified business", now also on the public page. Twice.
- Screenshots: flood.png, pub.png
- Fix: use the word check that already works for names.

## 9. P2: A sponsorship is approved without a price
- Page: /platform/sponsorships; owner's Sponsorships
- Actual: "Approve" has no amount and no confirmation; the owner reads "Approved, waiting for payment" without a sum or a way to pay. "Record payment" stores no amount. A paid ad cannot be paused by the owner, only stopped for good, with "write to support about the unused time".
- Fix: amount at approval, shown to the owner, recorded with the payment.

## 10. P2: The entrance of a published notice cannot be corrected, and nobody says who is left out
- Page: /create?edit=..., /create?kind=announcement
- Actual: no entrance field when editing. When choosing entrance A the form does not say how many members have no entrance and will get nothing, and the field is optional when joining.
- Fix: "2 members have no entrance noted", and the field in the edit form.

## 11. P2: Nobody learns that an event's organizer is gone
- Page: event detail
- Steps: a resident plans a single and a weekly event, then moves out.
- Expected: the manager is told and can name another organizer.
- Actual: attendees and the manager see him as organizer as before; the "Moved out" dialog does not mention his six coming dates. Good: administrators can edit or cancel, he can only cancel, no longer sees the names, and the cancellation reached the guests.
- Screenshot: ev_left.png

## 12. P3: A reversed decision still counts as "1 earlier decision" on the next report
Moderation queue. The history does say "(reversed)". Screenshot: mq.png

## 13. P3: "Nobody else here can decide. Appoint a second administrator" is also shown when there are two
When the second one is the reporter. Screenshot: ap_rep.png

## 14. P3: The author is asked to confirm her own notice
Lucia's home after sending. Screenshot: err_0.png

## 15. P3: The losing claimant only reads "was not approved"
No reason or that somebody else was confirmed.

## 16. P3: Notifications about a deleted notice remain and end at "We could not find that"

## 17. P3: The platform audit log shows codes and long ids instead of names
"sponsorship.stopped, sponsorship a12f84d2-...". Screenshot: audit.png

## 18. P3: Demo data contradict themselves
Requests show "Entrance B, Flat 33" above "Flat 24, moved in this month". On screen in every sales demo. Screenshot: lucia.png

# Tasks
Driven with scripts, so no honest human times.
| Task | Result |
|---|---|
| New building, codes, five requests with flats, approve, roles | done |
| Entrance notice with PDF, reminder, correction, several buildings | done |
| Moved out, removed, old codes, new invitation | done, see 2 and 3 |
| Restriction, appeal, reversal, reporter conflict | done |
| Import, four exports, handover, organization link | done (import and exports as lucia; paid) |
| Event over midnight, series, organizer leaves | done |
| Shop: claim against a rival, rename, hours, holidays, photos, services, review, reply, report | done |
| Sponsorship: apply, approve, pay, run, pause by rename, resume, stop | done |
| Map pin | failed, see 1 |

Not tested: buying a plan, 500 real members, approving many at once, staff's own "Stop now" (the button is there), swapping only the cover of a running ad (it was already paused).

# What confused me
A "Join" button after I had asked to join; an invitation called invalid that had worked; shops reachable by search but not in the directory.

# Missing
Assignee, deadline, and private note on faults; a documents tab; printing a notice for the door; a price per building.

# Keep
Entrance notices that really stay private, the correction with old and new text, import preview, "Moved out", the appeal route, the check of new names, ad pause with old and new look, holiday hours, honest texts about what is not on sale.

# Would I pay?
- **Manager, one building, €19:** yes, now. The three reasons against it last time (corrections, old codes, flats) are gone. I would pay for list import, booking, scheduling, and exports. A data processing agreement and final legal texts must come first, and today nobody can buy it.
- **Manager, several buildings, €99:** not yet. The joint notice is found and works, but without a PDF I still send the yearly statement by email, and faults have no owner or deadline. With both I would.
- **Shop, €12:** closer, still no. News now reaches neighbors, which was the missing reason. But a slip on the map can cost me the listing with no way back, and nothing says how many people see the featured place. The free page is good enough for a repair shop.
