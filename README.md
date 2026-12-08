# BookDan

Hotel and guesthouse booking for Ethiopia. Guests find a stay, pay with Chapa (Telebirr, CBE Birr, M-Pesa, bank or card) or at the hotel, and get a voucher that works offline. Hotels answer each request within 15 minutes, check guests in by QR code or PIN, and see what they are owed.

The project has five parts, all in this repository:

| Part | Who uses it | Where |
|------|-------------|-------|
| **Guest app** (Android, iOS) | Travellers | `frontend/apps/guest` |
| **Partner app** (Android, iOS) | Hotel owners and receptionists | `frontend/apps/partner` |
| **Hotel portal** (web) | Hotel owners: rooms, prices, photos, staff, bookings | `/hotel`, served by the API |
| **Admin page** (web) | BookDan staff: hotels, money, support, disputes, settings | `/admin`, served by the API |
| **API** (Go + PostgreSQL) | All of the above; also `/apply` (hotel sign-up form), `/privacy` and `/terms` | `backend/` |

Live server: `https://bookdan.onrender.com` (the API, the portal, the admin page and the legal pages).

## Status (8 December 2026)

The whole booking journey is built and runs on the real server. A 14-day test plan finished on 8 December 2026:

- **525** planned checks: **443** passed, **51** problems found and fixed, **65** left. Most of the 65 can only be done on a real phone or with live payment, SMS and push accounts.
- Server tests: `go test ./...` passes.
- **Before publishing:** the open business and legal decisions are in `docs/BookDan-Mobile-App-Business-Logic.pdf`, section 5. The checks still to do on a phone are in `docs/BookDan-Phone-Checks-Left.md`.

**What works today**

- **Guest app:** sign-in by phone or email code, with accounts that can be merged.
  - Finding a stay: search with suggestions and near me; filters, sorting and a map; hotel pages with rooms, reviews and directions.
  - Booking: checkout with coupons and member discounts, a 15-minute hold, Chapa or pay at the hotel, and an offline voucher.
  - After booking: cancel with refund, change dates once, reviews, disputes and support chat.
  - Settings: display currencies, English and Amharic, update notices.
- **Partner app:** a request inbox with an answer countdown and alerts, accept or decline with a reason, and QR or PIN check-in.
  - Rooms: a chart of free rooms, plus walk-ins and blocks.
  - Bookings: no-show, cancel or "cannot host", the guest's ID reveal (logged), and the hotel's side of a dispute.
  - Owners only: earnings, monthly statements and replies to reviews.
  - Support chat and an alert checklist.
- **Hotel portal:** hotel details, rooms and prices, photos, a calendar, bookings, staff, alerts, earnings and statements, review replies, and support.
- **Admin page:**
  - Hotels and applications, guests, payment problems, refunds and payouts.
  - Disputes, relocations, support, coupons, loyalty and currency rates.
  - Analytics, call counts, the activity log, and admin accounts with roles and two-step sign-in.
- **Server:**
  - Money is held in santim in a balanced ledger.
  - Every request can be retried safely.
  - Payment callbacks are signed, and vouchers are signed so they can be checked offline.
  - ID numbers are encrypted.
  - Expired holds and unanswered requests close automatically, with refunds.

**Not built yet**

- Statement export (the app shares text only).
- Disputes, "cannot host" and voucher checks in the hotel portal.
- A sound for new requests in the hotel portal.
- Booking search in the admin page.
- Per-hotel commission and seasonal prices.
- iPhone push notifications (push is set up for Android only).

## Business rules at a glance

| Rule | Value |
|------|-------|
| Price quote valid | 10 minutes |
| Hold while the guest pays | 15 minutes |
| Hotel must answer | 15 minutes after payment (owners emailed 5 minutes before; no answer = declined and refunded) |
| Stay | 1–9 rooms, 1–30 nights, up to 365 days ahead |
| Free cancellation | Until 48 h before 12:00 on the check-in day; cancelling is possible until 06:00 on the check-out day |
| Non-refundable rate | No refund once the hotel has confirmed |
| Date change | Once, refundable bookings without a coupon, at least 48 h before check-in |
| Dispute | From check-in until 14 days after check-out, once per booking |
| Check-in PIN | 4 digits, 5 tries, then locked for 30 minutes |
| Charges (to confirm) | VAT 15%, service 0%, full payment up front, commission 15% + VAT |
| Loyalty | 1 / 3 / 6 hotels stayed → 3% / 5% / 8% off online payments; not with a coupon |
| Sign-in code | 6 digits, valid 5 minutes, 5 per number or email per 10 minutes |

Every rule, screen and message is described in `docs/BookDan-Mobile-App-Business-Logic.pdf`.

## Run it on your computer

You need **Go 1.26+** and **Node.js 22+**. Nothing else: the dev server downloads its own PostgreSQL.

**1. Start the backend** (private database, demo hotels, API on port 8080):

```bash
cd backend
go run ./cmd/devserver
```

- Guest sign-in: any email or `+2519…` number, code `123456`.
- Partner app sign-in: `owner@bookdan.test`, code `123456`.
- Hotel portal: `http://localhost:8080/hotel` (same owner sign-in).
- Admin page: `http://localhost:8080/admin`, signed in with `admin@bookdan.test` and the local development password set in `cmd/devserver`.
- Payments open a test page (Approve or Decline). Codes, emails and alerts are printed in the server window. No real money or messages.

**2. Start the apps**

```bash
cd frontend
npm install
npm run guest        # guest app
npm run partner      # partner app
```

To make the apps use your local server, create `frontend/apps/guest/.env.local` and `frontend/apps/partner/.env.local`:

```
EXPO_PUBLIC_API_MODE=http
EXPO_PUBLIC_API_URL=http://localhost:8080
```

On a real phone use your computer's Wi-Fi address instead of `localhost` (for example `http://192.168.1.20:8080`), and allow port 8080 through the firewall. Without the file, the apps run on a built-in simulator and show a **SIMULATED** label.

## Tests

```bash
cd backend
go vet ./...
go test ./...            # end-to-end API tests on an embedded PostgreSQL

cd ../frontend
npm test                 # shared domain rules
npm run typecheck
```

## Going live

- **Server:** `backend/Dockerfile` builds the API and the migration tool. It runs on Render; run `/migrate up` before each release.
- **Production refuses to start** unless all of these are set:
  - Demo mode is off.
  - `DATABASE_URL`, plus `JWT_SECRET` (32+ characters), `ID_ENCRYPTION_KEY` and `VOUCHER_SIGNING_SEED`.
  - A live Chapa key.
  - An https `PUBLIC_URL`.
  - A decided sign-in code sender.
- **Outside services** (each chosen by a setting):

  | Service | Setting | Choices |
  |---------|---------|---------|
  | Payments | `PAYMENT_PROVIDER` | `chapa` |
  | Email | `EMAIL_PROVIDER` | `brevo` or `smtp` |
  | SMS codes | `OTP_PROVIDER` | `africastalking`, `twilio` or `off` (email only) |
  | Push | `PUSH_PROVIDER` | `fcm` (Firebase) |

  Setup guides: `docs/sms-setup.md` and `docs/push-notifications-setup.md`.
- **Still to set on the server:**
  - `SUPPORT_EMAIL`.
  - `ID_RETENTION_DAYS` (0 = ID numbers kept until the guest removes them).
  - The confirmed money settings.
- **Apps:** build with EAS from each app folder. The `preview` (APK) and `production` (app bundle) profiles already point at `https://bookdan.onrender.com`.

  ```bash
  cd frontend/apps/guest      # or frontend/apps/partner
  eas build --profile production --platform android
  ```

  App ids: `et.bookdan.guest` and `et.bookdan.partner`, version 0.2.0. Small fixes can ship as over-the-air updates (`eas update`); the apps show "A new version is ready". The server can force an upgrade by raising the minimum app version.

## Repository layout

```
backend/
  cmd/api/            the API server
  cmd/migrate/        database migrations (up, status, seed for development)
  cmd/devserver/      the whole backend on your computer with demo data
  internal/api/       endpoints, payments, alerts, background jobs, and the web pages
                      (adminui/, hotelui/, applyui/)
  internal/config/    settings and the production start-up checks
  internal/server/    router, middleware, /privacy and /terms
  db/                 migrations, seed data, queries
  api/openapi.yaml    API contract
  docs/               design, database, going live
frontend/
  apps/guest/         guest app (Expo Router)
  apps/partner/       partner app (Expo Router)
  packages/domain/    shared rules: money in santim, dates in Addis Ababa time, offline voucher check, schemas
  packages/i18n/      English and Amharic (943 messages each)
  packages/ui/        theme and shared components
  packages/api-client/ HTTP client and the built-in simulator
docs/                 test plans, daily test reports, launch and approval reports
```

## Documents

| Document | What it is for |
|----------|----------------|
| `docs/BookDan-Mobile-App-Business-Logic.pdf` | Every screen, rule and message of both apps, with the decisions needed before publishing |
| `docs/BookDan-Launch-Readiness-Report.pdf` | Progress, what is left, and all tested scenarios |
| `docs/BookDan-Scenarios-For-Approval.pdf` / `.csv` | The scenarios for sign-off |
| `docs/BookDan-2-Week-Test-Plan.md` and `docs/BookDan-Day*-Test-Report.md` | The test plan and the result of each day |
| `docs/BookDan-Phone-Checks-Left.md` | Checks that need a real phone |
| `docs/BookDan-Unfinished-Features-Report.md` | Features not built yet |
| `backend/docs/design.md`, `backend/docs/database.md` | Data model, security and database |
| `backend/docs/going-live.md` | Running the real backend |

`.env` files are git-ignored and hold secrets: never commit them.
