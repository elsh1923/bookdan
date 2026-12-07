# BookDan: Day 10 test report

**Date:** 7 December 2026
**Written for:** non-technical readers
**What was tested:** the hotel web portal (`/hotel`) — sign-in, home, bookings, availability, my hotel, rooms and prices, photos, team, booking alerts, earnings, statements, reviews, help from BookDan, and using it on a phone-sized screen.

## Update: all problems fixed and re-tested

The same day, the four problems in section 2 and most notes in section 3 were fixed and re-tested on the local test server. All server tests (with a new one for the change record and for questions about a chosen hotel) and the money and booking checks pass. All changes are in the server, so **they reach the live site when the code is pushed**; no app update is needed for Day 10.

| Problem | What changed | Re-test |
|---|---|---|
| 1. Picker shows one hotel, page shows another (Z41) | When no hotel was chosen yet, the first hotel in the picker is now really used. Home and Bookings say "All your hotels: QA Flexible Lodge, QA Pay Later Inn. Each booking names its hotel." | Pass (choice forgotten, then Statements, Availability and Earnings all showed QA Flexible Lodge, as the picker did) |
| 2. Statement does not add up (Y56) | The top of the statement is now a running sum: start, + your share of stays paid online, − BookDan fee and VAT for stays paid at the hotel, − paid to you, + you paid BookDan, = balance at end ("BookDan owes you" or "you owe BookDan"). The amount collected at the hotel is shown for the hotel's records | Pass (Pay Later Inn, December: 0 + 1,427.44 − 297.56 − 1,000.00 = 129.88) |
| 3. Raw status codes (Z48) | "Completed", "Checked in", "No-show"; the table also has a "Your share" column and the column is called "Stay ends" | Pass |
| 4. Tables on a phone (HW-M5) | On a phone each row becomes a small card with "label: value" lines; the menu wraps onto a few lines instead of running off the screen; the filter buttons wrap. The availability chart still scrolls sideways (it is a calendar) | Pass (every table 310 px wide on a 375 px screen, none wider than the page) |
| Waiting requests | Show "15 min left to answer", from the server's clock | Pass |
| Upcoming bookings | Sorted by arrival date | Pass |
| Block message | "The day the rooms are free again must be after the first night…" matches the form | Pass |
| Admin Hotel changes | Says what was changed, for example "changed: phone" | Pass |
| Booking alerts | Another owner's row is locked and says "Only this owner or BookDan can change this." | Pass |
| Earnings, coupon | The column is "Booking price"; a coupon booking adds "Guest paid ETB 2,070.00 + BookDan coupon ETB 230.00" | Pass |
| Help | The hotel's own messages say "You" (not "guest") and support's say "BookDan support"; "Close conversation" asks first; with two hotels the form says which hotel the question is about and files it under that hotel | Pass |
| Negative amounts | Use a real minus sign ("−ETB 297.56") | Pass |

Not changed: "Edit reply" in Reviews (delete and post again works), the booking code on reviews, and showing the guest phone number on the public hotel page (it is on the voucher on purpose).

**Result now: 58 passed, 0 failed, 0 skipped.** One check still needs the live site: the invitation email arriving in a real inbox (Y47).

*The sections below describe the first test run, before these fixes.*

## 1. Summary

| Page | Checks | Passed | Failed | Skipped |
|---|---|---|---|---|
| 10.1 Sign-in | 4 | 4 | 0 | 0 |
| 10.2 Home | 4 | 4 | 0 | 0 |
| 10.3 Bookings | 3 | 3 | 0 | 0 |
| 10.4 Availability and blocks | 4 | 3 | 1 | 0 |
| 10.5 My hotel | 3 | 3 | 0 | 0 |
| 10.6 Rooms and prices | 6 | 6 | 0 | 0 |
| 10.7 Photos | 5 | 5 | 0 | 0 |
| 10.8 Team | 5 | 5 | 0 | 0 |
| 10.9 Booking alerts | 5 | 5 | 0 | 0 |
| 10.10 Earnings | 5 | 5 | 0 | 0 |
| 10.11 Statements | 4 | 2 | 2 | 0 |
| 10.12 Reviews | 5 | 5 | 0 | 0 |
| 10.13 Help and phone view | 5 | 4 | 1 | 0 |
| **Total** | **58** | **54** | **4** | **0** |

Signing in and out, answering and managing bookings, blocking rooms, editing the hotel, rooms, prices and photos, the team, alert rules, earnings, review replies and support questions all work, and changes reach the guest app and the admin portal at once. Owners cannot change the hotel's status, business or payout details, cannot add or remove owners, and receptionists cannot open owner pages even by typing the address.

### Where this was tested
- The hotel web portal in a browser (desktop size and phone size 375 × 812), against the **local test server** with made-up hotels, guests and staff. **The live website was not signed in to or changed.**
- The guest side was checked through the same server data the guest app reads; the hotel app (partner) in a browser was used to compare Earnings.
- Checks marked * were simulated or only partly checked (section 5). Nothing on Day 10 needs a phone app; one email check needs a real inbox (see `BookDan-Phone-Checks-Left.md`).

## 2. Problems found

| # | Problem | How serious | Check |
|---|---|---|---|
| 1 | **The hotel picker can show one hotel while the page shows another.** For an owner with two hotels, the picker at the top shows "QA Flexible Lodge" when nothing was chosen yet, but Availability, Earnings and Statements were loaded for the other hotel (QA Pay Later Inn), because no choice was stored. After choosing a hotel in the picker it works. Home and Bookings always list both hotels whatever the picker says. | Medium | Z41 |
| 2 | **The monthly statement does not add up on screen for a hotel with pay-at-hotel stays.** QA Pay Later Inn, December: balance at start 0 + online share 1,427.44 − paid to you 1,000 = 427.44, but "Balance at end" says 129.88. The missing line is the BookDan fee for the stay paid at the hotel (297.56 ETB, which the hotel owes). The hotel app shows this line ("Fee for stays paid at the hotel"); the portal only has four boxes. | Medium | Y56 |
| 3 | **Statements show raw status codes.** The table's Status column reads "COMPLETED", "CHECKED_IN", "NO_SHOW" instead of "Completed", "Checked in", "Guest did not arrive". | Low | Z48 |
| 4 | **On a phone, every table must be scrolled sideways.** The page itself fits, but each table is 2 to 4 times wider than the screen and scrolls inside its box: Home 718 px, Bookings 581 px, Earnings 692 px, Team 593 px, Booking alerts 911 px and Rooms and prices 1,244 px on a 375 px screen. Dates wrap onto five lines and the Accept, Decline and Save buttons are off to the right. The menu is also one long sideways strip. | Medium | HW-M5 |

## 3. Other things noticed (not counted as failures)

| Where | What |
|---|---|
| Home | "Waiting for your reply" requests do not show how many minutes are left to answer (the hotel app does). |
| Bookings | "Upcoming" is not sorted by date (April stays come before December ones). An empty filter was not seen in this data, so "Nothing here" was not checked on screen. |
| Bookings | "Guest did not arrive" is offered on the arrival day before 14:00 (the same rule as the hotel app). |
| Availability | The out-of-service message says "first and last night" but the box is labelled "Rooms free again on". |
| My hotel | The phone number for guests is not on the public hotel page (only on the guest's voucher). This seems intended. |
| Admin, Hotel changes | The record says "edited the hotel details" but not which fields were changed. |
| Booking alerts | For another owner's row the tick box and times can be changed, but Save is greyed out and nothing says why (only that owner or BookDan may change them). |
| Help | In a conversation the hotel's own messages are labelled "guest". "Close conversation" does not ask first. An owner with two hotels cannot say which hotel a question is about (it is filed under the first one, as on Day 9). |
| Earnings | For a booking with a BookDan coupon (Sara Bekele, BD-4EK9DH) "Guest paid" says 2,300 ETB, but the guest paid 2,070 ETB and BookDan paid the 230 ETB coupon. The hotel app shows the coupon line; the portal does not. The hotel's share is right. |
| Reviews | There is no "Edit reply" (delete and post again works). The booking code is not shown (the hotel app shows it). |
| Team | The invitation email is written by the server; it could not be checked in a real inbox on the local server. |

## 4. Results, check by check

| ID | What was checked | Result |
|---|---|---|
| HW-S1 | Sign in as owner with the code: Home opens | Pass |
| HW-S5 | Email linked to no hotel: clear message | Pass |
| X32 | Wrong code refused; after Sign out, Back shows the sign-in page and no data | Pass |
| Z38 | General checks: sign-in | Pass |
| HW-S2 | Home tiles match the hotel app (waiting, arriving 2, staying 4, leaving 1, owes) | Pass |
| HW-S3 | "Answer these now" and "Next arrivals" list the right bookings | Pass |
| HW-S4 | Receptionist: only Home, Bookings, Availability and Help; owner pages open Home instead, even by address; no Cancel button | Pass |
| Z39 | General checks: Home | Pass |
| HW-B1 | Every filter lists the right bookings | Pass |
| HW-B2 | Accept, Decline with reason, Check in, No-show, Cancel (refund 2,300 ETB); each risky one asks first; guest and admin updated | Pass* |
| Z40 | General checks: Bookings | Pass |
| HW-B3 | Earlier, Today, Later; green, amber and red; details on hover | Pass |
| HW-B4 | Walk-in and out-of-service block added, counts change; Release asks first and counts return | Pass |
| HW-B5 | End date before start refused | Pass |
| Z41 | General checks: Availability | **Fail** (problem 1) |
| HW-H1 | Description, phone, rules and pin (pasted Google Maps link) saved; guest hotel page shows them at once; admin Hotel changes records it | Pass |
| HW-H6 | No business or payout details shown; Status read-only; forcing a status, TIN or payout change through the server is ignored | Pass |
| Z42 | General checks: My hotel | Pass |
| HW-H2 | Add, edit and remove a room; change a price; guests see it at once | Pass |
| Y40 | New room with breakfast 250 and 15 % non-refundable discount: four price options for guests | Pass |
| Y41 | "two thousand" as price, "x" as breakfast, 60 % and "abc" as discount: each refused with a clear message | Pass |
| Y42 | Three room photos uploaded, "Make first" (guest room card follows), one deleted after confirming | Pass |
| Y43 | Never-booked room removed; booked room refused ("has bookings or blocks") | Pass |
| Z43 | General checks: Rooms and prices | Pass |
| HW-H3 | Hotel photos uploaded, cover changed, one deleted; guests see them | Pass |
| Y44 | Three photos at once: "Uploading 1 of 3…" shown, all appear | Pass |
| Y45 | "Make cover": the guest search result and hotel page show the new cover | Pass |
| Y46 | Delete asks first; a PDF and a text file named .jpg are refused ("That file is not a photo") | Pass |
| Z44 | General checks: Photos | Pass |
| HW-H4 | Invite and remove a receptionist; an owner cannot add or remove an owner (refused by the server too) | Pass |
| Y47 | Listed as "Invited Dec 7, 2026"; invitation email written by the server | Pass* |
| Y48 | After the receptionist signs in, reload: "Joined Dec 7, 2026" | Pass |
| Y49 | Remove asks first, person removed; no Remove beside owners | Pass |
| Z45 | General checks: Team | Pass |
| HW-H5 | Alert rules and shifts saved | Pass |
| Y50 | "Receptionists first" with owners after 7 minutes: saved | Pass |
| Y51 | Shift 08:00–16:00 and alerts off for your own row: kept after reload | Pass |
| Y52 | Same settings in the admin portal | Pass |
| Z46 | General checks: Booking alerts | Pass |
| HW-M1 | Earnings tiles, lines and payments | Pass |
| Y53 | Owes you now 19,032.48, ready 19,032.48, to come 22,743.83, on hold 9,040.43, paid 0: match the hotel app and admin Payouts | Pass |
| Y54 | Each line: 15 % fee, 15 % VAT on the fee, "you receive" and Payable / Not yet / On hold add up | Pass |
| Y55 | Pay Later Inn: payment of 1,000 ETB (TEST-D9-001) listed; the pay-at-hotel stay shows "You owe ETB 297.56" | Pass |
| Z47 | General checks: Earnings | Pass |
| HW-M2 | Different months; empty month says "No stays ended in this month" | Pass |
| Y56 | Opening + online share − paid = closing | **Fail** (problem 2) |
| Y57 | Same figures as the hotel app | Pass |
| Z48 | General checks: Statements | **Fail** (problem 3) |
| HW-M3 | Reply posted, visible to guests; deleted, gone | Pass |
| Y58 | "No reviews yet" | Pass* |
| Y59 | Reply "Ok" refused: "The reply must be 3 to 1000 characters" | Pass |
| Y60 | Delete and post again: guests see the new reply | Pass |
| Z49 | General checks: Reviews | Pass |
| HW-M4 | New question sent, seen and answered in admin Support, answer shown in the portal | Pass |
| HW-M5 | Usable on a phone without sideways scrolling problems | **Fail** (problem 4) |
| Y61 | Empty or blank subject refused: "The subject must be 3 to 120 characters" | Pass |
| Y62 | Every menu page opens on a phone, nothing overflows the page | Pass |
| Z50 | General checks: Help | Pass |

## 5. What was simulated

| Check | How |
|---|---|
| HW-B2 | The "are you sure" boxes were captured and answered by the test. |
| Y47 | The local server does not send email; it recorded the invitation "You were added to QA Flexible Lodge on BookDan". |
| Y58 | The hotel has a review, so an empty review list was given to the page by the test to see the empty message. |
| Photos | Test pictures were made in the browser and given to the file box, instead of choosing files by hand. |

## 6. Recommended next steps

1. Fix the four problems in section 2 (and any notes you choose).
2. Check the invitation email arrives in a real inbox on the live site.
3. Day 11: guest app — my bookings, saved, cancelling and changing dates.

## 7. Test data left on the local server

QA Flexible Lodge now has the description "… Day 10 test.", phone +251 911 100 210, an extra house rule, a moved pin, three extra hotel photos (one deleted, one new cover), a reply to the review from "Day", alert rules "receptionists first, 7 minutes" with a shift for qa.new73941 and alerts off for day6-owner, and a "Day 10 room photo question" support conversation. The room "D10 Family" was added and removed; day10-desk@bookdan.test was added and removed. Day 10 bookings: BD-RQSN8P (cancelled, refunded), BD-TVGADW (declined), BD-A3UEKT (checked in), BD-TEPL6W (no-show).
