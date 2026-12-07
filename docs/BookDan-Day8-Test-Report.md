# BookDan: Day 8 test report

**Date:** 5 December 2026
**Written for:** non-technical readers
**What was tested:** the front desk in the hotel app: checking guests in (Check-in tab) and the rooms chart (Rooms tab).

## Update: all problems fixed and re-tested

The same day, the three problems in section 2 and most items in section 3 were fixed and re-tested on the local test server. All server tests, the money and booking checks, the 47 app tests and the code checks of both apps pass. **The server fix (tries left) reaches the live site after the code is pushed; the app fixes reach phones after the hotel app update is published.**

| Problem | What changed | Re-test |
|---|---|---|
| 1. Camera refused shows nothing (PA-C1) | "Camera not allowed" shows after any refusal, with "Allow camera". When the phone will not ask again, the button is "Open phone settings" | Pass* (message and "Allow camera" in the browser; the settings button needs a phone) |
| 2. Rooms chart disappears offline (Z29) | The chart stays under a "No internet connection" notice. Giving rooms back or adding a walk-in offline says it needs internet. The hotel buttons stay | Pass* (server stopped) |
| 3. Disputed booking at the desk | The desk is told the guest opened a dispute and not to check them in | Pass* |
| Offline dates | Shown as "Dec 5 – Dec 6" | Pass* |
| Offline, scanned twice | Says the check-in is already saved | Pass* |
| Wrong PIN | Says how many tries are left | Pass |
| Amharic tab name and room buttons | Shorter tab name; the two room buttons are one under the other | Pass |

Not changed: the admin portal still has no list of bookings (that would be a new feature). The new Amharic wording needs a check by a native speaker.

**Result now: 15 passed, 0 failed, 2 skipped** (Z28 and Z29 need a phone).

*The sections below describe the first test run, before these fixes.*

## 1. Summary

| Page | Checks | Passed | Failed | Skipped |
|---|---|---|---|---|
| 8.1 Hotel app: Check-in tab | 11 | 9 | 1 | 1 |
| 8.2 Hotel app: Rooms tab | 6 | 5 | 1 | 0 |
| **Total** | **17** | **14** | **2** | **1** |

Checking in by QR code and by PIN, the five-wrong-PINs lock, pay at hotel, offline check-in, "Guest did not arrive", walk-ins, blocking rooms and giving them back all worked. Nothing serious was found. **No code was changed.**

### Where this was tested
- The hotel app in a web browser at phone size, against the **local test server** with made-up hotels and guests. **The live website was not signed in to or changed.**
- The camera was imitated: the voucher code was handed to the scanner. This is **not a test on real phones.** Checks marked * were simulated or only partly checked (section 5).

## 2. Problems found

| # | Problem | How serious | Check |
|---|---|---|---|
| 1 | **Refusing the camera shows nothing.** The staff member taps "Scan QR code", refuses, and the screen does not change. From the code, an Android phone shows the "Camera not allowed" message only after a second refusal, and even then there is no button to open the phone settings. | Medium | PA-C1 |
| 2 | **When the connection drops, the whole rooms chart disappears** behind "No internet connection", although it was already loaded. "Give the rooms back" tapped offline fails without saying so. | Medium | Z29 |
| 3 | **A voucher for a booking under dispute gives only "Could not check this booking. Please try again."** The server answers correctly that the booking is disputed, but the app does not understand that answer, so the desk is not told why. The guest cannot be checked in either way. | Medium | Found during PA-C5 |

## 3. Other things noticed (not counted as failures)

| Where | What |
|---|---|
| Offline check-in | The dates read "2026-12-05 – 2026-12-06" instead of "Dec 5 – Dec 6". |
| Offline check-in | Scanning a voucher that is already saved offers to save it again. It is not saved twice. |
| Wrong PIN | The message does not say how many tries are left. |
| Amharic | The name of the Check-in tab is cut off on a narrow screen, and the "Walk-in guest" button wraps onto three lines. |
| Admin portal | There is no list of bookings: the admin sees a booking's check-in only through a support request about it. |

## 4. Results, check by check

| ID | What was checked | Result |
|---|---|---|
| PA-C1 | Camera refused | **Fail*** |
| PA-C2 | Scan today's voucher and check in | Pass* |
| PA-C3 | Check in by reference and PIN | Pass |
| PA-C4 | Scan the same voucher again | Pass* |
| PA-C5 | Future date, cancelled, other hotel, random code, altered voucher | Pass* |
| PA-C6 | Wrong PIN five times; the QR still works | Pass* |
| PA-C7 | Pay at hotel shows the amount (1,725 ETB) | Pass |
| PA-C8 | Offline scan is saved, with a waiting counter | Pass* |
| PA-C9 | Back online: sent; admin and guest record show it | Pass* |
| PA-C10 | "Guest did not arrive": asks first, no-show, later nights back on sale | Pass* |
| Z28 | General checks: Check-in | Skipped (phone) |
| PA-R1 | Free, booked and being paid match the real bookings | Pass |
| PA-R2 | Walk-in needs a name; the free count drops | Pass |
| PA-R3 | Blocked rooms cannot be booked by a guest | Pass* |
| PA-R4 | Blocking more than is free is refused | Pass |
| PA-R5 | "Give the rooms back" asks first; rooms on sale again | Pass* |
| Z29 | General checks: Rooms | **Fail*** |

## 5. What was simulated

| Check | How |
|---|---|
| PA-C1 | The browser was told to refuse the camera. The phone behaviour is read from the code. |
| PA-C2, C4, C5 | The voucher codes were passed to the scanner; no camera read a picture. |
| PA-C6 | The QR code was imitated in the same way. The 30 minutes were not waited out. |
| PA-C8, Z29 | The test server was stopped instead of turning the internet off. |
| PA-C9 | The admin view was checked through a support request; the guest's side through the server, not the guest app screen. |
| PA-C10, PA-R5 | The "are you sure" box does not appear in a browser, so it was captured and answered by the test. |
| PA-R3 | The guest's booking attempt went to the server directly. |

## 6. Recommended next steps

1. Push the code and publish the hotel app update.
2. Day 9: hotel app money, reviews, support and settings, and the guest voucher.

## 7. Test data left on the local server

Test guests (day7-d8...), their bookings (checked in, one no-show, one disputed, one cancelled, future and held ones), one support request, one walk-in at QA Flexible Lodge. All of this exists only on this computer.
