# OYSTER app changes and setup notes

## Service Mode access change
- Removed the Service PIN prompt from the Service Mode page.
- Added a dedicated Service tab to the bottom navigation.
- Removed the Service PIN change form from Settings.
- App login is still required. Any account that can sign into the app can now access Service Mode; do not expose accounts to unauthorized users. The ESP32/firmware must enforce safety interlocks independently.

## Account setup and password recovery

See [OYSTER sign-in and password recovery](EMAIL_OTP_SETUP.md) for the current immediate signup and emailed password-reset flow.

## Wi-Fi / remote control status
The app can provision Wi-Fi credentials to the ESP32 over BLE and display Wi-Fi status reported by BLE. That is not the same as remote internet control. For remote telemetry/commands, the ESP32 firmware must securely post telemetry to the configured backend and poll/subscribe for authenticated commands, then acknowledge/reject them. The current firmware/backend pairing has not been verified end-to-end, so remote Wi-Fi control must be treated as **not complete** until tested.

## Validation
This source package has not yet been built or tested against a live Supabase project or physical ESP32. Test in a non-production environment first, and test output commands with actuator power isolated.
