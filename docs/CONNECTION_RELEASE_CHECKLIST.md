# OYSTER connection experience — release gate

This branch retains the existing Lovable project, device API and ESP32 identity. The deployed device API v7 already includes app-access, shared-device listing, PIN-checked SET_OUTPUT/ALL_OFF, telemetry capability and EO configuration. No production schema change is necessary for these endpoints.

## Before deploying
- Run frontend tests and production build; compile firmware for esp32dev using firmware/platformio.ini.
- Confirm the Lovable auth project has a working role-checked personal PIN RPC used by the device API. Verify current owner has the technician role and can enroll/verify a PIN. Do not bypass role or PIN checks.
- Bench test with actuator power isolated; upload firmware only after backup and review.
- Verify login with the original owner; share a unit to a second verified email; verify listing and status, revoke and confirm access denied. Never allow account takeover by hardware ID.
- Test new registration, saved Wi-Fi, new network success, wrong password, ESP32 reboot, internet unavailable, and no stale SSID confirmation.
- Verify local/remote selection does not send commands, and STOP/START/CLEAN retain existing sequencing.
- Test remote manual commands one at a time, check rejected invalid outputs, physical STOP, sensor interlocks, stale telemetry, EO configuration disabled, timeout, ALL_OFF and command acknowledgements.
- The remote manual session shuts off after 120 seconds since last accepted manual command or immediately on Wi-Fi loss or alarm. Controller GPIO state is not independent relay feedback.
- Confirm no replay of energizing commands after a stop or reboot; use a physical emergency stop and independent interlocks.
- Verify password change and reauthentication with actual account settings.
- Only after passing checks publish Lovable and deploy firmware. A successful build alone is not hardware validation.

