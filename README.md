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

## ESP32 firmware next steps
1. BLE service `6f797374-6572-4000-8000-00000000a001`: info (read JSON `{id,fw,name}`) `...a002`, Wi-Fi (write `{ssid,password}`) `...a003`, status (notify `{wifi:"connecting|connected|failed"}`) `...a004`.
2. Add a device-authenticated server endpoint (per-device secret, issued at provisioning) for the ESP32 to: post status to `device_status`, post alarms, fetch pending commands and mark them `acknowledged`/`rejected`.
3. ESP32 keeps all sequences and interlocks; local E-stop always wins; ignore expired commands.
