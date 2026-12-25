# Neighborly: product brief (compacted from the owner's master prompt)

This is the source of truth for scope. `docs/STATUS.md` tracks what is done against these IDs.
Owner's instruction: compacting is fine, but **everything here gets done**.

## 0. Mission
Premium hyperlocal community platform. Morning test: a person opens it and immediately knows what is happening nearby. Optimize for usefulness and stronger communities, never for endless scroll. Deliver the actual product, not a plan. Do not copy competitors' interfaces.

## 1. Identity
- Name **Neighborly**. Positioning: "Your neighborhood, finally connected."
- Pillars: **Connect, Discover, Help, Exchange, Organize**. Every feature serves at least one; no bloat.
- Audiences: apartments, homeowners, students, families, organizers, housing associations and property managers, municipalities, local businesses, newcomers. Scales from one building to a city.

## 2. Design
- D1 Modern, warm, trustworthy, minimal, human, premium but not corporate. Warm off-white background, white surfaces, refined green/teal accent, muted warm secondary, deep charcoal text, subtle borders, Geist/Inter-class type, Lucide-style icons.
- D2 Avoid: heavy gradients, neon, glassmorphism, giant rounded cards, needless shadows, oversized headings/icons, emoji icons, decorative illustration, huge voids, pills everywhere, a container around every element. Hierarchy comes from type, spacing, borders, alignment. Restrained consistent radius.
- D3 Every screen: useful empty state, skeleton, error state, success feedback, responsive layout, purposeful motion, reduced-motion support.
- D4 Light and dark themes, dark properly designed.
- D5 Desktop: refined sidebar + main + contextual right panel only where useful. D6 Mobile: bottom nav, sheets, touch targets, safe areas; not a squeezed desktop. D7 Small/large phones, tablets, laptops, large desktops.
- D8 Screens get compositions suited to their content; they must not all look identical.

## 3. Information architecture
Main nav: Home, Discover, Create, Events, Messages. Profile, notifications, settings, and admin are secondary. Active community always obvious; easy switching between neighborhood, building, and groups.

## 4. Functionality
- **F1 Auth/onboarding**: email+password, Google, Apple, email verification, password recovery, sessions, account deletion. Onboarding: welcome, location (city, postal code, neighborhood, building, or device location with permission; never forced), join communities, profile (name, photo, intro), interests (events, families, sports, pets, gardening, helping, second-hand, local business). Then straight into the app.
- **F2 Verification**: invitation codes, admin invitations, verified residency, email domain, manual approval. Distinguish resident, admin, business, official organization. Never reveal addresses or documents.
- **F3 Home**: community selector, important announcements, activity, events, questions, help, listings. Modes: For You (transparent ranking), Latest, Announcements, Following, per community. Categories: General, Announcement, Question, Help, Lost & Found, Events, Marketplace, Recommendations, Safety, Local News.
- **F4 Posts**: react, comment, threaded replies (depth limit), share in app, save, follow, report, hide, block. Composer: text, multiple images, short video where supported, category, target community, attached event, approximate location, comments on/off, templates (ask, announce, offer help, request help, report, recommend, give away), preview, draft saving.
- **F5 Discover**: people and communities, things to do, marketplace, services, community information. Map view: move, zoom, category filters, previews, markers, clustering, list/map switch; only public or approximate locations.
- **F6 Events**: title, description, cover, date, start/end, venue, approximate location, organizer, capacity, RSVP settings, visibility, recurrence. Going/maybe/decline, invite, save, share, reminders, attendee privacy. Detail page, calendar and list views, calendar export, updates notify attendees.
- **F7 Marketplace**: for sale, free, wanted, borrow, services. Images, price, category, condition, pickup area, availability, expiry, status (available, reserved, sold, given away, expired). Grid/list, filters, search, price, recent, nearby, saved, seller profile, detail. In-app contact; no phone/address by default; no escrow; safety guidance; report.
- **F8 Help**: title, description, category, optional reward, time, general location; statuses open, responses received, in progress, completed, cancelled. Direct responses, easy resolve. Positive and human, not a gig economy.
- **F9 Business directory**: categories; name, logo, cover, description, address or service area, contacts, hours, website, photos, reviews, verified status; claiming. Reviews: stars, text, images, report, business response, anti-manipulation; never pay to remove reviews.
- **F10 Messaging**: 1:1, tied to listings/events, images, read status, message requests, block/report, notification preferences, later groups; inbox with recent, unread, requests; retention controls.
- **F11 Groups**: description, cover, members, posts, announcements, events, rules, moderators, privacy; public, private, invite-only.
- **F12 Notifications**: replies, mentions, messages, reminders, announcements, invitations, marketplace/help responses, moderation. Preferences per type; in-app, push, email, daily/weekly digest. Never bombard. Priority for safety announcements.

## 5. Community administration (monetizable core)
Roles: resident, moderator, community admin, business owner, municipal admin, platform admin.
- **A1** Overview (members, active, new registrations, posts, events, pending actions, growth). **A2** Members (approve, verify, remove, assign moderators, invitations, history). **A3** Content (pin, schedule, remove, reports, lock, guidelines). **A4** Events (official, promote, attendance, change notices). **A5** Analytics (growth, weekly activity, categories, participation, response rate). **A6** Customization (name, logo, cover, description, welcome, rules, accent, shortcuts). **A7** Official announcements: visually distinct, scheduling, expiry, priority.

## 6. Trust and safety
- **S1** Reporting, blocking, muting, spam prevention, rate limits, suspicious activity detection, moderation queue, audit logs, appeals, guidelines. **S2** Moderation dashboard: content, reason, history, context, prior actions; dismiss, remove, restrict, suspend, escalate; everything logged; safeguards against abusive moderators.
- **S3** Privacy: no public addresses or live locations, no selling data, no scraping of residents, no public verification documents. Privacy controls, data export, deletion, consent, secure storage, retention. GDPR and EU platform rules (DSA).

## 7. Monetization
Everyday core stays free; never hold a community hostage.
- **M1 Community**: Free €0, Pro €19, Plus €39, Organization €99+, Municipal custom (hypotheses). Pro: scheduling, enhanced analytics, multiple admins, advanced moderation, branding, member import, exports, priority support, linked communities. **M2 Business**: free basic listing, Business Pro €9-19: enhanced profile, gallery, services, updates, inquiries, analytics, featured placement. **M3 Sponsored discovery**: local, labeled, frequency-limited, hideable, no sensitive targeting. **M4 Municipal/organization** portals. **M5 Later**: ticketing, leads, integrations, custom domains, white label.
- **M6 Payments**: Stripe or equal; monthly/annual, checkout, status, webhooks, dunning, cancel, invoices, tax, up/downgrade. Server-verified events only; entitlements actually enforced.

## 8. Growth
**G1** Links, QR codes, printable posters, email and referral invitations, admin codes. **G2** Launch kit: welcome template, guidelines, first announcement, starter events, QR, invitation message, admin guide. **G3** Ambassadors: attribution, milestones, recognition. **G4** Retention by real value only (digest, reminders, answers, matching listings).

## 9. Intelligent features
**I1** Summaries, category suggestion, readability, translation, announcement drafting, duplicate detection. **I2** Natural-language search over real, authorized content; never invented answers. **I3** Translation labeled, original always available; Slovak and English first. **I4** AI-assisted moderation triage with human final decision and appeal.

## 10-11. Profiles and platform admin
- **P1** Profile: photo, name, intro, communities, interests, badge, posts, listings, optional reviews; visibility controls. Settings: language, theme, notifications, privacy, security, blocked, connected accounts, subscription, export, deletion.
- **P2** Platform admin (separate): users, communities, business and community verification, escalations, oversight, subscriptions, revenue, payment status, abuse, health, feature flags, audit trail; role-based and logged; never exposed to community admins.

## 12. Architecture
Responsive web + installable PWA first. TypeScript, React framework, PostgreSQL, object storage, realtime only where needed, MapLibre, modular monolith. Normalized schema, foreign keys, indexes, migrations, soft deletes, timestamps. Server-side authorization, validation, sanitization, rate limits, safe uploads, secrets, CSRF/XSS protection, audit logs, backups. Pagination, lazy loading, image optimization, caching, background work, efficient search.

## 13-14. Screens
- Public: landing, overview, community discovery, pricing, business/municipal solutions, FAQ, login, registration. Headline "A better neighborhood starts here."; CTAs "Join your community" and "Explore Neighborly"; real product preview; no fake testimonials; SEO, social previews; separate organization page.
- App: home, community selector, discover, map, search, create post, post detail, events, event detail, event creation, marketplace, listing detail, listing creation, help, directory, business profile, messages, notifications, profile, settings, joined communities, group page.
- Community admin: overview, members, moderation, announcements, customization, events, analytics, billing.
- Platform: overview, users, communities, businesses, escalations, revenue, subscriptions, health.

## 15. Phases
0 Research, 1 Design system, 2 Foundation, 3 MVP, 4 Monetization, 5 Differentiation, 6 Launch prep, 7 Iteration. Each phase ends in something functional and tested.

## 16. Agent QA
Independent agents that use the real app, are not told it is good, and report findings honestly:
Q1 design critic, Q2 first-time resident, Q3 long-time resident, Q4 parent, Q5 community admin (500 residents), Q6 business owner, Q7 privacy-conscious user, Q8 mobile specialist, Q9 accessibility (WCAG), Q10 security red team (isolated synthetic data; P0 blocks release), Q11 performance (100k posts, 10k users), Q12 monetization strategist with financial model (three scenarios, assumptions separated from facts), Q13 competitor intelligence, Q14 community quality, Q15 support simulation (frustrated customer).
- Central issue tracker: ID, title, page, severity P0-P3, reproduction, expected/actual, status, regression test. Findings deduplicated, fixed by component owner, verified by an independent agent.
- Loop discover, test, identify, prioritize, fix, verify, repeat: **at least three substantial cycles**.
- Repeatable persona simulation: new resident, busy parent, elderly resident, student, homeowner, community manager, business owner, volunteer, privacy-conscious, inactive.

## 17. Automated tests
Unit (validation, permissions, logic, entitlements, ranking), integration (auth, membership, posts, comments, RSVP, messages, listings, webhooks, moderation), E2E (register through subscription purchase), security (unauthorized, cross-community, escalation, malicious input, uploads, rate limits), real screen sizes.

## 18. Metrics
North star: **weekly meaningful community interactions** (answered questions, attendance, completed help, completed exchanges, announcements viewed). Privacy-conscious analytics for admins and platform.

## 19. Rules
No fake or dead buttons, no sample content passed off as live, no invented businesses or events in production, no location exposure, no paid feature without enforcement, no untested critical function, no ignored errors, never claim unfinished work complete. Code: strict typing, separated UI/logic/data, minimal dependencies, no comments unless required, **variable identifiers start uppercase**, imports grouped by origin with blank lines and consistent order.

## 20 + add-on 5. Investigate, implement where clearly useful
**X1** Community health score (private). **X2** Guided community setup. **X3** Admin checklist. **X4** Better search (typos, filters, why it matched). **X5** "My Neighborhood" saved places. **X6** Building noticeboard. **X7** Unified calendar. **X8** Polls. **X9** Issue reporting with honest status (resident-submitted, reviewed, forwarded, resolved). **X10** Lending library. **X11** Volunteering. **X12** Lost pets. **X13** Facility booking. **X14** Smart weekly digest, among the most polished features.

## 21. Go to market
Pilot 3-5 active communities, local expansion, organization sales, regional. Slovak + English, EUR. Launch assets: site, screenshots, demo video, launch kit, sales pages, pricing comparison, FAQs, short videos.

## 22. Deliverables
Architecture docs, research, design system, desktop + mobile app, PWA, backend, schema + migrations, auth/roles, community, events, marketplace, messaging, notifications, moderation, payments, marketing site, platform admin, tests, agent evaluation, deployment docs, production checklist. Maintain roadmap, task board, design issues, testing report, known limitations, deployment checklist. Be honest about what is complete, partial, or needs external credentials.

## Add-on: observability, demo, revenue lab, release gates
- **O1** Error tracking without message contents, operational dashboard, funnel analytics, feature flags. **O2** Isolated demo environment with rich seed and reset; never in production. **O3** Upgrade journey verified end to end including failure, expiry, cancel; no dark patterns.
- Gates: 1 functionality, 2 security, 3 design, 4 performance, 5 business, 6 operations. A failed critical gate blocks release.
- Final report: agent results, issues resolved, remaining problems, product improvements, business improvements, release status, next cycle (top five with complexity and impact).
- Never claim an agent ran, a test passed, or a feature works unless it did.

## Platforms and distribution (owner addition)
- **N1** Must run on Windows, macOS, Linux, Android, iPhone, and iPad, alongside the web/PWA.
- **N2** Desktop: the user downloads one small custom program that is **downloader, launcher, and updater combined**, not the whole app. It fetches the full app, verifies it (signed manifest and hashes), launches it, and keeps it updated, with its own branded interface, progress, retry, and rollback.
- **N3** Android: the same model for direct distribution outside Google Play; the Play build updates through Play.
- **N4** iPhone and iPad: App Store or installable web app only; Apple does not allow custom downloaders.
- **N5** iPad and tablets get their own proper layout.

## Budget (owner instruction)
- **B1** Spend nothing. No paid plans, trials that turn into charges, domains, certificates, or store accounts without the owner's explicit approval.
