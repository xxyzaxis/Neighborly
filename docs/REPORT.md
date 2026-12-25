# Report after three rounds

All testing used synthetic people and data. Testers were AI agents using the running product in a browser, not real residents.

## 1. Agents
37 were started: 1 researcher, 10 builders (8 for the web app, 2 for desktop and mobile), 16 testers, 9 fixers, 1 author of end-to-end tests. One tester, for security, was stopped by the AI provider's safeguards and produced nothing.

| Round | Testers | New findings | P0 | P1 |
|---|---|---|---|---|
| 1 | newcomer, residents, manager, business owner, design, accessibility and mobile, privacy and support, performance, strategy (plus security, stopped) | 163 | 0 | 18 |
| 2 | residents, staff and business, accessibility and visual | 44 | 0 | 1 |
| 3 | resident lifecycle, organization lifecycle | 33 | 0 | 3 |
| Final check | independent verification | 2 | 0 | 0 |

Reports: `docs/qa/`. The final check found every P1 of round 3 fixed; what it still found was fixed afterwards and checked by the lead, not by another tester.

## 2. Resolved
- Trust: private buildings closed to unconfirmed accounts and old codes; verified shops cannot take official names; reports survive account deletion; honest "read" and "confirmed" numbers; declined and blocked people learn nothing.
- Reliability: stale tabs and double clicks no longer overwrite or repeat; email order; the desktop launcher's download on Windows and lost links.
- Usability: Slovak word forms in search, one conversation per subject, the right community when posting, a calmer home, focus and announcements for assistive technology.
- Speed at 10,000 people and 100,000 posts: feed 318 to 43 ms, slowest search 4.5 s to 0.46 s.

## 3. Remaining
See `docs/STATUS.md`. Most important: no independent security test, no real email, push, payment, or AI provider tried, no real phone tried, legal texts are drafts, no customer interviews.

## 4. Verification at this commit
494 unit and integration tests and 40 end-to-end runs (20 tests on desktop and phone sizes) pass. Launcher update scenarios pass on Windows, Linux, and an Intel Mac. Android builds and passes its tests; the iPhone and iPad app builds and passes on simulators.

## 5. Business
Willingness to pay is unproven. The testing manager would pay €19 for one building, not yet €99 for several (joint notices with PDFs and fault planning were added since); the shop owner would not pay €12. Desk research suggests property managers first, priced per flat. Prices were not changed.

## 6. Verdict
From the product side the final tester said yes to a pilot with 100 residents and 3 to 5 buildings. Release gates 2 (security), 5 (business), and 6 (operations) are open, so real residents should wait.

## 7. Next
| Opportunity | Effort | Effect |
|---|---|---|
| Independent security test and fixes | medium | allows a real pilot |
| Hosted demo, then email | small to medium | lets anyone try it, including the desktop and phone apps |
| Interviews with 10 building and property managers | small, needs people | proves or changes pricing |
| Notifications in the phone apps | medium | urgent notices reach people; lowers App Store risk |
| Per-flat plan for property managers | small after interviews | the most likely first income |
