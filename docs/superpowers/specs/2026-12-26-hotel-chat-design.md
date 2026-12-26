# Guest and hotel chat

Approved 2026-12-26 ("Typed chat, as described").

## Why
Guests can only phone a hotel. Booking.com and MakeMyTrip let them write. The accept step stays as it is.

## What it does
- One chat for each booking, between the guest and the hotel's staff.
- A side may write once the hotel has accepted (`CONFIRMED`, `CHECKED_IN`, `COMPLETED`) and until 3 days after check-out (Addis date).
  Before that, and after a cancellation, no-show, relocation or dispute, nothing new can be written; what was written stays readable.
  Relocations and disputes go through BOOKADDIS support.
- Text only, at most 500 letters. At most 100 messages from each side for one booking. The same words sent again within 10 seconds are
  kept once (a double tap or a retry on a weak connection).
- The other side gets a phone notification that names the hotel or the guest, never the message itself (lock screens).
- Booking lists show how many messages are unread. The hotel website has no phone notification, so this is how it shows them.
- Ready-made sentences in the app's language fill the box; the person still presses Send.
- The chat screen says BOOKADDIS can read it if there is a complaint. Admins with the support role can read it; each read is recorded.
- Deleting a guest account replaces the guest's words with "[deleted]". The data export includes the chat.

## Not doing
Photos, voice, typing indicators, read receipts, live connections (the open screen asks again every few seconds), email copies,
offline sending.

## Approaches
1. **A table of booking messages (chosen).** One row per message, tied to the booking. Simple rules, access follows the booking.
2. Reuse help requests. They are one person to support, with subjects, open/answered states and staff emails; bending them to
   guest-to-hotel would complicate both.
3. A chat service (e.g. Stream). Ready-made screens, but a monthly cost and guests' messages held by another company.
