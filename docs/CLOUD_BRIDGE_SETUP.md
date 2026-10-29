# OYSTER Cloud Bridge — Setup and Safety

## Current architecture
- The web app keeps its existing Lovable Cloud authentication project: `https://gotrndnamvhwzioxjcu.supabase.co`.
- The device API and device telemetry database live in the separate project `puxbbdjwlnnxuniwnzjr`.
- The `oyster-device` Edge Function validates app sessions by calling the existing auth project's `/auth/v1/user` endpoint using the public app API key supplied by the authenticated browser request. It then enforces device ownership by matching the verified auth user UUID to `devices.owner_id`.
- The ESP32 uses its own unique device token. Only a SHA-256 hash is stored in `device_credentials`. Never put a service-role key in browser or ESP32 firmware.

## API paths
- Device firmware: `POST /telemetry`, `GET /commands?device_id=<registered-device-uuid>`, `POST /ack`.
- Signed-in app: `GET /app-devices`, `POST /app-devices`, `GET /app-status?device_id=<uuid>`, `GET|POST /app-commands?device_id=<uuid>`.
- App requests must send the existing Lovable Cloud access token as `Authorization: Bearer <session-token>`, the new project's publishable key as `apikey`, and the existing app's public key as `x-oyster-app-apikey`. These are public client identifiers; never send a service-role key.

## Registration requirements
1. Connect to the real ESP32 and read its stable MAC-derived ID, in the form `OYSTER-ESP32-<hex>`. The placeholder `OYSTER-ESP32-DEMO` is rejected.
2. Sign in to the app and register the device from Settings. The API creates an owner-bound device record and a unique device token; the token is returned only once.
3. Provision the device UUID and token into firmware securely. The current pilot sketch uses compile-time placeholders and must be configured and flashed. Do not commit the real token to GitHub.
4. Install and verify the correct TLS root CA for `puxbbdjwlnnxuniwnzjr.supabase.co`. Do not use `setInsecure()`.
5. Verify telemetry updates every few seconds before enabling command tests.

## Safety and verification
- App command creation rejects a device without telemetry fresher than 90 seconds.
- Manual `SET_OUTPUT` commands require the technician role. EO SMPS-on is rejected unless the device flag is enabled.
- STOP supersedes queued START/CLEAN commands and has priority in device polling. Commands expire after 60 seconds.
- Local emergency stop and firmware interlocks must always override remote requests.
- Remote control is not considered operational until a bench test confirms real telemetry, command delivery, acknowledgements, invalid-token rejection, expiry behavior, disconnect behavior, and fail-safe output states. Keep actuator power isolated during initial testing.

## Important deployment note
GitHub commits do not automatically prove that the Lovable Cloud preview has rebuilt or deployed them. After repository changes, verify the app preview's commit/build and run the API/firmware tests. Do not publish until that check passes.
