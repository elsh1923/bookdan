# BookDan: Day 4 test report

**Date:** 1 December 2026
**Written for:** non-technical readers
**What was tested:** the guest app: first launch, updates and offline, sign-in, sign-in methods, home and currency.

## Update: all 6 problems fixed and re-tested

The same day, the six problems in section 2 and the items in section 3 were fixed and re-tested in the browser on the local test server. All automated tests and the code checks of both apps pass. **The fixes reach the live server after the code is pushed, and phones after an app update is published.**

| Check | What changed | Re-test |
|---|---|---|
| B8 | Signing out now clears saved hotels, recently viewed, recent searches and the typed name. Hotels saved before signing in still move into the account. If a sign-in expires and a different person signs in, the old lists are dropped. | Pass (recent searches and the typed name checked in the code only) |
| C3 | "Use my location" asks for the location straight away and lists the nearest hotels | Pass* (location imitated) |
| C5 | Signed out, Profile shows a "Member rewards" card that opens sign-in | Pass |
| A6 | Home shows "Showing saved results" with "Try again", which clears once the server is back | Pass* (server stopped) |
| Z15 | The merge question is in the app's language, with the number of bookings | Fault fixed. The phone parts of this check are still to do. |
| Z17 | Currency names are in Amharic, and can be searched in Amharic | Fault fixed. The phone parts of this check are still to do. |

**Section 3 items:** Home shows 2 guests, sold-out hotels are marked, the name reads "BookDan", the "1 more hotel" and account wording are corrected, a "Send a new code" button was added, and check C10 was reworded in both test plans.

**Result now: 36 passed, 0 failed, 10 skipped.** The new Amharic wording needs a check by a native speaker.

*The sections below describe the first test run, before these fixes.*

## 1. Summary

| Page | Checks | Passed | Failed | Skipped |
|---|---|---|---|---|
| 4.1 Loading and welcome screen | 7 | 6 | 0 | 1 |
| 4.2 Updates and starting offline | 4 | 1 | 1 | 2 |
| 4.3 Sign in | 11 | 8 | 1 | 2 |
| 4.4 Sign-in methods | 7 | 5 | 1 | 1 |
| 4.5 Home | 11 | 7 | 2 | 2 |
| 4.6 Currency | 6 | 5 | 1 | 0 |
| **Total** | **46** | **32** | **6** | **8** |

One failure is serious (B8, privacy). The other five are small. The local test server recorded no errors.

### Where this was tested
- In a **web browser** on this computer, at phone size, against the **local test server** with made-up data. **The live website was not signed in to or changed.**
- This is **not a test on a real phone.** The 8 skipped checks, and the checks marked * below, should be repeated on an Android phone.

## 2. Problems found

| # | Problem | How serious | Check |
|---|---|---|---|
| 1 | **After signing out, the next person sees the previous guest's saved hotels, and they are copied into that person's account.** Tested: guest A saved a hotel and signed out. A new guest signed in on the same phone, and the hotel appeared in the new account. "Recently viewed" also stays. From the code, recent searches and the name typed at checkout are not cleared either. | **High** | B8 |
| 2 | **"Use my location" on Home does not use the location.** It only opens the search screen, where the guest must tap "Use my location" again. | Medium | C3 |
| 3 | **"Member rewards" leads nowhere useful when signed out.** It opens Profile, which says nothing about rewards. | Low | C5 |
| 4 | **Home does not say it is offline.** It shows saved hotels and prices with no "Showing saved results" notice and no "Try again". Search results and My bookings do show a message. | Low | A6 |
| 5 | **One English message in the Amharic app.** The question asked before merging two accounts is written by the server in English only. Found from the code and the English screen. | Low | Z15 |
| 6 | **Currency names stay in English in Amharic** (for example "US Dollar"), on the welcome screen, Profile and Currency. Only the birr is translated. | Low | Z17 |

## 3. Other things noticed (not counted as failures)

| Where | What |
|---|---|
| Home | The search card says **Guests 1**, but the search screen it opens starts with **2 adults**. |
| Home | A hotel that is **sold out tonight** is shown with a price and no "sold out" mark. The guest finds out on the hotel page. |
| Home | The name is written **"Bookdan"**. Elsewhere it is "BookDan". |
| Profile | **"1 more hotels to reach Bronze"** should read "1 more hotel". |
| My bookings, signed out | It says bookings are "tied to your **phone number**", also for guests who use email. |
| Sign in | After five wrong codes the code is cancelled, but the message still says only "Try again". There is no "Send a new code" button; the guest must tap "Use a different email". |
| Test plan, C10 | Home cards have no "rooms left" or "best price" badges. These appear on Search results. The plan's wording should be corrected. |

## 4. Results, check by check

\* means simulated or partly checked: see section 5.

| ID | What was checked | Result |
|---|---|---|
| A1 | First opening shows the welcome screen | Pass* |
| A2 | Amharic, with Ethiopian dates in the calendar | Pass |
| A3 | Choose a currency from the welcome screen | Pass |
| A4 | Reopening goes straight to Home, same language | Pass* |
| Y4 | City cards and three promises in both languages | Pass |
| Y5 | No "Demo" text or buttons | Pass* |
| Z12 | General checks: welcome | Skipped (phone) |
| A5 | "A new version is ready" banner | Skipped (phone) |
| A6 | Opening with no connection | **Fail*** |
| X17 | "Please update BookDan" screen | Pass* |
| Z13 | General checks: updates and offline | Skipped (phone) |
| B1 | Email code is requested | Pass* |
| B2 | Right code signs in and returns to checkout | Pass |
| B3 | Wrong code refused; five tries cancel it | Pass |
| B4 | Invalid email refused, nothing sent | Pass |
| B5 | Sixth code request within 10 minutes refused | Pass |
| B6 | Phone sign-in switched off | Skipped (cannot switch off on the test server; its automatic test passes) |
| B7 | Code older than 5 minutes refused | Pass |
| B8 | Sign out removes the guest's details | **Fail** |
| B9 | Sign-in renews silently | Pass* |
| B10 | Same email on a second phone | Pass* |
| Z14 | General checks: sign in | Skipped (phone) |
| X18 | Sign-in methods page | Pass |
| X19 | Add a second method, wrong code first | Pass |
| X20 | Adding a phone when text messages are off | Skipped (same reason as B6) |
| X21 | Merge with another guest account | Pass |
| X22 | Hotel or admin account cannot be merged | Pass |
| X23 | Sign in with the newly added method | Pass |
| Z15 | General checks: sign-in methods | **Fail** |
| C1 | Home header and search card | Pass |
| C2 | Every search card field opens search | Pass |
| C3 | Three quick buttons | **Fail** |
| C4 | Hotel, Guesthouse, Lodge, Resort filters | Pass |
| C5 | Offer cards | **Fail** |
| C6 | Featured hotels and "See all" | Pass |
| C7 | "Why book with BookDan" | Pass |
| C8 | Recently viewed, newest first | Pass |
| C9 | More stays, pull to refresh | Skipped (pull to refresh needs a phone; the list shows) |
| C10 | Heart saves and unsaves | Pass |
| Z16 | General checks: Home | Skipped (phone) |
| Y6 | Birr by default, other currencies listed | Pass |
| Y7 | Currency search | Pass |
| Y8 | US dollars as a guide; birr charged | Pass |
| Y9 | Back to birr | Pass |
| Y10 | Rate source named; missing rates explained | Pass |
| Z17 | General checks: currency | **Fail** |

## 5. What was simulated

| Check | How |
|---|---|
| A1 | The welcome screen was seen. The short loading screen was not observed. |
| A4 | The page was reloaded instead of closing the app. |
| A6 | The test server was stopped instead of using airplane mode. |
| X17 | The test server was set to require a newer version. |
| Y5 | Checked on the test version, not the published app. |
| B1 | No real email was sent. The test server uses a fixed test code. |
| B9 | The sign-in pass was deliberately spoiled, and the app renewed it. |
| B10 | The second phone was imitated by sending the same requests to the server. |

## 6. Recommended next steps

1. Fix problem 1 before real guests use the app.
2. Fix problems 2 to 6, and the wording items in section 3. They are small changes.
3. Publish the app update, then run on a phone: A5, C9, Z12 to Z17, and quickly repeat the checks marked *.
4. Continue with Day 5: search, results, map and hotel page.

## 7. Test data left on the local server

Test guests (day4-guest-a, +251912340041, +251912340042) and their saved hotels. The earlier demo guest ui1793089014344 was merged into +251912340042, including its booking. All of this exists only on this computer.
