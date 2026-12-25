# Design review: findings
Viewed at 1440, 1024, 390 px, light and dark. All screenshots are in design/ (names below). Other testers were adding content while I worked; items marked [residents], PRIVLIST and similar are theirs and are ignored. No P0 or P1.

## 1. Create on a community page preselects a different community (P2, close to P1)
- Page: /c/lipova-district, /c/lipova-12, /create
- Steps: as martin, scope switcher on "All my communities"; open /c/lipova-district; Create > Write a post. Also: set the switcher to Lipová District, open /c/lipova-12, Create > Write a post.
- Expected: "Who sees it" is the community I am looking at.
- Actual: first case preselects Lipová 12; second preselects Lipová District. Repeated with Ask a question (first case). A post meant for the building can go to the 70+ member district.
- Screenshots: i4_create.png, i4_create2.png
- Fix: pass the page's community into /create; show "Posting to Lipová District" beside Publish.

## 2. The scope switcher contradicts the page (P2)
- Page: all /c/... pages and /manage
- Steps: switcher on Lipová District, open /c/lipova-12. Or leave it on All, open /c/lipova-12/manage.
- Expected: one answer to "where am I?".
- Actual: sidebar says Lipová District, heading says Lipová 12. Manage says "All my communities". Discover is highlighted for communities I already belong to, and there is no nav entry for my own communities.
- Screenshots: i3_conflict.png, lucia_manage_1440.png
- Fix: opening a community sets the switcher to it, or the switcher becomes navigation to community pages. Highlight it, not Discover, inside a community.

## 3. A community page has no way to write in it (P2)
- Page: /c/lipova-district
- Steps: open the page as a member.
- Expected: a composer as on Home ("Share something with Lipová District").
- Actual: header offers only Invite and "..."; the feed starts at once. The only route is global Create, which hits finding 1.
- Screenshot: app_comm_1440.png
- Fix: reuse the Home composer at the top of Posts, fixed to this community.

## 4. Building admin dashboard paints success in the alert color (P2)
- Page: /c/lipova-12/manage, /manage/analytics
- Steps: sign in as lucia, open both.
- Expected: good scores look good; trouble stands out.
- Actual: Lipová 12's brick accent colors the health bars, charts, links and active tabs. Four bars at 100 look like four failures. The same brick means Lost, Volunteers needed, "No replies yet" and unread elsewhere. The panel also says "Thriving, 96 of 100" above "Something has been waiting for you for days", and the late item (61) is the same color as the rest.
- Screenshots: lucia_manage_1440.png, lucia_man_1440.png
- Fix: limit the community accent to its icon. Neutral or green bars, amber only for the weak one, and put the overdue sentence next to it.

## 5. Notices take the whole first screen of Home (P2)
- Page: /home, all widths
- Steps: sign in as martin.
- Expected: urgent notice visible, plus a hint of neighborhood life.
- Actual: three full notices fill about 470 px at 1440; the first post starts near the bottom edge. At 390 the composer is cut by the tab bar and no post is visible. The third is a routine contact list from Dec 15 with no way to dismiss it.
- Screenshots: home.png, app_home_390.png
- Fix: full card for the top urgent notice; others as one-line rows; move "Who to call" to the community page shortcuts.

## 6. Marketing pictures are cropped mid-word or unreadable on phones (P2)
- Page: /, /how-it-works, /for-organizations, /for-business at 390
- Steps: open and scroll.
- Expected: pictures made for a phone.
- Actual: "34 memb", "one ele" and event/help shots are cut at the right edge. The organization and business pages shrink a full desktop screenshot until its text cannot be read. These two pages sell the paid plans.
- Screenshots: pub_how_390.png, pub_org_390.png, pub_biz_390.png, f_land_390.png
- Fix: serve a 390 px capture of the same component at phone widths; one readable detail beats a whole dashboard.

## 7. "Official announcement" is offered to people who cannot make one (P2)
- Page: Create dialog
- Steps: as martin, Create > Official announcement.
- Expected: hidden, or visibly disabled.
- Actual: opens an otherwise empty page, "Announcements come from administrators".
- Screenshots: i_createmenu_1440.png, i4_ann.png
- Fix: hide it unless the person administers a community.

## 8. "Offering now" shows things I want (P2)
- Page: /u/demo-martin
- Steps: open own profile.
- Expected: wanted ads under "Looking for", or labeled Wanted.
- Actual: the curtain rail Martin is asking for sits under "Offering now", priced "Up to EUR 15". Its title appears twice, inside the empty tile and below it.
- Screenshot: v_profile.png
- Fix: split Offering / Looking for; carry over the Wanted label from Marketplace.

## 9. The digest says Read while Home still asks for confirmation (P2)
- Page: /notifications/digest, /home
- Steps: open the digest, then Home.
- Expected: the same state.
- Actual: "No hot water on Tuesday" is "Read" in the digest, but Home shows it with "I have read this" pending. Also, "Read" in the spot where other rows have an arrow looks like a command.
- Screenshots: i_digest_1440.png, i_homeafter_1440.png
- Fix: separate "Opened" from "Confirmed" and use those words in both places.

## 10. Filters use five different patterns (P2)
- Page: map, help, issues, events, marketplace, directory
- Expected: one category-filter control.
- Actual: outlined pills with icons (map), bare text with no button shape (help, issues), select boxes (events, search), a plain side list (marketplace), a side list with icons and counts (directory). The bare text on help and issues does not look clickable and wraps to 4 and 3 rows at 1024.
- Screenshots: app_map_1440.png, app_help_1024.png, app_issues_1024.png, app_market_1440.png, app_dir_1440.png
- Fix: outlined pills in one scrolling row; side list only where there are over ten categories.

## 11. The event page is squeezed at 1024 (P2)
- Page: event detail
- Expected: the title leads.
- Actual: the giant date takes a column, so "Courtyard punch and board games" breaks into four short lines and the place into two, next to a roomy side card.
- Screenshot: app_event_1024.png
- Fix: use the 390 layout (date in one line above the title) until about 1200 px.

## 12. Page columns and titles jump between screens (P3)
- Page: whole app at 1440
- Actual: title left edge measured at 308 (home, discover, settings), 452 (search, saved), 500 (create, notifications, help detail) px. Titles are 24 px on most lists, 30 on Help, digest, event and help detail, 20 on posts. Settings and Communities are narrow but left-aligned, leaving a dead right side; similar pages are centered.
- Screenshots: app_search_1440.png, app_settings_1440.png, app_help_1440.png
- Fix: one left edge, two widths, and one title size each for lists and details.

## 13. Missing photos have four different stand-ins (P3)
- Page: marketplace, home, digest, profile
- Actual: category icon plus type on beige (marketplace), pink price tag (home, search), pickup place as text (digest: "4th floor, by the elevator"), repeated title (profile). Place text in a picture slot reads like broken alt text.
- Screenshots: app_market_1440.png, home.png, v_digest.png, v_profile.png
- Fix: use the marketplace version everywhere.

## 14. Colors and icons change meaning (P3)
- Page: lost & found, feed, discover, communities
- Actual: Found is green and Lost is brick on /lost; both chips are blue in the feed. Lipová Parents is "LP" on Discover but a people icon on Communities; my own communities are initials on my profile and icons elsewhere.
- Screenshots: app_lost_1440.png, app_home_390.png (long version f_home_390.png), app_discover_1440.png, app_comms_1440.png
- Fix: one status-color map; always the community icon.

## 15. Changing community takes seconds with only a dimmed control as feedback (P3)
- Page: scope switcher
- Actual: 4.4, 4.8 and 2.9 s in three tries; the old content stays fully legible and only the switcher fades. The server was shared with other testers, so treat the time as an upper bound.
- Screenshot: i_switched_1440.png
- Fix: show the new name immediately and skeleton the feed.

## 16. Map controls cover pins on a phone (P3)
- Page: /discover/map, /issues at 390
- Actual: the zoom control overlaps an event pin; the two-line attribution covers an issue pin. In dark mode the attribution is a bright white bar. Pins also float on a blank grey field for some seconds before streets load.
- Screenshots: app_map_390.png, app_issues_390.png, app_map_390d.png
- Fix: pad the initial view for the controls, start attribution collapsed, theme it, keep "Loading the map" until streets draw.

## 17. The featured event looks like an ordering mistake (P3)
- Page: /events
- Actual: January 3 leads in a huge card above December 27 with no word on why. The card repeats the date twice. Its demo title says "Saturday cleanup" on a Sunday.
- Screenshot: app_events_1440.png
- Fix: label it "Volunteers needed" as the headline reason, drop the second date, correct the demo date.

## 18. A cancelled event is only struck through under "Coming up" (P3)
- Page: /c/lipova-12
- Actual: "Language swap" is crossed out with no "Cancelled" text.
- Screenshot: v_cancel.png
- Fix: add the word, or drop it from the list.

## 19. Onboarding promises four steps and shows five (P3)
- Page: /onboarding
- Actual: "Four short steps" under a five-part progress bar. Desktop leaves over half the screen empty although sign-up right before it had a picture.
- Screenshots: o_0_1440.png, o_4_1440.png
- Fix: do not count the welcome screen; keep the sign-up layout.

## 20. Admin navigation differs between building and platform (P3)
- Page: /manage and /platform at 390 and 1024
- Actual: /manage is a sideways strip showing about 4 of 11 sections; /platform is a select box that repeats the title below it. Platform admins still see "All my communities" and Create as the loudest items.
- Screenshots: lucia_manage_390.png, adm_plat_390.png, adm_plat_1024.png
- Fix: the select for both on phones, without the repeated title; the side list from 1024.

## 21. The landing story has a hole at 14:30 (P3)
- Page: /
- Actual: four of five moments have a picture; "Oskar turns up behind the school" has none, leaving an empty right half on desktop. It is the most emotional moment of the five.
- Screenshots: f_land_1440.png, f_land_390.png
- Fix: show the solved lost-dog notice.

## 22. Overlapping avatars cut the initials (P3)
- Page: event detail
- Actual: "KM" and "MH" lose half of their last letter under the next circle.
- Screenshot: v_event.png
- Fix: less overlap, or one-letter initials in stacks.

## 23. Words for the same thing vary, and some copy sounds off (P3)
- Page: help, feed, discover, lost, issues, directory
- Actual: a request is "could use a hand", "Asking for help", "Needs help" and "Neighbors looking for help". "I have seen it" about a cat called Micka. "How far it has got" on issues. Shops open at "07:30" while events are at "5:00 PM". "Featured" on a business does not say whether it is paid, while Discover says "Sponsored".
- Screenshots: app_help_1440.png, app_comm_1440.png, app_lostd_1440.png, app_dir_1440.png
- Fix: "needs help" everywhere; "I have seen this pet"; "What is broken nearby and what is being done"; one clock format; "Sponsored" if paid.

# Tasks tried
Automated browsing, so times are only rough.
| Task | Result |
|---|---|
| Public pages, sign-in | done, about 5 min |
| Register, confirm, onboarding (skipped place, no community) | done, about 5 min |
| 25 resident screens at 3 widths, light and dark | done, about 30 min |
| Building management (5 sections), platform (4 sections) | done; dark at 1024 not viewed for these |
| Change community, start a post from a community page, digest | done; I did not publish |
| Slovak at 390 (6 screens) | done; holds up, though the scope label is always cut to "Všetky moje komu..." |

I created accounts named "Design Reviewer" (design-...@example.test); no posts.

# What confused me
Which community I was in; whether the switcher filters or navigates; whether "Read" was a status or a button; why brick bars at 100 were good news.

# What is missing
A composer on community pages; an entry to my own communities in the main nav; faces (nearly every demo person is initials, so a product about people looks impersonal); phone-sized product pictures.

# What I would keep
- Calm type, warm neutral palette and thin rules instead of boxes everywhere. It does not look like a template.
- Event, listing, lost and help pages each have their own shape suited to the job.
- Issue progress bar with a plain-words status; the honest note about no official link to authorities.
- Moderation cards: evidence, history and reporter protection in one place.
- Empty states with one next step; the digest that ends with "That is everything".
- No sideways overflow on any screen I measured; dark mode is coherent.
- "One ordinary day" on the landing page.
