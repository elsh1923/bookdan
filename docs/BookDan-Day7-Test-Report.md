# BookDan: Day 7 test report

**Date:** 3 December 2026
**Written for:** non-technical readers
**What was tested:** the hotel app answering booking requests (sign-in, the bookings list, one request) and what the guest sees while waiting.

## Update: all problems fixed and re-tested

The same day, the four problems in section 2 and the items in section 3 were fixed and re-tested on the local test server. All server tests, the money and booking checks, the 46 app tests and the code checks of both apps pass. **The server fixes reach the live site after the code is pushed; the app fixes reach phones after both app updates are published.**

| Problem | What changed | Re-test |
|---|---|---|
| 1. Pay at hotel shown as "Paid" (PA-B5) | The request and the confirmed booking say "Pay at hotel: collect ... ETB". The decline window says nothing was paid. A declined one reads "Declined", not "refunded", in both apps, and the guest's screen and emails no longer promise a refund | Pass (emails and alerts checked by an automatic test and in the code) |
| 2. List disappears offline (PA-B11) | The bookings stay on screen under a "No internet connection" notice, and the request says answering needs internet | Pass* (server stopped) |
| 3. "Search again" (Y27) | Shown on declined bookings too, and it opens Search | Pass |
| 4. "2 HOTELS" in Amharic (Z25) | Shown in Amharic | Fault fixed; the phone parts of Z25 are still to do |
| "1 children" | Reads "1 child" | Pass (hotel app); guest app fixed in the code |
| "Already answered" vanishing | The message stays on the booking after the list refreshes | Fixed in the code |
| No answer from the hotel | The guest's booking says "The hotel did not answer in time" | Pass |
| Hotel sign-in | "Send a new code" added | Pass |
| Decline window | The two buttons are stacked, so the words no longer wrap | Pass |

The new Amharic wording needs a check by a native speaker.

**Result now: 17 passed, 0 failed, 8 skipped.**

*The sections below describe the first test run, before these fixes.*

## 1. Summary

| Page | Checks | Passed | Failed | Skipped |
|---|---|---|---|---|
| 7.1 Hotel app: sign in | 3 | 2 | 0 | 1 |
| 7.2 Hotel app: bookings list | 4 | 2 | 1 | 1 |
| 7.3 Hotel app: booking request | 8 | 5 | 2 | 1 |
| 7.4 Guest app: waiting for the hotel | 10 | 5 | 1 | 4 |
| **Total** | **25** | **14** | **4** | **7** |

Accepting, declining for every reason, the 15-minute time-out, the guest's own cancellation and the refunds all worked. **One serious fault: the hotel app says "Paid" for a pay-at-hotel booking.**

### Where this was tested
- Both apps in a web browser at phone size, against the **local test server** with made-up hotels and guests. **The live website was not signed in to or changed.**
- Payments used the test server's stand-in payment page. Emails and phone alerts were prepared but not sent.
- This is **not a test on real phones.** Checks marked * were simulated or only partly checked (section 5).

## 2. Problems found

| # | Problem | How serious | Check |
|---|---|---|---|
| 1 | **The hotel app shows "Paid · 1,725 ETB" on a request the guest will pay at the hotel.** Nothing has been paid, so a hotel could let the guest leave without paying. The decline window also says "The guest is refunded in full". The hotel web portal shows "collect ... at the hotel" correctly (from the code). | **High** | PA-B5 |
| 2 | **When the connection drops, the whole bookings list disappears** behind "No internet connection". The waiting requests and their countdowns are hidden, and the message that answering needs internet is never seen, even though the app already had the list. | Medium | PA-B11 |
| 3 | **A declined booking has no "Search again" button** for the guest. On an expired booking the button opens Home, not Search. | Low | Y27 |
| 4 | In the Amharic hotel app, the heading **"2 HOTELS" stays in English** for staff of more than one hotel. | Low | Z25 |

## 3. Other things noticed (not counted as failures)

| Where | What |
|---|---|
| Both apps | **"1 children"** should read "1 child". |
| Hotel app, already answered | "This booking was already answered." shows for only about two seconds, then the list refreshes. |
| Guest app, no answer | The booking says "The hotel could not confirm", not that the hotel did not answer in time. The email does say it. |
| Hotel app, sign in | There is no "Send a new code" button (the guest app now has one). |
| Hotel app, decline window | "Decline booking" wraps onto two lines on a narrow screen. |

## 4. Results, check by check

| ID | What was checked | Result |
|---|---|---|
| PA-B1 | An email that is not hotel staff | Pass |
| PA-B2 | Owner sign-in, wrong code first | Pass |
| Z24 | General checks: sign in | Skipped (phone) |
| PA-B3 | The three counters | Pass |
| PA-B4 | A new request appears with a countdown | Pass* |
| X29 | Pull down to refresh | Skipped (phone) |
| Z25 | General checks: bookings list | **Fail** |
| PA-B5 | Everything on the request | **Fail** |
| PA-B6 | Show and hide the ID number | Pass* |
| PA-B7 | Accept | Pass |
| PA-B8 | Decline for each of the four reasons | Pass |
| PA-B9 | Let one time out | Pass |
| PA-B10 | Already answered somewhere else | Pass* |
| PA-B11 | Accept with no internet | **Fail*** |
| Z26 | General checks: request | Skipped (phone) |
| J1 | Guest sees "Booking confirmed" | Pass* |
| J2 | Guest sees the decline and refund | Pass* |
| J3 | No answer for 15 minutes | Pass |
| J4 | Guest cancels before the hotel answers | Pass |
| J5 | Alert with the guest app closed | Skipped (phone) |
| J6 | "Notify me" and phone permissions | Skipped (phone) |
| X30 | "Notify me" message arrives | Skipped (phone alerts not set up here) |
| Y26 | Booking details match | Pass |
| Y27 | "Search again" on expired or declined | **Fail** |
| Z27 | General checks: waiting screen | Skipped (phone) |

## 5. What was simulated

| Check | How |
|---|---|
| PA-B4 | The list refreshed by itself; no phone alert. |
| PA-B6 | The number showed, hid and was cleared on leaving. The record of the view was not looked up. |
| PA-B10 | The "other place" was a second request to the server, standing in for the web portal. |
| PA-B11 | The test server was stopped instead of turning the internet off. |
| J1, J2 | The email was prepared, not delivered. |

## 6. Recommended next steps

1. **Fix problem 1 before any hotel allows pay at hotel.**
2. Fix problems 2 to 4 and "1 children".
3. Day 8: hotel app check-in and rooms. The dated bookings it needs are created on the day it is tested.

## 7. Test data left on the local server

Test guests (day7-...), their bookings on the two QA hotels, and the test hotel owner. All of this exists only on this computer.
