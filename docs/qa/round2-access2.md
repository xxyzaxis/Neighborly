# access2: second round, mobile, WCAG 2.2 AA and visual
Chromium only, touch emulated, axe-core. No real phone, Safari or screen reader: announcements were judged from the DOM. Shots are in access2/. "One run" marks what I saw only once.

New or still open: P0 0, P1 0, P2 4, P3 13.

## Old findings
| # | Title | Result | Evidence |
|---|---|---|---|
| 1 | Focus lost after an action | mostly fixed | RSVP keeps focus on the button; comment moves it to the new comment; moderation moves it to the list. Report: focus goes to a FOOTER, see N3 |
| 2 | Results not announced | partly | "You might go", "Comment added" and "Done. The decision is in the activity log." are announced; "Report sent" is not (N3) |
| 3 | 400 percent zoom, /create | fixed | 320x225: nothing sticky, no control covered over a full Tab cycle. z400.png |
| 4 | Bars above the keyboard | fixed (emulated) | 390x430 and 320x300: navigation hidden, typed text visible in create and comment. kb.png |
| 5 | "Allow comments" behind Publish bar | fixed | the switch was uncovered when focused (hit test at 1280x900) |
| 6 | Analytics too wide | fixed | no overflow at 320, 390, 1024; the last date label is now clipped, see N8 |
| 7 | Failed submit loses focus | fixed on the listed pages | market, issues, help, lost, events and moderation move focus to the invalid field, in view. Missed on /communities/new (N9) |
| 8 | Menu focus invisible | NOT fixed | see N2 |
| 9 | Slovak content not marked | partly | issues, market cards and feed have lang=sk; others do not (N4) |
| 10 | Radios ignore arrows | partly | /create works; listing type on /market/new does not (N10) |
| 11 | Discover scrolls sideways at 320 | fixed | overflow 0, English and Slovak |
| 12 | Low contrast | fixed | no axe contrast failure on /help or /directory |
| 13 | Label not in name | mostly fixed | EN/SK and "Add a comment" fixed. Axe still flags the avatar button, community switcher and reaction button |
| 14 | Headings and landmarks | mostly fixed | heading order right on /market and /directory; two unnamed asides remain on community pages (axe landmark-unique) |
| 15 | Small targets | fixed on /home and community | axe reports none there; 1 left on /search?q=chair |
| 16 | Contradictory reason text | fixed | "At least 10 characters. Kept in the activity log for other administrators. The person does not see it." |
| 17 | Offline page does not recover | fixed | returned by itself within 6 s |

Total: 9 fixed, 7 mostly or partly, 1 not fixed, 0 worse. Two unnumbered remarks are unchanged: pressing React sets "Like" and opens the picker (react.png), and "Remove" / "Close without action" do not name their report.

## New and remaining findings
**N1. P2 - The main picture on the Slovak landing page is half English.** / in Slovak, phone and desktop.
Steps: choose SK, look at the first app picture. Expected: Slovak. Actual: "Topoľová je medzi školou a lekárňou uzavretá pre autá do piatka evening. The pavement stays open on the park side. Bus 61 stops at Jaseňová instead..." It is the first thing a Slovak visitor sees. Files: /preview/home-wide-sk-light.webp and phone-narrow-sk-light.webp. I did not inspect every other preview. Shots: sk_preview_d.png, sk_preview.png. Fix: translate the whole notice and retake the pictures.

**N2. P2 - Menu focus is still almost invisible** (2.4.7, 1.4.11; old 8). Community switcher, account menu, "More options".
Steps: open with Enter, press Down. Expected: a visible ring. Actual: outline none, no shadow, only #f1ede5 on white (about 1.2:1). Shot: menu.png. Fix: use the normal green focus ring.

**N3. P2 - "Report sent" is not announced, and Enter does nothing** (4.1.3; old 1 and 2). Post, listing, lost notice; seen 3 times.
Steps: send a report by keyboard. Expected: the result is read and focus is on the message or Done. Actual: the live region in the dialog stays empty; focus is on the FOOTER around "Done", so Enter does not close it; one more Tab is needed. Shot: report2.png. Fix: focus the "Report sent" heading or the Done button, and fill the live region.

**N4. P2 - Slovak text is still marked English in several places** (3.1.2; old 9). English interface.
Pages: /help, /events, /lost and their detail pages ("Nejde mi prepnúť televízor", "Večer pri káve", "Detské okuliare"), business description, news and reviews. Nearest lang is "en". Fix: apply what /issues and /market already do.

**N5. P3 - Filter icon covers the last feed tab on small phones.** /home at 320 px: "Sledované" ends at 294 px and the filter button starts at 272; "Following" ends at 318. In English they still overlap by 6 px at 360. A tap on the end of the word opens the filter. Shot: tabs320.png. Fix: reserve the button's width and scroll the tabs.

**N6. P3 - Slovak wording errors.**
- /manage/announcements: "Potvrdený (23 z 72)" beside "Prečítalo 61 %": should be "Potvrdilo" (one run).
- /platform/metrics: the usage table heads analytics events with "Podujatie" (a community event): should be "Udalosť" (one run).
- Community wizard, last step: "[name] je pripravená" breaks for masculine names ("... Skúšobný dom je pripravená"): "Komunita [name] je pripravená". Also "Vitajte v [name]" is not inflected; use "Vitajte v komunite [name]".
- Announcement importance mixes genders: Bežná, Dôležité, Naliehavé.
- Search explains a match with English quotes and a folded word: “stoliciek” v texte. Use „stoličiek“.
- The marketplace is "Bazár" everywhere but "burza" in billing; a plan is "balík" on /pricing and "plán" elsewhere.

**N7. P3 - Number formats in Slovak.** Analytics "100%" and "24%" beside "61 %"; revenue axis "€200" beside "181 €"; /platform/health "7.9 ms, 20,7 MB" (one run each).

**N8. P3 - Last chart date is clipped at 320 px.** /platform/metrics shows "12/2" for 12/21. Shot: lab320.png. Fix: end-anchor the last label.

**N9. P3 - /communities/new keeps focus on "Continue" after an error.** The error is announced but focus does not move to the field, unlike the other forms. Shot: err_communities_new.png (one run).

**N10. P3 - Listing type on /market/new ignores arrow keys** (old 10). Role radio, five Tab stops, Right does nothing; "Condition" beside it is built correctly. Fix: reuse that.

**N11. P3 - The default community label never fits the Slovak sidebar.** "Všetky moje komu..." at 1024 and 1440 px (needs 137 px, has 129). Shot: s/jozef_-_light_1024_-home.png. Fix: "Všetky komunity".

**N12. P3 - Slovak truncation at 320 px.** Discover tiles ("14 dostupných v...", "Spoločné prie..."), marketplace count ("15 inz..."), selects on /events and /search ("Všetky kateg"). Fix: wrap to two lines.

**N13. P3 - Search repeats a recurring event.** /search?q=chair: "Repair hour in the basement" for Jan, Feb, Mar and Apr fills the first screen. Fix: one result per series.

**N14. P3 - Audit log is written for developers.** /platform/audit: "member.role_changed", "UserId: DS8Lp...", "To: admin", English in the Slovak interface too.

**N15. P3 - Slovak needs its dictionary file before anything works.** With that file blocked, the page text is Slovak but Create does nothing. Offline after a normal visit is fine. The file is about 125 KB transferred, so a first Slovak visit loads about 125 KB more than English. Fix: retry the file, split it by area.

**N16. P3 - Text-only enlargement to 200 percent breaks the desktop sidebar.** "All my communities" becomes "A", icons vanish, labels run over the edge. Browser zoom is fine. Shot: text200.png (one run).

**N17. P3 - Map style warnings in the console** on every page with a map ("Expected value to be of type number, but found null"). No visible effect.

## Coverage
96 page and setting combinations in the main sweep, all looked at as contact sheets, plus 26 Slovak addresses with my own account (3 of those were addresses I guessed, which correctly gave the not-found page). Widths 320, 390, 820, 1024, 1440; public, sign-in, resident, manager, platform; both languages and themes. No horizontal overflow, no failed request, no JavaScript exception. Axe: no contrast failure; only label-in-name, landmark-unique, one target-size, and no h1 on the not-found page.

## Speed
390 px, 1.6 Mbit/s, 150 ms delay, 4x CPU slowdown, empty cache, two runs. Lab numbers on localhost: real server distance is not included.

| Page | LCP English | LCP Slovak | Transfer EN / SK |
|---|---|---|---|
| Landing | 1.66, 1.73 s | 1.64, 1.72 s | 442 / 569 KB |
| Home | 1.72, 1.75 s | 1.43, 1.78 s | about 430 / 545 KB |
| Listing | 1.52, 1.56 s | 1.38, 1.53 s | 402 / 527 KB |
| Search | 0.82, 0.75 s | 0.76, 0.76 s | 355 / 483 KB |

All under 2.5 s; layout shift 0 to 0.001. Home blocks the main thread for 0.8 to 1.2 s, so early taps may lag.

## Tasks (scripted, seconds each)
| Task | Result |
|---|---|
| Register, confirm, onboarding, join | done |
| RSVP, comment, report, moderate by keyboard | done; report has N3 |
| Create a community in Slovak | done; a place must be picked from the list, the error says so |
| Offline in Slovak: open Create, go to Events, reload | done, Slovak throughout, recovers by itself |
| Comment while offline | clear Slovak error, text kept |
| Switch language in register, onboarding, support | done, all values and checkboxes kept |

Offline does not cover the public site: a signed-out visitor gets the browser's own error page.

## Keep
Focus after comment and RSVP, error handling in forms, offline page, layout stability, dark theme, plural forms in Slovak.

## Left behind
Account access2-561208@example.test (interface set to Slovak), member of Lipová District; community "access2 Skúšobný dom"; one comment and a Like on the doorbell post; an RSVP on the Saturday cleanup. My three reports were closed by me as Hana. I switched Hana and the platform admin to Slovak for about a minute each and set them back to English, so another tester may have seen Slovak then.
