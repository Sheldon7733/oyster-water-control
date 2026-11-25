<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules

- Device screens talk only to the `DeviceService` interface (`src/lib/device/types.ts`); three implementations exist: demo (simulated), cloud (database telemetry), and ble (direct Web Bluetooth link to the ESP32). Never let a route read BLE or the database directly — extend the interface instead, so all three paths stay interchangeable.
- The BLE path (`src/lib/device/bleService.ts`) is the live source of truth while connected: "online" means a BLE link is up AND a status notification arrived within the last 6 s. Never derive online state from cloud telemetry for BLE-selected devices, and never fake status.
- BLE pairing requires a user gesture (browser rule), so connection is always triggered by a button tap via `connectBle()` in the device context, never automatically on page load.
- Wi-Fi provisioning uses the context-owned live BLE service and retains that link; Wi-Fi success must not silently switch the device to cloud telemetry.
- Service PIN verification and changes run in role-checked database functions against private salted hashes; all service output requests re-verify the PIN, rather than trusting an unlocked UI.
- Service exit uses DeviceService ALL_OFF, with BLE confirmation only from a newer fresh notification reporting service_mode=false and STOPPED; ordinary BLE writes are sent, not acknowledged, and ALL_OFF/manual outputs remain unavailable over cloud.
- Cloud normal commands use DeviceService and the existing authenticated device API; freshness is checked again before queueing, with Home and send sharing cloud command eligibility. Registration alone never enables control without live telemetry; firmware remains authoritative for interlocks and acknowledgements.
- Owner-registered cloud discovery, explicit selection, and credential retry live in DeviceProvider; use the external owner-scoped API, not managed device rows, so a saved cloud UUID can reopen without Bluetooth.
- Provisioning secrets stay in a session-only retry holder bound to the connected hardware ID; only a fresh cloud_credentials_saved notification confirms completion, preventing generic cloud status from being mistaken for a credential write acknowledgement.
- Keep queued cloud commands visible until server readback and display server outcomes separately from locally inferred expiry; faster waiting refresh has an expiry/budget bound and never sends commands.

When Lovable editing credits run out, continue OYSTER app changes through this connected GitHub repository. Changes on the connected branch sync to the existing Lovable project. Follow the owner's current preview or publishing choice.
