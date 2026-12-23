# ESP32 Device Control App

A mobile-friendly web app for monitoring and controlling equipment built around an ESP32. From a phone, you can connect to a nearby device, check its status, start or stop a cycle, and review alerts.

## How it works

1. **Connect.** Sign in and select a nearby device using a browser that supports Web Bluetooth.
2. **Monitor.** Check the current operating state and follow the cycle timer on the home screen.
3. **Control.** Send a command over Bluetooth Low Energy (BLE) and check the device’s reported state to confirm the change.

## Connectivity

| Feature | What it does | What it needs |
| --- | --- | --- |
| Bluetooth control | Reads live status and sends commands directly to the ESP32 | An active BLE connection within range |
| Wi-Fi setup | Sends network settings to the device over Bluetooth | A nearby device running compatible firmware |
| Remote access | Exchanges status updates and commands through a cloud service | A registered device, a configured backend and verified communication in both directions |

Joining a Wi-Fi network completes network setup. Before relying on remote control, verify that the app receives fresh status updates and the device acknowledges commands.

## For developers

The web app uses React, TypeScript, TanStack Start, Tailwind CSS and Vite. The ESP32 firmware must support the Bluetooth services and message format the app expects. A standard ESP32 board needs compatible firmware before it can connect.

Keep actuator power isolated during initial tests. Local emergency stops and firmware safety checks must always take priority over app commands.
