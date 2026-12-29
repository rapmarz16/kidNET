# KidNet-Pi Specification Suite

**KidNet-Pi** is an open-source, self-hosted, **strictly offline mini-internet** designed to run on a Raspberry Pi, Radxa ROCK Pi, or Debian appliance, inspired by the [KidNet Kickstarter](https://mykidnet.com) concept. It broadcasts its own air-gapped Wi-Fi network (`kid.net`) so existing family tablets, phones, and laptops can connect directly in a normal web browser — with zero open internet, zero ads, zero tracking, zero strangers, and zero recurring subscriptions.

> **Status:** **Phases 0–6 complete + 10 built-in packs (75 built-in offline activities)** — all software phases and content packs built and verified (monorepo scaffolding, shared contracts, Content SDK, Desktop Dev Network Simulator, multi-hardware Debian/Pi OS air-gap provisioning in [system/pi-os](../system/pi-os/README.md) supporting **Radxa ROCK Pi 4B+**, **Raspberry Pi 3B/4/5**, and **Debian VM**, `dnsmasq.leases` MAC resolution, Phase 2 identity/policy/quota/schedule/wind-down/admin/clock-sync core, Phase 3 Kid Home Portal, Setup Wizard, Story Reader & Parent Dashboard UI with Creations/Fridge/Daily Acorn moderation and *Surprise Me!*, Phase 4 content registry, `pack-builder` (with `build-geo-pack` real-photo packager and `wrap-pmtiles` offline PMTiles v3 atlas wrapper), `/apps/*` (with HTTP `Range` `206` support) & `/kiwix/*` policy-gated proxies, Story Reader API, and admin curation, Phase 5 Create Wing 5 studios + `/api/creations` (`KIDNET_CREATIONS_DIR`), Play Wing starter games, runtimes, leaderboards/Cozy Mode & LAN Arcade `/ws/arcade/:roomId`, and Explore Wing Family Fridge `/ws/fridge`, Daily Acorn, Pocket Museums, Offline World Atlas & *World Atlas Pro*, plus 6 original high-visual-fidelity content packs adding 16 3D WebGL Worlds & Discovery Labs, 24 Learning Academy & Deluxe 2D games, the `geo-explorer` 360° pack (*GeoScout 360°* & *World Landmarks 360°* across 36 global scenes), and the 6-game `play-favorites` pack, all 10 packs auto-staged via `scripts/stage-builtin-packs.mjs`, and Phase 6 read-only USB `.kidpack`/`.zim`/BYO importer with opaque-sandbox preview, timed Ethernet Maintenance Mode, SHA-256 backup/restore, and hardware/SD-eMMC wear telemetry). Ready for physical Radxa ROCK Pi 4B+ / Raspberry Pi 3B/4/5 / Debian VM deployment and QA-01..QA-12 hardware verification.

---

## Locked Design Decisions

The following choices were confirmed during discovery and govern every specification document in this directory:

| Area | Locked Decision |
| :--- | :--- |
| **Network Model** | Strictly offline mini-internet (air-gapped Raspberry Pi Wi-Fi AP, `net.ipv4.ip_forward=0`, `nftables` forward policy `drop`). Zero open-internet routing. Updates occur manually via USB drive or an explicit, isolated Ethernet maintenance window. |
| **Hardware Baseline** | **Raspberry Pi 4 or Pi 5 (4 GB+ RAM)** with **128 GB+ high-endurance microSD or USB/NVMe SSD** (plus a documented storage tier matrix and secondary caveats for Pi 3B+ / Zero 2 W). |
| **v1 Content Scope** | All four core KidNet wings: (1) **Learn** (Kiwix ZIMs: Vikidia, Simple English Wikipedia, PhET sims, public-domain ebooks, plus browser-native open-source educational suites: **Sugarizer**, **Blockly Games**, **Simon Tatham WASM Puzzles**, **Snap!**, **Music Blocks**, **JClic/H5P**; optional Kolibri/Khan Academy on larger drives), (2) **Play** (high-volume open-source HTML5/WASM games including **`js13kGames`**, classic HTML5, **TIC-80**, **WASM-4**, **Scratch/TurboWarp**, first-class self-hosted **Ruffle** Flash `.swf` runtime with open/CC packs + Parent BYO USB importer, household leaderboards, LAN multiplayer), (3) **Create** (paint/pixel art, comic maker, flipbook animator, music/beat lab, story studio), and (4) **Explore** (whimsical mini-sites: *The Family Fridge*, *The Daily Acorn*, *Pocket Museums*, *Offline Atlas*, *Surprise Me*). |
| **Execution & Scale Model** | **Zero Pi-CPU client-side execution** (*Pi serves bytes, browser runs compute*): static HTML5/WASM/Ruffle/fantasy-console games delivered via Nginx `auth_request` + `X-Accel-Redirect`, scaling to **500–1,000+ titles** with Favorites, Genre chips, **Touch Friendly** filter, and SPDX license-audited `pack-builder` harvesting. |
| **Identity & Enforcement** | Dual-mode: **Profile + 4-digit PIN web portal** (ideal for shared devices) **plus optional per-device MAC binding** (`auto_login` or `pin_locked`). Includes 4 customizable age tiers (`4–6`, `7–9`, `10–12`, `13+`), 3 access levels (`Guided`, `Standard`, `Expanded`), per-child overrides, weekday/weekend quotas, per-wing sub-quotas, bedtime schedules, and gentle wind-down warnings. |
| **Stack** | **TypeScript / Node.js 22 LTS (Fastify)** + **React (Vite)** + **SQLite (`better-sqlite3`, WAL mode)** + **Nginx** + **`kiwix-serve`** + **`hostapd`** + **`dnsmasq`** + **`nftables`** on Raspberry Pi OS 64-bit (`systemd`). |
| **v1 Non-Goals** | Open-web DNS filtering or allowlisted live browsing; local family movies/TV/photos streaming server (deferred to Phase 2+ as an optional Media Pack, while v1 retains manual USB `.kidpack` / `.zim` importing); cloud sync or companion native mobile apps; public/inter-household messaging; proprietary KidNet assets. |

---

## Key Network & Runtime Conventions

All spec documents share these exact defaults so architecture, manifests, and API contracts stay consistent:

- **AP Subnet:** `10.42.0.1/24` (DHCP pool `10.42.0.50`–`10.42.0.200`) — chosen to avoid collisions with typical `192.168.1.x` / `192.168.0.x` home routers during Ethernet maintenance.
- **Local Domain:** `kid.net` (explicitly avoids `.local` due to mDNS/Bonjour conflicts on Apple and Linux clients).
- **Process Binding:**
  - `nginx` edge reverse proxy: `10.42.0.1:80` (optional `443` in Phase 2+)
  - `kidnet-server` (Fastify API + WebSockets + gated proxy): `127.0.0.1:3000`
  - `kiwix-serve` (internal ZIM server): `127.0.0.1:8081`

---

## Reading Order & Document Index

1. [**01 — Research: KidNet Kickstarter & Feasibility Analysis**](./01-research-kidnet.md)
   Teardown of the official KidNet Kickstarter campaign (Noah Simmons, `mykidnet.com`, launched Dec 8, 2026), comparison matrix vs. KidNet-Pi, clean-room licensing boundary, open-source content storage benchmarks, and Raspberry Pi OS networking/captive-portal research.
2. [**02 — Product Requirements & UX Specification**](./02-product-spec.md)
   Personas, 4 default age tiers, access-level & policy precedence rules, shared vs. MAC-bound identity flows, quotas/schedules/gentle wind-downs, First-Boot Setup Wizard, Parent Dashboard (`/parent`) information architecture, accessibility, and physical passcode recovery.
3. [**03 — System, Network, Security & Data Architecture**](./03-system-architecture.md)
   Hardware/storage tier matrix, `systemd` topology, air-gapped `hostapd` + `dnsmasq` + `nftables` + NetworkManager configuration, RFC 8910/8908 captive portal & CNA-escape sequence, zero-Pi-CPU `X-Accel-Redirect` gateway enforcement, HTTP vs. HTTPS Secure-Context tradeoffs, 3-layer offline clock strategy, SD-card longevity, full 15-table SQLite DDL, and REST/WebSocket API contract.
4. [**04 — Content Ecosystem, 4 Wings & `.kidpack` Specification**](./04-content-and-wings-spec.md)
   Unified `manifest.json` and `.kidpack` bundle schema, detailed design of Explore/Learn/Play/Create wings, open-source educational & game catalog matrix (Sugarizer, Blockly, Simon Tatham WASM, `js13kGames`, TIC-80, WASM-4, two-track Ruffle `.swf`), SPDX license-audited harvester, offline hygiene checklist, manual USB/BYO game import workflow, Ethernet Maintenance Mode, and Phase 2+ Media Pack hook.
5. [**05 — Phased Implementation Plan & Verification Matrix**](./05-implementation-plan.md)
   Proposed monorepo layout, 7 build phases (Phase 0 desktop simulator through Phase 6 USB/maintenance hardening), hardware QA test matrix, and risk register with mitigations.

---

## Related Repository Files

- [Project README](../README.md)
- [Project Icon](../assets/icon.svg)
