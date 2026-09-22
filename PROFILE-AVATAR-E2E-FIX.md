# Profile Avatar E2E Fix

Fixed the browser E2E assertion for profile initials. The application correctly uses first + last name initials (for example, `Suite Test Owner` => `SO`). The test incorrectly expected the first two name parts (`ST`). The E2E test now derives the expected initials from the actual authenticated user name and verifies the same first+last rule used by the UI.

No database/API/profile-photo behavior was weakened or bypassed. Upload/remove verification remains server/API/database-backed.
