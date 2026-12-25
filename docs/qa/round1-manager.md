# Role: manager (residential complex, 500 residents)
Screenshots are in manager/. My own community: "Manager Test Residence" (/c/manager-test-residence), organization "Manager QA Housing". Residents: mgr-res1 (Ada), mgr-res2 (Boris), mgr-res3 (Cyril) @example.test. Temporary items I added to Lipova 12 (a room, two invitations, scheduled notices) were removed again.

Counts: P0 0, P1 4, P2 10, P3 7.

## Findings

### 1. Correcting an urgent announcement tells nobody, and old confirmations still count (P1)
- Page: /create?edit=<urgent announcement>
- Steps: publish Urgent "Gas leak in entrance A: leave the building now". Cyril presses "I have read this". Edit the headline to "CORRECTION: gas leak is in entrance B" and save.
- Expected: the option (for urgent, the default) to send the correction again, and confirmations reset or marked as given for the old text.
- Actual: no notification, no email, nothing on Cyril's home card. The page still says "Confirmed reading 1 of 3" although he confirmed different instructions. Only a small "(edited)". Repeated with a second edit, same result.
- Screenshot: corr_res3.png, leave2.png
- Fix: on saving an urgent or important notice ask "Notify everyone about the change?", reset confirmations, show the card again.

### 2. A removed resident walks straight back in with any poster or letter code (P1)
- Page: Members > Remove from the community, then /join/<code>
- Steps: remove Boris ("Moved out"). As Boris open /join/FDQTRWAY (verifying code), press Join. Repeat with the entrance poster code G23Y5XGW.
- Expected: the dialog says "They lose access but may ask to join again", so a request the administrator approves.
- Actual: immediate membership both times, no request. With the verifying code he is a verified resident again. A ban does block the code ("You were banned"), but a ban is the wrong tool for somebody who moved out.
- Screenshot: remove.png, rejoin.png, rejoin_G23Y5XGW.png
- Fix: send previously removed people to approval whatever code they use.

### 3. An appeal can reach nobody, and the manager is told "Nothing is waiting. Well done." (P1)
- Page: /manage/moderation?view=appeals
- Steps: one owner plus one moderator (a normal small team). The owner restricts Ada for a week; Ada appeals.
- Expected: somebody can decide it, or the owner is told to appoint a second administrator.
- Actual: the owner sees "This was your decision, so someone else has to look at the appeal" only if they open the tab. No notification, no badge, Overview says nothing is waiting. The moderator has no Appeals tab. It waits for Neighborly after 7 days, exactly as long as the restriction.
- Screenshot: app1.png, app2.png
- Fix: notify the owner, show it in the overview with "Appoint a second administrator", and pass to Neighborly at once if nobody is eligible.

### 4. No flat or entrance anywhere after approval (P1 for my job; missing function)
- Page: /manage/members, members CSV, invitation import
- Steps: Cyril asks to join with the note "Flat 7, entrance A"; approve him; look at the list, his History, and the export. Import a CSV with name, flat, and email columns.
- Expected: a flat or entrance field only administrators see, usable in search, export, and as an announcement audience.
- Actual: the note is deleted on decision (stated beforehand). The import uses only the email column. List and CSV hold name, role, dates, verification. I cannot tell who has not joined, who lives where, or write to entrance A only.
- Screenshot: verify.png, imp1.png
- Fix: optional private flat/entrance field, prefilled from request, letter code, or CSV; audience by entrance.

### 5. The reporter can decide the appeal against their own report (P2)
- Page: /manage/moderation?view=appeals
- Steps: Cyril reports Ada's post; the owner sanctions Ada; Cyril is an administrator; Ada appeals. As Cyril choose "Keep the decision" or "Reverse the decision".
- Expected: blocked, as in the report queue, which correctly says "You reported this yourself, so someone else has to decide."
- Actual: accepted. Done twice (one reversed, one kept).
- Screenshot: app_by_reporter.png, own_report.png
- Fix: apply the same conflict check to appeals.

### 6. The publish error is hidden behind the bottom bar (P2)
- Page: /create
- Steps: as a restricted member write a post and press Publish at 1280x900.
- Expected: a visible reason.
- Actual: nothing seems to happen. "You cannot post in this community right now..." is rendered at y=881, underneath the sticky Publish bar. The form also lets a restricted person write everything first.
- Screenshot: restr.png, restr_full.png
- Fix: show the message above or in the bar and scroll to it; warn when the form opens.

### 7. The standard poster bypasses "Joining needs approval" (P2)
- Page: /communities/new step 5
- Steps: choose "Joining needs approval", finish, print the offered poster, open its code.
- Expected: a warning or a choice.
- Actual: the "First neighbors" code is unlimited, has no end date, and admits anyone who photographs it, unapproved. The rule is explained only later on the Invitations page. In a complex with couriers and visitors I would not notice. (Members' personal links do go to approval, which is right.)
- Screenshot: new3_3.png, poster.png
- Fix: ask "People with this code: join right away / need approval" on step 5; suggest an end date.

### 8. An urgent alert to everyone goes out with one press (P2)
- Page: /create?kind=announcement
- Steps: choose Urgent, press Publish announcement.
- Expected: "This goes to 500 people now, also those who turned notifications off. Send?"
- Actual: sent immediately, with email to every member. Moderators can do it too.
- Screenshot: urg0.png, urg1.png
- Fix: one confirmation with the number of recipients.

### 9. I can see how many read a notice, but not act on it (P2)
- Page: announcement detail, /manage/announcements
- Steps: open "No hot water on Tuesday" as lucia.
- Actual: "Seen by 22 of 34, Confirmed reading 12 of 34". No reminder to those who have not read it, no way to know who still needs paper. The author counts in the total ("0 of 4" when three others could read it).
- Screenshot: l_water.png
- Fix: "Remind those who have not read it" (keeps names private); exclude the author; names or flats for urgent notices only, said openly to residents.

### 10. No documents, only photos (P2)
- Page: /create?kind=announcement, /events/new
- Expected: attach a PDF (minutes, annual statement, agenda, tender).
- Actual: only "Add photo"; no document library. I would keep sending email for this.
- Screenshot: ann1.png
- Fix: PDF attachments and a Documents tab.

### 11. Faults have no place in the management menu (P2)
- Page: /manage, /issues
- Steps: a resident reports "Water leaking in the garage".
- Actual: the overview shows "1 new issue report", but the menu has no Issues entry, and once reviewed or forwarded it leaves the manager's area; /issues is one general list over all my communities. No assignee, deadline, internal note, or cost.
- Screenshot: mine.png, l_issues.png, issue3.png
- Fix: "Issues" in the menu, filtered to the building, with assignee, due date, and private note.

### 12. After handover the community stays linked to the former manager's organization (P2)
- Page: Settings > Hand over; /organizations/<slug>
- Steps: link the community, hand it to Cyril, leave it.
- Expected: the link ends, or the new owner is asked.
- Actual: my organization still lists it, with Unlink. Cyril sees no trace in Settings, Billing, or Organizations and cannot end it. The organization page is where a paid plan shows requests, reports, and issues. I could not verify what a paid former manager would see.
- Screenshot: hand2.png, hand3.png
- Fix: say it in the dialog; show and allow ending the link in the community's settings.

### 13. Moving out is treated as a punishment (P2)
- Page: Members > Remove
- Actual: the dialog asks "Which rule does it break?" and a reason; the tenant gets "You were removed... Reason" with an appeal.
- Screenshot: remove.png
- Fix: a neutral "Moved out" action with a friendly message.

### 14. Import skips rows without saying which (P2 at 500 rows, borderline P3)
- Page: Invitations > Import a list
- Steps: 5 rows, one invalid address, one empty, one duplicate.
- Actual: no preview; a short toast "2 invitations are on their way. 2 rows had no email address." Not which rows. Semicolon CSV works well. Up to 500 people per file, each then a line in one long invitation list without search.
- Screenshot: imp1.png, imp2.png
- Fix: preview before sending, a downloadable list of skipped rows, grouping per import.

### 15. The activity log CSV is not usable as evidence (P3)
- Page: /manage/export/audit
- Actual: the column "about" says "user", "report", "community", without the name shown on screen; actions are codes (member.approved); times are UTC.
- Fix: same words, names, and time zone as on screen.

### 16. Billing says "Free: Current plan" while the organization covers everything (P3)
- Page: /c/lipova-12/manage/billing. Screenshot: l_billing.png. Fix: show the organization plan as current.

### 17. The logo is listed as Pro but works on Free (P3)
- Page: free community > Settings, against the Billing table "Logo, cover, and colors". Screenshot: logo.png is the uploaded test image after saving in Settings. Fix: correct the table.

### 18. Events that run past midnight show no second date (P3)
- Page: event detail. Start 18:00, end 17:00. The form says "The next day" in small grey text; the published event reads "6:00 PM - 5:00 PM". Screenshot: ev3.png, ev4.png. Fix: show the end date; warn above 12 hours.

### 19. The time zone of a scheduled announcement is not stated (P3)
- Page: /create?kind=announcement. With the device in UTC, 10:00 entered is shown as 11:00. On a Bratislava device it is correct. Events do say "Times are in Bratislava time". Fix: the same hint and behavior here.

### 20. A cancelled booking does not say which one (P3)
- Page: resident's Notifications: "An administrator cancelled your booking of Manager QA Room." No date or time, and I cannot enter a reason. The dialog's buttons are "Cancel" and "Cancel booking". Screenshot: fac5.png. Fix: date, time, optional reason, "Keep booking".

### 21. "Discover" is highlighted in the menu while I manage my building (P3)
- Page: all /manage pages, also on the phone. Screenshot: lucia_manage.png, mob.png.

## Tasks (times are for a person clicking through; estimates)
| Task | Result | Time |
|---|---|---|
| Register, confirm, onboarding | done | 3 min |
| Create the building with rules, first posts, poster | done, very good | 3 min |
| Code, QR, A4 poster (EN/SK), email invitations | done | 3 min |
| Import a list (lucia) | done, names and flats dropped | 2 min |
| Approve, verify | done, two separate steps, one person at a time | 1 min |
| Appoint moderator, administrator | done, clear explanation of powers | 1 min |
| Remove, ban | done, see 2 and 13 | 2 min |
| Urgent announcement, read counts | done, see 1, 8, 9 | 2 min |
| Scheduled announcement (Pro, lucia) | done | 2 min |
| Announcement to several communities | form opened, not sent | - |
| Official event | done | 2 min |
| Room: create, book as resident, cancel, remove | done | 4 min |
| Report, sanction, notice to person and reporter, appeal, answer | done only after appointing a second administrator | 8 min |
| Fault: submit, forward, resolve | done, reporter informed at each step | 3 min |
| Member search, export | search ignores accents, good; no flats | 1 min |
| Analytics, CSV | read, clear | 2 min |
| Branding | logo tested; cover and color seen, not changed | 1 min |
| Paid plan | not possible, sales not open | - |
| Organization, link a building | done; the overview needs the 99 euro plan | 2 min |
| Hand over, leave | done, sole owner is stopped and guided | 2 min |

Not tested: behavior with 500 real members, member list paging, cover photo and color, buying a plan.

## What confused me
Approved is not verified. Reports about people sit in Moderation, broken things under Issues. Some codes skip approval, members' links do not. Community Pro is described for apartment buildings, Organization for several, and I would need the second for two or three houses.

## My honest answers
- **Would I replace my current tools?** Not yet, partly. I would replace the WhatsApp group and use it beside email and paper for six months. Email stays for documents and for people I cannot see are missing; paper stays for older residents.
- **Would I pay 19 euros a month?** For one building, yes, but only after findings 1, 2, and 4 are fixed and PDFs work. That is 4 cents per resident. Today free already has announcements, faults, and events; what I would buy is scheduling, room booking, import, and exports. 99 euros for several buildings needs entrances, contractors, and documents first.
- **What would stop me?** Not knowing who lives in which flat; moved-out people returning by an old code; residents who do not join; ads that stay even on a paid plan; draft legal texts and a data processing agreement for owners; no way to buy or get a promise of support today.
- **What would save me most time?** One notice with read counts instead of paper on every door; faults with a public status, so people stop calling; room booking.
- **What is missing?** Flats and entrances, targeted notices, PDF documents, reminders to those who have not read, printing a notice for the door, owner voting with shares and a record, fault assignment and deadlines, blocking a room for repairs, bulk approval, "moved out", fees or deposits for the common room.

## What I would keep
Setup with ready rules and first posts, the poster, clear role dialogs, the reasoned and appealable decisions, reporter anonymity, the activity log, fault status with notifications, the honest note that there is no link to the city, protection against leaving without an owner, and the phone layout.
