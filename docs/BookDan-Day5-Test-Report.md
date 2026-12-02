# BookDan: Day 5 test report

**Date:** 2 December 2026
**Written for:** non-technical readers
**What was tested:** the guest app: search, results with filters, sort and map, and the hotel page.

## Update: both problems and the small items fixed and re-tested

The same day, both problems below and these small items were fixed and re-tested in the browser on the local test server. The code checks of both apps and the 44 app tests pass. **The fixes reach phones after an app update is published.**

| Check | What changed | Re-test |
|---|---|---|
| D4 | "A stay can be up to 30 nights." now shows in red when the stay is cut to 30 nights | Pass |
| F2 | The small-picture strip in the full-screen gallery is now small, with a normal frame | Pass (the swiping is still to try on a phone) |
| E1 | Result cards say "from" before the price | Pass |
| Saved tab | The price reads "1,750 ETB per night" | Pass |
| Recent searches | "Clear" is now a button for screen readers | Fixed in the code |
| Test plan X26 | The wording now matches the app: tapping a date opens the hotel with those dates | Done |

**Not changed:** the landmark search on the local test server (needs the live server, check D2), Amharic area and house-rule text (hotels type these in English), and the map's use of unpkg.com.

**Result now: 39 passed, 0 failed, 11 skipped.**

*The sections below describe the first test run, before these fixes.*

## 1. Summary

| Page | Checks | Passed | Failed | Skipped |
|---|---|---|---|---|
| 5.1 Search | 14 | 11 | 1 | 2 |
| 5.2 Results, filters, sort and map | 14 | 13 | 0 | 1 |
| 5.3 Hotel page | 22 | 13 | 1 | 8 |
| **Total** | **50** | **37** | **2** | **11** |

The two failures are small. The 11 skipped checks need your phone, the live server or reviews that do not exist yet. They are listed in [BookDan-Phone-Checks-Left.md](BookDan-Phone-Checks-Left.md).

### Where this was tested
- In a web browser at phone size, against the **local test server** with made-up hotels. **The live website was not signed in to or changed.**
- This is **not a test on a real phone.** Checks marked * were simulated or only partly checked (section 5).

## 2. Problems found

| # | Problem | How serious | Check |
|---|---|---|---|
| 1 | **The message "A stay can be up to 30 nights." never appears.** If a guest picks a check-out more than 30 nights away, the app quietly shortens the stay to 30 nights and the heading just says "Tap your check-in day". | Low | D4 |
| 2 | **The photo strip at the bottom of the full-screen gallery looks wrong.** The small picture of the photo being shown is drawn as a tall white frame, much taller than the picture. | Low | F2 |

## 3. Other things noticed (not counted as failures)

| Where | What |
|---|---|
| Search by landmark | On the local test server, **"Meskel Square" and "Bole Airport" (two of the popular places) find no hotels**, even though hotels are close by. Searching by landmark within 3 km only works on a database with the map add-on (PostGIS), which the local test database does not have. **This must be checked on the live server (check D2).** |
| Results | The price says "1,601 ETB per night" with no "from". |
| Saved tab | The price reads "1,601 ETB night" (the word "per" is missing). |
| Search, Recent searches | "Clear" is not announced as a button by screen readers. |
| Amharic | Area and city names, addresses and house rules stay in English, because hotels enter them in English. Only the description and the directions have an Amharic field. |
| Map | The map page loads its software from unpkg.com and its pictures from OpenStreetMap. If either is down or blocked, the map is empty. |
| Test plan | X26 says tapping a suggested date "updates the search". The app opens the hotel with those dates, as E5 and F13 say. The wording of X26 should match. |
| Test data | No hotel has reviews, and none has more than a few amenities, so the review checks (F10, Y21) and "View all (n)" could not be tried. Piassa Heritage Inn has no rooms on any date. |

## 4. Results, check by check

\* means simulated or partly checked: see section 5.

| ID | What was checked | Result |
|---|---|---|
| D1 | Suggestions while typing; tapping a hotel opens it | Pass |
| D2 | Hotels near a landmark, with distance | Skipped (live server) |
| D3 | "Use my location": nearest first | Pass* |
| D4 | Date picker: past days, 30-night limit | **Fail** |
| D5 | Dates and nights on the search card | Pass |
| D6 | Rooms and adults counters | Pass |
| D7 | Child added | Pass |
| D8 | Recent searches, up to 6 | Pass |
| D9 | Popular places keep dates and guests | Pass |
| X24 | 2 rooms with adults and children | Pass |
| X25 | Recent searches reused and cleared | Pass |
| Y11 | Popular places and areas run a search | Pass* |
| Y12 | Check-in then check-out in the calendar | Pass |
| Z18 | General checks: search | Skipped (phone) |
| E1 | Result cards | Pass |
| E2 | Sort options | Pass |
| E3 | Filters, count, Reset | Pass |
| E4 | Full hotel marked "Sold out for these dates" | Pass |
| E5 | "Other dates that work" | Pass |
| E6 | No stays found | Pass |
| E7 | Map with prices | Pass* |
| E8 | No internet | Pass* |
| E9 | Heart saves a hotel | Pass |
| X26 | Other dates for a full hotel | Pass* |
| Y13 | Every filter, then Reset | Pass |
| Y14 | List and map, tap a price | Pass* |
| Y15 | "Lowest price", "Only n left", distance | Pass |
| Z19 | General checks: results | Skipped (phone) |
| F1 | Hotel page header, gallery, price bar | Pass |
| F2 | Full-screen gallery | **Fail** |
| F3 | Share | Skipped (phone) |
| F4 | Tabs; "View all" | Pass |
| F5 | "How to find us", in Amharic too | Pass |
| F6 | Open in Maps | Skipped (phone) |
| F7 | No phone number before booking | Pass |
| F8 | Rooms and their options | Pass |
| F9 | Room photos | Pass |
| F10 | Reviews | Skipped (no reviews yet) |
| F11 | "Replies in about n min" | Pass* |
| F12 | Select room goes to sign-in, then checkout | Pass |
| F13 | Hotel opens with the other dates | Pass |
| HX1 | Tabs jump to the right part | Pass* |
| HX2 | Swipe through every photo | Skipped (phone) |
| Y16 | Share to yourself | Skipped (phone) |
| Y17 | Heart on the hotel page | Pass |
| Y18 | Verified badge explained | Pass |
| Y19 | Reply time, times, "Sleeps", taxes | Pass |
| Y20 | Location block and Open in Maps | Skipped (phone) |
| Y21 | Reviews: "Verified stay", reply | Skipped (no reviews yet) |
| Z20 | General checks: hotel page | Skipped (phone) |

## 5. What was simulated

| Check | How |
|---|---|
| D3 | The browser's location answer was imitated. Refusing was not tried. |
| Y11 | Tapping runs the search; the landmark results need the live server. |
| E7, Y14 | The map ran in the browser. The phone uses a different map window that needs the newest app build. |
| E8 | The test server was stopped, in Day 4. |
| X26 | Tapping a date opens the hotel; the wording of the check differs. |
| F11 | Shown for a hotel with answered requests; the "three answers" rule was not tried. |
| HX1 | The page moved to the right part. The sliding animation was not seen. |
| E4, E5 | One hotel was made full by holding its only room for a made-up guest. The hold ends by itself. |

## 6. Recommended next steps

1. Fix problems 1 and 2.
2. On the live server or your phone, check that "Meskel Square" and "Bole Airport" find hotels (D2).
3. Continue with Day 6: checkout, your details, coupons and paying.

## 7. Test data left on the local server

A made-up guest (day5-guest@example.com) holding the one room of "QA Last Room Guesthouse" on 20 to 22 December, until the hold ends. It exists only on this computer.
