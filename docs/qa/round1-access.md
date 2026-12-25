# access: mobile and WCAG 2.2 AA
Chromium with touch emulation and @axe-core/playwright. No real phone, no iOS Safari, no real screen reader, so live announcements were judged from the DOM. Screenshots are in access/. Findings were seen at least twice unless marked "one run".

Counts: P0 0, P1 0, P2 9, P3 8.

## Findings
1. **P2 - Keyboard focus is thrown away after an action** (WCAG 2.4.3). Pages: post comments, event RSVP, report dialog, moderation dialog.
   Steps: Tab to "Maybe" on an event, Enter. Or: write a comment, Tab, Enter. Or: send a report.
   Expected: focus stays on the button, returns to the comment box, or moves to the result. Actual: `document.activeElement` is BODY, still so 2.5 s later. After a report, the dialog is open and nothing in it has focus. Tab usually resumes near the old spot, but a screen reader loses its place.
   Likely shared cause (guess, source not read): the pressed button is disabled while the request runs. Fix: use aria-disabled and ignore repeat presses, then place focus deliberately.
   Shots: comment.png, rsvp.png, report_again.png

2. **P2 - Results of comment, RSVP and report are not announced** (4.1.3). Same pages as 1.
   Expected: a status message such as "Comment added", "You might go", "Report sent". Actual: no live region changed. Post, listing, message and moderation decision do announce, so the mechanism exists. Shots: comment.png, report2.png

3. **P2 - At 400 percent zoom the create form is nearly unusable** (2.4.11, 1.4.10). /create, viewport 320x225 (what 1280x900 becomes).
   Steps: Tab through the form. Actual: header, Publish bar and bottom navigation leave about 48 px for the form; you cannot see the field you type in. The middle of every form control was covered while focused. Other pages keep about half the screen.
   Fix: make all bars non-sticky below about 450 px of height. Shots: z400_who.png, z400_typing.png

4. **P2 - Bottom bars stay when the on-screen keyboard is open** /create and comment boxes, 390x844 and 320x568.
   Steps: tap Text, let the viewport shrink to 430 (or 300) px, type. Actual: navigation plus Publish take 125 px; the text box starts at 396 px and the bars at 305 px, so the text is behind them. The comment box also ended up under the navigation. If the keyboard is already open when the field is tapped, it is visible.
   Caveat: keyboard emulated by resizing; a real browser may scroll the field into view. Check on a phone.
   Fix: hide navigation while a field is focused, add scroll-padding-bottom. Messages does this correctly. Shots: kb_create_type320.png, kb_create_type390.png, phone_comment.png

5. **P2 - Focused "Allow comments" switch is behind the Publish bar on desktop** (2.4.11). /create, 1280x900. Tab to it: only a sliver of the focus ring shows. Fix: scroll-padding-bottom equal to the bar. Shot: obsc.png

6. **P2 - Analytics is wider than the phone** (1.4.10). /c/lipova-district/manage/analytics at 320, 360, 390 and 430 px: the page is 480 px wide, charts are cut off (including the current week) and the bottom navigation is pushed out of view. 820 is fine. Fix: min-width 0 on the chart grid items and size charts from their container. Shots: analytics360.png, m_s390_hana_c_lipova_district_manage_anal.png

7. **P2 - Failed submit does not take you to the error** /market/new, /issues/new, /help/new, /lost/new, moderation "Decide this report".
   Steps: submit empty. Actual: the error is announced, tied to the field and marked aria-invalid (good), but focus drops to BODY; on longer forms the field can be off screen. /events/new moves focus to the field correctly. Fix: use the events behavior everywhere. Shots: list_empty.png, err_help_new.png, mod3.png

8. **P2 - Focus in menus is almost invisible** (2.4.7, 1.4.11). All popup menus. The focused item only gets #f1ede5 on white, about 1.2:1, with no outline. Need 3:1. Fix: add the normal green focus ring. Shots: menu.png, switch.png

9. **P2 - Slovak content is not marked as Slovak in the English interface** (3.1.2). /issues "Kontajnery na papier sú stále plné", /directory/kaviaren-stvrt news, the feed: nearest lang is "en", so it is read with English pronunciation. Fix: store or detect the language of user text and set lang. The page language itself is right in both interfaces.

10. **P3 - Radio groups ignore arrow keys.** /create type; the same role=radio pattern is in /market/new (type, condition; arrows not tested there). Announced as radios, but Right arrow does nothing and each option is a Tab stop. Space works. Fix: native radios or roving tabindex. (one run)

11. **P3 - Discover scrolls 16 px sideways at 320 px.** Appears once content has loaded; "All events" is cut and the bottom navigation shifts. Fine at 344 and up. Shot: m_s320_martin_discover.png

12. **P3 - Low contrast on completed help requests and the selected category count.** /help faded items 3.3:1 to 3.8:1, /directory count 4.28:1 (light theme, axe). Need 4.5:1. Fix: no opacity on text.

13. **P3 - Visible text missing from accessible names** (2.5.3). EN/SK buttons are named "English"/"Slovenčina"; comment links are named "0 comments" while showing "Add a comment". Voice control users saying what they see fail. Axe reports it on every page. Fix: start the name with the visible text.

14. **P3 - Heading and landmark slips.** /market and /directory go from h1 to h3; several pages have two unnamed aside landmarks.

15. **P3 - Small link targets** (2.5.8). Author and community links in the feed are 19 to 21 px high and close together; axe flags 19 on /home and 12 on the community page. Fix: 24 px line boxes. Most other controls are about 44 px on phones.

16. **P3 - Moderation reason text contradicts itself.** "Close without action" says the reason is "Kept in the activity log for other administrators"; submitting it empty says "The person will read it". A moderator cannot tell who reads it. Nor is the 10 character minimum stated beforehand. Shot: mod3.png

17. **P3 - Offline page does not recover by itself.** After the connection returns it stays until "Try again". (one run) Shot: off2.png

## Tasks (keyboard only; script time, not human time)
| Task | Result |
|---|---|
| Register, confirm, onboarding | done (link opened from demo mail directly); place step skipped |
| Post, listing | done, toast announced |
| Comment, RSVP, report | done, but focus lost and silent |
| Message | done, focus stays, log announced |
| Moderation (closed my own report) | done, announced |
Each took a few seconds of scripted time; skip link works, and the feed takes about 17 tabs to the first post.

## Axe
54 page addresses plus some repeats in light and dark: signed out 10, resident 26 or more, district admin 9, platform admin about 17. No critical rule in the reviewed output. Only items 12 to 15 were found; no contrast failures in dark. In the dark resident run the last five pages (/facilities, /u/demo-nina, /settings, /settings/notifications, /search) were cut off by my time limit.

## Mobile coverage
Resident pages (29) at 320, 360, 390, 740x360, 820x1180, 1180x820: no overflow except item 11. District and platform admin at 320 and 390, signed out at 320 and 390: only item 6. 430x932 was checked on analytics only. The /issues loading placeholder briefly overflows at 320.

## Good, keep
- Native dialogs keep focus inside, Escape closes, focus returns to the opener.
- Charts: arrow keys read each week aloud, and there is "Show as a table".
- Map: named markers reachable by keyboard, zoom buttons, List view. On /issues a finger swipe scrolls the page; on /discover/map it moves the map.
- Failed offline message is kept with "Try again" and "Remove", and announced.
- Manifest, icons (192, 512, maskable), service worker and offline page work; the install prompt itself was not tested.
- 16 px inputs (no iOS zoom), pinch zoom allowed, transitions off with reduced motion (one 150 ms fade remains).
- Report dialog and create sheet fit and scroll with the keyboard open and in landscape.

## Confusing or missing
- With text-only enlargement to 200 percent on desktop the sidebar does not grow and "All my communities" shrinks to "A". Browser zoom is fine.
- Pressing React both sets "Like" and opens the picker, so exploring it by keyboard leaves a reaction.
- Moderation repeats "Remove", "Close without action", "Select this report" with no hint of which report.

## Left behind
[access] post with two comments, listing, messages to Katarína, one open report on my own listing (Lipová 12), one Like on Nina's armchair, account access-...@example.test. Martin's RSVP was set back to Going.
