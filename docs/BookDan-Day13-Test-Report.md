# BookDan: Day 13 test report

**Date:** 7 December 2026
**Written for:** non-technical readers
**What was tested:** the admin pages for money, insights and settings: Payment issues, Payouts (with statements and payments received), Member tiers, Exchange rates, Analytics, Calls, Hotel changes, Admins and My account.

## Update: all problems fixed and re-tested

The same day, the six failed checks in section 2, the extra problems found while testing, and most notes in section 3 were fixed and re-tested on the local test server. All server tests pass, with new checks for a repeated payout reference, signing in right after an unlock, a booking put back after a relocation, and the statement file.

**All Day 13 fixes are in the server and the admin page, so they reach the live site when the code is pushed. Nothing changed in the phone apps.**

| Problem | What changed | Re-test |
|---|---|---|
| 1. Payment issues showed money with the wrong currency ("ETB 35.00 USD") (Y68) | Each amount shows in its own currency, with what is wrong: "USD 35.00 (wrong currency)", "ETB 2,000.00 (ETB 1,904.25 short)". The gateway reference is shown too, to find the payment in the Chapa dashboard. | Pass (BD-CK5WVY, BD-H3BUT9) |
| 2. The same payout could be recorded twice (AD-M3) | A payout (or a payment received) with a transfer reference already recorded for that hotel is refused: "A payout with the reference … is already recorded for this hotel". | Pass (new server check) |
| 3. Support and finance saw buttons they cannot use; rate buttons could be clicked twice (Z64) | Rates is read-only for support ("Only a finance or super admin can change the rates."), Coupons read-only for support and finance. "Fetch current rates" and each rate's Save are greyed out while they run. | Pass (as the support test admin) |
| 4. Analytics "Needs a person" buttons all opened the whole Support list (AD-I2) | Support has a new **Show** choice (Not closed yet, Questions and problems, Disputes, Guests to move, Everything). "Disputes: 1" opens just the dispute, "Guests to move: 4" the 4 relocations. | Pass |
| 5. Calls and Analytics gave different "confirmed bookings" for the same hotel and period (Y80) | Calls now counts the same way and over the same days as Analytics (hotel's yes to a request, Addis Ababa days). The booking status reads "Confirmed", not "CONFIRMED". | Pass (QA Flexible Lodge: 51 on both, 30 days) |
| 6. After a super admin unlocked an account, the person still could not sign in for up to 10 minutes (Y85) | Unlocking, switching an admin back on, or resetting their password also clears their sign-in tries, so they get in at once. | Pass (new server check) |
| 7. A booking put back after a relocation was counted as sold again (found while checking AD-I1) | Analytics counts a booking as confirmed only when the hotel says yes to the request, so putting it back later does not add it, or its price, a second time. | Pass (new server check: the old way added +1 booking and 7,360 ETB) |
| 8. Statement file for Excel (found at AD-M4) | It now starts with the mark that tells Excel it is UTF-8, so guest names written in Amharic show correctly, and the status column reads "Completed", "Cancelled, refunded"… instead of codes. | Pass (new server check) |
| Payouts card | Shows "Received from the hotel" when a hotel has paid BookDan. | Pass (QA Pay Later Inn: 267.68 ETB) |
| "0 booking(s) wait…" | "0 bookings wait…" / "1 booking waits…". | Pass |

**Result now: 46 passed, 0 failed, 0 skipped.** Two checks were done partly in a simulated way (AD-M1: payment issues made in the local database; AD-I10: authenticator codes worked out by a script instead of a phone app); real-world versions are in `BookDan-Phone-Checks-Left.md`.

Not changed (notes only):
- Hotel changes does not list payouts and payments received (they are in each hotel's payout history on Payouts).
- A guest with a member level is always asked to pay online, even at a hotel that takes pay at the hotel (the member discount is for online payments only). This is how it was designed.
- Turning the authenticator off needs a code from the app; a recovery code is not accepted there. Someone who lost their phone signs in with a recovery code and asks a super admin to "Remove authenticator".
- An unknown admin address (for example a typo after `#/`) quietly shows the hotel list.
- Dates are written two ways: "Dec 7, 2026" on most pages, "12/7/2026, 10:45 AM" in tables.

*The sections below describe the first test run, before these fixes.*

## 1. Summary

| Page | Checks | Passed | Failed | Skipped |
|---|---|---|---|---|
| 13.1 Payment issues (AD-M1, Y68–Y70, Z61) | 5 | 4 | 1 | 0 |
| 13.2 Payouts, receipts and statements (AD-M2–AD-M5, Y71, Y72, Z62) | 7 | 6 | 1 | 0 |
| 13.3 Member tiers (AD-M6, AD-M7, Z63) | 3 | 3 | 0 | 0 |
| 13.4 Exchange rates (AD-M8, Y73–Y75, Z64) | 5 | 4 | 1 | 0 |
| 13.5 Analytics (AD-I1, AD-I2, Y76–Y78, Z65) | 6 | 5 | 1 | 0 |
| 13.6 Calls (AD-I3, Y79, Y80, Z66) | 4 | 3 | 1 | 0 |
| 13.7 Hotel changes (AD-I4, Y81–Y83, Z67) | 5 | 5 | 0 | 0 |
| 13.8 Admins and roles (AD-I5–AD-I8, Y84, Y85, Z68) | 7 | 6 | 1 | 0 |
| 13.9 My account (AD-I9, AD-I10, Y86, Z69) | 4 | 4 | 0 | 0 |
| **Total** | **46** | **40** | **6** | **0** |

The money is right: what each hotel can be paid, what it owes, statements and payouts all add up to the birr, and the analytics figures match the database exactly (bookings, value, refunds, ways of paying). Roles are enforced by the server everywhere, a new admin must choose their own password, and the authenticator and recovery codes work. The problems were mostly in what the admin sees: money in the wrong currency, a payout that could be written down twice, buttons a role cannot use, links that did not lead to the right list, two pages counting "confirmed" differently, and an unlock that did not let the person in.

### Where this was tested
- The admin page at localhost:8080/admin as the local super admin, and as a new support admin made for this test (signed in with a session token, not by typing a password).
- Admin accounts, passwords, the authenticator and recovery codes were tested through the server with made-up local test accounts (d13-support-…, d13-finance-…, d13-super-…@bookdan.test). **The live website was not signed in to or changed.**
- Payment issues cannot happen with the local test gateway (only the real Chapa gateway reports a wrong amount), so two were added to the local database by hand.
- "Fetch current rates" called the public exchange-rate feed from the local server.

## 2. Problems found

| # | Problem | How serious | Check |
|---|---|---|---|
| 1 | A payment in dollars showed as **"ETB 35.00 USD"**, and a short payment as "ETB 2,000.00 ETB", without saying how much was missing. | Medium (money read wrongly) | Y68 |
| 2 | The **same transfer could be recorded twice** (same reference D13-PAYOUT-1, 50 ETB twice): on paper the hotel was paid twice. | High (money) | AD-M3 |
| 3 | A **support admin saw Save and Fetch buttons on Rates, and Create / Switch off on Coupons**, which only gave an error. Rate buttons could be clicked again while saving. | Low | Z64 |
| 4 | The Analytics buttons **"Disputes: 1", "Guests to move: 4", "Support requests: 16" all opened the same full list** of every request. | Medium | AD-I2 |
| 5 | **Calls said 31 confirmed bookings for QA Flexible Lodge, Analytics 50**, for the same 7 days (Calls counted differently). The status showed as "CONFIRMED". | Low | Y80 |
| 6 | After 5 wrong passwords and an unlock by a super admin, **the person still got "Too many attempts" for up to 10 minutes**. | Medium | Y85 |

Found while testing (not one of the 46 checks):

| # | Problem | How serious |
|---|---|---|
| 7 | A booking put back after a relocation was **counted as confirmed again** (with its price) in a later period. | Low (inflated figures) |
| 8 | The statement CSV had **no UTF-8 mark** (Excel would garble Amharic names) and **status codes** like CANCELLED_REFUNDED. | Low |

## 3. Notes (passed, but worth improving)

- The Payouts card did not show money received from a hotel (fixed).
- "0 booking(s) wait for a hotel to answer" (fixed).
- Hotel changes does not list payouts or payments received.
- A member always pays online, even at a pay-at-hotel hotel (by design).
- The authenticator cannot be turned off with a recovery code.
- An unknown admin address shows the hotel list without a message.
- Dates in tables use a different format from the rest of the page.

## 4. Results by check

### 13.1 Payment issues
| ID | Result | What happened |
|---|---|---|
| AD-M1 | Pass* | Both issues resolved with a note; a 2-letter note is refused ("3 to 1000 characters"); resolving twice is refused. (Issues were made by hand in the local database.) |
| Y68 | **Fail** | Booking, guest, hotel and date right, but the money shows the wrong currency (problem 1). |
| Y69 | Pass | "Hotel cannot host the guest" requests are in Support (4 open) and counted on Analytics. |
| Y70 | Pass | After reload: "Resolved", "resolved by admin@bookdan.test: …". |
| Z61 | Pass | Loads, button greyed while saving, narrow window fine. |

### 13.2 Payouts, receipts and statements
| ID | Result | What happened |
|---|---|---|
| AD-M2 | Pass | To pay now / After check-in / On hold / Paid so far are separate; only checked-in or finished stays are payable. |
| AD-M3 | **Fail** | No reference, zero and too much are refused; 50 ETB lowered "to pay" by exactly 50 ETB; but the same reference was accepted again (problem 2). |
| AD-M4 | Pass | History lists each payout with method and reference. December CSV for QA Pay Later Inn: 0 + 1,427.44 − 297.56 − 1,100.00 = 29.88, the same as "to pay". (Excel mark and status words: extra problem 8.) |
| AD-M5 | Pass | QA Pay Later Inn owed 267.68 ETB after a pay-at-hotel stay; "Record payment received" asked "Record ETB 267.68 received from QA Pay Later Inn? Make sure the money has really arrived." and the debt went to 0. Paying it twice is refused ("more than this hotel owes"). |
| Y71 | Pass | A hotel without business details: "Add the hotel's business and payout details … before paying it"; the server refuses a payout. |
| Y72 | Pass | Method, account name and last 4 digits match the Business details for all 4 hotels that have them. |
| Z62 | Pass | Payout and receipt forms ask first and grey out while saving; no sideways scrolling at phone width. |

### 13.3 Member tiers
| ID | Result | What happened |
|---|---|---|
| AD-M6 | Pass | 90% refused ("A discount is from 0% to 30%"); Bronze 4% saved and shown to day12-guest; put back to 3%. |
| AD-M7 | Pass | Bronze member: 4% off online; with coupon ONCE10 the member discount does not apply; a member is not offered pay at the hotel. |
| Z63 | Pass | Read-only for support ("Only a super admin can change the tiers"). |

### 13.4 Exchange rates
| ID | Result | What happened |
|---|---|---|
| AD-M8 | Pass | USD 150 saved; 15,000, 0 and −3 refused; 1,500 warns "more than 30% away … Check it, then confirm". |
| Y73 | Pass | Statuses read "Shown to guests" and "Out of date" (ZAR aged 40 days); an out-of-date currency leaves the guest app's list. |
| Y74 | Pass | Fetch: 29 updated, 1 typed rate (USD) left alone; "Replace the rates I typed as well" replaces it. |
| Y75 | Pass | Guest app in USD: a 1,750 ETB night shows "≈ $11.67" (1,750 ÷ 150). |
| Z64 | **Fail** | Buttons for roles that cannot use them, and rate buttons that could be clicked twice (problem 3). |

### 13.5 Analytics
| ID | Result | What happened |
|---|---|---|
| AD-I1 | Pass | 7 days: 60 confirmed, 171,407.50 ETB, 89 holds, 183 quotes, 75,829 ETB refunded: all equal to the database. |
| AD-I2 | **Fail** | The buttons open the full Support list (problem 4). |
| Y76 | Pass | Quotes → holds → paid → confirmed, with sensible percentages (52%, 85%, 75%). |
| Y77 | Pass | Daily charts and the hotels table (requests, accepted, declined, no answer, reply time, cancellations) match this week's tests. |
| Y78 | Pass | Paid online 53, at the hotel 7, new 62, returning 3: equal to the database. |
| Z65 | Pass | Loads; no sideways scrolling at phone width. |

### 13.6 Calls
| ID | Result | What happened |
|---|---|---|
| AD-I3 | Pass* | The 2 calls tapped in the guest app on Day 9 are counted for QA Flexible Lodge, booking BD-JWU57B. |
| Y79 | Pass | 7, 30 and 90 days change the figures. |
| Y80 | **Fail** | "Confirmed bookings" differs from Analytics; status shown as a code (problem 5). |
| Z66 | Pass | Loads; table scrolls inside its card on a narrow window. |

### 13.7 Hotel changes
| ID | Result | What happened |
|---|---|---|
| AD-I4 | Pass | 136 changes this week with who, what and when. |
| Y81 | Pass | "Only changes made by hotels": exactly the 28 marked "Hotel". |
| Y82 | Pass | Clicking "QA Flexible Lodge" opens the hotel. |
| Y83 | Pass | Price, photo, staff, alert and "viewed the full payout account number" actions are listed with person and time. |
| Z67 | Pass | Loads without error. |

### 13.8 Admins and roles
| ID | Result | What happened |
|---|---|---|
| AD-I5 | Pass | Support and finance admins added; the temporary password is shown once and is not in the list. |
| AD-I6 | Pass | Support: Support, Users, Reviews yes; Payouts, Payment issues, Rates, Admins no. Finance: the reverse. Only super changes member tiers. (The page still showed some buttons: problem 3.) |
| AD-I7 | Pass | Reset password ends their session and the old password; switching off ends the session at once; "Remove authenticator" lets them sign in with the password alone. |
| AD-I8 | Pass | A super admin cannot change their own role or switch themselves off; the last super admin cannot be switched off. |
| Y84 | Pass | With the temporary password: every page says "Choose your own password before you continue"; 6 characters refused ("at least 12"). |
| Y85 | **Fail** | Locked after 5 wrong passwords and shown as "Locked" with Unlock, but unlocking did not let them in (problem 6). |
| Z68 | Pass | Loads without error. |

### 13.9 My account
| ID | Result | What happened |
|---|---|---|
| AD-I9 | Pass | Short password and wrong current password refused; the new one works. |
| AD-I10 | Pass* | Set up (QR link and secret), a wrong code refused, sign-in then needs the code; new recovery codes make the old ones stop working; turning off needs the password and a code. (Codes made by a script, not a phone app.) |
| Y86 | Pass | A recovery code signs in once ("7 left"); the same code again is refused. |
| Z69 | Pass | Clear page for a real account and for the shared setup password. |

## 5. Test data (local only)

- Payment issues on BD-CK5WVY and BD-H3BUT9 (day12-guest), both resolved.
- Payouts D13-PAYOUT-1 (50 ETB, twice, before the fix) to QA Pay Later Inn; BD-6WTWU9 (pay at hotel, completed) and payment received D13-RCPT-1 (267.68 ETB).
- Admins d13-support-…, d13-finance-… (switched off) and d13-super-…@bookdan.test.
- Exchange rates were put back to the feed; member tiers back to 3/5/8%.
