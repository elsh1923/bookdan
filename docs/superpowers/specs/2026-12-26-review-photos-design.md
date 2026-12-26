# Photos in guest reviews

## Why
Booking.com and MakeMyTrip show guests' own photos with reviews. BOOKADDIS does not. Photos help a new guest trust a hotel.

## Approaches considered
- **Show at once, admin removes bad ones.** No daily work, but a bad photo is public until someone removes it.
- **Admin approves first (chosen by the user).** Nothing is public until checked. Someone must check the queue.

## Rules
- Up to 3 photos per review. A rejected photo still counts, so it cannot be sent again and again.
- The review text and stars show at once, as before. Only photos wait.
- Public (hotel page, hotel portal, Partner app): approved photos of reviews that are not hidden. Nothing else.
- The guest sees each of their photos as waiting, shown or not accepted.
- Admin (super, support): queue of waiting photos; approve or reject; reject a shown photo later. Each decision is audited.
- A rejected photo's picture is deleted; the row stays.
- Server takes JPEG, PNG or WebP up to 10 MB, re-encodes (this drops location data), stores 1600 px and 640 px copies.
- Deleting a guest account deletes their review photos. Data export lists them.
- The guest is told the photos are public: no other people's faces, no ID documents.

## Interfaces
- `POST /v1/bookings/{id}/review/photos` `{ "image": "<base64>" }` returns the booking. 409 `PHOTO_LIMIT`; same picture twice is kept once.
- `GET /v1/review-photos/{photo}/{main|thumb}` public, approved only.
- `GET /v1/admin/review-photos`, `GET /v1/admin/review-photos/{photo}/{main|thumb}`, `POST .../approve`, `POST .../reject`.
- `booking.review.photos[]`: `{id, status: pending|approved|rejected, url, thumb}` (url and thumb only when approved).
- Hotel page and partner reviews: `photos[]`: `{url, thumb}`.
- Table `review_photos` (RLS on) in migration 00051.

## Build order (test first)
1. Migration, upload, public serving, admin queue, lists, account deletion and export, privacy text, openapi.
2. Domain schema and API client (http and mock).
3. Guest app: pick (expo-image-picker), send, status, view on hotel page. Bump the app version so an update with the new add-on never reaches an old build.
4. Partner app and hotel portal thumbnails; admin queue.

## Not doing
Video, captions, editing or cropping, guest deleting a sent photo (support rejects it), notifying the guest of a decision.
