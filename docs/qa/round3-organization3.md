# Role: organization3 (founder, administrator, moderator, shop owner, platform staff), third round
Screenshots: /tmp/claude-0/s/109729730334/scratchpad/qa3/organization3/.
"Human double click" means two clicks about 150 ms apart.

**Verdict: not ready today, close to it.** The whole life of a building works from founding to closing. The list that blocks a pilot is at the end.
**New findings: P0 0, P1 2, P2 7, P3 9.** Old new-findings of staff2 (18): 16 fixed, 1 fixed with a small rest, 1 not checked.

# Old findings (new findings of staff2.md)
| # | Result | Evidence |
|---|---|---|
| 1 map pin hides a shop | Fixed | Owner without a saved place: listed before, with "middle of the map", and after removing the pin. The move 200 km away was not repeated |
| 2 invitation after moving out | Fixed | Emailed again, joined at once |
| 3 no answer after asking with a verifying code | Fixed | "Your request is with the administrators" |
| 4 joint notice without PDF | Fixed | PDF and photo fields; sent once to 2 buildings, both residents told. Entrance still only per building, and the form says so |
| 5 remind those who did not confirm | Fixed | Button and menu entry are there; I did not send one |
| 6 issue form preselects another building | Fixed | Lipová 12 stays |
| 7 reported review | Fixed | Business, owner, "Sent by the owner", the author's other reviews |
| 8 "OFFICIAL" texts | Fixed | Label "Not an official notice" on posts and shop pages, and an automatic report to the moderators or staff |
| 9 sponsorship without a price | Fixed | Price at approval, shown to the owner, recorded with the payment |
| 10 entrance when editing, people left out | Fixed | "1 member has no entrance noted and does not get it" |
| 11 organizer gone | Fixed | Managers told, "Take over" covers all later dates, guests told |
| 12 reversed decision counted | Fixed | "Earlier decisions, all reversed" |
| 13 "Nobody else can decide" | Not checked | |
| 14 author asked to confirm own notice | Fixed | No button |
| 15 losing claimant | Fixed | "because another person was confirmed as the owner" |
| 16 notifications of deleted notices | Fixed | Gone |
| 17 codes in the audit log | Fixed, small rest | "Another change (ticket.closed)" is left |
| 18 contradicting demo requests | Fixed | Seen in the queue |
Also from the older list: Documents tab exists; at 1024 px the platform has a side list. Faults still have no assignee, deadline, or private note.

# New findings

## 1. P1: Confirming the old text counts as confirming the corrected one
- Page: home, notice page
- Steps: a resident has home or the notice open. The manager saves an "Important change" (8:00-12:00 becomes 13:00-17:00). The resident, still seeing the old text, presses "I have read this".
- Expected: "This notice has changed, here is the new text", and no confirmation.
- Actual: "You confirmed reading this". The card leaves home and the manager reads "Confirmed by 1 of 2". Repeated with a second notice and two people, on home and on the notice page: "Confirmed by 2 of 4". They do get a notification about the change, but the record is false exactly where it matters.
- Screenshots: stale.png, stalec.png
- Fix: send the version with the confirmation and refuse an old one.

## 2. P1: The staff list of organizations does not open
- Page: /platform/communities?show=organizations
- Steps: as admin, Communities > Organizations.
- Actual: "This page did not load", every time, also after reloading. The other 64 staff pages I crawled opened.
- Impact: staff cannot see the property managers a pilot is for.
- Screenshot: orgerr.png

## 3. P2: A double click on "Update status" reopens a repaired fault
- Page: /issues/[id]
- Steps: choose "Resolved", human double click on "Update status".
- Expected: one entry, "Resolved".
- Actual: after the first click the form returns to "Reviewed by an administrator" and the second click sends that. The fault is "Reviewed" again and the resident gets two contradicting messages. Seen twice: once with an instant double click, once with 150 ms. Four other tries, instant or 60 ms apart, stayed clean, so it depends on timing.
- Fix: lock the button until the page has the new state; do not preselect an earlier status.

## 4. P2: Old tabs overwrite newer work without a word
- Pages: /create?edit=..., /issues/[id]
- (a) Two administrators edit an urgent notice. The second save replaces the first and sends another urgent alert with the outdated time. No warning (staleedit.png).
- (b) An edit form opened while a notice is scheduled and saved after it went out: the new day is filed as "1 small correction", nobody is told, an earlier confirmation stays valid (sched3.png).
- (c) An old tab moves a resolved fault back to "Forwarded" or "Reviewed" (twice).
- Join requests, reports, claims, and sponsorships do this right: "Someone else has already answered this".
- Fix: the same check here.

## 5. P2: An official notice is deleted in one press and the log does not say which one
- Page: menu on a notice
- Steps: ... > Delete, right below Edit. Five times.
- Actual: no question, although it takes the PDF and the read and confirmed numbers with it. "Undo" shows for about 8 seconds. The activity log says only "Deleted an announcement"; the owner is not told when a moderator deletes her notice.
- Screenshots: del.png, log.png
- Fix: a question for announcements, the title in the log, restore for 30 days.

## 6. P2: A shop owner cannot leave, and staff cannot remove one
- Page: /directory/[slug]/manage (all seven tabs), /platform/businesses?show=approved
- Expected: hand over, stop managing, closed for good.
- Actual: none of them. The staff list of approved claims has no action either, so a wrongly approved owner keeps the page. Deleting the account was not tried.
- Screenshots: noleave.png, bizappr.png

## 7. P2: A new building cannot get the tools a manager wants
- Pages: billing, announcement form, /facilities, settings
- Actual: scheduling, bookings, exports, import, and joint notices need a plan. Plans cannot be bought, and I found no way for staff to switch one on (subscriptions are "Read only"). In a new building I could test none of them; I used Lipová 12.
- Fix: a "pilot" plan staff can give.

## 8. P2: Booking with a double click tells you somebody else was faster
- Page: /facilities/[id]
- Actual: "Booked for 9:00 AM - 10:00 AM" and below it "Someone has just booked that time. Choose another one." The booking is fine, the person is told the opposite. Twice. The sponsorship form does the same: "Enter a short headline." beside "Sent for approval" (once).
- Screenshot: bk.png

## 9. P2: Several join requests make one notification with one name
- Page: /notifications
- Steps: four people ask within a minute; again with three in another community.
- Actual: only "Emil Orgtri asked to join", then only "Dana Orgtri asked to join". Home does not mention waiting requests. The Members badge is right.
- Fix: "Dana and 2 others", and a line on the manager's home.

## 10. P3: A double click in the founding wizard skips the rules
Step 2 goes to step 4, twice. Rules and welcome message are saved unseen, and "Write down the rules" is ticked. Browser back in step 3 leaves the wizard. Screenshot: skip.png

## 11. P3: The staff overview counts appeals that are not theirs
"1 open appeal" leads to "No appeals are waiting": appeals inside communities are counted. It went to 2 and back with my own community's appeal. Screenshots: w0.png, w1.png

## 12. P3: One staff member alone cannot finish an appeal
"This was your decision, so someone else has to look at the appeal", without a button. After I lifted the suspension the person still read "Reversed" and "Your appeal is being reviewed", and the case stayed open. The rule is right; the pilot needs two staff accounts. Screenshot: plappeal.png

## 13. P3: "Close without an answer" on a ticket is one press
No question, no undo, no message to the person; the ticket only shows "Closed". Twice.

## 14. P3: A joint notice falls apart after sending
Correcting it in one building does not mention the other copy, so each must be edited or deleted alone.

## 15. P3: "Approve and verify" exists only after ticking boxes
A single "Approve" leaves the person "Not verified", which matters once only verified residents may post. The log does not say who was verified. Screenshot: bulk.png

## 16. P3: Open reports differ
Organization page 5, building overview "3 reports to review" (probably reports against reported posts).

## 17. P3: Moderation opens on "Nothing to review" while the badge says 1
The one is an appeal, on the next tab.

## 18. P3: The several-buildings form differs from the normal one
"Title" and "Text" instead of "Headline" and "Details", priority as a list, no safety box, no comments switch, no preview.

# Tasks (scripted, so no honest human times)
| Task | Result |
|---|---|
| Found, poster code, five requests, approve, decline, ask again, moderator | done |
| Ordinary, urgent, entrance-only with PDF, corrected notice | done, see 1 and 4 |
| Scheduled, joint with PDF, booking, cancel, remove space | done in Lipová 12, removed again |
| Weekly event, organizer moves out, take over | done |
| Faults, report, removal, appeal, reversal | done |
| Moved out, invited again | done |
| Hand over, close | done; closing asks for the name, everybody is told |
| Shop: add, two claims, details, sponsor, stop | done; leave not possible |
| Staff: claims, tickets, prices, suspension, audit | done; organizations fail; escalation dialog opened, not decided |
| 390 px: 15 administrator and 8 staff pages | no sideways scrolling, nothing broken |

Sent twice by a double click or by the back button: nothing. Registration, community, notices, joint notices, events, posts, reports, claims, tickets, and spaces were created once, and the form is empty after going back.
Not tested: banning, exports and import, real email and push, calendar subscription, 500 members.

# What confused me
A fault I had resolved being open again; "Someone has just booked" about my own booking; the empty Moderation page.

# Missing
Assignee, deadline, and private note on faults; a trash for notices; a way to give a pilot building the paid tools.

# Keep
The entrance notice, the correction with old and new text, "Moved out" with the friendly message, the answers to outdated tabs where they exist, the appeal page, the review case for staff, typing the name to close, the honest texts about prices.

# Ready for 3 to 5 real buildings, from the administrator's side?
**Not yet.** What blocks it:
1. Old confirmations count for corrected notices (1).
2. The organizations page for staff fails (2).
3. A double click reopens a resolved fault (3).
4. Old tabs overwrite notices, and a changed scheduled notice goes unannounced (4).
5. Notices vanish in one press without a trace of which (5).
6. A decision on the paid tools: switch them on for pilot buildings or tell the managers they are not included (7).
7. Outside my test, already known: working email, final legal texts. Also two staff accounts (12).

Items 1 to 5 look like small, separate repairs. With them done and 6 and 7 settled I would start with three buildings. The rest can follow during the pilot.

# Notes on method and leftovers
- My script helper started as a copy of the one from round two. I once looked at the last lines of the server log after finding 2; the finding rests on the screen.
- Left behind: accounts organization3-*@example.test, "Organization3 House" and "Organization3 Second" (closed), "Organization3 Housing", "Organization3 Bike Shop" (cannot be removed, see 6), one stopped sponsorship in Tuesday Runners, one open appeal, and up to two open reports about the shop.
