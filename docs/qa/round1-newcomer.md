# Newcomer: moved to Ružinov, knows nobody
Laptop 1280x800 in English (petra.newcomer@example.test), phone 390x844 in Slovak (maria.newcomer@example.test). Two throwaway accounts for repeat checks: newcomer3@example.test, newcomer4@exmaple.test. Screenshots are in `newcomer/`.

Counts: P0 0, P1 2, P2 9, P3 7.

**Slip of mine:** while fetching my confirmation email from the shared /dev/mail, my script opened the confirm link of another tester, mgr-res1@example.test (invite XQ6WWDBV). That address may now be confirmed without its owner doing it. Take that into account in the manager tester's results.

## Findings

### 1. "Going" looks already chosen before you answer (P1)
- Page: every event detail I opened (4 events)
- Steps: open an event you have not answered, for example "Courtyard punch and board games".
- Expected: three neutral choices.
- Actual: "Going" is solid green with a check mark. The markup says aria-pressed=false. After a click the button looks exactly the same; only the heading ("Are you coming?" to "You are going") and the count change, 1.6 s later in the one run I timed. On a full event "Waitlist" is pre-checked the same way. I believed I was already signed up; a real person would leave without a place.
- Screenshots: l43.png (before), l44.png (after), l45.png (waitlist before), p27.png (phone before)
- Fix: no fill or check until chosen; react at once on click; show a "You are going" toast.

### 2. An account with an unconfirmed email gets into the private building (P1, privacy)
- Page: /login, /onboarding, /c/lipova-12, /c/lipova-12/members
- Steps: register with any address, never open the email, sign in with the password, enter LIPOVA12. Done with two accounts, one on a mistyped domain I do not own.
- Expected: confirm the email before seeing a private building.
- Actual: "You are in". With the first account I then read the feed, the notices and the full list of member names. Only posting and messaging are blocked. The code is still needed, so this is not an open door.
- Screenshots: l21.png, l32.png, l33.png
- Fix: require a confirmed email before a private community opens, or hold the membership as pending.

### 3. The code with a diacritic is refused: LIPOVÁ12 (P2)
- Page: /join and the onboarding code field
- Steps: type LIPOVÁ12, the natural spelling of the street, and continue.
- Expected: accepted, as "lipova 12" and "lipova-12" are.
- Actual: "We do not know this code". /join drops the letter entirely (address becomes /join/LIPOV12), empties the field, and tells you to compare letter by letter with something you can no longer see.
- Screenshots: p15.png, p35.png
- Fix: turn Á into A before cleaning; keep the typed text in the field.

### 4. "Public events nearby" opens an empty page (P2)
- Page: /home without a community, then /events
- Steps: skip joining, on Home press "Verejné podujatia v okolí". Tried with no place set and with Ružinov set.
- Expected: the public events that a signed-out visitor sees at /explore/lipova-district (cleanup, coffee evening).
- Actual: "Zatiaľ nič v pláne" and an invitation to plan an event. The app looks dead to exactly the person it must win.
- Screenshots: p11.png, p13.png, p41.png
- Fix: list public events near the chosen place, or ask for the place.

### 5. A "wanted" item is shown as if for sale (P2)
- Page: /home side column, /discover
- Steps: compare "Curtain rail, about 2 meters" there and in /market.
- Expected: "Wanted, up to €15".
- Actual: Home and Discover say only "€15". Marketplace says "Wanted, Up to €15".
- Screenshots: l42.png, l47.png
- Fix: use the marketplace label everywhere.

### 6. "Use a different email" erases the whole form (P2)
- Page: /register, "Check your email"
- Steps: register with a typo, press "Use a different email".
- Expected: the form with everything kept and the email ready to correct.
- Actual: name, email, password and both checkboxes are empty. Refreshing the "Check your email" page also returns an empty form.
- Screenshot: l55.png
- Fix: keep name and checkboxes, prefill the email.

### 7. Private buildings are listed although we are told they are not (P2)
- Page: /explore against onboarding step 3 and /communities
- Steps: read /explore ("Private buildings are not listed here"), then register and choose Ružinov.
- Actual: "Lipová 12", its 48 flats and its member count are offered to any new account, confirmed or not.
- Screenshots: l05_explore.png (the promise), l18.png, p17.png
- Fix: hide them, let the administrator choose, or correct the sentence.

### 8. The example in the code field is a real, working code (P2)
- Page: onboarding step 3
- Actual: the placeholder "For example LIPOVA12" lets anyone into Lipová 12. I would also have thought it was already filled in. It is partly a demo coincidence, but short street-and-number codes are guessable anyway.
- Screenshots: l18.png, p38.png
- Fix: a neutral example that is never issued; consider less guessable codes.

### 9. A half-written comment is lost on refresh (P2)
- Page: post and event detail
- Steps: type a comment, refresh. Tried on a question and on an event.
- Expected: kept, as the post composer does so well.
- Actual: empty field.
- Fix: reuse the composer's draft saving.

### 10. The Slovak homepage shows an English app (P2)
- Page: / in Slovak on the phone
- Actual: Slovak text, then a large preview saying "All my communities", "Good evening", "I have read this". I doubted the app itself was in Slovak. It is, and the Slovak is good.
- Screenshot: p01.png
- Fix: a Slovak preview for the Slovak page.

### 11. Slovak reader, English building (P2)
- Page: /home and /c/lipova-12 in Slovak
- Actual: official notices, the welcome message, rules and events are in English, and the post menu has no translation. The person who needs the hot water notice may not understand it. Translation may exist and be hidden because there is no AI key here; I could not tell.
- Screenshots: p20.png, p25.png
- Fix: Slovak demo content for Slovak visitors; show translation or say it is unavailable.

### 12. "Send it again" does not send anything (P3)
- Page: yellow bar on every page before confirming
- Actual: opens Sign-in and security, where you must find "Send the link again". The composer error "Confirm your email first" has no button at all.
- Screenshots: l26.png, l29.png
- Fix: send from the bar and the error, then confirm it.

### 13. Two names for saved things (P3)
- Actual: the menu says "Saved", the toast "Saved to My Neighborhood", the page "My Neighborhood". I looked for a neighborhood page. The toast has no link.
- Screenshots: l39.png, l40.png, l46.png
- Fix: "Saved" everywhere.

### 14. The event list starts with January 3, before December 27 (P3)
- Actual: a large card out of order, without a word on why. "Repair hour in the basement" also fills five more rows, up to June.
- Screenshot: l41.png
- Fix: label it "Featured"; show a repeating event once.

### 15. "Saturday cleanup" is on a Sunday (P3)
- Page: /explore/lipova-district, /events. Demo data: "Sun, January 3".
- Screenshot: l06_comm.png
- Fix: rename it or fix the date.

### 16. The place must be picked from the list, and nothing says so (P3)
- Page: onboarding step 2
- Actual: type "ruzinov", close the list, Continue stays grey without a reason.
- Screenshot: l16.png
- Fix: accept the single best match or say "Choose a place from the list".

### 17. "Four short steps", five bars (P3)
- Page: onboarding. The welcome page is counted. Screenshot: p06.png
- Fix: do not count it.

### 18. You press Join twice (P3)
- Steps: "Join Lipová District" on the public page, register, confirm, finish onboarding.
- Actual: registration never mentions Lipová District, and at the end you land on it with "Join" again. The destination is remembered, which is good.
- Screenshots: l04_reg.png, p40.png
- Fix: "You are joining Lipová District" during registration, and mark it as chosen in step 3.

## Tasks
Times are rough estimates for a person, not measured; I drove the browser with scripts.

| Task | Laptop EN | Phone SK | About |
|---|---|---|---|
| Understand what it is | done | done | 1 min |
| Register | done | done | 1 to 2 min |
| Onboarding | done | done, skipping the place | 2 min |
| Find the neighborhood | done | done, 821 05 | under 1 min |
| Join a community | done | list seen, joined only the building | under 1 min |
| Join the building by code | done | done, failed first with Á | 1 min |
| Understand the home screen | done | done | 1 min |
| Find something nearby | done (map, Discover) | done (search) | 1 min |
| Write a post | done after confirming email | done | 1 min |
| Answer a neighbor | done | done | under 1 min |
| Sign up for an event | done, with doubt | done, with doubt | 1 min |
| Save something | done | done | seconds |

Wrong things tried:
- Good: postal code with and without a space, no diacritics in places and search, spaces and capitals in the email, wrong password and mistyped email at sign-in (clear message), refresh during onboarding, confirming twice, leaving a post half-written, skipping the place and communities.
- Unclear: once, browser Back from step 2 left me on step 2. Later Back presses worked. Not repeated, so not a finding.
- Small: "Forgot your password?" does not carry over the email already typed.

## Hesitations
- Is this building already filled in, or is LIPOVA12 an example?
- Did I sign up for the punch, or was I signed up already?
- Which should I join, Lipová District or Lipová 12? Nothing says the building belongs to the district.
- "Join" goes to my account, but where did the community I picked go?
- The building feed shows a quick-loan offer asking for a deposit and a threat to a family upstairs. Probably planted for moderation testing, but it is a poor first impression.

## Missing
- A word on who to meet first: other newcomers, or a building contact.
- A link from the "public events" promise to real public events.

## Keep
- Post drafts that survive refresh, Back and the unconfirmed-email block. Best moment of the test.
- "This reads like a question. Make it a question."
- Place search: forgiving and fast.
- Skipping leads to a clear next step.
- Calm design, natural Slovak, no sideways scrolling on the phone pages I measured.
- "Homes are never shown" on the map, and short privacy sentences where they matter.

## Verdict
I understood it in a minute and would stay. It feels finished and kind. The event button and the open door to the building must be fixed first.
