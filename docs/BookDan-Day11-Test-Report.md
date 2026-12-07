# BookDan: Day 11 test report

**Date:** 7 December 2026
**Written for:** non-technical readers
**What was tested:** the guest app after booking: My bookings, Saved, cancelling a booking, and changing dates.

## Update: all problems fixed and re-tested

The same day, the four failed checks in section 2, the two extra problems found while testing, and most notes in section 3 were fixed and re-tested on the local test server. The app type check, the app tests (47), all server tests (with new checks for a hotel cancelling a booking and for a date change that ran out) and the money and booking checks pass.

**Most fixes are in the guest app, so the app must be published (EAS update) before they reach phones.** The server changes (support request when a hotel cancels, "cancelled by the hotel", "the time to pay has ended", the hotel alert's dates) reach the live site when the code is pushed.

| Problem | What changed | Re-test |
|---|---|---|
| 1. Non-refundable booking says "the free cancellation period has ended" (L5) | The cancel card now says "This booking is non-refundable, so you will not get anything back if you cancel." without the confusing lines about the free period and the stay being close. After cancelling: "Your booking was cancelled. It was non-refundable, so nothing was paid back." | Pass (BD-2ZAYDZ card; BD-JF3E3V cancelled screen) |
| 2. Checked-in stay: no "contact the hotel" message (L8) | A checked-in or finished stay says "This stay can no longer be cancelled in the app. To change or cancel it, please contact the hotel." | Pass (BD-NQ8BTE) |
| 3. Hotel cancels: no support request (L9) | When a hotel cancels a confirmed booking, the guest also gets a support request "The hotel cancelled your booking (BD-…)" with a message from BookDan: the reason, that anything paid online is refunded in full, and an offer to help find another place. (If a "needs a new hotel" request was already open, that one is closed with a message instead, as before.) The guest's booking now says **"Cancelled by the hotel"** and points to Help. | Pass (BD-9JDS6S: refund 2,300 ETB, request in Help, "Cancelled by the hotel") |
| 4. Date change not paid in time: no message (M7) | The booking now says "The time to pay has ended. Your booking stays on the old dates." (for 3 days after, or until the next change). Not shown when the guest chose "Keep my old dates" themselves. | Pass (BD-V5BEYF; new server check) |
| 5. Help list empty for a guest whose hotel could not host them (found during L9) | The app did not know the "needs a new hotel" kind of request, so the whole Help list failed and showed "No requests yet". It now lists it. If the list really cannot load, it now says "We could not load your requests…" with Try again, instead of "No requests yet". | Pass (both requests listed) |
| 6. Hotel page blank when opened from a link without dates (found during O5) | The hotel page now shows tonight's dates when the link has no dates (or dates in the past) instead of a blank screen. | Pass |
| Hotel alert for changed dates | Reads "… now Jan 8 to Jan 10, 2027" instead of "2027-01-08 to 2027-01-10" | Pass (server test; phone check M2) |
| Waiting date change | If the last payment for the new dates failed, the card says "The payment did not go through. You have not been charged. Try again." | Pass (type check; shown from the payment's status) |
| After a date change | Opened from a link, the app goes back to the booking, not the list of bookings | Pass |
| Saved tab | Its page title is now "Saved" (it said "Wishlists"), the heart's label "Save this stay"; "(1 rating)" instead of "(1 ratings)" | Pass |

**Result now: 26 passed, 0 failed, 6 skipped.** The skipped checks need a phone (pull to refresh, Back button, largest text, airplane mode) or a second phone (O6, O7); they are in `BookDan-Phone-Checks-Left.md`.

*The sections below describe the first test run, before these fixes.*

## 1. Summary

| Page | Checks | Passed | Failed | Skipped |
|---|---|---|---|---|
| 11.1 My bookings (O1–O4, Z51) | 5 | 4 | 0 | 1 |
| 11.2 Saved (O5–O7, Z52) | 4 | 1 | 0 | 3 |
| 11.3 Cancelling (L1–L9, Z53) | 10 | 6 | 3 | 1 |
| 11.4 Change dates (M1–M12, Z54) | 13 | 11 | 1 | 1 |
| **Total** | **32** | **22** | **4** | **6** |

Cancelling and changing dates work well: refunds are right in every case (full, none, partial, and both payments after a dearer change), rooms are freed and held correctly, and the hotel and guest are told. The problems were in what the guest reads: a non-refundable booking was explained wrongly, a checked-in stay did not say to contact the hotel, a hotel cancelling did not open a support request, and an unpaid date change ended without telling the guest.

### Where this was tested
- The guest app in a browser (Expo web, phone size), signed in as made-up guests, against the **local test server**. **The live website was not signed in to or changed.**
- The hotel side (accepting, cancelling, "cannot host", blocking rooms) was done through the hotel app's server calls as a made-up owner; emails and alerts were read from the local server's log.
- Payments used the local test gateway (no money moves). Checks marked * were simulated or partly checked (section 5).

## 2. Problems found

| # | Problem | How serious | Check |
|---|---|---|---|
| 1 | A **non-refundable** booking 15 days away says "The free cancellation period has ended, so you will not get a refund" and "The hotel keeps the payment because the stay is close", next to "This booking is non-refundable". After cancelling: "It was too late for a refund." Both are wrong reasons and confusing. | Medium | L5 |
| 2 | A checked-in stay has no cancel button (right) but **no message saying to contact the hotel**; only "Report a problem with this stay". | Low | L8 |
| 3 | When the **hotel cancels** a confirmed booking, the guest is refunded in full and emailed, and BookDan support is emailed, but **no support request is opened** for the guest. The guest's booking also just says "Booking cancelled", as if the guest had cancelled. | Medium | L9 |
| 4 | When a date change is **not paid in time**, the held nights are released and the booking keeps its dates (right), but the waiting card simply disappears. The guest is never told "The time to pay has ended. Your booking stays on the old dates." | Low | M7 |

Found while testing (not one of the 32 checks):

| # | Problem | How serious |
|---|---|---|
| 5 | **Help shows "No requests yet"** for a guest who has a "Your stay needs a new hotel" request (after a hotel says it cannot host them). The app did not recognise that kind of request, so the whole list failed to load and showed the empty message. | High (the guest cannot see BookDan's messages about their stay) |
| 6 | Opening a hotel page from a link **without dates** shows a **blank page** (the app crashes on that screen). Inside the app dates are always passed, so this needs a shared or typed link. | Low |

## 3. Notes (worth improving, not failures)

- The hotel's "Booking dates changed" alert shows dates as "2027-01-08 to 2027-01-10".
- The "new dates waiting for payment" card does not say when the last payment failed (Pay simply opens a new page).
- After "Move and get X back", the app went to the list of bookings instead of the booking (only when the screen was opened directly from a link).
- The Saved tab's page title said "Wishlists" while the tab says "Saved"; "(1 ratings)".
- A booking whose payment was declined stays "Held" in Upcoming until the hold ends, so the guest can try to pay again; then it moves to Failed.
- The local test gateway's "Return to the app" link does not work (test gateway only; the real Chapa page returns normally).

## 4. Results by check

### 11.1 My bookings

| ID | Result | What happened |
|---|---|---|
| O1 | Pass | Signed out: "Sign in to see your bookings" with a Sign in button. |
| O2 | Pass | New guest with no bookings: "No bookings yet" and Find a stay. |
| O3 | Pass | Tabs with counts (Upcoming 9, Completed, Cancelled 7, Failed); each row shows hotel, room, dates, nights, reference, total and status. Completed shown with a guest who has a finished stay (BD-V973WW, "✓ Completed"). A declined payment (BD-WWF6F5) stays "⏱ Held" in Upcoming until the hold ends, then moved to Failed as "✕ Expired". |
| O4 | Pass* | Tapping a booking opens it. Pull to refresh is in the app but needs a phone to try. |
| Z51 | Skipped | Needs a phone (Back button, largest text, airplane mode). Amharic: every English text has an Amharic version (the app's type check enforces it). |

### 11.2 Saved

| ID | Result | What happened |
|---|---|---|
| O5 | Pass | Empty: "No saved stays yet". Heart on QA Flexible Lodge: it appears on Saved (name, area, price, rating) and is saved on the server; un-saving removes it there and on the server. |
| O6 | Skipped* | Needs a 2nd phone. The server already returns the saved hotel to another device of the same guest. |
| O7 | Skipped | Needs two phones and airplane mode. |
| Z52 | Skipped | Needs a phone. |

### 11.3 Cancelling

| ID | Result | What happened |
|---|---|---|
| L1 | Pass | BD-6UHFYW (Dec 21): "You will get 2,300 ETB back." and "Free cancellation until Dec 19, 12:00." |
| L2 | Pass | Keep booking: nothing changed. |
| L3 | Pass | "Your booking was cancelled and 2,300 ETB is on its way back to you." Hotel alert "Booking cancelled", guest email "Booking cancelled at QA Flexible Lodge", the room is free again (Dec 21 Deluxe: 4 free → 5). |
| L4 | Pass | BD-VJH73S (tomorrow): "The free cancellation period has ended, so you will not get a refund." Cancelled with no refund. No Change dates (less than 48 hours). |
| L5 | **Fail** | Problem 1. Cancelling was allowed and nothing came back (right), but the reasons shown were wrong. |
| L6 | Pass | BD-TFM8K3, paid and waiting for the hotel: full refund of 2,012.50 ETB. |
| L7 | Pass | BD-YKWKME, pay at hotel: "You have not paid anything online, so there is nothing to refund." Room freed. |
| L8 | **Fail** | Problem 2. |
| L9 | **Fail** | Problem 3. The rest worked: hotel cancel BD-EFAZAC gave a full refund and the email "…was cancelled by the hotel"; "cannot host" BD-XWTKJD showed "Needs a new hotel", the guest cancelled at once with a full refund and the request closed itself. |
| Z53 | Skipped | Needs a phone. |

### 11.4 Change dates

| ID | Result | What happened |
|---|---|---|
| M1 | Pass | Calendar opens. The button is hidden for non-refundable, less than 48 hours away, and already-moved bookings. |
| M2 | Pass | BD-3FNALM Jan 5–7 → Jan 8–10: "The new dates cost the same…", moved, "First booked: Jan 5 – Jan 7", hotel alert and email "Dates changed at QA Flexible Lodge". |
| M3 | Pass | BD-ZLKL98 3 nights → 1: "The new dates cost 4,600 ETB less…", "Move and get 4,600 ETB back", refund of 4,600 ETB sent. |
| M4 | Pass | BD-2WQHZW 1 night → 3: "Pay 4,025 ETB and move"; the payment page was for 4,025 ETB only. |
| M5 | Pass* | After paying, the booking moved to Jan 15–18, total 6,037.50 ETB. The "waiting" moment was not seen because the test payment is instant. |
| M6 | Pass | "Keep my old dates" released the held night; the booking could be changed again. |
| M7 | **Fail** | Problem 4. After 15 minutes the held nights were released and the booking stayed on Jan 22–23 (right), and Change dates was offered again. But the waiting card just disappeared: the guest was never told "The time to pay has ended. Your booking stays on the old dates." |
| M8 | Pass | Card "Your new dates are waiting for payment" with Pay and a countdown; Pay reopens the page; after a declined payment Pay opens a new one. |
| M9 | Pass | Full room: "The room is not free on all of those nights. Try other dates." |
| M10 | Pass | Already moved: the button is hidden and the server answers "This booking was already moved once…". |
| M11 | Pass | BD-GPY8F5 (pay at hotel) 1 night → 2: "The new dates cost 1,725 ETB more. You pay the difference at the hotel." Moved; total 3,450 ETB, still pay at hotel, no online payment. |
| M12 | Pass | BD-2WQHZW cancelled: "6,037.50 ETB is on its way back to you"; both payments refunded (2,012.50 + 4,025). |
| Z54 | Skipped | Needs a phone. |

## 5. Simulated or partly checked (*)

- **O4:** pull to refresh needs a touch screen.
- **O6:** checked on the server only (the saved hotel comes back for another device).
- **M5:** the test payment is confirmed at once, so "waiting for payment" was not visible.
- Hotel alerts were read from the local server's log, not on a hotel phone; emails from the local mail log, not a real inbox.

## 6. Test data (local test server only)

Guest `day11-guest@example.com` (made up) with 19 bookings at QA Flexible Lodge and QA Pay Later Inn, from BD-6UHFYW to BD-2ZAYDZ; `day11-empty@example.com` with none; `day7-today@example.com` for a completed stay.
