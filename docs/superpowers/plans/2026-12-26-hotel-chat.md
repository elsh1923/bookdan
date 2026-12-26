# Guest and hotel chat: implementation plan

**Goal:** guests and hotel staff write to each other about an accepted booking.

**Spec:** [docs/superpowers/specs/2026-12-26-hotel-chat-design.md](../specs/2026-12-26-hotel-chat-design.md)

**Architecture:** one table `booking_messages`; guest, partner and admin routes beside the existing booking routes; clients poll the open chat.

**Constraints:** RLS on the new table; 500 letters; 100 messages a side; 10-second repeat window; 3 days after check-out;
notifications never carry the message; text is inserted as text, never markup; no commits (the owner commits).

## Review focus
1. Writing before the hotel accepts, or after cancelling or 3 days past check-out: refused (409 `CHAT_CLOSED`).
2. Another guest or another hotel's staff asking for a chat: 404.
3. 500 Amharic letters accepted, 501 refused.
4. A double tap: one message.
5. Account deletion blanks the guest's words; the export has them before that.

## Tasks
- [ ] **1. Server.** `db/migrations/00050_booking_messages.sql`, `internal/api/chat.go`, `internal/api/chat_test.go`.
  - `GET|POST /v1/bookings/{id}/messages`, `GET|POST /v1/partner/bookings/{id}/messages`, `GET /v1/admin/bookings/{id}/messages`.
  - Answer: `{can_send, messages: [{from_hotel, body, created_at}]}`. POST body: `{message}`.
  - `unread_messages` on the guest's booking and on partner bookings; `messages` count on admin bookings.
  - `accounts.go` (delete, export), `api/openapi.yaml`, privacy text.
- [ ] **2. Shared client.** `packages/domain` types and schemas, `packages/api-client` calls, `packages/i18n` en + am, a shared chat view in `packages/ui`.
- [ ] **3. Guest app.** `apps/guest/app/chat/[id].tsx`, button on the booking screen beside "Call the hotel", notification tap opens the chat.
- [ ] **4. Partner app.** Chat screen, button with unread count on the booking card, notification tap.
- [ ] **5. Web.** Hotel website: chat panel and unread count. Admin page: read a booking's chat.
- [ ] **6. Verify.** `go test ./...`, `npm test`, `npm run typecheck`, then both sides on screen.
