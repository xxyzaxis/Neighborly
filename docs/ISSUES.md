# Issue tracker

Severity: P0 critical, P1 high, P2 medium, P3 low. Status: open, fixed, verified.

| ID | Title | Where | Severity | Status | Notes |
|---|---|---|---|---|---|
| 1 | Demo mail page is reachable by anyone in demo mode and shows password reset links | /dev/mail | P1 | fixed | Limit to local development |
| 2 | Empty strip on the right edge of phones | all | P2 | fixed | Scrollbar gutter now only on desktop pointers |
| 3 | Marketplace header takes three rows on phones | /market | P3 | fixed | One title row, the rest in a menu |
| 4 | "Saturday cleanup" falls on a Sunday in demo data | seed | P3 | fixed | |
| 5 | Audit actions without a label appear in English in the Slovak UI | /c/[Slug]/manage/log | P3 | fixed | |
| 6 | Platform staff cannot see reported community photos in escalations | /platform | P2 | fixed | |
| 7 | Hide plans and block checkout when the user agent contains `NoPurchases` | billing, pricing | P1 | fixed | Store rules for iOS and Play |
| 8 | Hide Google and Apple sign-in when the user agent contains `NeighborlyApp/` | auth | P2 | fixed | Blocked inside web views |
| 9 | Native push needs Firebase and Apple push plus server work | mobile | P2 | open | Needs accounts |
| 10 | Building notices show on their expiry day in the calendar, not the day they are about | /events?view=calendar | P2 | fixed | Needs an optional "takes place on" date for announcements |
| 11 | Data export must include event answers and bookings | /settings | P2 | fixed | A test fails when a table about people is missing from the export |
| 12 | Slovak "Going" label overridden by a longer one from another dictionary | events | P3 | fixed | Both dictionaries say "Idem" |
| 13 | A form sent before the page finished loading reloaded and lost the text | all forms | P2 | fixed | Submissions wait until the form is ready |
| 14 | Removing an event did not tell attendees; removed comments still counted | moderation | P1 | fixed | tests/community/removal.test.ts |
| 15 | Worst searches take about 1.9 s at 100k posts | /search | P2 | fixed | |
| 16 | Independent security test has not happened: the tester was stopped by the AI provider's safeguards | release gate 2 | P1 | open | Needs a human tester or an approved tool before launch. Permission tests per area do pass |

Findings of the independent testers with steps and evidence are in `docs/qa/`; the summary is in `docs/REPORT.md`.
