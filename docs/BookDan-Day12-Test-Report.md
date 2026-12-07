# BookDan: Day 12 test report

**Date:** 7 December 2026
**Written for:** non-technical readers
**What was tested:** reviews and "Report a problem" in the guest app, Help and support, and the admin pages for Support, refunds and disputes, Users and Reviews; the emails BookDan sends.

## Update: all problems fixed and re-tested

The same day, the five failed checks in section 2, the two extra problems found while testing, and most notes in section 3 were fixed and re-tested on the local test server. The app type check, the app tests (47), all server tests (with new checks for the support limit, part refunds that add up to the whole payment, and finding a guest by name) and the money and booking checks pass.

**Some fixes are in the guest app, so they reach phones only after the app is published (EAS update, planned once at the end).** The server and admin-page fixes reach the live site when the code is pushed.

| Problem | What changed | Re-test |
|---|---|---|
| 1. Hotel page shows old reviews and replies for up to an hour (N2, N3) | The app now checks a hotel page again after 2 minutes (it was 1 hour), and posting a review refreshes that hotel's page at once. | Pass |
| 2. A guest could not ask a question: the limit counted the wrong requests (found at P1) | The limit of 5 waiting requests now counts only the guest's own questions and problems that are waiting for support. Disputes and requests BookDan opened for the guest no longer use it up. | Pass (day12-guest asked a new question; new server check) |
| 3. "Sent. We answer here and by email." never shown (P1) | After sending a question, problem or dispute, the conversation shows "✓ Sent. We answer here and by email." | Pass |
| 4. Goodwill part refunds could add up to the whole payment (AD-T3) | A part refund must now be less than what is still paid. To give everything back, support settles it as a full refund or cancels the booking, so the booking and the hotel's money are handled correctly. | Pass (BD-XYCLC4: 1,000 accepted, exactly the 3,600 left refused, 3,599 accepted; new server check) |
| 5. Admin Users: guest names empty, search by name fails (AD-U1, Y64) | The list shows the name from the guest's profile, and searching "Selam" finds "Selam Twelve". | Pass (new server check) |
| 6. Cancelling a non-refundable booking: email says "It was too late for a refund" (Y89) | The email now says "It was non-refundable, so nothing was paid back." | Pass (server code; same wording as the app) |
| 7. "Withdraw this dispute" happens at once, with no question (N7) | It now asks "Withdraw this dispute? Your booking goes back to how it was, and you cannot open another dispute for it." with **Keep the dispute** and **Yes, withdraw**. (Closing a plain question still happens at once: it can be asked again.) | Pass (BD-PZLC9F: Keep left it open; Yes closed it as "Withdrawn") |
| Admin support request page showed codes | Status, booking status, the guest's reason and the outcome read as words ("Completed", "Something else", "Withdrawn by the guest"), dates read "Dec 3, 2026". | Pass |
| Admin "Close without answering" | Now asks first. | Pass |
| Admin goodwill text contradicted itself | Now: "The amount must be less than the … still paid; to give everything back, cancel the booking instead." | Pass |
| Booking timeline lost its dates after posting a review | Kept. | Pass |
| "Contact the hotel" line on a finished stay | Now only on a checked-in stay. | Pass |
| Stars read "1", "2"… to screen readers | Read "4 stars", and a shown rating reads "Rated 4 out of 5". | Pass |
| "Based on 1 reviews" | "Based on 1 review". | Pass |

**Result now: 43 passed, 0 failed, 3 skipped.** The skipped checks need a phone or a real email inbox; they are in `BookDan-Phone-Checks-Left.md`.

Not changed (notes only): money in support messages reads "ETB 1,000.00" while the app says "1,000 ETB"; a receptionist removed from a hotel's team still shows as a receptionist (with no hotels) in Admin Users.

*The sections below describe the first test run, before these fixes.*

## 1. Summary

| Page | Checks | Passed | Failed | Skipped |
|---|---|---|---|---|
| 12.1 Review and report a problem (N1–N9, Z55) | 10 | 8 | 1 | 1 |
| 12.2 Help and support (P1–P8, Z56) | 9 | 7 | 1 | 1 |
| 12.3 Admin Support list (AD-T1, AD-T2, Y63, Z57) | 4 | 4 | 0 | 0 |
| 12.4 Admin refunds, relocation, disputes (AD-T3–AD-T5, Z58) | 4 | 3 | 1 | 0 |
| 12.5 Admin Users (AD-U1–AD-U4, Y64, Z59) | 6 | 5 | 1 | 0 |
| 12.6 Admin Reviews (AD-U5, Y65–Y67, Z60) | 5 | 5 | 0 | 0 |
| 12.7 Emails (Y87–Y94) | 8 | 6 | 1 | 1 |
| **Total** | **46** | **38** | **5** | **3** |

The money side is right: every dispute outcome (reject, full refund paid by the hotel or by BookDan, part refund paid by either, relocation restored or refunded) gives the guest and the hotel the right amounts. Suspending, reinstating and signing out a person works at once, and hiding or showing a review works. The problems were a limit that stopped a guest from asking for help, part refunds that could add up to a full refund, missing names in Admin Users, a wrong email sentence, and small things the guest reads.

### Where this was tested
- The guest app in a browser (Expo web, phone size), signed in as made-up guests (day12-guest, day12-help), against the **local test server**. **The live website was not signed in to or changed.**
- The admin pages at localhost:8080/admin, signed in as the local admin. The hotel side (review replies) went through the hotel app's server calls as a made-up owner.
- Emails and phone alerts were read from the local server's log (subjects only). Payments used the local test gateway (no money moves). Checks marked * were simulated or partly checked.

## 2. Problems found

| # | Problem | How serious | Check |
|---|---|---|---|
| 1 | After a review was hidden or the hotel replied, the **hotel page kept showing the old reviews for up to an hour**, even after closing and opening the app. | Low | N2, N3 |
| 2 | Asking a question was refused with "too many requests" for a guest with only answered requests and disputes: the **limit counted disputes, requests BookDan opened, and requests already answered**. | High (a guest could not get help) | P1 |
| 3 | After sending a request, the message **"Sent. We answer here and by email." never showed**. | Low | P1 |
| 4 | Support could give **several part refunds that added up to the whole payment** (BD-HTHKZ6: 300 + 500 + 3,800 = all 4,600 ETB back) while the booking stayed confirmed and the hotel still expected the guest. | High (money) | AD-T3 |
| 5 | **Admin Users showed no names for guests**, and searching by name found nothing. | Medium | AD-U1, Y64 |
| 6 | Cancelling a **non-refundable** booking sent an email saying "It was too late for a refund". | Low | Y89 |

Found while testing (not one of the 46 checks):

| # | Problem | How serious |
|---|---|---|
| 7 | **"Withdraw this dispute" happened at once**, with no question, though it cannot be undone (no second dispute for that booking). | Medium |

## 3. Notes (passed, but worth improving)

- The admin support request page showed raw codes (`completed`, `not_as_described`, `relocation_refunded`) and dates like `2026-12-03`.
- Admin "Close without answering" closed at once, without asking.
- The goodwill box said "up to what was paid" and then refused the full amount.
- After posting a review, the booking timeline lost its dates until the page was reopened.
- "Contact the hotel to change or cancel" showed on a finished stay.
- The rating stars were read as "1", "2", … by a screen reader.
- "Based on 1 reviews".
- Money in support messages reads "ETB 1,000.00"; elsewhere "1,000 ETB".
- A receptionist removed from a team still shows as a receptionist, with no hotels, in Admin Users.
- On a narrow screen the admin top menu scrolls sideways (fine).

## 4. Results by check

### 12.1 Review and report a problem
| ID | Result | What happened |
|---|---|---|
| N1 | Pass | A finished stay (BD-PZLC9F) offers "Write a review"; 4 stars and text were posted and show on the booking. |
| N2 | **Fail** | The review showed on the hotel page only after up to an hour (old saved page). |
| N3 | Pass | The hotel's reply shows under the review (after the same delay). |
| N4 | Pass | A second review for the same stay is refused; a stay not finished has no review button. |
| N5 | Pass | "Report a problem" opens a dispute with a reason and text; the hotel's payment is held. |
| N6 | Pass | Too-short text is refused with a clear message. |
| N7 | Pass | Withdrawing puts the booking back (BD-CVQZT2), but with no question first (problem 7). |
| N8 | Pass | Only one dispute per booking. |
| N9 | Pass | A stay more than 14 days ago (BD-XBX4G6) can no longer be disputed. |
| Z55 | Skipped | Back button, Amharic, largest text, airplane mode: phone. |

### 12.2 Help and support
| ID | Result | What happened |
|---|---|---|
| P1 | **Fail** | The question was refused (limit, problem 2); "Sent…" never shows (problem 3). |
| P2 | Pass | Support's answer shows in the conversation; the email subject was logged. |
| P3 | Pass* | The push alert was logged; opening it on a phone is left for the phone. |
| P4 | Pass | The guest can reply; the request goes back to "Waiting for support". |
| P5 | Pass | Closing a question works; a closed request offers "New request". |
| P6 | Pass | Requests are private: another guest gets "not found". |
| P7 | Pass | Five waiting questions: the sixth is refused with a clear message (day12-help). |
| P8 | Pass | A request about a booking shows the booking reference. |
| Z56 | Skipped | Phone checks. |

### 12.3 Admin Support list
| ID | Result | What happened |
|---|---|---|
| AD-T1 | Pass | Filters by waiting/answered/closed and by kind. |
| AD-T2 | Pass | Answering emails the guest and moves the request to "Answered". |
| Y63 | Pass | Readable, but raw codes in the request page (note). |
| Z57 | Pass | Finance cannot open Support. |

### 12.4 Admin refunds, relocation, disputes
| ID | Result | What happened |
|---|---|---|
| AD-T3 | **Fail** | Part refunds could add up to the whole payment (problem 4). |
| AD-T4 | Pass | Relocation: restored → confirmed again (BD-AFJEBB); refunded → 2,300 ETB back (BD-ZHVWTU), out of the hotel's earnings. |
| AD-T5 | Pass | Every dispute outcome gives the right money (reject, full or part refund paid by the hotel or by BookDan). |
| Z58 | Pass | A guest cannot call the admin refund. |

### 12.5 Admin Users
| ID | Result | What happened |
|---|---|---|
| AD-U1 | **Fail** | Search by email works; by name finds nothing (problem 5). |
| AD-U2 | Pass | Suspending needs a reason and signs the person out at once (day12-help). |
| AD-U3 | Pass | Reinstating lets them sign in again; holds were released when suspended (BD-E3EJY9). |
| AD-U4 | Pass | "Sign out everywhere" works. |
| Y64 | Pass* | The list is readable but guest names are empty. |
| Z59 | Pass | Finance cannot open Users. |

### 12.6 Admin Reviews
| ID | Result | What happened |
|---|---|---|
| AD-U5 | Pass | Hiding a review needs a reason; it leaves the hotel page and the rating. |
| Y65 | Pass | A 2★ review (BD-A5L4F3) shows in the list and lowers the rating. |
| Y66 | Pass | Showing it again brings it back. |
| Y67 | Pass | Hidden twice; the last reason is kept. |
| Z60 | Pass | Only support and super admins can hide reviews. |

### 12.7 Emails
| ID | Result | What happened |
|---|---|---|
| Y87 | Pass | Support answer email. |
| Y88 | Pass | Booking confirmed email (receipt). |
| Y89 | **Fail** | Non-refundable cancellation email gives the wrong reason (problem 6). |
| Y90 | Pass | Refund email shows the amount. |
| Y91 | Pass | Hotel cancelled email. |
| Y92 | Pass* | Hotel application decision email checked in the code; no password or ID number in any email. |
| Y93 | Pass | Suspension email gives no internal reason. |
| Y94 | Skipped | Arrives in a real inbox, not spam: needs the live email service. |

## 5. Test data (local only)

- day12-guest@example.com ("Selam Twelve"): finished stays BD-PZLC9F, BD-CVQZT2, BD-A5L4F3, BD-YK3HZU, BD-FRTU6G, BD-K8N96Y, BD-2VYJBX, BD-XBX4G6; future BD-XYCLC4, BD-HTHKZ6, BD-KLHY93; relocation BD-AFJEBB, BD-ZHVWTU.
- day12-help@example.com ("Hana Help"): suspended and reinstated; hold BD-E3EJY9; 4 waiting questions.
