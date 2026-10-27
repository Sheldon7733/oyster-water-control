# OYSTER — Greywater Recycling System app

Phone-first controller: sign in, connect a unit, Home (Start/Stop/Clean), Alerts, Settings, Service Mode.

## What is real
- Accounts (email/password, Google).
- Database: `devices`, `device_status`, `alarms`, `commands`, `user_roles`. Access rules live in the database: users only see their own units; only technicians can queue output changes; EO SMPS stays off unless a technician enables it; STOP supersedes queued START/CLEAN; commands expire after 60 s.
- Bluetooth pairing + Wi-Fi provisioning (Chrome on Android/desktop, https only).

## Demo only
"Use demo unit" on Connect Device runs a simulated unit in the browser. A yellow banner shows on every screen. Nothing touches hardware.

## Technician access
Grant a user the `technician` role in the `user_roles` table. Service Mode then asks for their password again.

## Connection modes — important distinction
- **Direct Bluetooth:** The app sends Start/Stop/Clean and individual technician output commands to the ESP32 over the BLE command characteristic. This requires the browser to remain within Bluetooth range. The ESP32 firmware must validate each command and enforce all interlocks.
- **Wi-Fi provisioning:** The app sends `{ssid,password}` over BLE and waits for the ESP32 to confirm Wi-Fi connection. This proves network connection only; it does **not** provide internet/remote control by itself.
- **Cloud mode:** The frontend can read the `devices`, `device_status`, `alarms`, and `commands` tables and enqueue commands. Remote Wi-Fi control is **not complete** until a device-authenticated server endpoint and matching ESP32 polling/acknowledgement firmware are deployed and tested.

## Required cloud-control implementation before remote control is enabled
1. Create a server-side device-authenticated endpoint using a unique per-device credential. Never put a service-role key or device secret in browser code.
2. ESP32 posts real status/runtime/outputs/alarms and a device timestamp to the endpoint.
3. ESP32 fetches only unexpired commands for its registered hardware ID and reports `acknowledged` or `rejected` results.
4. Validate command authorization server-side; preserve STOP priority, expiry, technician restrictions, EO SMPS interlocks, and local emergency-stop priority.
5. Test disconnects, replay/duplicate commands, invalid credentials, expired commands, and fail-safe output states before connecting live loads.

## Technician PIN
The default `1234` is created by the database migration only when that technician's credential row is first created. The signed-in user must also have the `technician` role. If the credential row already exists with a different PIN, `1234` is not a reset override. Apply the migrations and grant the intended technician role through the trusted admin path; do not remove the role check to make the PIN work.
