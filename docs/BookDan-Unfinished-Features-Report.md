# BookDan: unfinished features and remaining work

**Date:** 30 November 2026

**Covers:** the guest app, the hotel app, the hotel web portal, the admin portal and the server.

## 1. Summary

- The main journeys are built: guests book and pay, hotels answer and check guests in, and BookDan staff manage hotels and money.
- All automated checks passed on 30 November: the server tests, the money and double-booking checks, the 44 app tests, and the code checks of both apps.
- The live admin and hotel web pages match the latest code, and the live database has all 45 updates.
- **The live server is still in test mode ("staging"). BookDan is not ready to open to the public.**

| Group | Items | What it means |
|---|---|---|
| Before public launch (section 2) | 14 | Settings, accounts, legal and business work |
| Features not built or partly built (section 3) | 34 | Guest, hotel, admin and money features |
| Technical and security work (section 4) | 10 | Reliability and safety behind the scenes |
| Design consistency (section 5) | 3 | Screens that still look different |
| Not yet tested in real life (section 6) | 7 | Needs real phones, real money or real time |

**Status words used in this report**

| Status | Meaning |
|---|---|
| Not built | The feature does not exist |
| Partly built | Some of it works |
| Not switched on | Built, but needs a setting, account or approval |
| Not done | Work for people, not for code |
| To check | It could not be confirmed from outside the live server |

## 2. Before the public launch

| No. | Item | Status | What is left |
|---|---|---|---|
| L1 | Live payments | Not switched on | Chapa approves the business account, the live key is set, then one small real payment and refund. (Waiting on Chapa as of 18 November.) |
| L2 | Real-launch (production) mode | Not switched on | The server reports "staging". It will only start in production with test mode off, real payments, email, phone alerts, and SMS connected or turned off. |
| L3 | Confirm the money rules | To check | VAT, deposit and commission settings are stored as "unconfirmed" by default. In production no price can be quoted until they are confirmed. There is no admin screen for this, so a technical person must do it. |
| L4 | Phone alerts | To check | The Firebase project and app files exist on the development computer. Confirm the server key, give the app file to the build service (Expo), build both apps again, and test on real phones. Without alerts, hotels can miss the 15-minute answer time. |
| L5 | SMS sign-in codes | Not switched on | The code works with Africa's Talking or Twilio, but needs an account. The other choice is to launch with email sign-in only. |
| L6 | Test sign-in code | To check | If test mode is on and no SMS provider is set, any phone number can sign in with the test code 123456. This was not tried on the live server. It must be off before real users join. |
| L7 | Support email address | Not switched on | The live privacy, terms and account-deletion pages show no email. The deletion page tells people who cannot use the app to contact support inside the app. App stores expect a way outside the app. |
| L8 | Erasing guest ID numbers | To check | The privacy page promises that full ID numbers are erased after a limited period. Erasing is off until the number of days is set on the server. Choose the period and set it. |
| L9 | Shared admin password | Not done | It is still active on the live server. Give each admin their own account, remove the shared password, and consider requiring the authenticator app. |
| L10 | Legal review | Not done | A lawyer reviews the draft privacy policy and terms. |
| L11 | Database backups | To check | Confirm daily backups and restore one as a test. |
| L12 | Uptime monitor and error alerts | To check | Add a monitor and set where error alerts are sent. |
| L13 | Real hotels | Not done | Add 10 to 20 hotels with true photos, prices and payout details. |
| L14 | Google Play | Not done | Developer account, production build, store listing, data-safety form, and a closed test (about 12 testers for 14 days). |

## 3. Features not built or partly built

### 3.1 Guest app

| No. | Feature | Status | Detail |
|---|---|---|---|
| G1 | iPhone app | Not built | Android only. Phone alerts also work on Android only. |
| G2 | Booking website for guests | Not built | Guests can book only in the app. |
| G3 | "Download my data" | Partly built | The server can produce the file, but the app has no button for it. |
| G4 | Change or remove email or phone | Partly built | A guest can add a second sign-in method and merge two accounts, but cannot change or remove one. |
| G5 | Reading all reviews | Partly built | A hotel page shows only the newest 20. |
| G6 | Photos in reviews | Not built | Reviews are stars and text. |
| G7 | Alerts for sold-out hotels or price drops | Not built | The app's "Notify me" button is only for the hotel's answer to a booking. |
| G8 | Check-in reminder and "How was your stay?" | Not built | No message is sent before arrival or to ask for a review. |
| G9 | Changing dates more than once | Partly built | A booking can be moved once. After that the guest must cancel and book again. |
| G10 | Different room types in one booking | Not built | Each room type is a separate booking and payment. |
| G11 | Airport transfers and other extras | Not built | Only breakfast and non-refundable room options exist. |
| G12 | Group bookings, wallet, cashback, referrals | Not built | A booking is limited to 9 rooms. |
| G13 | Chat with the hotel | Not built | Phone call only. |
| G14 | Paying in other currencies | Not built | Other currencies are shown as a guide. Payment is in birr. |
| G15 | Amharic checked by a native speaker | Not done | The Amharic text is still a first draft. |

### 3.2 Hotel app and hotel web portal

| No. | Feature | Status | Detail |
|---|---|---|---|
| H1 | Portal: check a voucher by QR code or PIN | Not built | The phone app has it. The portal can only check in from the booking list. |
| H2 | Portal: see and answer a dispute | Not built | Phone app only. |
| H3 | Portal: report "we cannot host this guest" | Not built | Phone app only. |
| H4 | Portal: view a guest's full ID number | Not built | Phone app only. |
| H5 | Portal: choose which optional alerts to get | Partly built | The portal shows the choices. Staff change them in the phone app. |
| H6 | Portal: warn about new bookings | Not built | The page does not refresh or make a sound. Staff must reload it, and a request lasts only 15 minutes. |
| H7 | Phone app: edit rooms, prices, photos and team | Not built | Portal only. |
| H8 | Prices by season, weekend or date | Not built | One price per room, applied for two years. |
| H9 | A cancellation rule for each hotel | Not built | All hotels have free cancellation until 48 hours before check-in. |
| H10 | Backup SMS or phone call when nobody answers | Not built | Only app alerts and an email. |
| H11 | iPhone hotel app | Not built | Android only. |

### 3.3 Admin portal

| No. | Feature | Status | Detail |
|---|---|---|---|
| A1 | Find any booking and act on it | Not built | Staff cannot search by booking reference or guest. They reach bookings only through support requests, payment problems and reports. |
| A2 | Set VAT, service charge, deposit and commission | Not built | Changed only in the database. |
| A3 | Different commission for each hotel | Not built | One rate (15%) for all hotels. |
| A4 | Page-by-page lists | Partly built | Only the Users list has pages. Support requests, payment problems and applications stop at 200. Reviews and calls stop at 100. |

### 3.4 Payments and money

| No. | Feature | Status | Detail |
|---|---|---|---|
| P1 | Automatic payments to hotels | Not built | Staff make the transfer and record it. |
| P2 | Collecting money a hotel owes BookDan | Partly built | The amount is calculated (for example commission on pay-at-hotel stays). Collection is by hand. |
| P3 | Direct Telebirr connection | Not built | Telebirr is reached through Chapa. |
| P4 | Official tax invoices | Not built | There are booking emails and monthly hotel statements only. |

## 4. Technical and security work

| No. | Item | Status | Detail |
|---|---|---|---|
| T1 | Server health measurements | Not built | No figures for speed, errors or waiting work. |
| T2 | Crash reports from phones, usage figures | Not built | A crash on a user's phone is not reported to BookDan. |
| T3 | Replacing secret keys | Not built | The sign-in key and the ID encryption key cannot be changed safely. |
| T4 | Running more than one server | Partly built | Background jobs are ready for it. Request limits are still counted separately on each server. |
| T5 | Photo storage | Partly built | Photos are kept inside the database. Move them to file storage as hotels increase. |
| T6 | Automatic checks on each change | Partly built | They run for the server only, not for the two apps. |
| T7 | Testing on a database like the live one | Not done | The "near a landmark" search is not exercised by the tests, and the Amharic search test is skipped on the development computer. |
| T8 | Technical documentation of the server | Partly built | About 60 server functions are missing from it, and one built function is marked as not built. |
| T9 | Standby server and database | Not built | One server and one database. An outage stops bookings. |
| T10 | Search at large scale | Partly built | A search considers at most 500 hotels. Enough for now. |

## 5. Design consistency

| No. | Item | Status | Detail |
|---|---|---|---|
| D1 | Same style for empty, loading and error screens | Not done | Planned next step of the design work. |
| D2 | Same colours, corners and text sizes everywhere | Not done | Some screens still set their own: 74 places in the guest app and 7 in the hotel app. |
| D3 | Same page header on every screen | Partly built | Most inner screens share it. The guest Home, Search results, Hotel page, Bookings, Saved and Profile screens keep their own design. |

## 6. Not yet tested in real life

| No. | What | Detail |
|---|---|---|
| R1 | The 2-week test plan | Of 525 checks, written results exist only for Days 2 and 3 (57 checks; all passed after 5 problems were fixed, on a test server). The other 468 checks have no recorded result. |
| R2 | Real payments and refunds | Not tried with live Chapa. Partial refunds were tested only against a stand-in. The refund process was rebuilt on 5 November. |
| R3 | Real SMS and phone alerts | No record of delivery to real phones. |
| R4 | Time rules in real time | The 15-minute answer time and the 48-hour cancellation limit. |
| R5 | Real phones | Small and large screens, Amharic on every screen, weak or no internet. |
| R6 | Newest app features and designs | Joining phone and email accounts, alert choices, the "please update" screen, and the new welcome screen and page headers have no recorded test on a phone. |
| R7 | Newest admin features | Suspending users and authenticator recovery codes pass automatic tests. No hand test on the live site is recorded. |

## 7. Documents and housekeeping to correct

- **Launch Review Report (18 November):** it says guests can ask to be told when a sold-out hotel has rooms. That feature does not exist. It also says no fault was found, but testing on 28 November found 5 problems (since fixed). It does not mention confirming the money rules (L3).
- **Project introduction and go-live guide:** they still call reviews, guest cancellation, the hotel's offline tools, SMS and per-connection limits "not built". They are built (SMS is not connected).
- **Full status report, investor report and engineer guide:** dated late October. They do not include the November work.
- **Company copy of the code:** it is 4 updates behind the working copy on GitHub.

## 8. Left out by decision

- **Oromo and Tigrinya languages:** dropped on 5 November. Some older documents still list them as planned.

## 9. Suggested order

1. **Safety and legal first:** L6, L7, L8 and L9. These are small.
2. **Switch on the services:** L1, L3, L4 and L5, then production mode (L2).
3. **Test on real phones:** Days 4 to 14 of the test plan, alongside the Google Play closed test (L14).
4. **Build next:** warnings for new bookings in the portal (H6), disputes and relocation in the portal (H1 to H3), booking search for staff (A1), seasonal prices (H8), and the data download and reminder messages (G3, G8).
