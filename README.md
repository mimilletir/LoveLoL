# LoveLoL

LoveLoL is a Tauri app that connects League of Legends events to configurable
haptic feedback. It uses Buttplug locally; Intiface Central is not required.

## Features

- Create game profiles and configure event rules.
- Manage your devices, or use virtual devices for testing.
- Adjust vibration intensity and duration manually.
- Follow live events in the journal, replay them and stop output with a keyboard shortcut.
- Choose between multiple appearance.
- English and French supported.

## Development

- `npm run dev` — start the frontend.
- `npm run tauri dev` — run the desktop app.
- `npm run build` — type-check and build the frontend.
- `cd src-tauri && cargo test --lib` — run Rust unit tests.
