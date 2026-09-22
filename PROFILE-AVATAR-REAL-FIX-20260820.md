# Profile Avatar Real Fix — 20 Aug 2026

## Required behavior
- No uploaded profile photo: first letter of first name + first letter of surname/last name.
- `Ashwani Upadhyay` => `AU`.
- Uploaded profile photo: the uploaded server image is shown in header, profile menu, Shop & User Profile, dashboard profile and account footer.
- Removed/broken/stale photo: initials return automatically.
- Broken `<img>` alt text is never shown as the avatar.

## Persistence
- Profile photos are uploaded through `POST /api/uploads`.
- The selected URL is persisted through `POST /api/profile-photo` into MySQL.
- Removing the photo clears both `users.profile_photo_url` and `shops.profile_photo_url` through `DELETE /api/profile-photo`.
- The physical uploaded file is removed on a best-effort basis after the DB is cleared.
- When the database has no profile photo, old localStorage photo values are no longer resurrected.

## UI preservation
No existing page layout, footer structure, colors or profile controls were intentionally redesigned. The fix centralizes avatar rendering and upload persistence only.
