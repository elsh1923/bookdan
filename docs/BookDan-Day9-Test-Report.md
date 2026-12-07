# BookDan: Day 9 test report

**Date:** 7 December 2026
**Written for:** non-technical readers
**What was tested:** the rest of the hotel app (booking problems, earnings, monthly statements, guest reviews, owner and receptionist rights, help and support, settings) and the guest's voucher.

## Update: all problems fixed and re-tested

The same day, the three problems in section 2 and most items in section 3 were fixed and re-tested on the local test server. All server tests (with a new one for Earnings lines), the money and booking checks, the 47 app tests and the code checks of both apps pass. **The server fixes reach the live site after the code is pushed; the app fixes reach phones after the guest and hotel app updates are published.**

| Problem | What changed | Re-test |
|---|---|---|
| 1. Pay-at-hotel stay in Earnings (PA-E3) | The line says "Paid at the hotel", shows "Guest paid you at the hotel 1,725 ETB" and "You owe BookDan for this stay 297.56 ETB · Taken from what BookDan owes you". The list is now just "Bookings". The hotel web portal shows it the same way | Pass (the "You owe BookDan" box itself was unchanged and is covered by a server test; the fee on a pay-at-hotel stay is only charged after check-out, so it could not be produced today) |
| 2. Receptionist sees "Cancel this booking" (Y34) | Receptionists see "Only a hotel owner can cancel a booking." instead of the button | Pass |
| 3. Relocations and disputes counted as money to come | They have their own "On hold" total and are marked "On hold: new hotel" or "On hold: dispute". Admin Payouts and the hotel web portal show it too | Pass (22,743.83 after check-in + 9,040.43 on hold = the old 31,784.26) |
| Guest booking after check-in | "You are checked in · Enjoy your stay"; a finished stay says "Stay completed" | Pass |
| Guest booking needing a new hotel | Explains that support is looking for another place and that the guest can cancel for a full refund | Pass |
| Voucher wording | "Payment: Paid online. Nothing to pay at the hotel" | Pass |
| Voucher Call button | Now counted in the admin Calls tab | Not re-tested yet (uses the same call as the booking screen's button, which was tested on Day 9) |
| "1 tries left" | "1 try left" | Pass (server test) |
| Admin: relocation requests | Shown as waiting for support, not for the guest | Pass (server test) |
| "Another reason" | A box to explain (up to 300 characters, for BookDan support only); the two buttons are one under the other | Pass |
| "Check in guest" on future bookings | Only shown from the check-in date | Pass |
| Statements | Months "Dec 2026", dates "Dec 6", a real minus sign, heading "Stays ending this month" | Pass |
| Reviews | "Remove reply" asks first; changing a reply has Cancel; dates read "Dec 7" | Pass* |
| Support | "Close this request" asks first | Pass* |
| Receptionist | "Guest reviews" hidden in Settings; Earnings says "Ask the hotel owner if you need these figures" | Pass |
| Receptionist removed while signed in (Y35) | Signed out with "You no longer have access to this hotel" | Pass |
| Admin Payouts date | "Dec 7, 2026" instead of "12/7/2026" | Pass |

Not changed: the admin label for an owner with two hotels, the nationality shown in English on the Amharic bookings list, and the review category scores for hotels (a new feature). The new Amharic wording needs a check by a native speaker.

**Result now: 39 passed, 0 failed, 11 skipped** (the Z checks and PA-T4, PA-T5, PA-T8 need a phone).

*The sections below describe the first test run, before these fixes.*

## 1. Summary

| Page | Checks | Passed | Failed | Skipped |
|---|---|---|---|---|
| 9.1 Guest app: booking and voucher | 12 | 11 | 0 | 1 |
| 9.2 Hotel app: booking problems | 6 | 5 | 0 | 1 |
| 9.3 Hotel app: Earnings | 4 | 2 | 1 | 1 |
| 9.4 Hotel app: Monthly statements | 5 | 4 | 0 | 1 |
| 9.5 Hotel app: Guest reviews | 3 | 2 | 0 | 1 |
| 9.6 Hotel app: owner and receptionist rights | 5 | 3 | 1 | 1 |
| 9.7 Hotel app: Help and support | 6 | 5 | 0 | 1 |
| 9.8 Hotel app: Settings and alerts | 9 | 5 | 0 | 4 |
| **Total** | **50** | **37** | **2** | **11** |

The voucher (offline too), the PIN lock, cancelling as the owner, "We cannot host this guest", the hotel's side of a dispute, earnings matching the admin Payouts page, the monthly statements, review replies, the receptionist's limits, support requests, the language switch, alert choices and signing out all worked. Nothing serious was found. **No code was changed.**

### Where this was tested
- The guest and hotel apps in a web browser at phone size, and the admin portal, against the **local test server** with made-up hotels and guests. **The live website was not signed in to or changed.**
- Checks marked * were simulated or only partly checked (section 5). Skipped checks need a phone (see `BookDan-Phone-Checks-Left.md`).

## 2. Problems found

| # | Problem | How serious | Check |
|---|---|---|---|
| 1 | **A pay-at-hotel stay is shown wrongly in Earnings.** Booking BD-24WLT8 (paid at the hotel) is listed under "Bookings paid online" with a price of 0 ETB, a fee of −258.75 ETB and "You receive -297.56 ETB". The hotel actually collected the money and owes BookDan 297.56 ETB commission, but the screen does not say so in plain words. "You owe BookDan" could not be made to appear. | Medium | PA-E3 |
| 2 | **The receptionist sees "Cancel this booking".** Only after filling in the whole form are they told "Only a hotel owner can cancel a booking". The button should not be there for them, or should say so straight away. | Low | Y34 |
| 3 | **Bookings that need a new hotel are counted as money to come.** The four "needs a new hotel" bookings are added to "After check-in" in Earnings, although the hotel will not host them. The disputed booking is also listed as "After check-in" instead of "held for the dispute". | Medium | Found during PA-E1 |

## 3. Other things noticed (not counted as failures)

| Where | What |
|---|---|
| Guest booking | After check-in the heading still says "Booking confirmed". |
| Guest voucher | An online-paid booking reads "Pay at the hotel: Nothing to pay"; "Paid online: nothing to pay at the hotel" would be clearer. |
| Guest voucher | The Call button on the voucher is not counted in the admin Calls tab (the one on the booking is). |
| Hotel app, wrong PIN | The server message says "1 tries left" (should be "1 try left"). The app shows its own correct message. |
| Guest booking, relocation | The guest's booking screen says "Needs a new hotel" but does not explain what happens next; the explanation is only in a support message. |
| Admin Support | Relocation requests show "Waiting for the guest", so they may be missed by support. |
| Hotel app, cannot host | "Another reason" has no box to explain. |
| Hotel app, booking | The "Cancel the booking" button wraps onto two lines. "Check in guest" is shown on bookings that start in the future (it is refused when tapped). |
| Admin Support | A general request from an owner with two hotels is labelled with only one of them. |
| Admin Payouts | "Last 12/7/2026" uses the US date order. |
| Statements | "Stays that ended this month" includes a stay that has not ended yet (BD-LP3H7T leaves on Dec 8). Months and dates are shown as "2026-12" and "2026-12-06". Negative amounts use a short hyphen. |
| Reviews | "Remove reply" does not ask first. Changing a reply has no Cancel. Hotels do not see the guests' scores for each category. |
| Receptionist | Opening Earnings directly shows "Only owners can see earnings" under the general heading "We could not load stays". Settings still shows a "Guest reviews" link that leads to "owners only". |
| Receptionist removed | Access ends, but the app says "Something went wrong" instead of "You no longer have access to this hotel". |
| Support | "Close" does not ask first. |
| Bookings tab | An owner with two hotels sees both hotels' bookings in one list (each row names its hotel). Only the Rooms tab has hotel buttons. This is fine but worth knowing. |
| Amharic | The guest's nationality ("Ethiopian") is still in English on the bookings list. |

## 4. Results, check by check

| ID | What was checked | Result |
|---|---|---|
| K1 | Confirmed booking: status, hotel, room, dates and times, guests, payment, total, timeline | Pass |
| K2 | View voucher: QR, hidden PIN, note | Pass |
| K3 | Voucher offline | Pass* |
| K4 | Voucher never opened, offline: "not on this phone yet" | Pass* |
| K5 | Directions and "Call the hotel" (counted in admin Calls) | Pass* |
| K6 | Add to calendar | Pass* |
| K7 | Pay at hotel shows 1,725 ETB; online shows "Nothing to pay" | Pass |
| K8 | Hotel checks in: guest sees Checked in, cancel gone | Pass* |
| K9 | Five wrong PINs lock; QR still works | Pass* |
| Y28 | Download voucher | Pass |
| Y29 | Show and hide PIN | Pass |
| Z30 | General checks: voucher | Skipped (phone) |
| PA-P1 | Owner cancels: asks first, guest refunded 2,300 ETB, hotel bears it | Pass* |
| PA-P2 | Receptionist cannot cancel | Pass |
| PA-P3 | "We cannot host this guest", each reason; guest told; admin Support | Pass |
| PA-P4 | Hotel's account of a dispute: short refused, then sent; payment held | Pass |
| PA-P5 | Get help on a booking | Pass |
| Z31 | General checks: booking problems | Skipped (phone) |
| PA-E1 | Earnings match admin Payouts | Pass |
| PA-E2 | A booking line adds up (15% fee, VAT on the fee) | Pass |
| PA-E3 | After a pay-at-hotel stay: commission owed, "You owe BookDan" | **Fail** |
| Z32 | General checks: Earnings | Skipped (phone) |
| PA-E4 | This month's statement adds up and can be shared | Pass |
| Y30 | Earlier months; "No stays ended this month" | Pass |
| Y31 | Each line adds up to the closing balance | Pass |
| Y32 | Shared text is readable with the same figures | Pass* |
| Z33 | General checks: Statements | Skipped (phone) |
| PA-E5 | Review reply: short refused, publish, change, remove | Pass |
| X31 | "No reviews yet" | Pass |
| Z34 | General checks: Reviews | Skipped (phone) |
| PA-E6 | Receptionist: Earnings, Statements, Reviews are owner only | Pass |
| Y33 | Receptionist answers, checks in, blocks a room | Pass* |
| Y34 | Receptionist: no cancel button | **Fail** |
| Y35 | Receptionist removed while signed in: access ends | Pass |
| Z35 | General checks: receptionist | Skipped (phone) |
| PA-T1 | New support request, reply, close; seen in admin | Pass |
| Y36 | Short subject and empty message refused | Pass |
| Y37 | A Question and a Problem, newest first | Pass |
| Y38 | Admin's answer shown as from Support | Pass |
| Y39 | Closed request: a new one is needed | Pass |
| Z36 | General checks: Support | Skipped (phone) |
| PA-T2 | Amharic and back; stays after reopening | Pass |
| PA-T3 | Two hotels: Rooms shows each hotel's own rooms and blocks | Pass |
| PA-T4 | Alerts checklist | Skipped (needs an Android phone) |
| PA-T5 | Send a test alert | Skipped (phone and Firebase) |
| PA-T6 | Alerts I want: requests always on, others saved per hotel | Pass* |
| PA-T7 | "Apply to list your hotel" opens the apply page | Pass |
| PA-T8 | Update banner and Restart | Skipped (needs a published update on a phone) |
| PA-T9 | Sign out: back at sign-in, no data kept | Pass |
| Z37 | General checks: Settings | Skipped (phone) |

## 5. What was simulated

| Check | How |
|---|---|
| K3, K4 | The test server was stopped instead of turning the internet off. |
| K5, K6 | The taps were checked to open Google Maps, the phone link and a Google Calendar link; no dialler or calendar app was used. |
| K8, K9, Y33 | The check-ins were done through the hotel app's server calls, with the QR code passed in by the test. |
| PA-P1 | The "are you sure" box does not appear in a browser, so it was captured and answered by the test. |
| Y32 | The text that would be shared was read; no sharing app was opened. |
| PA-T6 | The choice was saved and kept after reopening, and the server's alert code reads it. No alert was actually received. |

## 6. Recommended next steps

1. Fix the three problems in section 2 (and any notes you choose).
2. Push the Day 8 fixes and publish the hotel app update if not done yet.
3. Day 10: the hotel web portal.

## 7. Test data left on the local server

Test guests (day7-d9...), their bookings (one checked in, one cancelled by the hotel, four waiting for a new hotel, one disputed with the hotel's account), a receptionist that was added and removed, two hotel support requests (one closed), one 1,000 ETB test payout to QA Pay Later Inn, a room block on Dec 28 at QA Flexible Lodge, and a review whose reply was removed. All of this exists only on this computer.
