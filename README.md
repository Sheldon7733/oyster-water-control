# OYSTER — Greywater Recycling System app

Phone-first controller: sign in, connect a unit, Home (Start/Stop/Clean), Alerts, Settings, Service Mode.

## What is real
- Accounts and sign-in remain on the existing Lovable Cloud auth backend.
- Bluetooth pairing, live status, direct Start/Stop/Clean controls, and Wi-Fi provisioning over BLE.
- A separate Supabase project hosts the device API, device credentials, telemetry, alarms and cloud command queue.
- Device API bridge implementation and setup/safety notes: [docs/CLOUD_BRIDGE_SETUP.md](docs/CLOUD_BRIDGE_SETUP.md).

## Important connection distinction
- **Direct Bluetooth:** Works only while the browser is connected to the ESP32 over BLE and within range.
- **Wi-Fi provisioning:** Sends Wi-Fi credentials over BLE. Wi-Fi association alone does not mean the device is sending telemetry to the cloud.
- **Cloud remote control:** The app's cloud service now targets the separate authenticated device API. It must not be considered operational until the running Lovable preview contains these GitHub changes, a real ESP32 is registered, firmware has a unique device UUID/token and trusted TLS CA, and live telemetry plus command acknowledgements are bench-tested.

## Cloud safety controls
- App identity is validated against the existing auth service on the server; ownership is checked against the cloud device record.
- ESP32 uses a unique per-device token; only a SHA-256 hash is stored server-side.
- No service-role key belongs in browser code or firmware.
- Commands require recent telemetry (90-second freshness window), expire after 60 seconds, STOP supersedes pending START/CLEAN, manual outputs require the technician role, and EO SMPS remains off unless explicitly enabled.
- Local emergency stop and firmware interlocks must always take priority.
- Keep actuator power isolated during first cloud tests.

## Registration
The ESP32 must report a stable MAC-derived ID like `OYSTER-ESP32-<hex>`. The old placeholder `OYSTER-ESP32-DEMO` is intentionally rejected. Settings can register a real device and show its provisioning token once. Configure the returned UUID/token in firmware, install the correct TLS root CA, and flash the firmware. Never commit the real token to GitHub.

## Deployment
GitHub edits do not prove that Lovable Cloud has rebuilt its preview. Verify the preview build and the device/API round trip before publishing or enabling remote controls.
