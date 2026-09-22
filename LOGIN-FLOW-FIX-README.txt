PRAGATI MEDICAL STORE - LOGIN / DEACTIVATION ROOT-CAUSE FIX

Root cause:
The /api/auth/login SQL JSON_OBJECT did not include users.active, but the login handler later checked user.active. JSON parsing therefore produced undefined, Number(undefined) became NaN, and the condition Number(user.active)!==1 evaluated true for every account. Every successful password check was consequently reported as DEACTIVATED. The recovery endpoint correctly saw account_status=ACTIVE and returned "This account does not need recovery.", producing the exact screenshot behavior.

Permanent fix:
1. /api/auth/login now returns active and deactivatedAt explicitly.
2. Active account authentication requires active=1 and account_status=ACTIVE.
3. DEACTIVATED/PENDING_DELETION are the only normal recovery states.
4. /api/auth/account/recover now also checks the real active/deactivated state so state cannot disagree between login and recovery.
5. email-auth.js owns the single #sign-in handler and routes deactivated responses to the authoritative account lifecycle recovery flow.
6. app.js legacy localStorage password login handler was removed.
7. security-enhancements.js legacy localStorage deactivation writer and sign-in override were removed from the active flow.
8. account-lifecycle-final.js no longer installs a competing document-level #sign-in capture handler.
9. Account deactivation continues to write active=0 + account_status=DEACTIVATED + deactivated_at atomically.
10. Account recovery continues to write active=1 + account_status=ACTIVE and clears deactivation/deletion fields.

UI/design:
No HTML visual design, CSS, colors, typography, spacing, cards, tables, navigation or responsive layout was changed.

Validation:
- node --check server.js: PASS
- node --check app.js: PASS
- node --check email-auth.js: PASS
- node --check account-lifecycle-final.js: PASS
- node --check security-enhancements.js: PASS
- Active #sign-in assignment search: only email-auth.js remains.
- Legacy localStorage deactivation writer search: no active writer remains.
- Live MySQL test was not possible in this environment because the mysql client is not installed; no database data was changed by this fix.
