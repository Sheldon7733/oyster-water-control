# OYSTER Wi-Fi and remote-control status

## What currently works in the app code
- BLE discovery and pairing in a compatible secure browser.
- Reads device info and listens for status notifications on the OYSTER BLE service.
- Sends Wi-Fi SSID/password over BLE and waits for a Wi-Fi confirmation notification.
- Sends Start/Stop/Clean and individual technician output commands directly over BLE.
- Cloud-mode frontend reads device/status/alarms/commands tables and queues commands, subject to database policies.
- Email sign-up, confirmation resend, Google sign-in, and password visibility controls are implemented in the UI; actual email delivery depends on the Supabase Auth email provider, templates, URL configuration, and quotas.

## What is not yet proven / not complete
- Wi-Fi association is not the same as remote control.
- The project README explicitly requires a device-authenticated endpoint for ESP32 status/alarms, pending command retrieval, and acknowledgements. Matching ESP32 firmware must implement it.
- No working deployed endpoint, per-device secret provisioning flow, or verified ESP32 cloud polling/acknowledgement path is included in this repository snapshot.
- The browser app cannot safely control hardware over Wi-Fi merely because the ESP32 has an IP address.
- PIN `1234` is a first-credential default only; it does not override a previously saved PIN or missing technician role.

## Required before remote Wi-Fi control
1. Confirm the actual Supabase schema/RLS policies and apply migrations to the intended project.
2. Add a server-side authenticated device API with per-device credentials; keep secrets out of frontend code.
3. Update and flash ESP32 firmware to post real telemetry, poll for commands, and acknowledge/reject them.
4. Make sure firmware independently enforces command expiry, STOP priority, output interlocks, and local E-stop priority.
5. Test end-to-end on a bench with actuator power isolated before field operation.

## Test commands
From the project directory, install dependencies using the repository's lockfile, then run `npm test`, `npm run lint`, and `npm run build` (or the equivalent package manager used by the project). Passing frontend tests does not prove cloud endpoints, email delivery, or hardware behavior.
