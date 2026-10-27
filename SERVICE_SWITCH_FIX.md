# Service output switch fix

- Service output switches now retain the most recently accepted requested ON/OFF state in the UI instead of reverting when the ESP32 does not report per-output states.
- Switch tracks use a higher-contrast gray OFF state and green ON state, with a larger target.
- Added a confirmation-protected **ALL OUTPUTS OFF** button. It sends an explicit OFF command for each output and reports any command failures.

Important: the app's BLE status format currently does not include per-output feedback, so the switch reflects the last accepted command, not proof that a relay physically changed state. Confirm actual device feedback and keep hardware interlocks and emergency stop in place. A production build was not verified in this environment because dependency installation timed out.
