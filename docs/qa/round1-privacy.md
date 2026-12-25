# QA: privacy (privacy-conscious resident, then frustrated customer)
Accounts: privacy-ana (deleted at the end), privacy-bob, privacy-cyr @example.test. Own community "Privacy Test Dom", own business "Privacy Test Shop". Demo accounts used only to look (martin, lucia, admin); one read-confirmation and one RSVP were made by Ana in Lipova 12.
Screenshots: privacy/ (names below).
Counts: P0 0, P1 3, P2 9, P3 8.

## P1
**1. After leaving a community you cannot see, edit or delete what you left behind, and it stays public to members** (P1)
Page: /c/<community> > Options > Leave; /p/..., /market/..., /market/mine, own profile.
Steps: Ana posts a photo and a free listing in Lipova 12, answers "Going" to an event, leaves the community. Then opens her post, listing, listing /edit, My listings, own profile, Search.
Expected: the leave dialog says "What you posted stays until you delete it", so there must be a way to delete it.
Actual: post, listing and event all give "We could not find that". They are missing from My listings, profile and search. Martin still sees the post, the photo, the listing with a working "Ask for it" button and pickup area, and Ana as an attendee. The only way out is deleting the whole account. Same result when Bob left Privacy Test Dom: his comment stays, he gets a 404.
Screenshots: leave.png, left-post.png, mine.png, left-listing-martin.png
Fix: always let authors open, edit and delete their own content; on leaving, offer "delete / keep my posts", end active listings and withdraw RSVPs to future events. Mention it in the FAQ (a demo support ticket asks exactly this).

**2. A threatening private message cannot be reported from the message itself** (P1)
Page: /messages/<id>, at 1280x900 and 390x844.
Steps: receive one message, press the three dots next to it.
Expected: Copy text / Report.
Actual: the menu opens downward under the composer. "Report" is covered and scrolling does not reveal it; on the phone the menu also runs off the right edge. The way around is the conversation menu (top right) > Report, but that reaches staff as a report on a "Person" with no message text: the platform reviewer saw only the reporter's optional note, not "I know where you live". Without a note there would be no evidence.
Screenshots: rep1280.png, rep390.png, esc.png
Fix: open the menu upward or keep it inside the viewport; when a conversation is reported, let the reporter attach the messages concerned.

**3. The example in the invitation code field is a live code that makes anyone a "verified resident" of a private building** (P1; the string is demo data, the design is not)
Page: /onboarding?step=communities
Steps: new account, no connection to the building, type the placeholder "For example LIPOVA12", Use code.
Expected: an example that does not work; for a building with "Joining needs approval", some check or at least a notice to the administrator.
Actual: instantly a member, labelled "Resident, verified", with the full member list, all posts, and attendee lists. The code is the entrance poster: no expiry or use limit shown (used 27 times), and it verifies. Lucia's notifications listed Bob's join request but nothing about Ana joining by code.
Screenshots: onb3.png, me.png, members.png
Fix: non-working placeholder; poster codes should admit but not verify by default (or expire / be limited); tell administrators who joined by code.

## P2
**4. Profile photos are readable by anyone without signing in, and cached for a year**
Steps: open /api/media/<avatar id>?w=160 signed out. Actual: 200 with `Cache-Control: public, max-age=31536000, immutable`; also works for people who share no community. Post, listing, message and document photos correctly give 404. Expected: privacy policy says people outside your communities "see only your name". The id is not guessable and strangers' pages do not contain it, but a former neighbor can keep or share the link, and browsers or a CDN may keep the picture after it is changed or the account deleted (the server itself returns 404 right after deletion). Fix: same access check and private short cache as other photos.

**5. "Who can start a conversation: Everyone" has no effect, and message requests are unreachable**
Page: /settings/privacy, /u/<id>. Steps: Cyril chooses Everyone (saved, survives reload); Martin, no shared community, opens his profile. Expected: a message button. Actual: "You do not share a community, so there is nothing more to see here", menu has only Mute, Report, Block. With the default the page promises "Everyone else sends a request", but I found no place a stranger could send one, so the Requests tab could not be exercised. Screenshots: everyone.png, everyone-martin.png. Fix: offer the message button where the setting allows it, or remove the option and the promise.

**6. Blocking hides the conversation, so the evidence cannot be found again**
Steps: Bob writes to Ana, Ana blocks him, opens Messages. Actual: "No conversations yet" in every tab; the thread still exists at its old address with a Report option, but nothing links to it (Settings > Blocked people offers only Unblock). Expected: a way to report after blocking, since people block first. Screenshot: blocked.png. Fix: "See conversation / Report" next to each blocked person; offer Report in the block dialog and Block after "Report sent".

**7. Asking to join during sign-up gives no chance to say who you are**
Page: /onboarding?step=communities. "Ask to join" sends at once. The same button on the community page opens a good dialog ("your floor or flat number, only administrators see it, deleted once they decide"). Lucia sees "Privacy Bob Harasser, 7 min. ago" with nothing to judge by, next to others with flat numbers. While waiting there is no way to add a note other than cancelling and asking again. Screenshots: bob-join.png, ask.png. Fix: same dialog in both places; let people edit the note.

**8. A declined or waiting join request is a dead end**
Steps: administrator declines. Notification: "If you live there, contact an administrator directly." Actual: the community page does not name an administrator, offer a message, or show that you were declined; the only button is "Ask to join" again. While waiting: no expected time, no reminder, no "I have a code". Decline took one click with no reason. Screenshot: pending2.png. Fix: "Write to the administrator" (relayed, no names needed), optional reason, and the hint about a code on this page.

**9. A delayed business verification has no way forward**
Page: /directory/privacy-test-shop/claim. After sending: "We are checking your request. You will get a notification when it is decided." No date sent, usual duration, contact link, way to add a document or withdraw. Screenshot: claimed.png. Fix: show date and usual time, add "Add a document", "Withdraw", and "Write to us" with the topic filled in.

**10. Photo errors that send you the wrong way**
Page: /create, upload. A valid 112-megapixel JPG (2 MB) and a valid 20000x20000 PNG: "That file is not a supported image. Use JPG, PNG, WebP, or GIF." It is a JPG. An empty file (0 bytes, typical of a photo not yet downloaded from the cloud): "Something went wrong on our side. Try again in a moment." Trying again never helps. Errors are short pop-ups that stack over the Publish button, and none names the file. Screenshots: up-empty.png, up-bomb.png. Good: text file, PDF, SVG, truncated JPG and 42 MB file have right messages; 12 and 48 MP photos work. Fix: "This photo is too large (over N megapixels)", "This file is empty", shown by the photo field with the file name.

**11. Unsent text stays on a shared computer after signing out**
Steps: write a draft in /create, sign out, inspect browser storage. Actual: full text still in localStorage under draft:<user id>. The next user does not see it on screen, but anyone with the browser can read it. "Draft kept on this device" is shown, but not that it outlives sign-out. Fix: clear drafts on sign-out.

**12. Charged after cancelling: no self-service answer**
Pages: /settings/subscriptions, /settings/support, /terms, /pricing. Actual: Subscriptions has no "Something wrong with a payment?" link; terms still say "[billing email]"; neither pricing nor FAQ covers a wrong charge or refund. The support form (topic Payments and invoices) works and shows "Waiting", but gives no reply time and asks for no invoice or community. I could not test a real charge: plans are not on sale. Screenshot: support.png. Fix: a link from Subscriptions, an expected reply time, a refund answer in the FAQ.

## P3
**13. Private buildings are listed after all.** /explore: "Private buildings are not listed here", but any signed-in account sees Lipova 12 with description and member count when choosing Bratislava (onboarding) or on /communities, and FAQ says you can find it by town. Make the wording match.
**14. Counts give away a block.** Bob sees "2 comments" and one comment, "3 are going" and two faces. Count only what the viewer can see.
**15. Restricted person can still pick the community and write a whole post;** told only on Publish, "Check your notifications". Under posts "You cannot comment here right now" has no reason link (the community page does). Mark it in the composer. bobrestr2.png
**16. Hiding posts announces itself:** neighbors read "Privacy keeps their posts off the profile." Say nothing or "Nothing to show".
**17. "Nobody" for messages** removes the message button from the profile even for someone you already have a conversation with; it is also not explained that existing conversations continue (Bob could still write).
**18. Messages list says "No conversations yet"** right after sending the first message, next to that very conversation. bobmsg.png, chat.png
**19. Suggest a business:** "Area it serves (optional)" becomes required when Address is empty. Say "Address or area" up front.
**20. No way to see who follows you.** You are not notified either; Ana learned only by looking from Bob's account. Decide and say so in Privacy. Similarly the export lists photos only as links that need sign-in and stop working after deletion.

## What others learned about me (screen, page source, responses)
- Signed out: nothing from profile, posts, members, listings, search (all go to sign-in); public event pages show counts and the hosting community, no names. Only the avatar link (no. 4).
- Signed in, no shared community: name only. Not found in search.
- Neighbors: name, photo, bio, interests, shared communities, posts there, event attendance by name. No email, town, address or last-seen anywhere in the source.
- Building administrator: the same plus join date and how verified; announcement reads as numbers only; reports without the reporter's name; no email addresses in the management pages.
- Platform staff: email, joined, blocks and reports counts; opening my record was written to the audit log. "Last seen: Never" was wrong for an active account.
- Photos: GPS, phone model, comment and artist removed from JPG and PNG (re-encoded to WebP), including the full-size file. Private-message photos 404 for others.
- Map: points rounded to about three decimals.

## Tasks
| Task | Result | Time |
|---|---|---|
| Register, confirm, onboarding | done | 3 min |
| What strangers, neighbors, administrators see | done | 15 min |
| GPS photo | done, clean | 3 min |
| Profile and read-status settings | done, all took effect | 4 min |
| Block, mute, unblock (feed, comments, events, search, mentions, profile, messages, notifications) | done, works both ways | 10 min |
| Message requests | not done, no way to send one (no. 5) | 5 min |
| Leave a community | done, content stranded (no. 1) | 4 min |
| Export | done, complete and readable | 1 min |
| Delete with an owned community | done: clear blocker, handed over, deleted, sign-in refused, photos and content gone at once, "Former neighbor" in the other inbox | 4 min |
| Join building, declined | done, dead end (no. 8) | 5 min |
| Wrong and huge photos | done | 4 min |
| Post removed, restricted, appeal | done, very good | 4 min |
| Harassment | done by the detour (no. 2, 6) | 5 min |
| Business verification delay | half, waits with no next step | 3 min |
| Charged after cancelling | only a support ticket | 3 min |
Not tested: exports by administrators, organization access to a building, real billing, reply by support, HEIC photos.

## Confusing
Whether I may leave a building without losing control of my posts; "Everyone" next to "you do not share a community"; the report offered in two places with different results.

## Missing
Manage my content in communities I left; reasons and contact on a declined request; expected waiting times (join, claim, support, report); block offered after a report.

## Keep
Blocking (thorough and silent), aggregate-only read numbers, metadata removal, plain privacy wording, the decision page with reason, effect, who decided and six-month appeal read by another person, the export, the deletion page that lists what goes and what stays, notes for administrators deleted after the decision, audit of staff access.
