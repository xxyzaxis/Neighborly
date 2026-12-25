# Website redesign, December 25, 2026

Brief: `docs/WEBSITE_BRIEF.md`. Idea: an apartment building whose windows show the real app, with a ladder leaning on it. Style lives in `src/styles/site.css`, parts in `src/features/site`.

## Reviews
Four independent reviewers: brand, first-time visitor, responsive layout, accessibility and speed. Their main findings and what was done:
- Hero text collapsed on wide screens; menu wrapped at 1024: fixed.
- Pricing looked like a template and offered plans that are not on sale: now a price list, with buttons only for what works.
- No link to the page for invitation codes; new visitors landed on "Sign in": fixed.
- Focus ring invisible in light mode, header covered focused links, phone menu lost focus: fixed.
- Pictures repeated and cut through text: new captures of read counts, answers, and the urgent notice.

## Checks
494 unit and integration tests, 40 browser tests, 14 pages at 11 widths in two languages, axe on 14 pages, Lighthouse mobile on the static site (simulated): speed 97 to 98, accessibility 100.

## Left for later
- The full Slovak dictionary (143 KB) loads on every public page of the app. The static site is not affected.
- Demo communities under Explore have English texts, also for Slovak visitors.
- Not tested with a real screen reader or on physical phones.
