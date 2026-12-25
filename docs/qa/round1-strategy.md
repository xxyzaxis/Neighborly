# Findings: strategy (business and community quality)

Findings 6 and 11 to 17 were seen in one pass; the others were repeated or seen by two accounts.

Own data created: community "Strategy Test Nová 5" (code AXW2C576), organization "Strategy Test Property Manager", accounts strategy.founder / strategy.neighbor / strategy.invitee / strategy.header2 @example.test. Screenshots are in `strategy/`. Counts: P0 0, P1 2, P2 10, P3 5.

## 1. "Read by" counts people who only had the shortened notice on screen, and misses people who read it in the feed
- Page: /home, /c/[slug]/manage/announcements, /manage/analytics. **P1** (this is the promise made to paying managers).
- Steps: as admin publish an Important notice with a long text and a Normal one. As a member on a phone open /home, wait 4 seconds, press nothing. As admin open Announcements.
- Expected: "Read" means the full text was opened or confirmed.
- Actual: the Important notice went from 25% to 50% although its text was cut after two lines, before "it starts at 6:00, not 8:00". The pinned welcome notice counts as read from its title alone. The Normal notices, shown in full in the feed, stayed at 0% after scrolling to them. Repeated with two members. Analytics calls this "members who opened it", and /for-organizations says "you see how many opened it".
- Screenshots: n_ann_full.png, read_count.png
- Fix: three honest numbers: shown, opened (detail page or full text on screen), confirmed. Lead with confirmed for Important and Urgent. The detail page already separates "Seen by" and "Confirmed reading"; use the same words in the list and in analytics.

## 2. The founder is not told when neighbors join
- Page: /notifications, /home. **P1** (the moment that keeps a founder going is missing).
- Steps: start an open community, let three people join with the code, open the founder's notifications.
- Expected: "Jana joined. Say hello", grouped when several join.
- Actual: "Nothing here yet" after the first join. Later only a comment notification. No join was announced and home looks the same with 1 or 4 members.
- Screenshots: f_not.png, f_home2.png
- Fix: notify admins of each of the first ten joins, then a daily group; show "4 of 10 neighbors" on the founder's home.

## 3. After setup, the founder's home has no next step
- Page: /home. **P2**
- Steps: finish "Start a community", open /home as the founder.
- Expected: invite people, with progress.
- Actual: a welcome notice asking the founder to "invite the people next door", without a button, and one's own question. The good checklist is only under community > Manage.
- Screenshot: eh_full.png
- Fix: show the next one or two checklist steps on home until ten members, with Copy invitation as the main action.

## 4. The checklist ticks work that nobody did
- Page: /c/[slug]/manage. **P2**
- Steps: start a community, skip printing, copying, and inviting; open Manage.
- Actual: "Print a poster or share a link" and "Greet new members" are done with 1 member and a code used 0 times. Next to it: "Nothing is waiting. Well done."
- Expected: done after the code is first used, and after the founder greets someone.
- Screenshot: em_full.png
- Fix: tie the ticks to results. With under ten members replace "Well done" with the next step.

## 5. The "Join" button on an invitation page loses the invitation
- Page: /join/[code]. **P2**
- Steps: open the link signed out, press the green Join at the top (not "Create an account"), register, confirm the email.
- Expected: the invitation is kept, as the page promises.
- Actual: goes to /register without the code; onboarding later asks for an invitation code. Repeated on phone and desktop sizes.
- Screenshots: j_landing.png, k_header2.png
- Fix: on this page point Join at the invitation, or remember the code in a cookie.

## 6. Even on the correct path, onboarding forgets the invitation until the end
- Page: /onboarding?step=communities. **P2**
- Steps: open the link, "Create an account", confirm, go through onboarding.
- Expected: "You are invited to Strategy Test Nová 5", already selected.
- Actual: "Do you have an invitation code?" and "Tell us where you live to see communities". After four steps the invitation page appears again with another Join button. Someone who closes the tab earlier lands in an empty app.
- Screenshots: i1.png, i2.png
- Fix: join right after email confirmation, or show the invitation as the first item in this step.

## 7. One person can fill the feed with adverts above official notices
- Page: /home, For you. **P2**
- Steps: as an ordinary new member publish five different adverts within a minute; open home as another member.
- Expected: at most one or two posts by the same person near the top, official notices first.
- Actual: all published. An oven cleaning offer is first, above "Gas leak check" and "Entrance code changes"; six posts by one person are in the first ten. Seen the same by two members. (An identical post is correctly refused.)
- Screenshot: flood.png
- Fix: limit how many posts by one author appear together, collapse the rest, keep current official notices first, and lower the posting limit for new accounts.

## 8. Adverts appear inside Announcements and Following
- Page: /home?mode=announcements, ?mode=following. **P2**
- Steps: sign in as zuzana, open Announcements, scroll. Same as martin.
- Expected: no advertising among official notices.
- Actual: a sponsored block between two official notices of Lipová 12.
- Screenshot: ad_in_ann.png
- Fix: ads only in For you and Discover. A manager who pays should also be able to keep them out of their buildings. Pricing now says ads stay on every plan.

## 9. "Near you" shows shops from another city
- Page: /discover, /directory. **P2**
- Steps: choose Nitra in onboarding, open Discover and Directory.
- Expected: shops around Nitra, or an honest empty state.
- Actual: "Services near you" lists Bratislava shops ("Ružinov and Nové Mesto"), the paid Featured one first. "Nearest" is selected and no distance is shown.
- Screenshot: dir_nitra.png (same list for a member without a saved place)
- Fix: apply a radius, show the distance, and invite people to add the first local shop. An advertiser should not pay for views 90 km away.

## 10. Unanswered questions have no home
- Page: /home side column, weekly summary. **P2**
- Steps: open home and the summary as martin; open the summary as a member of the new community.
- Expected: "Can you answer this?" with questions that still have no reply.
- Actual: the side column shows help requests and listings only. The summary has "Questions answered". In the new community it lists five notices and leaves out "Who is here?". The demo district answers 32% of questions and requests.
- Screenshots: digest.png, m_home_full.png
- Fix: add up to three unanswered questions to home and the summary, first for people whose interests match.

## 11. Community health says "Thriving" when most questions go unanswered
- Page: /c/lipova-district/manage. **P2**
- Steps: sign in as hana, open Manage.
- Actual: "Thriving, 78 of 100" with Questions answered at 22. "People taking part" is 100 because one reaction in 30 days is enough. Analytics shows about 9 active people in a typical week out of 75 members.
- Expected: a warning; this is the pattern that comes before silence.
- Screenshot: hana_manage.png
- Fix: base participation on weekly activity, and do not allow "Thriving" when answers are under 50%.

## 12. Sending one notice to many buildings is hard to find
- Page: /organizations/[slug], /create?kind=announcement. **P2** (the main reason to pay €99)
- Steps: sign in as lucia, open the organization, look for a way to write to all buildings. Then try Create > Announcement.
- Expected: "Announcement to all buildings" on the organization page.
- Actual: neither has it; the composer allows one community. A form for it exists only under one building > Manage > Announcements > "Several communities".
- Screenshots: org_lipa.png, ann_multi.png, several.png
- Fix: main button on the organization page and "All my buildings" in the composer. (I did not publish from it in the demo.)

## 13. A newcomer reads "Welcome" twice in a row, and "report it here" leads nowhere
- Page: /home after joining, phone. P3. The notice has only a title there and the box below repeats it. "here" has no link.
- Screenshot: w2f.png. Fix: show one of them; link "report it here" to the issue form.

## 14. "Introduce yourself" opens an empty general form
- Page: /home > /create. P3. No example text, and it competes with the founder's "Who is here?" question.
- Screenshot: intro.png. Fix: lead to that question when it exists, otherwise prefill two editable lines.

## 15. The pinned welcome notice takes a place on home from newer notices
- Page: /home. P3. With two priority notices and the welcome one, "Entrance code changes" is not in the notice box.
- Screenshot: n_ann_full.png. Fix: let the welcome notice expire after 14 days or once seen.

## 16. A building covered by its organization shows Free as "Current plan"
- Page: /c/lipova-12/manage/billing as lucia. P3. It says "Covered by Správa domov Lipa" and, below, Community Free "Current plan". Risk: someone buys twice.
- Fix: mark "Organization" as current and hide the other plans.

## 17. The price page does not fit its buyers
- Page: /pricing. P3 as a page, important as a decision. €99 is the same for 2 or 200 buildings; Plus differs from Pro only by limits and support; inviting a list of members is paid although it is what makes a community work.
- Screenshot: pricing_full.png. Fix: see docs/research/BUSINESS_MODEL.md, section 5.

# Tasks
| Task | Result | Time by hand (estimate; done with scripts) |
|---|---|---|
| Register and finish onboarding in a town with no community | Done | 3 min |
| Start a building with rules, first posts, code | Done, very good | 2 min |
| Join by invitation | Done, with the detours in 5 and 6 | 4 min |
| Know as founder what to do next | Partly, only under Manage | |
| Publish notices of three priorities and check who read them | Done, numbers not reliable | 5 min |
| Use a lively community as martin and zuzana | Done | 10 min |
| Write to several buildings | Found after searching | 3 min |
| Buy a plan | Not possible here (known) | |

# Answers to the questions asked
- **Does an empty community feel alive?** For ten minutes, yes: the guided setup and empty pages are warm and offer a step. On the next visit, no: no joins are announced and nothing says "invite three more".
- **Are announcements seen?** Yes, hard to miss, with clear priorities. The proof of reading is the weak part.
- **Irrelevant or repeated content?** Exact repeats are blocked and ads are rare and can be hidden. One person can still flood the feed. The lively home repeats listings, help, and events in the feed and side column.
- **Pointless engagement?** None found. "You are up to date" is a real end, there are no streaks, empty summaries are not sent.
- **What makes it go quiet after three weeks?** (judgment; time could not be moved forward) 1) the founder stops because nobody tells them anyone joined; 2) first questions get no answer and nothing brings them back; 3) a quiet week sends nothing, so nobody has a reason to return; 4) one advertiser fills the page; 5) one person carries it alone, and "Find a second person" is only in Manage. Suggested: a private weekly note to the founder with one concrete action, and one starter event suggested in week two.

# What confused me
Setup says communities come alive with ten people, but that number never appears again on home. "Read", "opened", and "seen" are used for the same count.

# Missing
Join notifications, a founder's weekly note, unanswered questions, author limits in the feed, price per flat.

# Keep
Editable first posts, the choice of who can join, notice priorities with "I have read this", the end of the feed, the quiet weekly summary, honest limits on /for-organizations (not a legal vote, does not replace paper), nothing deleted after cancelling.
