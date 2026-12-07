# BookDan: Day 14 test report

**Date:** 7 December 2026
**Written for:** non-technical readers
**What was tested:** the guest Profile (language, currency, help, deleting the account), unusual cases, privacy and safety, the whole system end to end, the things that happen by themselves (holds running out, unanswered requests, finished stays), and the final sign-off.

## Update: all problems fixed and re-tested

The same day, the one failed check (E2E5) was fixed and re-tested on the local test server. All server tests pass.

**The Day 14 fix is in the admin page and the hotel web portal. Both are served by the server, so they reach the live site when the code is pushed. Nothing changed in the phone apps today.**

| Problem | What changed | Re-test |
|---|---|---|
| 1. When a session ran out, the admin page threw away what you were typing, without saying why (E2E5) | An admin session lasts 8 hours. When it runs out while a page is open, the page and anything typed on it now stay. A sign-in box opens on top: "Your session has ended. Sign in again to carry on: this page and anything you typed stay as they are." After signing in you are on the same page. If a save had failed, a note says "Signed in again. Nothing you typed was lost: press the button again to save it." | Pass (a support answer typed, the session ended, Send pressed: the answer was kept, signed in again in the box, Send worked once) |
| 2. The hotel web portal had the same weakness (found during E2E5) | The portal renews its session by itself, which already worked. When renewal is no longer possible, it now behaves like the admin page. The sign-in box has the owner's email filled in. | Pass (hotel description typed, session ended, Save pressed: text kept, signed in with the code, Save worked) |
| 3. After signing in again, both pages went to the home page | Both now return to the page you were on. If you open another page after the session ended, the sign-in page says "Your session has ended. Please sign in again." | Pass (portal: signed in again and was back on Bookings) |

**Result now: 27 passed, 0 failed, 9 skipped.** The skipped checks need a real phone (airplane mode, rotating, largest text, the Android Back button, a cheap phone on a weak network). They are in `BookDan-Phone-Checks-Left.md`.

Not changed (notes only):
- **Deleting an account (Q5)** erases the guest's profile, ID, phone, review text, support words and saved hotels, and makes the email anonymous. The booking keeps the guest's name, because the hotel's copy of a stay is a business record. The app's own text already says records are kept. Only the plan's wording ("your name … erased") claims more than this.
- **An unpaid date change (Y97)** is dropped after 15 minutes and the old dates are kept. The unused payment for the change stays "pending" in the payment list, although nobody can pay it any more.
- **Typing a 41-night stay into the address bar** shows the general message "Something went wrong" instead of "A stay can be up to 30 nights". The date picker in the app never allows more than 30 nights, so a guest cannot normally get there.
- **The limit on sign-in codes per connection (S5)** works. The server finds the "connection" from address headers set by the hosting service. On the live site, check once that Render sets these itself, so that a visitor cannot get round the limit by sending a header of their own. The limit per email address applies either way.
- Hotel names and descriptions stay in the language the hotel wrote them in. This is expected: the portal has a separate Amharic description box.

*The sections below describe the first test run, before these fixes.*

## 1. Summary

| Page | Checks | Passed | Failed | Skipped |
|---|---|---|---|---|
| 14.1 Profile, language, currency and account (Q1–Q6, X33, Z70) | 8 | 7 | 0 | 1 |
| 14.2 Offline, errors and unusual cases (R1–R8, Z71) | 9 | 3 | 0 | 6 |
| 14.3 Privacy and safety (S1–S5, Z72) | 6 | 5 | 0 | 1 |
| 14.4 Whole system, end to end (E2E1–E2E8) | 8 | 6 | 1 | 1 |
| 14.5 Things that happen by themselves (Y95–Y99) | 5 | 5 | 0 | 0 |
| **Total** | **36** | **26** | **1** | **9** |

A brand-new guest went through the whole journey without any workaround: sign in, details, book, pay, the hotel accepts, check in, stay completed, review, and the hotel is paid. All the money adds up to the birr. Private data is protected: the ID shows only its last four characters and is stored encrypted, a hotel's phone is shown only after it confirms, another guest's booking cannot be opened, and a hotel owner cannot open another hotel. Holds, unanswered requests and unpaid date changes run out by themselves as they should. The one problem was what happens when a web session ends while someone is typing.

### Where this was tested
- The guest app in a web browser (localhost:8081), the hotel web portal and the admin page on the local test server (localhost:8080), and the server directly for checks a screen cannot do (many sign-in codes, the money totals).
- All accounts were made-up local test accounts (d14-…@example.com, day6-owner@bookdan.test, the local admin). The ID number used was made up. **The live website was not signed in to or changed.**
- "Waiting 15 minutes" (Y95–Y97) and "the next day" (Y98) were done by making the times pass in the local database, then letting the server's automatic jobs run.
- "Leave the portals open for an hour" (E2E5) was done by making the session end on purpose, not by waiting.

## 2. Problems found

### Problem 1: when a session runs out, what you typed on the admin page is lost without a word (E2E5)
**What happened:** On the admin page, we typed an answer to a support question and let the session end (an admin session lasts 8 hours). We then pressed "Send answer". The page went straight to the bare sign-in screen. There was no message about why, the typed answer was gone, and after signing in the page opened the hotel list instead of the question.
**Why it matters:** Support staff keep the admin page open all day. Someone writing a long answer at the end of a shift would lose it and not know why.
**The hotel portal:** it renews its session by itself, which worked in the test. Only when renewal is no longer possible (for example after signing out on another device) did it do the same as the admin page.
**The guest app:** it renews its session by itself and kept the guest signed in (Pass).

## 3. Notes

See "Not changed (notes only)" in the update at the top.

## 4. Results by check

### 14.1 Profile, language, currency and account

| ID | Check | Result |
|---|---|---|
| Q1 | Switch between English and Amharic | Pass. Profile, Home, search results, My bookings, Help and error messages all changed. Dates show in Amharic ("ዲሴ 20 – ዲሴ 22 · 2 ሌሊቶች"), and the date picker adds the Ethiopian date. A script found all 960 app texts present in Amharic, with no English sentences left. The only English left is names: hotel names, "English" and "Afaan Oromoo" in the language list, and the example email. |
| Q2 | Currency screen | Pass (seen on Day 13: the note about paying in birr, the popular currencies, USD prices converted; set back to ETB) |
| Q3 | Help and support from Profile | Pass (opens the support list) |
| Q4 | Delete account with a stay still to come | Pass. "You have a booking that is not finished…" (BD-7SWLNN) |
| Q5 | Delete account with no open bookings | Pass. Typing anything other than the confirm word is refused. After deleting, the old session no longer works and the same email starts an empty account. Profile, ID, phone and review text are erased. The booking record remains (see the notes). |
| Q6 | Privacy notes | Pass. Details screen: "Your ID is stored encrypted. It is shared with a hotel only when you request a room there, and lists show only its last four characters." The privacy policy says the same and explains deleting the account. |
| X33 | Privacy policy and Terms of use | Pass (both pages open from the Profile links; on a phone they open in the browser, see the phone checks) |
| Z70 | General checks | Skipped (needs a phone) |

### 14.2 Offline, errors and unusual cases

| ID | Check | Result |
|---|---|---|
| R1 | Airplane mode, then Hold | Skipped (needs a phone) |
| R2 | Internet off during payment | Skipped (needs a phone) |
| R3 | Old link of a deleted account's booking | Pass (not found, no crash) |
| R4 | Rotate and largest text | Skipped (needs a phone) |
| R5 | Stay starting today after 12:00 | Pass (a stay starting today was offered and priced at 14:07 Addis Ababa time; the same-day cancel rule was checked on Day 11, L4) |
| R6 | 30 nights, then 31 | Pass. 30 works; 31 is refused: "A stay is between 1 and 30 nights". The date picker stops at 30: "A stay can be up to 30 nights." |
| R7 | Android Back button | Skipped (needs a phone) |
| R8 | Booking readable offline | Skipped (needs a phone) |
| Z71 | General checks | Skipped (needs a phone) |

### 14.3 Privacy and safety

| ID | Check | Result |
|---|---|---|
| S1 | Hotel phone before booking | Pass. Not on the hotel page, not on a request waiting for the hotel; shown once the hotel confirmed (BD-KUZU38). The guest's ID number never appears. |
| S2 | ID anywhere in the guest app | Pass. Profile shows "National ID •••• 9876". The server sends only the last four characters (also in "download my data"), and the full number is not stored as plain text. |
| S3 | Another guest's booking | Pass (not found; their Help list is empty) |
| S4 | Sign out, then Back | Pass. Back shows the signed-out Profile, or "Sign in to book" for the details page; the saved session is cleared. |
| S5 | More than 30 codes from one connection | Pass. The 31st: "Too many codes requested from this connection. Try again in a few minutes."; another connection still gets codes. |
| Z72 | General checks | Skipped (needs a phone) |

### 14.4 Whole system, end to end

| ID | Check | Result |
|---|---|---|
| E2E1 | Full journey with fresh accounts | Pass. New guest: details, booked today, paid with telebirr (test gateway), hotel accepted, checked in, stay completed, 5-star review. A payout of 1,903.25 ETB was recorded, and the hotel's "to pay" went down by exactly that. |
| E2E2 | All the money adds up | Pass. The accounts balance to zero. Payments taken in 268,525.00 ETB = deposits. Payouts minus payments received from hotels = 3,735.57 ETB = the payout total. Full refunds 100,567.50 and part refunds 16,299.00 match the payments and the refund list. Owed to hotels (to pay + upcoming + held) = 133,712.19 ETB = the hotels' balance. The Chapa test dashboard can only be compared on the live site. |
| E2E3 | Change in one portal, seen in the others | Pass. A new description saved in the hotel portal showed at once on the guest hotel page. Earlier days covered admin to guest app and guest app to hotel app. |
| E2E4 | Owner opens another hotel | Pass (not found for details, changes, room prices, bookings and check-in; earnings show only their own hotels) |
| E2E5 | Portals open for an hour, then act | **Fail** (problem 1). The guest app and the hotel portal renewed by themselves. The admin page lost a typed answer without saying why. |
| E2E6 | Amharic on every screen | Pass (see Q1; a native speaker should still read the wording) |
| E2E7 | Small cheap phone, weak network | Skipped (needs a phone) |
| E2E8 | Re-run everything that failed earlier | Pass. Days 2 to 13 all ended with 0 failed after their fixes. |

### 14.5 Things that happen by themselves

| ID | Check | Result |
|---|---|---|
| Y95 | Held booking after 15 minutes | Pass (BD-FE3DFK ran out; rooms left went from 3 to 4) |
| Y96 | Unanswered request after 15 minutes | Pass (BD-4DHRTH declined and refunded; the guest got the "Booking not confirmed" email) |
| Y97 | Unpaid date change after 15 minutes | Pass (BD-7SWLNN kept its old dates; see the notes) |
| Y98 | Stay after check-out day | Pass (BD-KUZU38 completed by the nightly job; review offered; the hotel's money ready to pay: 1,903.25 ETB) |
| Y99 | Pay-at-hotel commission | Pass (recorded when the stay is checked in or completed; seen on BD-6WTWU9) |

## 5. Final sign-off

| Question | Answer |
|---|---|
| Can a new guest book, pay, stay and review without help? | **Yes** (E2E1, on the local server) |
| Can a hotel answer, check in and see its money? | **Yes** (Days 7–10, E2E1) |
| Can the BookDan team add hotels, help guests and pay hotels? | **Yes** (Days 12–13, E2E1) |
| Do all money totals agree? | **Yes**, to the birr on the local server (E2E2). Compare once with the Chapa dashboard on the live site. |
| Is there any open failure that loses money, exposes private data or blocks booking? | **No.** All failures found in the two weeks are fixed and re-tested. |
| Ready for real testers? | **Yes, after three steps:** push the code (so the live server and web pages have all the fixes), publish the app update once for both apps, and do the phone checks in `BookDan-Phone-Checks-Left.md`, most importantly airplane mode during a hold and during payment (R1, R2). |

## 6. Test data (local only)
- Guests: d14-journey-… (deleted in Q5), d14-other-…, d14-delete-…, d14-hold-…, d14-noanswer-…, d14-web@example.com (test ID ending 9876), d14-s5-… (code-limit test).
- Bookings: BD-KUZU38 (full journey), BD-FE3DFK (hold ran out), BD-4DHRTH (no answer), BD-7SWLNN (date change ran out).
- Payout reference D14-E2E-… (1,903.25 ETB).
- QA Flexible Lodge description changed to "A quiet test lodge with free Wi-Fi. Day 14 session test." (E2E3, E2E5).
- The local support question "Question 5" (day12-help@example.com) got a test answer (E2E5).
