# BookDan: checks left for your phone

**Updated:** 3 December 2026, after Day 7. A new section is added after each test day.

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
| D2 | **Most important.** Search "Meskel Square", then "Bole Airport", on the live server. Hotels within about 3 km are listed with the distance ("0.4 km to ..."). These are popular places, so they must not say "No stays found". |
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

### Dated bookings for Days 8 onwards

Create these on the live server **on the day before you test Day 8 on your phone** (see the table at the top of the 2-week test plan). Pay and have the hotel accept each one straight away.
