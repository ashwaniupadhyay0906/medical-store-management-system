# External Login Setup

The login page is provider-ready. Add the following values only to `.env`; never place secrets in frontend JavaScript or share them publicly.

## Google

Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` after creating a Web OAuth client. The final public domain callback must be added before enabling Google sign-in.

## Microsoft

Set `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET` after registering an application in Microsoft Entra ID.

## Apple

Set `APPLE_SERVICE_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, and `APPLE_PRIVATE_KEY` after joining the Apple Developer Program.

## Phone OTP

Set `MSG91_AUTH_KEY` and `MSG91_TEMPLATE_ID` after creating an MSG91 OTP template. SMS delivery is a paid external service.

## Email OTP

Set `RESEND_API_KEY` and `EMAIL_FROM`. For local testing, set `EMAIL_OTP_DEBUG=true`; this must be false in production.
