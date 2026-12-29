<img src="assets/icon.svg" width="64" height="64" alt="">

# KidNET

**KidNET** is an open-source, **strictly offline mini-internet** for families running on a Raspberry Pi, Radxa ROCK Pi, or Debian appliance — inspired by the KidNet Kickstarter concept.

The appliance broadcasts its own air-gapped Wi-Fi network (`kid.net`, zero open-internet routing) where existing family tablets, phones, and laptops connect in a normal web browser with no app install. Children explore four curated wings (**Explore**, **Learn**, **Play**, **Create**) gated by age tiers, access levels, daily/wing quotas, bedtime schedules, and gentle wind-downs. Parents manage everything locally from `http://kid.net/parent`.

> **Current Phase:** **Phases 0–6 complete + 10 built-in packs (75 built-in offline activities)** — all software phases and content packs are built and verified, ready for physical Radxa ROCK Pi 4B+ / Raspberry Pi 3B/4/5 / Debian VM deployment and QA-01..QA-12 hardware verification.
>
> - **Platform & Provisioning:** TypeScript monorepo (`packages/shared`, `packages/content-sdk`, `apps/server`, `apps/portal`, `tools/pack-builder`), Desktop Dev Network Simulator, and multi-hardware Debian/Pi OS air-gap provisioning in [system/pi-os](system/pi-os/README.md) (**Radxa ROCK Pi 4B+**, **Raspberry Pi 3B/4/5**, and **Debian VM**) with `dnsmasq.leases` MAC resolution.
> - **Core Policy & Portal (Phases 2–3):** Identity, policy, quota, schedule, wind-down, admin, and clock-sync core; Kid Home Portal, Setup Wizard, and Parent Dashboard UI (with distraction-free Story Reader, Creations Gallery, Family Fridge & Daily Acorn moderation, and headless Edge E2E).
> - **Content Delivery & Tooling (Phase 4):** Content Registry, license-audited `pack-builder` (including `build-geo-pack` for real-photo `.kidpack` bundles and `wrap-pmtiles` for offline PMTiles v3 atlases), policy-gated `/apps/*` (with HTTP `Range` `206` byte-range streaming) and `/kiwix/*` proxies, Story Reader API, and Credits/Admin Curation APIs.
> - **Wings & Built-in Packs (Phase 5 — 10 packs, 75 activities):**
>   - `create-studios` (**5**): offline **Create Wing** studios + `/api/creations` + `grace_2m` auto-save.
>   - `explore-starter` (**7**): *The Family Fridge* over `/ws/fridge`, *The Daily Acorn*, 3 Pocket Museums, Offline World Atlas & *World Atlas Pro*, and *Surprise Me!*.
>   - `play-starter` (**12**), `play-arcade` (**3**), and `play-favorites` (**6**): starter games, 4 runtime shells, household leaderboards/Cozy Mode, 3 LAN multiplayer games over `/ws/arcade/:roomId`, and favorites classics.
>   - `worlds-3d-play` (**8**) & `labs-3d-learn` (**8**): 16 original 3D WebGL Worlds & Discovery Labs (including *3D Voxel Block Sculptor*).
>   - `learn-academy` (**12**) & `play-deluxe` (**12**): 24 illustrated *Learning Academy* labs and *Deluxe 2D* games.
>   - `geo-explorer` (**2**): *GeoScout 360°* and *World Landmarks 360°* across 36 global scenes.
> - **Updates & Appliance Hardening (Phase 6):** USB `.kidpack`/`.zim`/BYO importer (read-only `udev`/systemd mounts, opaque-sandbox BYO preview, atomic staging & power-loss recovery), timed Ethernet Maintenance Mode (`nftables` output-only window with global countdown banner while keeping kids' Wi-Fi 100% air-gapped), signed backup & transactional restore, and hardware / SD-eMMC flash-wear telemetry.

## Local Development

**Requirements:** Node.js `>=22.13.0` and npm.

```bash
npm install
npm run dev          # Stages built-in packs and starts server (127.0.0.1:3000) + portal (5173) with KIDNET_DEV_SIM=1
```

Useful workspace commands:

```bash
npm test                                    # Run all Vitest suites across packages and apps
npm run typecheck                           # TypeScript check across all workspaces
npm run lint                                # ESLint across the repository
npm run build                               # Build shared, content-sdk, server, and portal bundles
node scripts/stage-builtin-packs.mjs [dir]  # Idempotently sync all 10 built-in packs (75 activities) into KIDNET_PACKS_DIR without touching user packs
npm exec -w @kidnet/pack-builder -- pack-builder build-geo-pack <folder> --out <dir>   # Package local licensed photos + locations.json into an offline GeoPack .kidpack
npm exec -w @kidnet/pack-builder -- pack-builder wrap-pmtiles <file.pmtiles> --slug <slug> --title <title> --out <dir>  # Wrap a local PMTiles v3 archive into an offline atlas .kidpack
npm run e2e -w @kidnet/portal               # Headless Edge smoke E2E across 3 viewports
npm run e2e:phase5 -w @kidnet/portal        # Headless Edge Phase 5 E2E (Create, LAN Arcade, Explore & Moderation)
npm run e2e:phase6 -w @kidnet/portal        # Headless Edge Phase 6 E2E (Real USB/BYO Importer, Maintenance, Backup & Telemetry across 3 viewports)
```

**Simulator toggle (`KIDNET_DEV_SIM`):**

- `KIDNET_DEV_SIM=1` *(default in `npm run dev`)* — enables `/api/dev/sim/*`, mock leases/USB/clock/quota controls, and local loopback WebSocket CSP origins. Never enable on a real Linux appliance.
- `KIDNET_DEV_SIM=0` *(default when running the server directly)* — disables all `/api/dev/sim/*` routes (`404`) and enforces the strict production CSP (`connect-src 'self' ws://kid.net`, `object-src 'none'`).

**Server environment variables (`KIDNET_*`):**

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `KIDNET_HOST` | `127.0.0.1` | Bind address for `kidnet-server` |
| `KIDNET_PORT` | `3000` | Listen port for `kidnet-server` |
| `KIDNET_DB_PATH` | `.dev-data/kidnet.db` | SQLite database path (`/var/lib/kidnet/kidnet.db` on Linux appliance) |
| `KIDNET_DEV_SIM` | unset (`0`) | Set to `1` to enable desktop simulator routes & virtual clock |
| `KIDNET_LEASE_FILE` | `/run/kidnet/dnsmasq.leases` *(Linux appliance)* | Real `dnsmasq` lease file for MAC resolution |
| `KIDNET_SECRET_KEY_PATH` | `<db dir>/secret.key` | 32-byte HMAC session cookie signing key (auto-created `0600`) |
| `KIDNET_RESET_PIN_FILE` | `/boot/firmware/KIDNET_RESET_PIN` *(Linux appliance; `/var/lib/kidnet/reset-pin.trigger` in systemd unit)* | Trigger file checked on startup for physical caregiver passcode reset |
| `KIDNET_CLOCK_COMMAND` | unset (`/opt/kidnet/system/pi-os/scripts/set-clock.sh` in systemd unit) | Executable invoked without a shell with a UTC ISO-8601 timestamp to set system & RTC time |
| `KIDNET_PACKS_DIR` | `.dev-data/packs` (`/srv/kidnet/packs` on Linux appliance) | Installed content pack folders (`<slug>/manifest.json`) |
| `KIDNET_CREATIONS_DIR` | `.dev-data/creations` (`/srv/kidnet/creations` on Linux appliance) | Saved Create Wing studio projects and preview thumbnails |
| `KIDNET_KIWIX_URL` | `http://127.0.0.1:8081` | Internal `kiwix-serve` upstream URL proxied behind `/kiwix/*` |
| `KIDNET_USE_X_ACCEL` | `0` (`1` behind Nginx appliance) | Serve pack assets via Nginx `X-Accel-Redirect` instead of streaming from Node |
| `KIDNET_USB_ROOT` | unset (`/run/kidnet/usb` on Linux appliance) | Directory containing read-only USB partition mountpoints (`ro,noexec,nosuid,nodev`) |
| `KIDNET_ZIMS_DIR` | `.dev-data/zims` (`/srv/kidnet/zims` on Linux appliance) | Directory where installed `.zim` archives are stored for `kiwix-serve` |
| `KIDNET_USB_EJECT_COMMAND` | unset (`/opt/kidnet/system/pi-os/scripts/eject-usb.sh` in systemd unit) | Executable invoked without a shell (`<cmd> <driveId>`) to safely unmount a USB drive via polkit |
| `KIDNET_KIWIX_RELOAD_COMMAND` | unset (`/opt/kidnet/system/pi-os/scripts/reload-kiwix.sh` in systemd unit) | Executable invoked without a shell to restart `kiwix-serve` after installing a `.zim` archive |
| `KIDNET_MAINTENANCE_COMMAND` | unset (`/opt/kidnet/system/pi-os/scripts/maintenance-mode.sh` in systemd unit) | Executable invoked without a shell (`<cmd> open <15\|30\|60>` or `<cmd> close`) to toggle appliance-only Ethernet egress |
| `KIDNET_ETH_IF` | `eth0` | Ethernet uplink interface monitored and controlled by Maintenance Mode (never the kids' Wi-Fi interface) |
| `KIDNET_MOCK_USB_DIR` | `.dev-data/mock-usb` | Mock USB folder when `KIDNET_DEV_SIM=1` |
| `KIDNET_MOCK_LEASE_FILE` | `.dev-data/dnsmasq.leases` | Mock `dnsmasq` lease file when `KIDNET_DEV_SIM=1` |

## Appliance Deployment

To turn a **Raspberry Pi 3B/4/5**, **Radxa ROCK Pi 4B+**, or **Debian Bookworm/Trixie VM** (`arm64` or `x86_64`) into a strictly offline KidNET appliance, see [system/pi-os/README.md](system/pi-os/README.md) for hardware setup, options, and QA-01..QA-12 checks:

```bash
sudo ./system/pi-os/install.sh
sudo /opt/kidnet/system/pi-os/verify-airgap.sh
```

## Key Highlights

- **Strictly Offline Air-Gap:** `hostapd` + `dnsmasq` + `nftables` (`ip_forward=0`, forward policy `drop`) on `10.42.0.1/24` with RFC 8910/8908 captive portal and CNA escape.
- **Dual Identity & Enforcement:** Profile + 4-digit PIN portal for shared devices, plus optional per-device MAC binding (`auto_login` or `pin_locked`).
- **Age Tiers & Gentle Time Limits:** 4 age tiers (`4–6`, `7–9`, `10–12`, `13+`), 3 access levels (`Guided`, `Standard`, `Expanded`), weekday/weekend quotas, per-wing sub-quotas, idle pause, calm 10m/5m/1m wind-downs, and 2m Create grace saves.
- **High-Volume Open-Source Games & Ruffle Flash:** License-audited browser-native educational suites (Sugarizer, Blockly Games, Simon Tatham WASM Puzzles, PhET, Snap!, Music Blocks, JClic/H5P), fun arcade libraries (`js13kGames`, classic HTML5, TIC-80, WASM-4, TurboWarp `.sb3`), and first-class self-hosted **Ruffle** (`.swf` open/CC packs + Parent BYO bulk USB importer) — executed **100% client-side** via Nginx `X-Accel-Redirect` (~0% appliance CPU) with Favorites, Genre chips, and **Touch Friendly** filtering.
- **Manual-Only Updates:** Read-only USB `.kidpack` / `.zim` / BYO raw-game importer and explicit, isolated Ethernet Maintenance Mode.

## Specification Suite

Start at [docs/README.md](docs/README.md) for the locked design decisions and reading order:

1. [01 — Research: KidNet Kickstarter & Feasibility Analysis](docs/01-research-kidnet.md)
2. [02 — Product Requirements & UX Specification](docs/02-product-spec.md)
3. [03 — System, Network, Security & Data Architecture](docs/03-system-architecture.md)
4. [04 — Content Ecosystem, 4 Wings & `.kidpack` Specification](docs/04-content-and-wings-spec.md)
5. [05 — Phased Implementation Plan & Verification Matrix](docs/05-implementation-plan.md)

## License

KidNET is licensed under the [MIT License](LICENSE).

KidNET is an independent, clean-room open-source project and is not affiliated with the KidNet Kickstarter (`mykidnet.com`). The MIT License applies to KidNET's first-party source code and built-in content packs; optional user-imported `.kidpack`, `.zim`, Ruffle, and PMTiles content remains subject to its respective upstream SPDX licenses (surfaced offline on `/credits`).
