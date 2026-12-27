<img src="assets/icon.svg" width="64" height="64" alt="">

# KidNET

**KidNet-Pi** is a research and specification project for building an open-source, **strictly offline mini-internet** on a Raspberry Pi — inspired by the KidNet Kickstarter concept.

The Raspberry Pi broadcasts its own air-gapped Wi-Fi network (`kid.net`, zero open-internet routing) where existing family tablets, phones, and laptops connect in a normal web browser with no app install. Children explore four curated wings (**Explore**, **Learn**, **Play**, **Create**) gated by age tiers, access levels, daily/wing quotas, bedtime schedules, and gentle wind-downs. Parents manage everything locally from `http://kid.net/parent`.

> **Current Phase:** **Phases 0–2 complete** — TypeScript monorepo (`packages/shared`, `packages/content-sdk`, `apps/server`, `apps/portal`), Desktop Dev Network Simulator, Raspberry Pi OS air-gap provisioning in [system/pi-os](system/pi-os/README.md) with `dnsmasq.leases` MAC resolution, and the full Phase 2 Identity, Policy Engine, Quota/Schedule/Wind-Down Tracker, Parent Admin API, Physical Passcode Reset, and Offline Clock Sync core (with real Pi `CAP_SYS_TIME` clock sync and reset handoff scripts). Phases 3–4 (portal UI & content packs) are next; physical Pi QA-01/QA-02 verification runs on hardware.

## Local Development

**Requirements:** Node.js `>=22.13.0` and npm.

```bash
npm install
npm run dev          # Starts server (127.0.0.1:3000) + portal (5173) with KIDNET_DEV_SIM=1
```

Useful workspace commands:

```bash
npm test             # Run all Vitest suites across packages and apps
npm run typecheck    # TypeScript check across all workspaces
npm run lint         # ESLint across the repository
npm run build        # Build shared, content-sdk, server, and portal bundles
```

**Simulator toggle (`KIDNET_DEV_SIM`):**

- `KIDNET_DEV_SIM=1` *(default in `npm run dev`)* — enables `/api/dev/sim/*`, mock leases/USB/clock/quota controls, and local loopback WebSocket CSP origins. Never enable on a real Raspberry Pi appliance.
- `KIDNET_DEV_SIM=0` *(default when running the server directly)* — disables all `/api/dev/sim/*` routes (`404`) and enforces the strict production CSP (`connect-src 'self' ws://kid.net`, `object-src 'none'`).

**Server environment variables (`KIDNET_*`):**

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `KIDNET_HOST` | `127.0.0.1` | Bind address for `kidnet-server` |
| `KIDNET_PORT` | `3000` | Listen port for `kidnet-server` |
| `KIDNET_DB_PATH` | `.dev-data/kidnet.db` | SQLite database path (`/var/lib/kidnet/kidnet.db` on Pi) |
| `KIDNET_DEV_SIM` | unset (`0`) | Set to `1` to enable desktop simulator routes & virtual clock |
| `KIDNET_LEASE_FILE` | `/run/kidnet/dnsmasq.leases` *(Linux appliance)* | Real `dnsmasq` lease file for MAC resolution |
| `KIDNET_SECRET_KEY_PATH` | `<db dir>/secret.key` | 32-byte HMAC session cookie signing key (auto-created `0600`) |
| `KIDNET_RESET_PIN_FILE` | `/boot/firmware/KIDNET_RESET_PIN` *(Linux appliance; `/var/lib/kidnet/reset-pin.trigger` in systemd unit)* | Trigger file checked on startup for physical caregiver passcode reset |
| `KIDNET_CLOCK_COMMAND` | unset (`/opt/kidnet/system/pi-os/scripts/set-clock.sh` in systemd unit) | Executable invoked without a shell with a UTC ISO-8601 timestamp to set system & RTC time |
| `KIDNET_MOCK_USB_DIR` | `.dev-data/mock-usb` | Mock USB folder when `KIDNET_DEV_SIM=1` |
| `KIDNET_MOCK_LEASE_FILE` | `.dev-data/dnsmasq.leases` | Mock `dnsmasq` lease file when `KIDNET_DEV_SIM=1` |

## Key Highlights

- **Strictly Offline Air-Gap:** `hostapd` + `dnsmasq` + `nftables` (`ip_forward=0`, forward policy `drop`) on `10.42.0.1/24` with RFC 8910/8908 captive portal and CNA escape.
- **Dual Identity & Enforcement:** Profile + 4-digit PIN portal for shared devices, plus optional per-device MAC binding (`auto_login` or `pin_locked`).
- **Age Tiers & Gentle Time Limits:** 4 age tiers (`4–6`, `7–9`, `10–12`, `13+`), 3 access levels (`Guided`, `Standard`, `Expanded`), weekday/weekend quotas, per-wing sub-quotas, idle pause, calm 10m/5m/1m wind-downs, and 2m Create grace saves.
- **High-Volume Open-Source Games & Ruffle Flash:** License-audited browser-native educational suites (Sugarizer, Blockly Games, Simon Tatham WASM Puzzles, PhET, Snap!, Music Blocks, JClic/H5P), fun arcade libraries (`js13kGames`, classic HTML5, TIC-80, WASM-4, TurboWarp `.sb3`), and first-class self-hosted **Ruffle** (`.swf` open/CC packs + Parent BYO bulk USB importer) — executed **100% client-side** via Nginx `X-Accel-Redirect` (~0% Pi CPU) with Favorites, Genre chips, and **Touch Friendly** filtering.
- **Manual-Only Updates:** Read-only USB `.kidpack` / `.zim` / BYO raw-game importer and explicit, isolated Ethernet Maintenance Mode.

## Specification Suite

Start at [docs/README.md](docs/README.md) for the locked design decisions and reading order:

1. [01 — Research: KidNet Kickstarter & Feasibility Analysis](docs/01-research-kidnet.md)
2. [02 — Product Requirements & UX Specification](docs/02-product-spec.md)
3. [03 — System, Network, Security & Data Architecture](docs/03-system-architecture.md)
4. [04 — Content Ecosystem, 4 Wings & `.kidpack` Specification](docs/04-content-and-wings-spec.md)
5. [05 — Phased Implementation Plan & Verification Matrix](docs/05-implementation-plan.md)
