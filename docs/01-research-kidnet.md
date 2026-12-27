# 01 — Research: KidNet Kickstarter & Feasibility Analysis

This document separates verified public details about the **KidNet** Kickstarter campaign from the architectural and design choices proposed for **KidNet-Pi**.

---

## 1. KidNet Kickstarter Teardown

- **Project & Creator:** **KidNet** by **Noah Simmons** ([`mykidnet.com`](https://mykidnet.com)).
- **Campaign Launch:** Launched on Kickstarter on **December 8, 2026**, positioning itself as an **"offline mini-internet for kids."**
- **Pricing & Business Model:** One-time hardware purchase (community discussions note a general retail figure around **~$369** with early Kickstarter/VIP tiers) and **zero recurring monthly subscriptions**.
- **Core Philosophy (vs. Traditional Parental Routers):** Traditional tools (e.g., Pi-hole, Circle, Bark, router-level DNS filters) start with the open internet and try to block bad destinations. KidNet inverts the model: it creates an **isolated, local wireless network with no open internet at all**. By removing external connectivity, it eliminates ads, strangers, data collection, cloud telemetry, and addictive recommendation algorithms at the architectural level.
- **Zero Client App Installation:** Children connect existing household devices (tablets, phones, laptops) to KidNet's local Wi-Fi network and explore inside a standard web browser.
- **Multi-Child Profiles & Target Audience:**
  - Primarily targeted at **ages 6 to 13** (usable by younger or older kids depending on the household).
  - Supports up to **four children simultaneously**, each with an individual profile, personalized settings, and a **PIN**.
- **Caregiver Controls:** Dedicated caregiver/parent dashboard allowing parents to set boundaries, allowed hours, and gentle screen-time transitions.
- **Expansion & Updates:**
  - Supports plugging in a **USB drive** to load personal media (family photos, videos) and compatible games.
  - **No automatic background cloud downloads:** updates occur manually via USB drive or a brief, parent-approved Ethernet connection to a home router.
- **Hardware Roots Note:** Public descriptions note KidNet is a small standalone plug-and-play box housed in a custom enclosure. Community commentary compares it to single-board computer architectures (such as Raspberry Pi-class Linux boxes), though exact commercial BOM internals are proprietary and not assumed here.

---

## 2. KidNet's 4 Content "Wings" & Whimsical Micro-Sites

Instead of presenting a sterile app grid or open browser, KidNet simulates browsing a cozy, hand-curated web made of linked mini-sites grouped into four thematic wings:

| Wing | Role in KidNet | Documented Public Examples |
| :--- | :--- | :--- |
| **Explore** ("The Wandering Wing") | Curiosity-driven discovery and mini-museums | Interactive globe, deep-sea submarine, planetarium, fossil digging, virtual museums (dinosaurs, oceans, history, art) |
| **Learn** ("The Library Wing") | Safe research "rabbit holes" and educational references | Kid-friendly encyclopedias, stories, science simulations, microscopic world explorers, human anatomy models |
| **Play** ("The Game Room") | Ad-free solo and local multi-device play | Arcade games, platformers, puzzles, classics, high scores, parent-added compatible games |
| **Create** ("The Studio Wing") | Open-ended digital making | Music composition studio, drawing/art, flipbook animator, comic maker, story/skit tools |

Public materials also highlight charming standalone micro-sites ("lore locations") that give the network personality:

- *The Fridge* — a family refrigerator covered in interactive magnetic letters
- *The Ocean* — a deep-sea micro-museum
- *Tornado Alley* — a storm field guide
- *The Daily Acorn* — a self-writing kid newspaper
- *The Scenic Route* — whimsical wanderable exploration

---

## 3. Recreation Strategy: Official KidNet vs. KidNet-Pi

KidNet-Pi mirrors the core offline mini-internet experience faithfully while adding granular parental policy controls and an open pack format suited to DIY Raspberry Pi builders. **Every technical mechanism in the "KidNet-Pi Design" column is our own engineering plan**, not a claim about Noah Simmons' internal software.

| Capability | Official KidNet (Verified Public Info) | KidNet-Pi Design (Our Spec) |
| :--- | :--- | :--- |
| **Air-gapped local Wi-Fi** | Private offline Wi-Fi; no open web | `hostapd` + `dnsmasq` + `nftables` (`ip_forward=0`, forward policy `drop`) on `wlan0` |
| **Browser-only access** | Works on existing tablets, phones, laptops | Zero-install responsive web portal at `http://kid.net` with RFC 8910/8908 captive portal |
| **Concurrent kids / profiles** | Up to 4 concurrent profiles with PINs | Unlimited profiles in SQLite (tested for 4+ concurrent devices on Pi 4/5) with avatar + 4-digit PIN |
| **Device binding** | Not publicly detailed beyond Wi-Fi profiles | Optional per-device **MAC binding** (`auto_login` or `pin_locked`) alongside shared-device PIN login |
| **Age tiers & access levels** | Primarily ages 6–13; per-profile settings | Explicit 4-tier age engine (`4–6`, `7–9`, `10–12`, `13+`), 3 access levels (`Guided`, `Standard`, `Expanded`), plus per-child allow/block overrides |
| **Time limits & wind-downs** | Caregiver hours & gentle transitions | Weekday/weekend total quotas, per-wing sub-quotas, bedtime schedules, idle pause, 10m/5m/1m gentle chimes, Create grace period, instant bonus/pause |
| **4 Content Wings + Micro-sites** | Explore, Learn, Play, Create + micro-sites | All 4 wings recreated with original names, art, open-licensed educational suites (Sugarizer, Blockly Games, Simon Tatham WASM, PhET, JClic/H5P), high-volume HTML5/WASM/fantasy-console games, and first-class self-hosted Ruffle Flash (`.swf`) support |
| **Offline updates** | Manual USB or brief Ethernet | Read-only `udev` USB `.kidpack` importer + explicit parent-toggled Ethernet Maintenance Mode |
| **Family movies / photos streaming** | USB photos/videos supported | **Deferred to Phase 2+** as an optional Family Media Pack (out of scope for v1) |
| **Pack format** | Proprietary ecosystem | Open `.kidpack` archive with JSON `manifest.json` + SHA-256 checksums + hygiene rules |
| **Cost model** | ~$369 one-time hardware, no subscription | DIY Raspberry Pi 4/5 BOM (~$75–$140 depending on RAM/SSD/case/RTC), $0 software/subscriptions |

---

## 4. Clean-Room & Licensing Boundary

KidNet-Pi MUST be a **clean-room recreation** inspired by the public product concept:

- **No proprietary assets:** Do not copy KidNet's logos, artwork, website copy, source code, branding assets, or proprietary content bundles.
- **Original visual identity:** Design original illustrations, typography, icons, and mini-site copy.
- **Open-licensed content only:** Bundle only public-domain, Creative Commons (with required attribution stored in `manifest.json`), MIT/Apache/GPL-compatible software/games, or original first-party creations.
- **Strict offline attribution:** Every bundled pack retains its `license` and `attribution` fields inside the local UI credits page so compliance works completely offline.

---

## 5. Open-Source Ecosystem & Storage Benchmarks

### 5.1 Knowledge & Learning Archives (`kiwix-serve` ZIM Files)

`kiwix-serve` serves compressed `.zim` archives over HTTP with full-text search and negligible runtime CPU/RAM overhead on Raspberry Pi 4/5. Approximate archive sizes observed in public catalogs (exact sizes vary by monthly snapshot):

| Archive | Target Ages | Approx. Size | Notes for KidNet-Pi |
| :--- | :--- | :--- | :--- |
| **Vikidia (English)** | 8–13 | **~80–150 MB** | Written by/for kids; ideal core encyclopedia (French/Spanish snapshots are larger, e.g., FR ~500 MB+) |
| **PhET Interactive HTML5 Sims** | 7–16 | **~100–150 MB** | Interactive math/science sims (physics, chemistry, bio); huge value per MB |
| **Simple English Wikipedia (No-Pic)** | 7–12 | **~300–400 MB** | Simplified vocabulary/grammar; good for Starter storage budgets |
| **Simple English Wikipedia (Maxi)** | 7–13 | **~1.0–1.5 GB** | Includes images; recommended default for 64 GB+ builds |
| **Curated Project Gutenberg Kids' Classics** | 5–15 | **~1–5 GB** | Public-domain storybooks packaged as HTML/EPUB with reading-level metadata |
| **Kolibri modular channels** *(optional)* | 5–18 | **~2–10 GB / set** | Modular grade/subject-specific math & science channels (better fit than full Khan ZIM on 128 GB drives) |
| **Khan Academy English All (Videos)** | 8–18 | **~160–180 GB** | Full video archive; **only practical on 256–512 GB SSD builds** — never assume this fits on a starter SD card |

> **Design Takeaway:** Combining **Vikidia EN + Simple English Wikipedia Maxi + PhET + curated kids' ebooks** fits comfortably in **under ~7 GB**, leaving abundant room on a 64–128 GB drive for games, creative tools, creations, and optional expansion packs.

### 5.2 Open-Source Educational Suites, Games & Creative Building Blocks

To maximize both learning breadth ("open-source ABCmouse"-style suites) and fun arcade volume **without taxing the Raspberry Pi CPU**, every runtime below executes **100% client-side inside the child's browser** while the Pi simply streams immutable static files:

#### Browser-Native Educational Game Suites

| Suite / Project | License (SPDX) | What It Provides | Size / Offline Fit |
| :--- | :--- | :--- | :--- |
| **Sugarizer** (OLPC Sugar web port) | `Apache-2.0` *(core; audit individual activities)* | **50+ offline educational activities** (ages 6–12): math, fractions, abacus, memory, physics, turtle coding, typing, music, drawing, writing | Static HTML5/JS client runs 100% offline **without Sugarizer Server** |
| **Blockly Games** (Google) | `Apache-2.0` | 8 progressive block-coding puzzle games (Puzzle, Maze, Bird, Turtle, Movie, Music, Pond Tutor, Pond) | Tiny static HTML5/JS bundle |
| **Simon Tatham's Portable Puzzle Collection** | `MIT` | **40 classic logic & math puzzles** (Solo/Sudoku, Net, Loopy, Slant, Mines, Bridges, Light Up, Tents, Unequal, Mosaic, etc.) | C compiled to **WebAssembly + JS** (~2 MB total, 0% Pi CPU) |
| **PhET Interactive Simulations** | `CC-BY` / `MIT` | Interactive HTML5 math, physics, chemistry, and biology labs | ~100–150 MB full collection |
| **Snap! (UC Berkeley)** | `AGPL-3.0` | Visual block programming environment (ages 10+) | Static PWA/HTML5 client; honor AGPLv3 source notice in offline Credits |
| **Music Blocks (Sugar Labs)** | `AGPL-3.0` | Block-based music, math & graphics microworld | Static web app; honor AGPLv3 source notice in offline Credits |
| **JClic HTML5 Player** | `GPL-3.0` | Modular educational activities (puzzles, associations, early literacy, math) | Lightweight static HTML5 export player |
| **H5P Standalone Player** | `MIT` *(core)* | Interactive quizzes, flashcards, and literacy micro-lessons | Client-side static player for offline `.h5p` packs |
| **Early-Learning HTML5 Mini-Games** | `MIT` / `GPL` *(per repo)* | Alphabet, phonics, counting, shapes, typing, and vocabulary mini-games sourced from OSGL Kids Browser category & audited GitHub `educational-game` + `html5` repos | Tiny static HTML5/JS bundles |

> **Notable Verified Exclusions & License Caveats:**
> - **GCompris** (`AGPL-3.0`, 150+ activities for ages 2–10): One of the strongest open-source ABCmouse equivalents, **but it currently has no production-ready official WebAssembly/HTML5 browser port** (Qt/C++/QML native apps only due to runtime `.rcc` resource and audio limitations). KidNet-Pi therefore relies on **Sugarizer + JClic/H5P + curated Tier-1 HTML5 packs** for zero-install browser play.
> - **Antura and the Letters** (`CC BY-NC-SA`): Award-winning offline literacy game, **flagged Non-Commercial (`NC`)**. Allowed only as an opt-in personal/non-commercial add-on — excluded from redistributable/default bundles.

#### High-Volume Fun, Arcade & Flash Preservation Ecosystems

| Ecosystem / Runtime | License (SPDX) | Why It Scales Well on KidNet-Pi |
| :--- | :--- | :--- |
| **`js13kGames` Mega-Pack** | Per-repo (`MIT` / `Apache-2.0` / `BSD` / `GPL`) | Annual competition entries capped at **<= 13 KB zipped each** (including the 2018 *"Offline"* theme). **100+ diverse HTML5 games in < 5 MB total**, 100% client-side. |
| **Classic Open-Source HTML5/JS Games** | Per-repo (audited from `leereilly/games`, `bobeff/open-source-games`, OSGL) | Proven lightweight browser classics such as **2048** (`MIT`), **Hextris** (`GPL-3.0`), **HexGL** (`MIT`), Sokoban, Breakout, Chess/Checkers/Reversi, Word, Memory, Maze, and Pinball games. |
| **TIC-80 Fantasy Console** | `MIT` | Built-in 8-bit HTML5/WASM web player running tiny open-licensed `.tic` cartridges (plus built-in Lua/JS sprite, map & chiptune studio for Tier 3–4). |
| **WASM-4 Fantasy Console** | `ISC` | Minimalist 160×160, 4-color WebAssembly web player running tiny open-licensed `.wasm` micro-games (~64 KB each). |
| **Scratch / TurboWarp Offline Player** | `BSD-3` / `GPL` runtime; `CC-BY-SA` projects | Runs bundled and kid-created `.sb3` games locally inside a sandboxed iframe. |
| **Self-Hosted Ruffle Flash Player** (`@ruffle-rs/ruffle`) | `MIT` / `Apache-2.0` | Rust-to-WASM Flash emulator served completely offline (**zero CDN**) to play classic `.swf` games in modern browsers. **Two-track legal model:** *Track A* bundles only explicitly open/CC/public-domain `.swf` games; *Track B* lets parents bulk-import their own legally obtained/archived `.swf` files (e.g., personal Flashpoint preservation copies) via USB. KidNet-Pi never redistributes copyrighted Flash games. |

#### Creative & Exploration Building Blocks

| Capability | Open-Source / Web Standard Building Blocks | Notes |
| :--- | :--- | :--- |
| **LAN couch multiplayer** | Fastify `@fastify/websocket` rooms on Pi | Essential because `ap_isolate=1` blocks direct client-to-client LAN traffic |
| **Music & beat lab** | Web Audio API + Tone.js | Synthesizers, drum sequencers, and note loops work completely offline over HTTP |
| **Paint / pixel / flipbook / comics** | HTML5 Canvas 2D + SVG export | Saves PNG/JSON blobs via `/api/creations` to Pi storage |
| **Offline world atlas** | Leaflet or MapLibre GL + pre-rendered local vector/raster tiles (PMTiles/MBTiles) | Keeps natural/political zoomable maps 100% local |

---

## 6. Key Raspberry Pi Technical Findings

Research into Raspberry Pi OS Bookworm (and later Trixie) highlighted six practical gotchas that directly shape [03 — System Architecture](./03-system-architecture.md):

1. **NetworkManager vs. `hostapd` / `dnsmasq` conflict on `wlan0`:**
   - Bookworm replaced `dhcpcd` with **NetworkManager**. While `nmcli` offers a quick `ipv4.method shared` hotspot mode, it wraps an opaque internal `dnsmasq` instance that restricts custom DHCP Option 114, wildcard DNS redirection, and strict `nftables` integration.
   - **Decision:** Explicitly mark `wlan0` unmanaged in `/etc/NetworkManager/conf.d/kidnet-unmanaged.conf`, then run dedicated `hostapd`, `dnsmasq`, and `nftables` services on `wlan0`, while leaving `eth0` under NetworkManager for manual maintenance connections.
2. **RFC 8910 / RFC 8908 Captive Portal & the CNA Trap:**
   - Modern iOS (14+) and Android (11+) recognize **DHCP Option 114** pointing to an **RFC 8908** JSON API (`captive`, `user-portal-url`, `venue-info-url`). Legacy clients still probe domains like `captive.apple.com` and `clients3.google.com/generate_204`.
   - **Critical UX Trap:** If a portal permanently returns `captive: true`, phones trap kids inside a crippled Captive Network Assistant (CNA) mini-browser (breaking audio, downloads, canvas persistence, and multi-tab browsing) — or drop off the "no internet" Wi-Fi back to cellular!
   - **Decision:** Implement a **CNA-escape state machine** (`/api/capport/ack`) that transitions the client IP to `captive: false` and answers OS probes with "success" once the user taps **Enter KidNet**, keeping Wi-Fi attached while launching the full browser.
3. **Offline Real-Time Clock (RTC) Gap:**
   - **Raspberry Pi 5** includes an onboard RTC powered by an optional rechargeable coin cell. **Raspberry Pi 4** has *no* onboard RTC; after power loss with no NTP, its clock reverts to the last `fake-hwclock` timestamp, which can break bedtime windows and daily quota rollovers.
   - **Decision:** Use a 3-layer clock strategy (optional hardware RTC + parent browser drift detection/1-tap sync + monotonic uptime tracking for active quotas).
4. **MAC Address Randomization:**
   - Modern iOS, iPadOS, Android, and Windows default to rotating private/randomized Wi-Fi MAC addresses per network or over time. If enabled, per-device MAC binding breaks.
   - **Decision:** Never rely exclusively on MAC binding; keep Profile + PIN as the universal fallback and surface clear in-UI setup guidance instructing parents to disable "Private Wi-Fi Address" (or set it to "Fixed") **only on the KidNet SSID**.
5. **Plain HTTP vs. HTTPS Secure Context:**
   - An offline box cannot hold a publicly trusted TLS cert for `kid.net` without requiring parents to manually install and trust a custom Root CA on every device — violating the zero-setup promise.
   - **Decision:** Ship **HTTP-first** (`http://kid.net`) for v1. Canvas, WebGL, Web Audio, WebSockets, and storage APIs all work cleanly over HTTP. Secure-Context-only features (Service Workers, Microphone, WebRTC) are documented as out-of-scope for v1 with an optional Phase 2 Local Root CA upgrade path.
6. **Client-Side Execution & Nginx `X-Accel-Redirect` (Scaling to 1,000+ Games at ~0% Pi CPU):**
   - Streaming hundreds or 1,000+ HTML5, WebAssembly, Sugarizer, TIC-80, WASM-4, `.sb3`, and Ruffle `.swf` games through a Node.js proxy loop wastes Raspberry Pi RAM/CPU. Because all game compute runs **inside the client browser**, the Pi only needs to authorize and hand off static bytes.
   - **Decision:** Use Nginx **`auth_request`** (subrequest to `kidnet-server` `< 2 ms` in-memory policy check) + **`X-Accel-Redirect`** (kernel `sendfile` zero-copy streaming) with `Cache-Control: private, max-age=86400`. Also tag `input_modes_json` (`touch`, `mouse`, `keyboard`) so tablet/phone kids can filter out keyboard-only Flash/HTML5 games.
