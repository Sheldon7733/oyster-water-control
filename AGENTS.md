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
- Service exit uses DeviceService ALL_OFF, with BLE confirmation only from a newer fresh notification reporting service_mode=false and STOPPED; ordinary BLE writes are sent, not acknowledged, and cloud commands stay unavailable until authenticated firmware delivery exists.
- Cloud registration diagnostics use an authenticated server function with revalidated identity and explicit owner filters through DeviceService; they never forward tokens to the external device API or enable commands, because the external trust and delivery contract must first be verified.
