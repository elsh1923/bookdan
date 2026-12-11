# BookDan: checks left for your phone

**Updated:** 5 December 2026, after Day 8. A new section is added after each test day.

**Before you start:** commit and push the code, wait for Render to show Live, then publish the app update (`npx eas-cli@latest update --channel preview --environment preview --message "..."`). Close and reopen the app twice so it has the new version. Use an Android phone with the preview app, not Expo Go.

**Mark each line** P (pass), F (fail) or S (skipped, with the reason), and send me the failed ones with a screenshot.

## Day 4: first launch, sign-in, home, currency

### Not tried yet

| ID | What to do on the phone |
|---|---|
| A5 | Keep the app open in the background and publish an update. Reopen the app twice. A dark box "A new version is ready" with **Restart** should appear. Tap Restart. |
| C9 | On Home, pull down to refresh. The page reloads with no error. |
| Z12 to Z17 | For the welcome screen, updates, sign-in, sign-in methods, Home and Currency: the phone Back button works; the largest text size in the phone settings cuts nothing off; airplane mode gives a clear message; nothing loads forever; Amharic is complete. |
| B6, X20 | Only if phone sign-in is switched off on the live server: choosing Phone says phone sign-in is not available, and a phone number cannot be added. Otherwise mark S. |

### Repeat on the phone (these were simulated in the browser)

| ID | What to check |
|---|---|
| A1, A4 | First launch shows the loading screen, then the welcome screen. Close the app fully and reopen it: Home opens in your language. |
| A6 | Airplane mode: Home says "Showing saved results" with Try again. |
| B1 | A real sign-in code arrives by email within a minute. |
| B8 | Sign out, then sign in as someone else: the first guest's saved hotels do not appear. |
| B9 | Leave the app idle for 20 minutes, then open My bookings: it loads without asking you to sign in. |
| B10 | Sign in with the same email on a second phone: both show your bookings and saved hotels. |
| C3 | Home, "Use my location": allow it and see the nearest hotels. Then refuse it and read the message. |
| C5 | Signed out, Profile shows "Member rewards"; tapping it opens sign-in. |
| X17 | Skip unless you set a minimum app version on the server. |
| Y5 | No "Demo" text anywhere in the real app. |

## Day 5: search, results, map and hotel page

### Not tried yet

| ID | What to do on the phone |
|---|---|
| D2 | **Most important.** Search "Meskel Square", then "Bole Airport", on the live server. Hotels within about 5 km are listed, closest first with the distance ("0.4 km to ..."). These are popular places, so they must not say "No stays found". |
| F3, Y16 | On a hotel page tap Share and send it to yourself: the message has the hotel name, area and rating. |
| F6, Y20 | Tap "Open in Maps": the maps app opens at the hotel. |
| HX2 | Open the full-screen photos and swipe through every one. All load, and closing returns to the page. |
| F10, Y21 | Reviews: average, a bar for each star, four category scores, written reviews with "Verified stay" and the hotel's reply. **Do this after Day 12**, when reviews exist. |
| Z18, Z19, Z20 | Search, results and hotel page: Back button, largest text size, airplane mode, Amharic complete, no endless loading. |

### Repeat on the phone (these were simulated or only partly checked)

| ID | What to check |
|---|---|
| D3 | "Use my location": nearest first with "x km from you". Refuse it: "Allow location to find hotels near you, or type a place instead." |
| D4 | After the fix: a check-out more than 30 nights away shows "A stay can be up to 30 nights." |
| E7, Y14 | Map: prices on the map, tap a price and the hotel card opens. This needs the newest app build. |
| E8 | Airplane mode, then search: "No internet connection" with Try again. |
| F2 | After the fix: the small-picture strip in the full-screen gallery looks right; swipe the photos and tap a small picture. |
| F4 | A hotel with many amenities shows "View all (n)", which expands them. |
| HX1 | The tabs Overview, Amenities, Reviews and Rules slide and jump to the right part; the top bar stays. |

## Day 6: checkout, your details, coupons and paying

Use **Chapa test keys** on the live server. Create the test coupons (TEST10, FLAT200, BIG50, FIRSTONLY) in the live admin portal first, and switch them off afterwards.

### Not tried yet

| ID | What to do on the phone |
|---|---|
| I1 | Pay online: the Chapa page opens inside the app with Telebirr, CBE Birr, M-Pesa, bank or card. |
| Y25 | With a member level and no coupon, a "member: you save" line appears. **Do this after Day 9**, when you have a completed stay. |
| Z21, Z22, Z23 | Checkout, My details and ID, and payment: Back button, largest text size, airplane mode, Amharic complete, no endless loading. |

### Repeat on the phone (these were simulated or only partly checked)

| ID | What to check |
|---|---|
| I2, X28 | Complete a Chapa test payment: you return to the right booking, "Confirming your payment", then "Waiting for the hotel". |
| I3, I6 | Close the payment page, tap "Open the payment page again". Tap Pay twice quickly: one page, one charge. |
| I4 | Start paying, close the app fully, reopen: it returns to that booking. |
| I5 | Cancel on the Chapa page: "The payment did not go through. You have not been charged." and you can try again. |
| I10 | Let the 15-minute hold run out with the payment page open, then pay: the money is refunded, the booking says so (not "You have not been charged"), and an email arrives. |
| I11 | The "Your booking request at ..." email arrives. |
| G12 | Two phones hold the last room at the same moment: one succeeds, the other is told it was just taken. |
| G8, G9, H5 | In the hotel app: special requests, the other guest's name and phone, the masked ID, and "Show ID number". |
| G5 | A first-booking coupon is refused for a guest who already has a booking. |
| B9 (Day 4) | After 20 minutes idle, you are still signed in. Report it if you are signed out. |

## Day 7: the hotel app answers requests

You need two phones (guest and hotel), or one phone for each app in turn.

### Not tried yet

| ID | What to do on the phone |
|---|---|
| X29 | Hotel app: pull down to refresh with no bookings (an empty message), then with several. |
| J5 | Close the guest app while waiting: a phone alert still arrives when the hotel answers; tapping it opens that booking. |
| J6, X30 | "Notify me" on the waiting screen: it asks once; after you turn notifications off in phone settings it offers "Open settings". With alerts set up, a message arrives. Mark S without Firebase. |
| Z24 to Z27 | Hotel sign-in, bookings list, request, and the guest's waiting screen: Back button, largest text size, airplane mode, Amharic complete. |

### Repeat on the phone (these were simulated)

| ID | What to check |
|---|---|
| PA-B4 | A new request appears by itself with a 15-minute countdown, and a phone alert if set up. |
| PA-B6 | "Show ID number", then "Hide". |
| PA-B10 | Answer a request in the web portal, then tap Accept in the app: "This booking was already answered." |
| PA-B11 | Airplane mode, then Accept: the bookings stay on screen and you are told answering needs internet. |
| PA-B5 | A pay-at-hotel request says "Pay at hotel: collect ... ETB", never "Paid". |
| Y27 | On a declined or expired booking, "Search again" opens Search. |
| J1, J2 | Accept and decline: the guest sees it within seconds and the email arrives. |

## Day 8: hotel app check-in and rooms

**First create the dated bookings** on the live server, with Chapa test keys (see the table at the top of the 2-week test plan). The "Day 8" ones must have check-in **on the day you run these checks**. Pay and have the hotel accept each one straight away. You need two phones: the guest's shows the voucher, the hotel's scans it.

### Not tried yet

| ID | What to do on the phone |
|---|---|
| Z28, Z29 | Check-in and Rooms: phone Back button, largest text size, airplane mode, Amharic complete. |
| HOTEL DATES | Create the booking for another hotel too, to scan its voucher at the wrong desk. |

### Repeat on the phone (these were simulated)

| ID | What to check |
|---|---|
| PA-C1 | Refuse the camera once: "Camera not allowed" with "Allow camera". Refuse again: "Open phone settings" opens the settings. Allow it there, come back and scan. |
| PA-C2, C4 | Scan the guest's voucher with the real camera and check in; scan it again: "already checked in". |
| PA-C5 | Scan a future, a cancelled, another hotel's and a random QR code: each has its own message. |
| PA-C6 | Wrong PIN five times, then scan the QR: it still works. |
| PA-C8, C9 | Open Check-in with internet, switch to airplane mode, scan, save. Close the app fully, turn internet on, open it: the check-in is sent. |
| PA-C10 | "Guest did not arrive": the phone asks first; the later nights are free again in Rooms. |
| PA-R3 | Block rooms, then try to book them in the guest app. |
| PA-R5 | "Give the rooms back": the phone asks first. |
| Z29 | Rooms in airplane mode: the chart stays under "No internet connection"; giving rooms back says it needs internet. |

## Day 9: hotel app money, reviews, support, settings; guest voucher

You need the guest app and the hotel app on two phones, a confirmed booking for today (one paid online, one pay at hotel), and a receptionist account on the same hotel.

### Not tried yet

| ID | What to do on the phone |
|---|---|
| Z30 to Z37 | Voucher, booking problems, Earnings, Statements, Reviews, receptionist, Support and Settings: phone Back button, largest text size, airplane mode, Amharic complete. |
| PA-T4 | Alerts checklist on an Android phone: allow notifications and check each step shows Done or To do correctly. |
| PA-T5 | "Send a test alert", lock the phone: it rings in about 5 seconds (needs Firebase). |
| PA-T8 | Publish an app update, open the app twice: the update banner shows and Restart loads the new version. |

### Repeat on the phone (these were simulated)

| ID | What to check |
|---|---|
| K3, K4 | Airplane mode: an opened voucher still shows; one never opened says to connect once. |
| K5, K6 | Directions opens Maps; "Call the hotel" opens the dialler; Add to calendar puts the stay in the calendar. |
| K8, K9 | Scan the voucher with the hotel phone: the guest phone shows Checked in and no cancel button. Five wrong PINs lock; the QR still works. |
| PA-P1 | Owner cancels: the phone asks first. |
| Y32 | "Share this statement" opens the phone's share sheet with readable text. |
| PA-T6 | Turn "Cancellations" off for one hotel, cancel a booking there as a guest: no alert. Turn it back on: the alert comes. |

## Day 10: hotel web portal

Everything on Day 10 was checked in a browser, including at phone size. Only one check needs the live site.

### Not tried yet

| ID | What to do |
|---|---|
| Y47 | On the live portal, add a receptionist with a real email address you can open: the invitation "You were added to … on BookDan" arrives (check the spam folder too). Remove them afterwards. |

### Worth a quick look on a real phone (optional)

| ID | What to check |
|---|---|
| HW-M5, Y62 | Open the portal in the phone's browser: the menu wraps onto a few lines, and Bookings, Rooms and prices, Team and Booking alerts show each row as a small card you can read without scrolling sideways. |

## Day 11: My bookings, Saved, cancelling and changing dates (guest app)

Day 11 was tested in the guest app in a browser against the local test server. **Publish the guest app update first** (the Day 11 fixes are in the app), then do these on the phone.

### Not tried yet

| ID | What to do |
|---|---|
| O4 | My bookings: pull the list down. It reloads (a spinner shows, then the list). |
| O6 | Save two hotels (heart) on phone 1. Sign in with the same email on a 2nd phone: after a few seconds the same hotels are on its Saved tab. [2nd phone] |
| O7 | On phone 1 turn on airplane mode, un-save one hotel, turn internet back on and wait a minute. On phone 2 the hotel is gone and does not come back. [2nd phone] |
| L3 | Cancel a refundable booking: the hotel phone gets the "Booking cancelled" alert. |
| M2 | Move a booking to other dates: the hotel phone's alert reads like "Guest · BD-… now Jan 8 to Jan 10, 2027" (not "2027-01-08"). |
| M5 | Pay a dearer date change with Chapa/telebirr test pay: while it is being confirmed the booking shows "Confirming your payment", then the new dates. |
| Z51–Z54 | On My bookings, Saved, a booking's cancel card and Change dates: the phone Back button goes back one screen; switch to Amharic and nothing is in English; set the largest text size and nothing is cut off; in airplane mode a clear message shows (no endless spinner). |

### Worth a quick look

| What to check |
|---|
| A booking the hotel cancelled says "Cancelled by the hotel", and Help shows "The hotel cancelled your booking (BD-…)" with a message from BookDan. |
| A checked-in stay says "To change or cancel it, please contact the hotel." |
| Help lists a "Your stay needs a new hotel" request (after a hotel says it cannot host you) instead of "No requests yet". |

## Day 12: reviews, report a problem, Help and support, admin pages, emails

Day 12 was tested in the guest app in a browser and on the admin page, against the local test server. **Publish the guest app update first** (some Day 12 fixes are in the app), then do these on the phone.

### Not tried yet

| ID | What to do |
|---|---|
| P3 | Ask a question in Help. When support answers (from the admin page), the phone gets an alert; tapping it opens that conversation. |
| Y94 | On the live site, answer a support request and cancel a test booking: the emails arrive in a real inbox (Gmail), not in spam, and read well. |
| Z55, Z56 | On Write a review, Report a problem and Help: the phone Back button goes back one screen; switch to Amharic and nothing is in English; set the largest text size and nothing is cut off; in airplane mode a clear message shows (no endless spinner). |

### Worth a quick look

| What to check |
|---|
| After sending a question or a dispute, the conversation shows "✓ Sent. We answer here and by email." |
| "Withdraw this dispute" asks first, with "Keep the dispute" and "Yes, withdraw". |
| After a hotel replies to your review, the hotel page shows the reply within about 2 minutes. |
| The hotel app gets an alert when a guest writes a review, and the reply shows on the guest's booking. |

## Day 13: admin money, insights and settings

Day 13 is the admin web page only, tested on the local test server. Nothing is in the phone apps, so no app update is needed for it. These are the checks that need a real phone, real Excel or the real payment gateway.

### Not tried yet

| ID | What to do |
|---|---|
| AD-I10 | On the live admin page, as a test admin: My account, Set up the authenticator, scan the QR code with Google or Microsoft Authenticator on your phone, and sign in with the 6-digit code. Keep the recovery codes somewhere safe. |
| AD-M4 | Download a month's statement (Payouts, Download CSV) and open it in Excel: columns line up, totals are right, and a guest name in Amharic shows correctly. |
| Y68 | If a payment issue ever appears on the live site: the booking, the asked amount and the paid amount on Payment issues match the Chapa dashboard (search by the gateway reference). |

## Day 14: profile, offline, privacy and the whole system

Day 14 was tested on the local test server. The one fix today (a session that ends while you type on the admin page or the hotel portal) is in the server's web pages, so it reaches the live site when the code is pushed. The phone apps need the single app update for all the fixes from Days 4 to 12 (see the end of the Day 14 report). These are the checks that need a real phone or the live site. Do them after pushing and publishing.

### Not tried yet

| ID | What to do |
|---|---|
| R1 | On a hotel page, turn airplane mode on, then tap Hold: a clear "No internet connection" message with Try again. Turn it off, tap again: only one booking is made. |
| R2 | During payment, turn the internet off, then on again: the booking screen shows the real result (paid or not) once the connection is back. |
| R4, Z70–Z72 | Rotate the phone and set the largest text size: Profile, Currency, Help, the details screen and the booking screens stay usable, nothing cut off. The phone Back button goes back one screen. In airplane mode a clear message shows, no endless spinner. |
| R7 | Press the Android Back button on every screen. From checkout it goes back without losing the held room. |
| R8 | Open a confirmed booking, then turn airplane mode on: the booking and the voucher can still be read. |
| E2E7 | Use both apps on a small, cheap phone on a weak network (for example 3G): usable, with clear loading and error messages. |
| X33 | On the phone, tap "Privacy policy" and "Terms of use" in Profile: each opens the right page of the live site in the browser. |
| Q1 / E2E6 | Switch to Amharic and go through every screen of both apps. A native speaker reads the wording; nothing is in English except names. |
| E2E2 | On the live site, compare the payments in the Chapa dashboard with Analytics and Payouts for the same days. |
| S5 | On the live site, after pushing: check once that the limit of 30 sign-in codes per connection cannot be avoided by sending your own address header (ask a developer; the limit per email works either way). |

### Worth a quick look

| What to check |
|---|
| On the live admin page, leave it open overnight, then type an answer and press Send: a sign-in box opens on top, your text is still there after signing in, and Send works. |
| The hotel web portal does the same, with your email already filled in. |
