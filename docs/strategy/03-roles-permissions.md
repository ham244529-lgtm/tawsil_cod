# 03 — Roles & Permissions Matrix

## Model: organizations + memberships

Today: a user *is* the tenant (`sellerId` = user). Target model:

- **User** = a person (one login, one phone/email).
- **Organization** = a tenant: type `seller` or `company`.
- **Membership** = user ↔ organization with a role inside it.
  One person can be seller-owner in his shop, dispatcher in a company,
  and independent livreur — with one account.
- **Independent livreur** = user with livreur profile, no organization;
  gets parcel access through assignment only.
- **Platform roles** (admin/support) live outside organizations.

Every business record carries `organizationId` (owner tenant) and,
for parcels, also `companyId` when a company handles delivery.
Access rule: **a user sees a record only through a membership or an
assignment that grants it.** No exceptions, including admin
(admin access is separate, audited, and time-boxed — see below).

## Roles

| Role | Where | Who |
|---|---|---|
| Platform Admin | Wassel | Owner/ops: tenants, plans, disputes, monitoring |
| Platform Support | Wassel | Help users; read-only, audited, no money actions |
| Seller Owner | Seller org | Full control incl. team, billing, settings |
| Seller Manager | Seller org | Operations + reports; no billing/team removal |
| Confirmation Agent | Seller org | Confirmation queue, calls, order notes; no cash/profit |
| Warehouse (préparateur) | Seller or company org | Prepare/scan/print; stock moves; no client history |
| Company Owner | Company org | Full control incl. pricing, partnerships, billing |
| Dispatcher | Company org | Assign parcels, zones, livreur management; no pricing change |
| Company Accountant | Company or seller org | Read-only money: settlements, exports; no operations |
| Livreur (company) | Company org member | Assigned parcels, scan, cash collected |
| Livreur (independent) | No org | Parcels assigned by sellers/companies; own earnings |
| Livreur (seller's own) | Seller org member | Today's livreur role |

Start simple: implement Owner / Agent / Warehouse for sellers and
Owner / Dispatcher for companies first. Manager/Accountant can be
permission flags later. Do not build 12 roles on day one.

## Permissions matrix

Legend: ✅ full · 👁 read-only · 🔒 own/assigned only · — none

| Capability | Plat. Admin | Support | Seller Owner | Confirm. Agent | Warehouse | Company Owner | Dispatcher | Accountant | Livreur |
|---|---|---|---|---|---|---|---|---|---|
| Manage own org team | — | — | ✅ | — | — | ✅ | 👁 | — | — |
| Billing / subscription | ✅ | 👁 | ✅ (own) | — | — | ✅ (own) | — | 👁 | — |
| Products & stock | — | — | ✅ | 👁 | ✅ stock | — | — | — | — |
| Create/edit orders | — | — | ✅ | ✅ | — | — | — | — | — |
| Confirmation queue | — | — | ✅ | ✅ | — | — | — | — | — |
| Client history / risk | — | — | ✅ | 👁 (own shop) | — | — | — | — | — |
| Print tickets | — | — | ✅ | ✅ | ✅ | ✅ | ✅ | — | 🔒 assigned |
| Assign livreur/dispatch | — | — | ✅ | — | — | ✅ | ✅ | — | — |
| Zones & pricing | — | — | 👁 agreed | — | — | ✅ | 👁 | 👁 | — |
| Seller↔company partnership | 👁 | 👁 | ✅ request | — | — | ✅ accept | — | — | — |
| Scan status changes | — | — | ✅ | — | ✅ prepare | ✅ | ✅ | — | 🔒 assigned |
| Record cash collected | — | — | ✅ | — | — | ✅ | ✅ | — | 🔒 assigned |
| Cash report / confirm | 👁 dispute | 👁 | ✅ | — | — | ✅ | 👁 | 👁 | 🔒 own day |
| Settlement confirm | 👁 dispute | — | ✅ own | — | — | ✅ own | — | 👁 | 🔒 own |
| Profit / margins | — | — | ✅ | — | — | ✅ own fees | — | 👁 | — |
| CSV import/export | — | — | ✅ | 👁 export | — | ✅ | ✅ | 👁 export | — |
| Disputes | ✅ decide | ✅ prepare | ✅ open | — | — | ✅ open | ✅ open | 👁 | ✅ open own |
| Platform tenants/plans | ✅ | 👁 | — | — | — | — | — | — | — |
| Audit log | ✅ | 👁 | 👁 own org | — | — | 👁 own org | — | 👁 | — |

## Tenant scoping rules (non-negotiable)

1. Seller org sees only its products, orders, clients, cash.
2. Company org sees a parcel only while it is the assigned carrier,
   and only fields needed for delivery (name, phone, city, address,
   landmark, amount to collect). **Never** product cost, ad cost,
   profit, or the seller's other orders.
3. Livreur sees only assigned parcels, only during the assignment;
   after settlement, access ends (history shows amounts, not addresses).
4. Confirmation agent never sees cash totals or profit.
5. Client risk/history never crosses seller boundary. A company
   livreur does not learn that a client refused another seller.
6. Platform admin/support access to tenant data requires a reason
   (support ticket/dispute ID), is read-only by default, and is
   written to the audit log visible to the tenant owner.
7. Every list/detail/export endpoint enforces scope server-side;
   frontend hiding is never the security control.
8. Cross-tenant authorization tests are mandatory for every new role
   (extend today's cross-seller tests).

## Migration from today

`vendeur` → Seller Owner membership in a new seller organization.
`livreur` (sellerId set) → livreur membership in that organization.
`sellerId` on records → `organizationId` (keep field alias during
migration). Do this before real tenant count grows; it is cheap now,
expensive later.
