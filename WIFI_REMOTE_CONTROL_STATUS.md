# OYSTER Wi-Fi and remote-control status

## Deliberate Wi-Fi selection — 25 November 2026

Settings → **Cloud registration** now offers **Use Wi-Fi control** for the matching owner-registered UUID. **Your Wi-Fi units** in Settings and Connect also reopens owned units on a phone without Bluetooth. Selection is saved on that browser; registration, Wi-Fi setup, and credential provisioning never switch away from BLE automatically or send control commands.

Remote START/STOP/CLEAN retain the existing 90-second telemetry and READY rules; no remote manual outputs, ALL_OFF, or Service Mode were enabled. **Fresh server telemetry**, **Waiting for first server report**, **Offline — last server report is stale**, and the last server timestamp distinguish live reporting from Wi-Fi association. Home shows recent command outcomes: queued, acknowledged, rejected, expired, or superseded, including server messages. Locally inferred expiry is labelled separately. Faster read-only refresh ends at command expiry or a 70-second waiting budget; ordinary status refresh continues.

Tokens are no longer displayed. Credential retry remains only in the open app session, bound to the registered hardware ID and UUID. Only the firmware notification reason `cloud_credentials_saved` confirms saving; generic configured/Wi-Fi messages do not. Older firmware retains existing Wi-Fi/status behavior, but unsupported save confirmation remains unconfirmed and retryable. Closing/reloading the app loses an unconfirmed retry; reconnect the same unit and rotate/provision again if needed.

No device commands, database/schema, endpoints, auth, keys, public URLs, deployments, or publishing were changed. **No hardware bench test has been performed by the agent.** Browser verification uses intercepted synthetic device-API responses, never actual device commands.

## Current update — 6 November 2026

Remote **START / STOP / CLEAN** are now enabled through the existing device API when telemetry is fresh (within 90 seconds). START/CLEAN also require READY and no unexpired same-kind pending command. STOP is available in every online state. The cloud service rechecks status before queueing; firmware rejection messages and actual command statuses remain visible. A queued request is not an acknowledgement.

The owner reports firmware and deployed device API v6 now support authenticated telemetry, polling and acknowledgements with ownership, expiry, STOP priority and local interlocks. This pass changes only app control eligibility and status presentation; it does not modify BLE, authentication, database rules, firmware, keys or the deployed function. SET_OUTPUT, ALL_OFF and Service Mode remain Bluetooth-only. Live registration status now enables normal remote controls, with an instruction to test the first command with actuator power isolated.

**No hardware bench test has been performed by the agent.** Verify the first command with actuator power isolated, observe acknowledged/rejected status, test stale telemetry and STOP priority before field use. Nothing was published or deployed. The review below is historical and its remote-disabled/missing-firmware statements are superseded by this update.

Validation: all 50 Vitest tests passed and the automatic preview check reported `build OK`. Signed-in Home displayed unavailable cloud reporting with all normal controls disabled; Service switches and ALL_OFF remained disabled. Live online command execution was not exercised, and no hardware command was sent. Existing BLE production files were unchanged; two BLE test fixtures received missing interface mocks to resolve pre-existing check errors.

## Verified integration review — 29 October 2026

The external endpoint provided by the user is deployed and responding. Read-only unauthenticated probes of `/commands` and `/telemetry` returned HTTP 401 `Device credentials required`. The base, `/health`, `/status`, and GET `/register` returned HTTP 404 `Unknown endpoint`. This proves device authentication is required on those two paths, not their schemas, supported methods, app-registration contract, ownership mapping or command acknowledgement semantics. No external function source exists in this checkout. No commands, registrations or telemetry were created during these checks.

The managed Lovable Cloud account was successfully restored in the actual preview. A new authenticated server function revalidated the user's identity with Auth, looked up the hardware ID using explicit owner filtering and RLS, and read the matching account's last report. The signed-in Settings check returned an existing account record with **no device reports**. The external project was not used for sign-in; generated connection files were not changed. Remote commands remain disabled both in the UI and inside `createCloudService.send`, including STOP, ALL_OFF and SET_OUTPUT. The previous implementation could still insert commands if called outside its disabled buttons; this is now fail-closed. There is no external forwarding bridge or new external deployment.

### Exact missing setup before a forwarding bridge can be written
1. Supply the deployed `oyster-device` function source or an authoritative contract: app-side registration/status/queue endpoints, HTTP methods, request/response JSON, error meanings, trusted caller authentication, command IDs and acknowledgement semantics. The device-only 401 response is not an app API specification.
2. Define the server trust mechanism: either an external API restricted bridge credential stored in Project Settings → Secrets, with its documented header/environment name, or explicit external verification of managed Lovable Cloud user tokens against a pinned issuer. No working bridge credential or trust contract was supplied; no credential name is invented or configured by this pass. Never use a device's credential in browser code, never forward tokens to an unverified endpoint, and do not move account auth.
3. Establish a durable verified mapping of managed account owner + account device ID to external device ID. Merely matching a user-supplied hardware ID is not proof of possession. Registration needs a secure device claim/provisioning method, uniqueness and revocation rules. Keep server device credentials private.
4. Verify matching firmware posts authentic telemetry, polls only eligible unexpired commands, acknowledges execution/rejection, rejects replay and independently enforces E-stop, STOP priority and output interlocks. Registering an account record or joining Wi-Fi is insufficient.

### Live managed database review (unchanged)
- RLS owner-scopes devices, status, alarms and command reads. Command inserts require the authenticated owner as `requested_by`; SET_OUTPUT additionally requires the protected technician role.
- `prepare_command` overwrites client timestamps, assigns exactly 60 seconds, and supersedes queued START/CLEAN when STOP is inserted. EO SMPS ON is rejected when the stored device configuration is disabled; changing that configuration requires technician role. Firmware delivery/expiry and interlocks are still not proven by these database rules.
- The live command constraint permits START/STOP/CLEAN/SET_OUTPUT but **not ALL_OFF**. Remote service exit must stay disabled until the intended external command contract and database support are aligned. No migration or RLS change was made.
- The current payload trigger checks output membership and required keys but is not a replacement for strict bridge boolean validation and role/PIN verification. No forwarding bridge may trust frontend values or UI unlock state.
- This review cannot establish the external project's RLS or ownership rules without its source/schema export; managed database findings do not apply automatically to the external device project.

### Preview verification
Signed-in Settings → Check cloud registration completed with server-verified identity, registered account record, no reports and external registration unverified. Home Start/Stop remained disabled. Desktop and phone-width checks showed no page errors or horizontal overflow. BLE regression tests cover freshness, command strings and ALL_OFF confirmation; no physical device was tested. The app was not published, and the external device API was not redeployed.

All 25 selected tests passed across seven files. The preview's automatic compiler/build log reported `build OK`; no manual build/typecheck command was run because the preview harness performs those checks. Hosted preview status reports its previous successful build; local preview verification covers this pass, not a new production deployment. Cloud read failures also clear the previous snapshot rather than retaining a stale online display.

### Exact files changed in this pass
- `src/lib/device/cloud-registration.ts`, `cloud-registration.functions.ts`, `cloud-registration.test.ts`: typed fail-closed registration diagnostic, authenticated owner-scoped check, freshness tests.
- `src/components/oyster/CloudRegistration.tsx`: Settings registration, reports and errors.
- `src/lib/device/types.ts`, `cloud.ts`, `cloud.test.ts`, `bleService.ts`, `context.tsx`: interface diagnostic for cloud/BLE; cloud command guard, failure snapshot clearing and regression coverage. BLE wire behavior is unchanged.
- `src/components/oyster/AppShell.tsx`, `src/routes/_authenticated/settings.tsx`: explicit remote-disabled badge and registration section.
- `src/routes/_authenticated/{home,service,connect,alerts}.tsx`, `src/routes/{index,auth}.tsx`: complete page-specific sharing metadata, without auth changes.
- `AGENTS.md`, `roadmap.md`, `WIFI_REMOTE_CONTROL_STATUS.md`: architectural rule, outstanding blockers and this review.

## What currently works in the app code
- BLE discovery and pairing in a compatible secure browser.
- Reads device info and listens for status notifications on the OYSTER BLE service.
- Sends Wi-Fi SSID/password over BLE and waits for a Wi-Fi confirmation notification.
- Sends Start/Stop/Clean and individual technician output commands directly over BLE.
- Cloud-mode frontend reads existing device/status/alarms/commands tables subject to database policies. Remote command sending is disabled until real firmware delivery exists; Wi-Fi association does not enable it.
- Email sign-up, confirmation resend, Google sign-in, and password visibility controls are implemented in the UI; actual email delivery depends on the Supabase Auth email provider, templates, URL configuration, and quotas.

## What is not yet proven / not complete
- Wi-Fi association is not the same as remote control.
- The project README explicitly requires a device-authenticated endpoint for ESP32 status/alarms, pending command retrieval, and acknowledgements. Matching ESP32 firmware must implement it.
- No external endpoint source, per-device secret provisioning flow, or verified ESP32 cloud polling/acknowledgement path is included in this repository snapshot. The provided deployed endpoint responded to probes as documented above.
- The browser app cannot safely control hardware over Wi-Fi merely because the ESP32 has an IP address.
- PIN `1234` is a first-credential default only; it does not override a previously saved PIN or missing technician role.

## Required before remote Wi-Fi control
1. Confirm the actual Supabase schema/RLS policies and apply migrations to the intended project.
2. Add a server-side authenticated device API with per-device credentials; keep secrets out of frontend code.
3. Update and flash ESP32 firmware to post real telemetry, poll for commands, and acknowledge/reject them.
4. Make sure firmware independently enforces command expiry, STOP priority, output interlocks, and local E-stop priority.
5. Test end-to-end on a bench with actuator power isolated before field operation.

## Test commands
## Focused service-mode pass
- Home and Service show SERVICE / AUTO / UNKNOWN from fresh status. START/CLEAN require fresh AUTO; STOP remains available over an active BLE link even with stale status or an exit awaiting confirmation.
- The confirmed exit action sends exactly `ALL_OFF` over BLE, never a sequence of individual OFF commands. It waits for a newer notification with `service_mode=false` and `state=STOPPED` before displaying AUTO ready. There is no optimistic timeout success; reconnect/retry if status stops.
- BLE write completion means **sent**, not device acknowledgement. Individual outputs remain **Reported: unavailable**; requested switch states are not physical relay measurements.
- Existing role-checked PIN verification is used for manual output requests. The all-off safety action remains accessible on Home without enabling manual outputs. No database policies, grants, secrets or firmware interlocks were changed.
- Firmware attachments were not accessible in this sandbox. Implementation follows the supplied protocol description; no physical hardware testing was performed.
- Remaining remote work: a verified device-authenticated server endpoint and credential provisioning, firmware telemetry posting and command polling/acknowledgements, command expiry/STOP priority and interlock enforcement, then a hardware bench check. Per-output confirmation additionally needs firmware output telemetry; a BLE write alone cannot provide it.

From the project directory, install dependencies using the repository's lockfile, then run `npm test`, `npm run lint`, and `npm run build` (or the equivalent package manager used by the project). Passing frontend tests does not prove cloud endpoints, email delivery, or hardware behavior.
