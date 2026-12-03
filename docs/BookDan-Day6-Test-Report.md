# BookDan: Day 6 test report

**Date:** 3 December 2026
**Written for:** non-technical readers
**What was tested:** the guest app: checkout, your details and ID, coupons (created in the admin portal) and paying.

## Update: all problems fixed and re-tested

The same day, the six problems in section 2 and most items in section 3 were fixed and re-tested on the local test server. All server tests, the money and booking checks, the 46 app tests and the code checks of both apps pass. **The server fixes reach the live site after the code is pushed; the app fixes reach phones after an app update is published.**

| Problem | What changed | Re-test |
|---|---|---|
| 1. Non-stop syncing | The saved-hotels list is sent only when something changes | Pass: one call at sign-in, none while idle, one after saving a hotel; phone and server match after quick changes |
| 2. Coupon form keeps values (CP1) | The form empties after each coupon and says "Coupon created". The hotel is chosen by name. "1 use in all" is corrected | Pass |
| 3. Late payment "not charged" | The booking says the payment arrived too late and is refunded in full, and an email is sent | Pass (stand-in payment page) |
| 4. Phone error under the name (Y22) | It shows under the phone box | Pass |
| 5. Coupon messages in English (Z21) | Shown in the app's language | Fault fixed; the phone parts of Z21 are still to do |
| 6. Status dates in English (Z23) | The month follows the app's language | Fault fixed; the phone parts of Z23 are still to do |
| Booking page, signed out | Opens sign-in, then returns to the booking | Pass |
| Requests | A second tap unticks a request | Pass |
| Booking for someone else | The ID is labelled "Your ID" | Pass |

**Not changed:** an option removed by the admin is still honoured within the 10-minute price time (your decision), and the one unexplained sign-out, which could not be repeated. The new Amharic wording needs a check by a native speaker.

**Result now: 40 passed, 0 failed, 5 skipped.**

*The sections below describe the first test run, before these fixes.*

## 1. Summary

| Page | Checks | Passed | Failed | Skipped |
|---|---|---|---|---|
| 6.1 Checkout | 20 | 17 | 2 | 1 |
| 6.2 My details and ID | 6 | 5 | 0 | 1 |
| 6.3 Coupons | 6 | 5 | 1 | 0 |
| 6.4 Payment | 13 | 11 | 1 | 1 |
| **Total** | **45** | **38** | **4** | **3** |

Money was right in every case tried: prices, VAT, all coupon types and limits, the refund after a late payment, and the hotel's share on a coupon booking. **One serious fault was found outside the checklist** (problem 1).

### Where this was tested
- In a web browser at phone size, against the **local test server**. **The live website was not signed in to or changed.**
- Payments used the test server's **stand-in payment page**, not Chapa.
- This is **not a test on a real phone.** Checks marked * were simulated or only partly checked (section 5).

## 2. Problems found

| # | Problem | How serious | Check |
|---|---|---|---|
| 1 | **A signed-in guest app contacts the server about once a second, without stopping**, to sync saved hotels. 25 calls were counted in 20 seconds while the app sat still, and about 2,000 during this test session. It uses the guest's data and battery and loads the server. The code has been like this since 29 October. | **High** | Found while testing |
| 2 | **The admin's coupon form keeps the last coupon's values after saving.** A new coupon silently took the "at most 300 birr" limit of the one before. "First booking only" stays ticked the same way. | Medium | CP1 |
| 3 | **A guest whose late payment was refunded is told "You have not been charged".** They were charged and then refunded, and no email says so. The refund itself worked. | Medium | Found under I10 |
| 4 | A wrong phone number for "someone else" shows its message **under the name box**, not under the phone box. | Low | Y22 |
| 5 | In the Amharic app, **coupon refusal messages are in English**. | Low | Z21 |
| 6 | In the Amharic app, the **dates in the booking's status list are in English** ("Dec 3, 09:01 AM"). They follow the phone's language, not the app's. | Low | Z23 |

## 3. Other things noticed (not counted as failures)

| Where | What |
|---|---|
| Booking page, signed out | It says "Something went wrong" with "Try again", which cannot work. It should offer sign-in. |
| Sign-in | Once, the test guest was signed out right after the sign-in renewed itself. Trying the same thing deliberately worked correctly, so the cause is not known. Watch for it on the phone (check B9). |
| Admin, coupons | "One hotel only" asks for the hotel's ID code instead of letting you pick the hotel. The list says "1 uses in all". |
| Checkout, requests | A ticked request (for example "Late arrival") cannot be unticked; the guest must edit the text. |
| Checkout, someone else | Under the other person's name, the ID shown is the booker's own. |
| Checkout | If the admin removes an option such as breakfast, a guest who taps Hold within the 10-minute price time still gets it. The "no longer available" message appears when the price is worked out again. Decide whether that is wanted. |

## 4. Results, check by check

\* means simulated or partly checked: see section 5.

| ID | What was checked | Result |
|---|---|---|
| G1 | Review step: stay, price, VAT, policy | Pass |
| G2 | Non-refundable option | Pass |
| G3 | Apply a coupon | Pass |
| G4 | Wrong and expired coupons | Pass |
| G5 | First-booking coupon on a guest with a booking | Pass* |
| G6 | Remove a coupon | Pass |
| G7 | ID required before holding | Pass |
| G8 | Special requests | Pass* |
| G9 | Booking for someone else | Pass* |
| G10 | 2 rooms for 3 adults | Pass |
| G11 | Hold this room | Pass |
| G12 | Two guests, last room | Pass* |
| G13 | Price older than 10 minutes | Pass |
| G14 | Hold runs out after 15 minutes | Pass |
| X27 | Moving between steps keeps entries | Pass |
| Y22 | Letters in the other guest's phone | **Fail** |
| Y23 | Option removed by the admin | Pass* |
| Y24 | Stay summary | Pass |
| Y25 | Member saving line | Skipped (needs a completed stay) |
| Z21 | General checks: checkout | **Fail** |
| H1 | Save name and ID; only last four shown | Pass |
| H2 | Wrong entries refused | Pass |
| H3 | Changing details asks for the ID again | Pass |
| H4 | Remove ID details | Pass |
| H5 | What the hotel sees, and "Show ID number" | Pass* |
| Z22 | General checks: details | Skipped (phone) |
| CP1 | Create four coupons | **Fail** |
| CP2 | Same code again refused | Pass |
| CP3 | Each coupon's saving | Pass |
| CP4 | Past, future, minimum, one use, one hotel | Pass |
| CP5 | Switch off and on | Pass |
| CP6 | After a paid coupon booking | Pass* |
| I1 | Chapa page opens | Skipped (needs Chapa) |
| I2 | Pay and return | Pass* |
| I3 | Open the payment page again | Pass* |
| I4 | Reopen the app during payment | Pass* |
| I5 | Failed payment | Pass* |
| I6 | Tap Pay twice | Pass* |
| I7 | Pay at the hotel | Pass |
| I8 | Coupon means online payment | Pass |
| I9 | Hotel without pay at hotel | Pass |
| I10 | Pay after the hold ran out: refunded | Pass* |
| I11 | Booking email | Pass* |
| X28 | Screen after returning from payment | Pass* |
| Z23 | General checks: payment | **Fail** |

## 5. What was simulated

| Check | How |
|---|---|
| G5, G12 | Sent as requests to the server, not tapped in the app. |
| G8, G9, H5, CP6 | The hotel's side was read from what the server gives the hotel, not seen in the hotel app. |
| Y23 | Message seen when opening checkout after the option was removed. |
| I2, I3, I5, I6, I10 | The stand-in payment page was answered by the test. Two quick taps sent two requests and opened one page. |
| I4, X28 | The page was reloaded instead of closing the app. |
| I11 | The email was prepared but not sent by the test server. |

## 6. Recommended next steps

1. **Fix problem 1 first**, then publish the app update.
2. Fix problems 2 to 6 and the signed-out booking page.
3. Continue with Day 7: the hotel app answers requests.

## 7. Test data left on the local server

Test guests (day6-...), a test hotel owner (day6-owner@bookdan.test) on two QA hotels, coupons TEST10, FLAT200, BIG50, FIRSTONLY, PAST10, FUTURE10, MIN5000, ONCE10 and BOLEONLY, and several test bookings. All of this exists only on this computer.
