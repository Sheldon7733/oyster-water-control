# OYSTER app changes and setup notes

## Service Mode access change
- Removed the Service PIN prompt from the Service Mode page.
- Added a dedicated Service tab to the bottom navigation.
- Removed the Service PIN change form from Settings.
- App login is still required. Any account that can sign into the app can now access Service Mode; do not expose accounts to unauthorized users. The ESP32/firmware must enforce safety interlocks independently.

## Email confirmation: why a link may not arrive
The current app uses Supabase Auth `signUp` and requests a **confirmation link**, not a numeric verification code. The frontend alone cannot make Supabase deliver email. Check the Supabase project used by the app:

1. Authentication > Providers > Email: confirm email sign-up/confirmation settings.
2. Authentication > SMTP Settings: configure a real SMTP provider and verified sender/domain for reliable delivery. Supabase's default email service is restricted and is not intended for reliable production delivery.
3. Authentication > URL Configuration: set the Site URL to the actual published app URL and add the Lovable preview URL and published URL to allowed Redirect URLs. The app currently sets `emailRedirectTo` to `window.location.origin`, so the current origin must be allowed.
4. Authentication > Logs: inspect signup/resend events and errors. Also check spam/junk, recipient address spelling, provider suppression/bounce lists, and rate limits.
5. After changing settings, create a fresh test account or use Resend confirmation. A successful API response only means Supabase accepted the request; it does not prove the email reached the inbox.

## Wi-Fi / remote control status
The app can provision Wi-Fi credentials to the ESP32 over BLE and display Wi-Fi status reported by BLE. That is not the same as remote internet control. For remote telemetry/commands, the ESP32 firmware must securely post telemetry to the configured backend and poll/subscribe for authenticated commands, then acknowledge/reject them. The current firmware/backend pairing has not been verified end-to-end, so remote Wi-Fi control must be treated as **not complete** until tested.

## Validation
This source package has not yet been built or tested against a live Supabase project or physical ESP32. Test in a non-production environment first, and test output commands with actuator power isolated.
