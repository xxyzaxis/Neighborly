# Residents (zuzana, jozef, tomas): findings
Phone 390x844 unless stated. Screenshots in residents/. No P0 or P1 found.

1. **Slovak search cannot find the hot water outage** (P2) /search
   - Steps: as jozef search "teplá voda", "voda", "kedy nepôjde teplá voda?", "odstávka vody".
   - Expected: "No hot water on Tuesday", as zuzana gets for "when is the hot water off". "zubar", "výťah", "schôdza", "vŕtačka" and "rebrik" do cross languages.
   - Actual: "nič sme nenašli". "kedy nebude teplá voda" returns a sewing machine.
   - Shot: j-tepla-voda.png. Fix: add utility words (voda, teplá, kúrenie, elektrina, plyn, odstávka) to the bilingual search terms.
2. **An important notice leaves the top of Home once read, before it applies** (P2) /home
   - Steps: as jozef press "Prečítané" on both notices, then reload or come back. Zuzana's Home was already like this.
   - Expected: Tuesday's outage stays, at least as one line. The landing page promises "Stays on top until it expires"; the notice is valid to Dec 30.
   - Actual: right after the tap it shrinks to one line, but on the next visit it is gone and only the Dec 15 "Who to call" remains. A parent catching up sees no outage at the top.
   - Shot: j-read.png (just after), desk-home.png and home-zuzana.png (later). Fix: keep read notices collapsed until they expire.
3. **The bell stays unread after you have read the thing itself** (P2) bell, notifications
   - Steps: (a) jozef marks the hot water notice read on Home; (b) zuzana opens that notice's page; (c) zuzana opens and replies in her question, which has a new answer.
   - Expected: the matching notification clears. Actual: count unchanged in all three cases. It clears only when opened from the notification list, so the number stops meaning anything.
   - Shot: z-notif-stale.png. Fix: clear notifications for an item when it is opened or acknowledged.
4. **One chat per person: a second listing takes over the first** (P2) /messages
   - Steps: tomas asks for zuzana's clothes and they agree Saturday at 10; zuzana then messages tomas about his bike.
   - Expected: two topics, or a marker in the chat where the topic changes.
   - Actual: the whole chat, clothes pickup included, is headed "Blue trekking bike, Sold". The clothes listing is no longer linked or named for either person.
   - Shot: z-merged.png, t-chat2.png (before). Fix: put a listing card in the message stream at each change of topic.
5. **Childcare is in the directory but search does not find it** (P2) /search
   - Steps: as zuzana search "childcare", "babysitter", "nanny".
   - Expected: Detský klub Gombík, whose category is literally "Childcare".
   - Actual: "childcare" gives bikes with a child seat, "nanny" gives the doorbell warning, and "babysitter" gave nothing before I posted my own question. Only "stráženie detí" lists it, as "similar spelling".
   - Shot: z-childcare.png. Fix: search business categories and add childcare synonyms.
6. **"Something for kids this weekend" finds no events** (P2) /search
   - Steps: search that phrase, then "events for kids" and "kids events".
   - Expected: events in the "For children" category, or a plain "nothing this weekend, next is Monday's playground morning".
   - Actual: it shows it understood "kids, this weekend", then lists a stroller question and a bike for sale. No Events section appears at all for any of the three phrases. The Events page has a "For children" filter but no weekend filter.
   - Fix: map kids and children to the event category; when dates are given, show events first and the nearest date if none match.
7. **Text at 200 percent breaks the phone layout, and there is no text size setting** (P2) all pages
   - Steps: set the page's base font size to 200% at 390 px wide (I simulated this in the page; a real phone's text setting may differ). Look for a size choice under Settings, Jazyk a vzhľad.
   - Expected: everything reachable without sideways scrolling.
   - Actual: page is 491 px wide on Home, 554 on Events, 609 on the notice board. The account button is off screen, the community name becomes "V...", and "Potrebujem" spills out of its card. 150% also overflows (419 px); 130% is fine. Desktop at a 640 px width (like 200% zoom) works on the six pages tried.
   - Shot: j200-sheet.png. Fix: let the header and two-column cards wrap; offer "larger text" in Settings.
8. **"bycicle" finds nothing** (P2) /search
   - Steps: search "bycicle" as tomas or zuzana. "bicyle", "dentsit", "dril" and "playgroud" are tolerated.
   - Expected: bikes. Actual: nothing found. Fix: allow swapped letters and check typos against synonyms too.
9. **Search ignores a price limit** (P3) /search
   - Steps: "bike under 100 euros". Actual: shows "Searching for: bike, 100, euros", then bikes at €120.50 and €140. Fix: read it as a maximum price.
10. **A saved listing being sold tells nobody** (P3) /market
    - Steps: zuzana saves the bike and messages tomas; tomas taps Sold. Expected: a notice to her, or a prompt to him to answer waiting people.
    - Actual: no notification and no prompt, and his chat with her question stays unanswered. Saved, the chat header and the listing do say Sold. Fix: notify people who saved it or asked.
11. **Message badge on an open page took about 40 seconds** (P3)
    - Steps: leave zuzana on Home while tomas writes. Actual: badge appeared after 40 s (one timed run). An open chat updated within 3 s. Fix: use the chat's live channel for the badge.
12. **Reply notification does not say where** (P3) /notifications
    - "Zuzana Benková replied to your comment" has no title or excerpt, unlike the others. It does open the right comment. Fix: add the post title.
13. **"You asked" on things nobody asked** (P3) /notifications/digest
    - Zuzana's "Questions answered" includes her free ficus trees and a lamp report, both marked "You asked". Shot: z-week.png. Fix: include only questions, or say "Your listing" and "Your report".
14. **The asker's own reply counts as an answer** (P3) /p/...
    - One neighbor answered and zuzana replied to him; the page says "2 answers". Shot: z-replied.png. Fix: count only top-level answers.
15. **Cancelling a borrow request speaks of a "loan"** (P3) /market
    - A request still waiting for approval asks "Cancel this loan?" with buttons "Cancel" and "Cancel the loan". Fix: "Withdraw request" and "Keep it".

## Tasks
Times are my impression of the steps for a person; I drove the app with scripts and did not time a human.
| Task | Result |
|---|---|
| Parent: catch up in a minute | Partly. "Your week nearby" is excellent; Home hides the read outage (2) |
| Parent: something for children this weekend | Partly. The category filter shows nothing before Monday; Sunday's board games turned up by browsing; search failed (6) |
| Parent: ask for a babysitter | Done, about 1 min; answer arrived and she was notified |
| Parent: give away clothes, arrange pickup | Done, about 2 min; live chat with "Seen" |
| Parent: vote in a poll | Done; changed her vote, totals right, and right again after jozef voted (26 to 27) |
| Jozef: read notices, ask for help, thank the helper | Done; tomas was notified of the yes and of the thanks |
| Jozef: report a broken light | Done; lucia was notified |
| Jozef: text at 200 percent | Failed on phone in simulation, fine at desktop zoom (7) |
| Tomas: sell a bike, set it to sold | Done; it left search results |
| Tomas: borrow a drill | Done; taken days blocked, milan approved, tomas notified |
| Tomas: search | Mixed (1, 5, 6, 8, 9) |
| Tomas: follow a discussion, get replies | Done; notified each time. I opened the reply but did not write back |

**Confused me:** the bell number; the sold bike heading a chat about clothes; "loan" for a request.
**Missing:** weekend filter for events, text size setting, a childcare choice under Help. Slovak users get a Slovak interface but English posts with no translation on the pages I opened (much of the demo content is English).
**Keep:** the help flow from request to thanks, borrowing with dates, the weekly page, the Create menu, the plain wording, explained search matches, visible audience on every form.

**Come back next week?** Zuzana yes, for the weekly page and giveaways. Tomas yes, for borrowing and selling. Jozef probably, because asking for help is easy, but not if he needs large text on his phone or searches for the water outage in Slovak.

**Demo data I changed:** zuzana's and jozef's votes in the courtyard poll; jozef's two notices marked read; tomas's own Dec 31 drill request cancelled and replaced by Dec 29 to 30, approved by milan; tomas follows the pool question, where zuzana left a "[residents]" comment. New items are titled "[residents]".
**Limits:** jozef is a moderator of Lipová 12, so he sees extra controls there. Findings 9 to 15 were each seen in one flow, not repeated end to end.
