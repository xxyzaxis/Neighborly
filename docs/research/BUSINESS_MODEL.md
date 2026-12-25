# Business model: a 24-month challenge

Desk work, 25 December 2026. No customer has been interviewed and nothing has been sold. **[F]** is a fact cited in [MARKET.md](MARKET.md), where its source link is. **[A]** is an assumption: a number chosen to make the model run, not evidence. **[calc]** is arithmetic. Amounts are euros.

## 1. Verdict

1. **This is a small business for the first two years.** Realistic recurring revenue at month 24 is about €590 a month. It covers its bills, not a salary.
2. **The planned price list is wrong at both ends.** Pro is too expensive for one building. A flat €99 is too expensive for a small manager and almost free for a large one.
3. **Sell to small and mid-size property managers, per flat.** Single buildings are how you get in, not where the money is.
4. **Postpone advertising, Business Pro, and municipal sales.** Each needs density that does not exist yet.
5. **The first question is whether managers will pay at all.**

## 2. What is wrong with the current prices

| Case, per year | Neighborly now | Comparison |
|---|---|---|
| Building with 13 flats | Pro €228, or €17.50 a flat [calc] | WebSVB €80, Susedia €130, Resitech €199 [F] |
| Manager with 200 flats | Organization €1,188, or €0.50 a flat a month [calc] | Resitech from €0.49, **with e-voting** [F] |
| Manager with 3,000 flats | Organization €1,188, or €0.03 a flat a month [calc] | Same source |

- Pro asks more than the cheaper tools and lacks legally valid owner voting.
- The average apartment building has about 13 flats [F, calc], so "€19 for apartment buildings" misses the typical buyer.
- The best argument for paying, proof that a notice was seen, is in the free plan. That is right for trust, but Pro is then left with scheduling, a logo, and room booking.
- "Invite a list of members" is paid. It is the tool that makes a community succeed, so charging for it works against us.

## 3. Assumptions

Expected values are used, so "2.6 managers" is an average, not a customer.

| Assumption [A unless marked] | Conservative | Realistic | Optimistic |
|---|---|---|---|
| First manager signs in month | 9 | 7 | 5 |
| New managers a month | 0.2 | 0.4 | 1.0 |
| Average flats per manager on the platform | 300 | 500 | 700 |
| Price per flat a month (range to test: €0.10-0.20, itself [A]) | €0.10 | €0.15 | €0.18 |
| Managers lost each month | 3% | 2% | 1% |
| Paid single buildings begin in month, new each month | 6, 0.5 | 5, 1.5 | 4, 4 |
| Paid buildings lost each month | 3% | 2.5% | 1.5% |
| New free buildings a month (3% lost monthly) | 0.5 | 1.5 | 4 |
| Flats with an active account | 20% | 30% | 40% |
| Founder hours to win and set up one manager | 40 | 30 | 20 |
| Municipal contracts | none | none | 2 (months 15, 20) |
| New Business Pro customers a month from month 13 | none | none | 2, 5% lost monthly |

**Same in every scenario [A]**
- Single-building plan €69 a year. Manager minimum €29 a month. Municipal €250 a month, below the €299 and €599 contracts found [F].
- 30 flats per single building; 1.5 active people per active flat; 300 active people per municipality.
- Hosting €20 a month plus €0.01 per active person. Email: 8 a month per active person at €0.50 per thousand.
- Payment fee 1.5% plus €0.25 per invoice. **Check the current Stripe price list.**
- Fixed costs €170 a month (accounting, insurance, domain, tools). Certificates and store accounts €300 a year. Legal review €3,000 once.
- Support hours a month: 1 per manager, 0.15 per paid building, 0.05 per free building, 2 per municipality, 0.1 per business.
- Moderation: 2 hours a month per 1,000 active people.
- Founder time valued at €20 an hour. **Software development is not included.**
- Cash sales cost: €50 per manager, €10 per building, €100 per municipality. A building also takes 3 hours, a municipality 60, a business 1.

**VAT:** registration follows turnover above €50,000 [F]. No scenario gets there, so price equals revenue. After registration, €69 including 23% VAT leaves €56 [calc].

**Permission:** the owner's rule is to spend nothing without approval. The fixed, legal, and store costs here need that approval.

## 4. Results [calc]

| | Conservative | Realistic | Optimistic |
|---|---|---|---|
| Monthly recurring revenue, month 12 | €41 | €235 | €1,168 |
| Monthly recurring revenue, month 24 | **€119** | **€594** | **€3,391** |
| Annual recurring revenue, month 24 | €1,431 | €7,133 | €40,688 |
| Managers / paid buildings, month 24 | 2.6 / 7.3 | 6.1 / 23.8 | 18.2 / 72.5 |
| Active people, month 24 | 375 | 2,044 | 10,798 |
| Gross margin, bills only | 77% | 90% | 93% |
| **Gross margin with support and moderation time** | **-5%** | **39%** | **58%** |
| Monthly break-even, bills only | not in 24 months | month 13 | month 6 |
| Monthly break-even, founder time counted | not in 24 months | not in 24 months | month 21 |
| Lowest cumulative cash, founder unpaid | -€7,330 | -€5,124 | -€4,212 |
| Cumulative cash, month 24, founder unpaid | -€7,330 | -€3,099 | +€22,199 |
| Cumulative result, month 24, time counted | -€11,447 | -€12,508 | -€6,798 |

Break-even excludes the one-off legal and store costs. Continued unchanged, the realistic case first pays for founder time in month 59.

### Operating costs in month 24

| | Conservative | Realistic | Optimistic |
|---|---|---|---|
| Hosting | €24 | €40 | €128 |
| Email | €2 | €8 | €43 |
| Payment fees | €3 | €11 | €62 |
| Fixed | €170 | €170 | €170 |
| Support time | 4 h, €82 | 11 h, €220 | 38 h, €768 |
| Moderation time | 1 h, €15 | 4 h, €82 | 22 h, €432 |
| Sales and setup time | 10 h, €190 | 17 h, €330 | 34 h, €680 |

**People, not servers, are the cost.**

### Cost of winning a customer

| | Conservative | Realistic | Optimistic |
|---|---|---|---|
| Cost per manager, time included | €850 | €650 | €450 |
| Contribution a month after support | €4 | €42 | €81 |
| Payback | never in practice | 16 months | 6 months |
| Contribution over at most 36 months, with churn | €98 | €1,072 | €2,465 |

A single building costs about €70 to win and contributes about €2 a month, so payback takes about three years. **Never sell single buildings by visiting them.** They must sign up on their own or arrive through a manager.

### What moves the realistic case most

| Change one thing | Revenue in month 24 | Bills covered from |
|---|---|---|
| Base | €594 | month 13 |
| Half as many managers | €366 | month 17 |
| Half as many flats per manager | €366 | month 17 |
| €0.10 a flat instead of €0.15 | €442 | month 15 |
| Churn doubles to 4% | €527 | month 13 |

Number and size of managers matter more than price.

## 5. Recommended pricing, to test

| Plan | Price | Contents |
|---|---|---|
| **Community** | Free, no time limit | Everything residents use, notices with read counts, **member list invitations**, 3 administrators |
| **Building** | €69 a year, self-service | Scheduling, room booking, exports, logo |
| **Manager** | €0.15 per flat a month, minimum €29, all buildings included | One notice to many buildings, overview, staff roles, analytics, processor agreement, support |
| **Municipal** | Written offer, at or below €299 a month | Later |

- A 40-flat building adds €72 a year to a manager's bill and costs €69 alone, so the plans do not compete.
- €0.15 is about 2% of the €7.25 monthly fee per flat in one published contract [F, calc].
- Charge for flats in linked buildings, not for active residents. The manager can then predict the bill and has no reason to limit sign-ups.
- Drop Community Plus. "More administrators and priority support" is not a reason to pay €39.

## 6. Order of work

**Sell first:** a paid pilot to one manager with 5-10 neighboring buildings. Offer three months free, then the manager price, with the success measure agreed in advance.

**Free entry:** building representatives, helped by posters and codes.

**Postpone**
- **Sponsored posts and Business Pro.** Even the optimistic case gives Business Pro about €180 a month. Ads beside official notices damage the trust being sold.
- **Municipalities.** Contracts exist [F], but purchasing is slow [A] and Munipolis is established [F].
- **E-voting,** until interviews show it blocks sales.

## 7. What real customers must confirm

| Question | Test | Continue if | Stop or change if |
|---|---|---|---|
| Will a manager pay? | 5 priced offers | 2 sign, or pay a deposit | None after 10 offers |
| Is e-voting required? | Ask what they use for votes | It is a separate purchase | 3 of 5 refuse without it |
| Do residents join? | 5 buildings, poster and code | 30% of flats in 6 weeks | Under 15% |
| Do they stay? | Active people in week 8 | Half of those active in week 2 | Under a quarter |
| Do notices reach people? | Compare confirmed reads with calls | Manager reports fewer calls | No difference |
| Who moderates? | Log every minute | Under 2 hours a month per 1,000 | Over 5 hours |

The thresholds are decision rules chosen here **[A]**, not industry benchmarks. Set them before the pilot and do not move them afterwards.

## 8. When to stop

If no manager has agreed to pay by month 9, do not lower the price again. Either run Neighborly as a low-cost community project with a spending limit, or change the buyer. In the conservative case more time does not help: each manager contributes about €4 a month, so growth cannot repay the work.
