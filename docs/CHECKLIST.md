# Launch checklist

## Public demo (made-up people only)
- [ ] Owner chooses a free host; no payment method attached
- [ ] Database, image storage, and secrets set; `DEMO_MODE=true`, `DEMO_MAIL` off
- [ ] Data resets on a schedule; page says it is a demo; not indexed
- [ ] Desktop and phone apps rebuilt with the address

## Pilot with real residents
- [ ] Independent security test, findings fixed
- [ ] Company details, contacts, and lawyer-reviewed terms, privacy policy, and data processing agreement
- [ ] Email provider with a verified domain; registration tried end to end
- [ ] `DEMO_MODE=false`, fresh database, no demo data
- [ ] Backups scheduled and one restore practiced on the real host
- [ ] Error and uptime alerts reach a person
- [ ] Two platform administrators, support address answered
- [ ] Tried on a real Android phone, iPhone, and with a screen reader

## Paid plans
- [ ] Stripe account, tax settings, `scripts/stripe-setup.ts`, one full test-card round including failure and cancel
- [ ] Refund and support-time promises decided
- [ ] Prices confirmed by interviews
