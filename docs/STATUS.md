# Status

IDs refer to `docs/BRIEF.md`. "Tested" means automated tests plus use in a browser by an independent tester. Updated after three rounds of testing and fixing; see `docs/REPORT.md`.

## Built and tested
F1-F12 (feed, posts, discover, events, marketplace, help, directory, messages, groups, notifications), A1-A7, S1-S3, P1-P2, G1-G3, I2 (search without AI), X1-X14, English and Slovak, light and dark, installable web app, public site, platform administration, demo data with reset.

## Built, needs something from outside before it can be proven
| What | Needs |
|---|---|
| M1-M2, M6 paid plans | Stripe account and keys; tested only with signed local events |
| Email delivery | SMTP provider |
| Web push on real devices | VAPID keys and a real phone |
| Google and Apple sign-in | Their credentials; not offered inside the desktop and mobile apps yet |
| I1, I3 translation, summaries, drafting | Anthropic API key; hidden without it |
| Android app and launcher | A real phone; signing key |
| iPhone and iPad app | Compiles and passes its tests on simulated devices; needs a hosted site, a real device, and the Apple Developer Program |
| Mac desktop app | All update scenarios pass on an Intel Mac; Apple silicon untested; signing |
| Final desktop packages | The web address of the hosted site, which is compiled in |
| Windows desktop app | All 12 update scenarios pass on Windows; signing certificate to avoid warnings |
| Legal texts | Company details and a lawyer |

## Not built
- Video in posts (decision 8)
- Notifications inside the Android and iPhone apps (Firebase and Apple push plus server work)
- Online payment for sponsored posts; an administrator records payment
- Group conversations, paid ticketing, custom domains, white label, borrowing beyond the marketplace type
- Demo video and promotional videos

## Release gates
| Gate | State |
|---|---|
| 1 Functionality | Passed in the demo environment |
| 2 Security | **Open.** Permission tests pass, but no independent security test has been possible. Blocks a launch with real residents |
| 3 Design | Reviewed in three rounds, desktop, phone, dark, Slovak; not on real devices |
| 4 Performance | Measured with 10,000 people and 100,000 posts; targets met in service calls after fixes, production pages re-measured with demo data only |
| 5 Business | **Open.** Checkout never run against real Stripe; prices are hypotheses; no customer interviews |
| 6 Operations | Backup and restore tried on a scratch database; hosting, monitoring, and contacts not set up |

## Online
The public website without accounts: https://neighborly-app.pages.dev, not indexed. The app itself is not hosted yet.
