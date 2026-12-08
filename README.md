# Banking Collection & Agent Management System (free Spark plan version)

React + Vite + Tailwind with Firebase Auth and Cloud Firestore. No server, no Blaze plan, no Java.

## 1. Read first

**Security trade-off.** Business logic runs in the browser. The rules in `firestore.rules` restrict who may write what, block deletes and keep audit and ledger append-only, but they **cannot verify the arithmetic**. A signed-in user with technical skill could, within their own role and assigned customers, write wrong balances, loan or cash figures, skip audit entries or use a false business date. For real money use the server (Blaze) version, or treat this one as a demo / trial and reconcile independently.

| Checked | How |
|---|---|
| Money logic | `npm test` (10 tests, in-memory store) |
| Main UI workflow | Headless browser with stand-ins for Firebase and several libraries |
| Rules | Compared by hand with the fields each role writes. **Never executed** |

Not checked: real Firebase project, real build, rules and indexes, PDF / Excel output.

## 2. Setup (about 15 minutes)

1. In the [Firebase console](https://console.firebase.google.com) create a project (stay on the free **Spark** plan).
2. **Authentication > Sign-in method:** enable Email/Password. Leave sign-up enabled, because the Users screen needs it to create staff logins. A stranger who signs up has no profile and therefore no access to data.
3. **Firestore Database:** create in production mode, region `asia-south1`.
4. **Project settings > Your apps > Web:** register an app. Copy `.env.example` to `.env.local`, fill in the values, keep `VITE_USE_EMULATORS=false`.
5. In this folder:
   ```bash
   npm install
   npm install -g firebase-tools     # if not installed
   firebase login
   firebase use --add                # choose your real project
   firebase deploy --only firestore  # rules and indexes; indexes take a few minutes to build
   ```
6. First administrator: **Authentication > Users > Add user**, copy the User UID. In Firestore create collection `users`, document ID = that UID:
   `name` (string), `email` (string, lowercase), `role` = `admin` (string), `active` = `true` (boolean), `agentId` (empty string), `permissions` (empty map).
7. `npm run dev`, open http://localhost:5173 and sign in.
8. Add in order: Agents > Users > Calculation Rules > Customers > accounts > Cash Closing.

## 3. Put it online (free)

`npm run build && firebase deploy --only hosting`

## 4. Free plan limits

Firestore has daily no-cost quotas (about 50,000 reads and 20,000 writes). One collection entry writes about 8 documents. If a quota runs out, the app stops working until it resets.

## 5. Differences from the server version

- Staff passwords: set once when the user is created; later changes use **Reset password** email.
- Deactivating a user blocks data access through the rules; the login itself remains in Authentication.
- Agents can edit only remarks on their entries; amount or date changes are made by the accountant or admin.
- Dates are checked against the device clock.

## Structure
`src/core` business logic, `src/shared` money and interest maths, `src/services/store.js` Firestore transactions, `src/pages` screens. Collections: users, agents, customers, accounts, calcRules, pigmiLoans, pigmiRepayments, loanDisbursements, dailyCollections, rdCollections, fdAccounts, fdTransactions, cashWithdrawals, neftWithdrawals, bankDeposits, cashClosings, cashAdjustments, agentCash, dailyStats, receipts, ledger, auditLogs, counters, uniques, idempotency. Amounts are integer paise.

## 6. Business rules built in (confirm these with the bank)

- Cash collections and cash withdrawals complete immediately. **NEFT** receipts, payouts and disbursements stay Pending until an accountant or admin confirms with a UTR. NEFT payouts hold funds meanwhile.
- Bank deposits are Pending until verified. Deposit mode **Cash** reduces the agent's physical cash at entry; mode **Bank** does not.
- Completed entries are never deleted. Reversal appends a negative entry; changing amount or date voids and replaces. If the original cash day is closed, the reversal posts today.
- Cash day: Open → Submitted → Verified. Verification needs zero mismatch (record an approved adjustment, or return it) and no pending cash deposits. The next day opens only after the previous one is verified.
- Agents may back-date 3 days (`AGENT_BACKDATE_DAYS`).
- Reversing or correcting a collection needs enough available balance to take the original amount back.
- No interest method is preset. Available: loans flat / reducing / fixed charge / manual; FDs simple / compound / manual. No penalties, prepayment rebates, TDS or premature FD closure. If your policy needs them, add them to `src/shared/finance.js` first.
- After reassigning a customer, the new agent gets the accounts; earlier transactions remain visible to the agent who recorded them and to staff.
- Pending-instalment reports use payments recorded to date, also for a past "as of" date.
- New accounts start at zero. **There is no opening-balance or legacy-data import**; plan a controlled migration before going live.

### Limits
Lists load at most 1,000 rows per filter and disable export beyond that; reports stop at 20,000 per source. Receipt numbers use one counter per type, agent and year. Customer search is by prefix.

## 7. Testing checklist (on emulator or a staging project)

- [ ] `npm install`, `npm test`, `npm run build` succeed
- [ ] Agent cannot read another agent's customer or transactions (try in the Rules Playground / browser console)
- [ ] Nobody can delete financial records, ledger or audit entries
- [ ] A self-registered account with no profile sees nothing
- [ ] Deactivated user loses access; agent without permission cannot record FD / withdrawals
- [ ] Every page loads for admin, accountant and agent with no "index required" error
- [ ] Customer code and account number duplicates are refused
- [ ] Double-click Save creates one entry; same amount twice asks for confirmation
- [ ] Each calculation rule matches a hand-worked example from bank policy
- [ ] Loan: create → disburse → repay → close → reverse
- [ ] RD overdue count; FD maturity posting → withdrawal
- [ ] NEFT: pending → processing → success / fail; balance correct at each step
- [ ] Cash day: open → entries → submit with shortage → adjust → verify → next day carries forward
- [ ] All 14 reports: totals reconcile with ledger; PDF and Excel open correctly
- [ ] Receipts and statements print correctly
- [ ] Phone-width layout; offline and permission errors are readable
- [ ] Backup restore rehearsed
