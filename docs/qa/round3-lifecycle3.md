# lifecycle3: one resident's whole life, twice
Slovak on a 390 px phone (Jana, account deleted at the end) and English at 1280 px (Ed, also deleted). Helpers: Rado (stranger), Filo, Gita, Hugo, Ivo, Kim, all lifecycle3-*@example.test. Chromium driven by scripts, no real phone. Screenshots: /tmp/claude-0/s/109729730334/scratchpad/qa3/lifecycle3/

**Verdict: not ready yet, because of one blocker (finding 1). Fix it, and from the resident's side this is ready for a pilot with 100 people.**
New findings: P0 0, P1 1, P2 3, P3 11.

## Earlier findings
| residents2 | Result | Evidence |
|---|---|---|
| N1 evidence after blocking | fixed | "Zobraziť správy" lists both conversations with every message; the report lets you tick any of them. j54, j60 to j63 |
| N2 decline is revealed | fixed, new side effect | Two pairs: sender keeps "Waiting for ... to accept", on the open page, after reload, and after a new try. rd4, rd7. See finding 2 |
| N3 Slovak homepage picture | fixed | Phone and desktop. crop1, sk-desk |
| N4 waste collection | fixed | "kedy je zvoz odpadu" and "smeti" find the calendar, though below two unrelated posts |
| N5 listing in a community you left | fixed | Only "Odstrániť"; the edit address shows the same page. m1 to m3 |
| N6 stopped from posting | fixed | "(you cannot post here now)" in help, market, event and post forms |
| N7 price limit | fixed | "Do 100 € nič nie je. Najbližšie stojí 140 €." |
| N8 claim status link | fixed | "See your request" |
| N9 going looks like cancelled | fixed | "You are going" is green in Lipová 12. d2 |

| access2 | Result | Evidence |
|---|---|---|
| N1 Slovak picture | fixed | as above |
| N2 menu focus | fixed | 2 px green ring. g1, g2 |
| N3 report sent | fixed | Text in a live region, focus on Done, Enter closes |
| N4 Slovak marked as English | fixed where checked | help, events, lost, market; detail and business pages not rechecked |
| N5 filter over tab at 320 | fixed | Tab is cut before the icon and scrolls. whome |
| N6 Slovak wording | fixed where checked | wizard sentence, quotation marks, "balík". Importance words and metrics heading not rechecked |
| N7 Slovak number formats | not retested | |
| N8 chart date at 320 | fixed | no clipped label measured |
| N9 /communities/new focus | fixed | focus on the name field. c1 |
| N10 listing type arrows | fixed | |
| N11 community label | fixed | "Všetky komunity" fits at 1024. w1024 |
| N12 truncation at 320 | fixed | Discover, market, events, search |
| N13 repeated event | fixed | once, "5 more dates" |
| N14 audit log | fixed | plain sentences; one leftover "Another change (ticket.closed)" |
| N15 Slovak dictionary | mostly fixed | With the file blocked, Create still does nothing, silently; it works again by itself once the file loads |
| N16 text at 200% | fixed | w200 |
| N17 map warnings | not fixed | still in the console, no visible effect |

I also met older ones: typing a place without choosing it now explains itself and reopens the list (fixed); joining from Explore joins once (fixed), from an event it does not (finding 3).

## New findings

### 1. Someone who threatens a neighbor can erase the report by deleting their account (P1, blocker)
- Page: /settings/delete, /platform/escalations, /c/.../manage/moderation, Settings > Decisions and appeals > Your reports
- Steps: Ivo sends Hugo a threat and writes a threatening post. Hugo reports both. Staff see the message, the district sees the post. Ivo deletes his account.
- Expected: open reports stay, with the reported text, until somebody decides; the reporter learns the outcome, as promised.
- Actual: both reports vanish at once from the platform and the district. Hugo's list says "You have not reported anything". No notification. Nobody on staff knows it happened, and I saw nothing that would stop him from registering again.
- Tried with two offenders (Gita, Ivo). Control: when only the reporter deletes the account, the report stays.
- The message itself remains with the victim as "Former neighbor" and can be reported again, but he has no reason to think he must, and Block is gone from that menu.
- Screenshots: i1 (before), i3 (after), i6 (before), i7 (after)
- Fix: keep a copy of the reported text and the case when an account is deleted, close it only by decision, show the reporter the case. Say so on the delete page under "What stays".

### 2. A declined request keeps swallowing messages after the two become neighbors (P2, side effect of the N2 fix)
- Page: profile > Message
- Steps: a stranger's request is declined. Later both are in the same community (once the sender was its administrator). He opens the profile and presses "Message ...".
- Expected: a normal conversation, as the setting "People from my communities" promises.
- Actual: with fewer than three earlier messages it looks sent, but the other person has nothing in Messages or Requests. After three: "You can write more once they accept your request", and there is no request to accept. It reopens only if the person who declined writes first. A message through a listing does arrive as a request.
- Seen with two pairs. Screenshots: rr1, rr2, rr3
- Fix: once they share a community, a new message should arrive as a new request at least.

### 3. "Join Lipová District to take part" on a public event does not join (P2)
- Page: /e/<event>, signed out
- Steps: press the button.
- Expected: registration that remembers the community and event, as the Explore page does.
- Actual: the sign-in page, "Create an account" is a small link. After registering nothing mentions the community; at the end a page asks you to press Join again, and the event is gone. A poster or shared event link is how many first residents will come.
- Entry seen three times, the whole way once (Ed), up to the communities step twice. Screenshots: ed00, ed0, ed3, ed4
- Fix: same link as Explore, then return to the event.

### 4. A new profile photo is lost without a word (P2)
- Page: /settings/profile
- Steps: choose a photo, it appears in the circle; change interests or place (they save themselves) or leave.
- Expected: saved, or a warning.
- Actual: not saved, no hint. Only "Uložiť" further down, under the name and text, saves it. Seen twice.
- Screenshots: n2, n9
- Fix: save the photo at once with "Uložené".

### 5. The confirmation covers half of Continue in the first minutes (P3)
- /onboarding, communities, 390 px. After Join the black message lies over the upper part of the button for about 4 seconds. The same message covers settings, and three stack up when you flip three switches. Screenshots: i8, s13c, n6. Fix: place it above the bottom bar, show one at a time.

### 6. Leaving a community does not say what happens to your own event (P3)
- The leaving dialog mentions listings, help and attendance, not events you organize. The event stays, without an organizer, until an administrator takes it over. The delete-account page explains this well. Screenshots: k8, k10. Fix: same block in the leaving dialog.

### 7. After approving a loan the owner cannot write to the borrower there (P3)
- The request form says to agree on handover in messages. After Approve there are only "Handed over" and "Cancel", and the borrower's note disappears. Screenshot: f6. Fix: "Message Rado", keep the note.

### 8. No Block after a report (P3)
- After "Report sent" there is only Done, and the menu on a listing offers only Copy link and Report. Posts and conversations do have Block. Screenshot: d1. Fix: offer "Block this person" there.

### 9. Slovak wording (P3)
- "Na Neighborly od december 2026": decembra.
- "Obsadené so 26. 12.. Vyberte iné dni.": two full stops. "26. 12. – 26. 12." for one day.
- Button "Prečítané" reads like a finished state; "Prečítal(a) som".
- One waitlist, three names: "medzi čakajúcich", "poradovník", "čakacia listina".
- "Dáme vedieť (Jozef Baláž)."
- Answering a question, the button says "Komentovať".
- "Máte požičané" lists a request nobody has approved.
- Empty name fields use the browser's own bubble, in the browser's language; other forms have proper messages. s06, n0, j74

### 10. Removed place stays in the field (P3)
- /settings/profile, "Odstrániť moje miesto" says "Miesto odstránené" while the field still shows Bratislava-Ružinov until reload. One run. Screenshot: n4.

### 11. The same question twice in a row on Home (P3)
- On the phone, "Which dentist here takes new patients?" is followed at once by a card with the same question. One run. Screenshot: s16. Fix: leave out what was just shown.

### 12. "Introduce yourself" can be published with the blanks (P3)
- The text "Bývam tu od … Susedom viem pomôcť s …" is ready with Publish active. I did not publish it. Screenshot: s24. Fix: ask before publishing with blanks.

### 13. Search explanation repeats itself (P3)
- "kedy je zvoz odpadu" shows „Kontajnery“, „Kontajnery“ v názve, and the calendar, the real answer, comes last. Screenshot: sqkedy.

### 14. The export forgets communities you left (P3)
- After leaving two communities, "communitiesYouLeft" is empty. One run. export.json

### 15. Administrator's menu keeps "1" after the last request is approved (P3)
- Until reload. One run. Screenshot: rn3.

## Tasks
Times are my impression of the steps, not measured with people.
| Task | Slovak phone | English laptop | About |
|---|---|---|---|
| Discover, register, confirm | done | done, detour (3) | 2 min |
| Onboard and join, code or button | done, very smooth | done, second Join needed | 2 min |
| Read, react, comment, post | done | poll done; comment only on the phone | 1 min each |
| Delete a post and undo | done, 8 s to undo | not tried | seconds |
| Search | done | one search as Martin | seconds |
| RSVP, waitlist, own event | done | looked only | 1 min |
| Sell or lend | done | done, lent and cancelled | 1 min |
| Borrow, withdraw | done | as Rado | 1 min |
| Ask for or offer help | asked | offered, taken back | 1 min |
| Message and reply | done | done | seconds |
| Decline a stranger | done | done | seconds |
| Block, find evidence, report | done, excellent | report only | 1 min |
| Move to another building | done | joined only | 3 min |
| Change settings | most done; e-mail form opened, not sent | password | 3 min |
| Export | done | not tried | seconds |
| Delete the account | done | done | 1 min |

Not tried: accepting a request, issues, lost and found, room booking, documents, a real keyboard on a phone.

## Confusing
Which of the two "Join" steps counts; the photo that looked saved; "Skončené" and "Odstrániť" are clear now.

## Missing
A preserved case file for reports; Block beside every report; text size setting; translation of English building posts for Slovak readers.

## Keep
Onboarding with a code; form errors that jump to the field; "To Lipová 12" beside Publish; undo; the page with all messages from a blocked person; the leaving dialog and "Čo po vás zostalo"; the delete page that lists exactly what goes and stays; confirmations before every destructive step I tried; dark theme.

## What blocks a pilot with 100 residents
1. Finding 1: reports must survive the deletion of the reported account.

Nothing else blocks. Fix 2, 3 and 4 before inviting people if you can: 3 loses newcomers, 2 loses messages, 4 disappoints on day one.
Known setup, not a finding: this server sends no e-mail, and nobody can finish registration without the confirmation e-mail. The pilot needs working mail.

## Left behind
Rado and Kim; communities "Lifecycle3 House" and "Lifecycle3 Skúšobný dom"; one open report on Nina's armchair ("please ignore"), possibly Jana's report on Ed and Rado's threat report. Jozef received a ladder request, withdrawn; Anna an offer of help, taken back.
