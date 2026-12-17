# 08 — SaaS Business Model Recommendations

All prices below are **hypotheses to test**, not market facts.
Market context from our research doc: COD ≈84% of online purchases
(ANRT 2024–2025 via press), refusals commonly 20–40% (field sources).

## Who pays, who is free

- **Seller pays.** He earns from delivered orders and feels fake-order
  and cash pain daily.
- **Delivery company pays** (Phase 2+), per active livreur or per
  parcel, because dispatch + settlement save office work.
- **Livreur is always free.** Charging livreurs kills adoption and
  the network effect; they are the supply side.
- **Confirmation agent seat** included in seller plan tiers.

## Pricing hypotheses (MAD/month)

| Plan | Price hypothesis | For whom | Limits sketch |
|---|---|---|---|
| Free trial | 0 for 14–30 days | New sellers | Full MVP features, 100 orders |
| Seller Starter | 49–79 | Small seller, own livreur | 300 orders/mo, 2 seats |
| Seller Pro | 99–149 | Growing seller + agent | 1,500 orders/mo, 5 seats, CSV/API import |
| Seller Business | 199–299 | Team + company delivery | 5,000 orders/mo, settlement, priority support |
| Company | 299–599 + 0.5–1 MAD/parcel over quota | Local delivery company | Livreurs included by tier |

Test method: ask 10 sellers "49 or 99?" after 2 weeks of real use,
then charge manually (bank transfer / cash) before building billing.
Manual billing first is a feature: it proves willingness to pay.
Payment rails in Morocco: bank transfer (virement), cash via agent,
CMI card gateway later for self-serve. Do not build card billing
before manual payments work.

## Revenue ideas ranked

1. **Seller subscription** — main engine. Predictable, aligned.
2. **Company subscription + per-parcel overage** — scales with volume.
3. **Per-parcel platform fee** on company deliveries — only when
   Wassel clearly creates the match/value; resented if added early.
4. **Add-ons**: WhatsApp Business messages (pass-through + margin),
   extra seats, advanced analytics.
5. **Settlement fee** — **Not recommended yet.** Taking % of cash
   settlement looks like holding money; legal + trust risk.
6. **Wallet / float / lending** — **No.** Regulated, dangerous,
   distracts from COD operations. Legal review would be mandatory.

## Unit economics sketch (assumptions labelled)

Assumption set A (illustrative only): 100 paying sellers × 99 MAD
= 9,900 MAD/mo. Costs: hosting/Atlas/domain ~500–1,500 MAD/mo,
support time is the real cost. Break-even on infrastructure is easy;
break-even on a salary needs roughly 300–500 paying sellers at
~99 MAD, or fewer with company plans. Conclusion: retention and
word-of-mouth in seller communities matter more than price squeezing.
Churn kills this model: a seller who stops after month 1 costs more
in onboarding than he paid. Measure month-2 retention obsessively.

## Go-to-market (Morocco)

1. **Nador / Oriental first** — your network, face-to-face trust,
   Darija/Rifian context, small companies you can visit.
2. Recruit sellers where they already are: Instagram/TikTok shops,
   Facebook seller groups, local markets, livreurs who serve many
   sellers (each livreur is a channel to 5–20 sellers).
3. Offer: free setup + ticket printer advice + first-week accompaniment.
   Sell the evening cash report, not "software".
4. One pilot delivery company in Oriental before building Phase 2;
   co-design dispatch/settlement with them.
5. Expand city by city (Oujda, Berkane, then Casablanca/Agadir)
   following livreur/company networks, not ads.
6. Content: Darija short videos — "how to stop fake orders",
   "cash exact every night" — cheaper and more trusted than ads.

## Validation experiments (before Phase 2+ building)

| Experiment | Cost | Pass signal |
|---|---|---|
| 10 seller interviews + demo | days | ≥5 ask "when can I use it?" |
| Deploy MVP, 5–10 sellers daily 4 weeks | hosting | ≥5 still active week 4 |
| Manual charge 49–99 MAD month 2 | 0 | ≥3 pay without drama |
| Company pilot LOI | visits | 1 company signs + gives dispatcher time |
| Livreur offline test (paper prototype) | days | Livreurs prefer scan list to WhatsApp chaos |
| Printer bundle test | 1 printer | Sellers print tickets daily |

If an experiment fails, fix that layer. Do not compensate by
building the next phase.

## KPIs

- Activation: seller confirms first order + prints first ticket < 48 h.
- Weekly active sellers; orders/seller/week; confirmation rate;
  delivery rate; refusal rate (should improve vs their baseline).
- Cash accuracy: disputes per 1,000 deliveries (target near zero).
- Retention month 2 / month 3; paying conversion after trial.
- Company: parcels/day, settlement cycle time, dispute rate.
- Livreur: deliveries/day, sync success, app crash-free sessions.
- North star: **delivered-and-settled parcels per week** — it means
  seller, livreur/company, and cash all worked.

## Legal notes (get professional advice)

- **Law 09-08 / CNDP**: client personal data — purpose, consent/
  information, retention, security, possible declaration.
- **Loi 31-08**: consumer information + 7-day withdrawal on tickets.
- **Payment services**: holding/transferring third-party money is
  regulated (Bank Al-Maghrib ecosystem). Records-only until advised.
- Company/seller contracts: liability for lost parcels/cash must be
  between them; Wassel provides evidence, not insurance — say so in ToS.
