# KidNet on Debian & Single-Board Computers

Turns a **Raspberry Pi 4/5**, **Radxa ROCK Pi 4B Plus**, **Raspberry Pi 3B**, or **Debian Bookworm/Trixie VM** (`arm64` or `x86_64`) into an offline KidNet Wi-Fi access point (or wired LAN-only appliance).

| File | Purpose |
| :--- | :--- |
| `install.sh` | Installs and configures everything. Safe to run again. |
| `verify-airgap.sh` | Checks the air gap and captive portal on the device. |
| `templates/` | Every config file that gets installed. |
| `scripts/start-kiwix.sh` | Starts `kiwix-serve`, or exits cleanly when there are no ZIM files. |
| `scripts/check-reset-pin.sh` | Hands off `/boot/firmware/KIDNET_RESET_PIN` or `/boot/KIDNET_RESET_PIN` to `kidnet-server` as a `kidnet`-owned trigger file. |
| `scripts/set-clock.sh` | Sets the UTC wall clock from a validated ISO-8601 timestamp and updates RTCs if present. |
| `scripts/usb-watcher.sh` | Mounts and unmounts USB partitions read-only under `/run/kidnet/usb/<device>`. Started by `udev` through `kidnet-usb-mount@.service`. |
| `scripts/eject-usb.sh` | Unmounts one USB drive for **Safely Eject**. |
| `scripts/maintenance-mode.sh` | Opens the appliance's own Ethernet uplink for 15, 30 or 60 minutes, or closes it. |
| `scripts/reload-kiwix.sh` | Restarts `kiwix-serve` after a ZIM file is added. |

## 1. Prepare Your Hardware

### Raspberry Pi 4 / 5

1. In Raspberry Pi Imager, choose your **Pi 4** or **Pi 5** and **Raspberry Pi OS Lite (64-bit)**, Bookworm or Trixie.
2. In the settings, create a user. Enable SSH if you want to work over the network. Skip the Wi-Fi settings.
3. Boot the Pi with **Ethernet connected**. The installer needs internet access; KidNet does not once it is running.

### Radxa ROCK Pi 4B Plus (2 GB RAM / 32 GB eMMC)

1. Flash **Armbian** or **Radxa Debian** Bookworm/Trixie (`aarch64`) to the 32 GB eMMC or microSD.
2. **Storage budget:** 32 GB eMMC fits the OS plus the **Starter** content tier (~1.5–2 GB of packs & ZIMs) with comfortable headroom for updates and kids' creations. Leave the Standard/Full archive tiers for external USB SSDs.
3. **Built-in RTC header:** Attach a 2-pin coin-cell RTC battery to the ROCK Pi 4B+ RTC battery header so offline schedules and bedtimes stay accurate across power cuts (`sudo hwclock -r`).
4. **Physical passcode reset:** On Armbian / Radxa Debian the boot partition is mounted at `/boot`, so place an empty `KIDNET_RESET_PIN` file at `/boot/KIDNET_RESET_PIN` (both `/boot/firmware/KIDNET_RESET_PIN` and `/boot/KIDNET_RESET_PIN` are checked automatically).

### Raspberry Pi 3B (1 GB RAM)

1. Flash **Raspberry Pi OS Lite (64-bit)** Bookworm or Trixie (`aarch64`).
2. **1 GB RAM tip:** `kidnet-server.service` already caps Node's V8 heap with `NODE_OPTIONS=--max-old-space-size=512`. On 1 GB boards, also enable compressed RAM swap (`sudo apt-get install -y zram-tools`) before running `install.sh` (which warns when `< 1.5 GB` RAM is detected) so `npm ci` and `npm run build` stay smooth.
3. **2.4 GHz Wi-Fi:** The Pi 3B onboard radio supports 2.4 GHz only — keep the default `KIDNET_WIFI_BAND=2.4`.

### Debian VM (`x86_64` or `arm64`)

1. Install **Debian 12 (Bookworm)** or **Debian 13 (Trixie)** with two virtual NICs: one isolated internal/bridge/VLAN NIC for kids' devices (e.g. `enp0s8`) and one uplink/host-only NIC for maintenance & SSH (e.g. `enp0s3`).
2. Run `install.sh --lan-only` with `KIDNET_WLAN_IF` and `KIDNET_ETH_IF` set to your VM's interface names:

```bash
sudo KIDNET_WLAN_IF=enp0s8 KIDNET_ETH_IF=enp0s3 KIDNET_ALLOW_ETH_SSH=1 \
  bash system/pi-os/install.sh --lan-only
```

`--lan-only` skips `hostapd` and `rfkill`, assigns `10.42.0.1/24` to `KIDNET_WLAN_IF`, and runs `dnsmasq`, `nftables`, `nginx`, `kidnet-server`, and `kiwix-serve` on that interface. Pair it with a dedicated wired AP or VM internal network.

Use Ethernet or a console (not Wi-Fi) when running `install.sh` in Wi-Fi AP mode: `KIDNET_WLAN_IF` becomes the access point during installation.

### Clock

Bedtimes and daily limits need the right time while offline.

- **Pi 5 / Radxa ROCK Pi 4B+:** have a clock on board. Plug an RTC battery into the board's battery connector. On Pi 5 with the official rechargeable battery, add `dtparam=rtc_bbat_vchg=3000000` to `/boot/firmware/config.txt` (never do this with a non-rechargeable cell).
- **Pi 4 / Pi 3B:** have no onboard clock. Add a DS3231 I2C module, then put `dtparam=i2c_arm=on` and `dtoverlay=i2c-rtc,ds3231` in `/boot/firmware/config.txt`. Without one, `fake-hwclock` resumes from the last saved time, so the clock runs behind after every power cut.

Reboot, then check with `sudo hwclock -r`.

## 2. Install

```bash
sudo apt-get update && sudo apt-get install -y git
git clone <your KidNet repository URL> ~/kidnet
cd ~/kidnet
sudo KIDNET_WIFI_COUNTRY=US KIDNET_ALLOW_ETH_SSH=1 bash system/pi-os/install.sh
```

Do not clone into `/opt/kidnet`; the installer builds the application and puts it there. **Write down the Wi-Fi name and password it prints.**

| Variable | Default | Meaning |
| :--- | :--- | :--- |
| `KIDNET_WLAN_IF` | `wlan0` | Kids' Wi-Fi AP or LAN-only interface (`1-15` chars `[a-zA-Z0-9._-]`). Saved in `/etc/kidnet/install.env`. |
| `KIDNET_ETH_IF` | `eth0` | Maintenance/SSH uplink interface (`1-15` chars `[a-zA-Z0-9._-]`). Saved in `/etc/kidnet/install.env`. |
| `KIDNET_WIFI_ENABLED` | `1` | `1` runs `hostapd` Wi-Fi AP; `0` (or `--lan-only`) skips `hostapd`/`rfkill` for VMs or wired APs. Saved in `/etc/kidnet/install.env`. |
| `KIDNET_WIFI_COUNTRY` | `US` | Two-letter country code. Set the country you are in; it controls the legal channels and power. |
| `KIDNET_WIFI_BAND` | `2.4` | `2.4` works with the most tablets (and Pi 3B). `5` is faster but has less range. |
| `KIDNET_ALLOW_ETH_SSH` | `0` | `1` allows SSH from `KIDNET_ETH_IF`. Saved in `/etc/kidnet/install.env` across re-runs. SSH from the kids' interface is always blocked. |
| `KIDNET_SETUP_SSID` | `KidNet-Setup-XXXX` | Network name. `XXXX` comes from the Wi-Fi MAC address. |
| `KIDNET_SETUP_PSK` | random | Wi-Fi password, 8–63 printable ASCII characters. Use at least 12. |

With `KIDNET_ALLOW_ETH_SSH=0`, no new SSH connection is possible after installation. You then need a keyboard and screen (or VM console).

### Running it again

- `KIDNET_ALLOW_ETH_SSH`, `KIDNET_WIFI_ENABLED`, `KIDNET_WLAN_IF`, and `KIDNET_ETH_IF` are saved in `/etc/kidnet/install.env` and reused on later runs if you omit them from the environment. Pass them explicitly (or `--lan-only`) to change them.
- The Wi-Fi name, password, country and band are kept. To change any of them, add `--reset-wifi`, which replaces them all; every device must then join again.
- The application is rebuilt only if its source changed, so `--reset-wifi` works without internet.

### Key system wiring

- **Host DNS preserved for Ethernet maintenance:** `/etc/default/dnsmasq` sets `DNSMASQ_EXCEPT="lo"` and `IGNORE_RESOLVCONF=yes` (while keeping `CONFIG_DIR=/etc/dnsmasq.d,...`), so `dnsmasq` serves only `KIDNET_WLAN_IF` and never rewrites the host's own `/etc/resolv.conf`.
- **Service ordering on boot and restart:** systemd drop-ins under `/etc/systemd/system/{hostapd,dnsmasq,nginx}.service.d/kidnet.conf` declare `Requires=kidnet-wlan0.service` and `After=kidnet-wlan0.service` (plus `After=systemd-tmpfiles-setup.service` on `dnsmasq.service`), and `net.ipv4.ip_nonlocal_bind = 1` prevents bind crash-loops if the kids' interface bounces.
- **Memory & local server overrides:** `kidnet-server.service` sets `NODE_OPTIONS=--max-old-space-size=512` (friendly to 1–2 GB boards), optionally loads `/etc/kidnet/server.env` (`EnvironmentFile=-/etc/kidnet/server.env`), and puts `/usr/local/bin` first in `PATH`.

### Previewing

Neither option needs root or changes the system:

```bash
bash system/pi-os/install.sh --dry-run               # print each step
bash system/pi-os/install.sh --stage-dir ./staged    # write the finished config files to ./staged
```

`./staged` contains a Wi-Fi password, so do not commit it.

## 3. Verify

### On the Pi

```bash
sudo /opt/kidnet/system/pi-os/verify-airgap.sh
```

Every line should say `PASS`. `kiwix-serve` has nothing to serve until ZIM files are added, which is reported as a `NOTE`.

It also checks SD-card and eMMC wear settings, the read-only USB rule, and that maintenance mode cannot reach the kids' network. Then work through [section 5](#5-hardware-verification-qa-01-to-qa-12) with real devices.

## 4. USB, Maintenance and Backups

### USB drives

Plug in a FAT32, exFAT or ext4 drive and open `http://kid.net/parent` → **USB Packs & Maintenance**.

- `udev` starts `kidnet-usb-mount@<device>.service`, which mounts each partition `ro,noexec,nosuid,nodev` under `/run/kidnet/usb/<device>`. KidNet never writes to a drive. On ext4, only files that everyone may read can be imported.
- A disk that KidNet itself runs from, such as a USB SSD, is recognised and left alone.
- Pulling a drive out unmounts it. **Safely Eject** does the same first.

| On the drive | Installed as |
| :--- | :--- |
| `.kidpack` | `/srv/kidnet/packs/<slug>/`, after the archive, checksums, licenses, executables and external links are checked. Built-in packs cannot be replaced. |
| `.zim` | `/srv/kidnet/zims/<name>.zim`, plus a small pack `zim-<name>`. `kiwix-serve` is restarted. |
| `.swf`, `.sb3`, `.tic`, `.wasm` | Added to `/srv/kidnet/packs/byo-<kind>/`. Importing the same file again updates it. |

The players for these games need their engines in `play-starter/runtimes/engines/<name>/` (see `tools/pack-builder/play-sources.lock.json`). Put them in the source checkout before running `install.sh`, because the installer replaces built-in packs. Each import copies the engine, so games imported earlier need one more import to pick up a new engine.

### Ethernet maintenance

The kids' network is never routed anywhere. Separately, **the appliance itself can only start connections over `KIDNET_ETH_IF` during a maintenance window**. `kidnet-server` closes the uplink whenever it starts. SSH into the box still works with `KIDNET_ALLOW_ETH_SSH=1`.

- A parent opens a window for 15, 30 or 60 minutes in the dashboard. It closes when the time is over, when the parent taps **Close Now**, or when the cable has been unplugged for 10 seconds.
- The firewall entry has a timeout of its own, so the window ends even if `kidnet-server` has stopped.
- Closing also cuts downloads that are still running.

For `apt` or `git` over SSH, open a window first. The dashboard does not show windows opened this way:

```bash
sudo /opt/kidnet/system/pi-os/scripts/maintenance-mode.sh open 30
sudo apt-get update && sudo apt-get upgrade
sudo /opt/kidnet/system/pi-os/scripts/maintenance-mode.sh close
```

`install.sh` opens the uplink for its own downloads. Time servers cannot be reached while the uplink is closed, so use the dashboard to correct the clock.

`kidnet-server` has no root rights. `/etc/polkit-1/rules.d/50-kidnet.rules` lets it stop USB mounts, restart `kiwix-serve` and start maintenance windows, and nothing else.

### Backup and restore

**Backup** downloads one JSON file with settings, child profiles, devices, per-child rules, favorites, the fridge, the newspaper and high scores. **Restore** checks its SHA-256 checksum and contents, then applies all of it or none.

- Caregiver passcodes and secret keys are never included. Hashes of the children's 4-digit PINs are, and those are easy to guess from the file. **Keep backups private.**
- The checksum finds damage. It does not prove who made the file.
- Restoring signs every child out and keeps the parent signed in. Children, devices and creative work added since the backup are kept.
- Drawings and other Create Wing projects are files in `/srv/kidnet/creations`, and packs are in `/srv/kidnet/packs` and `/srv/kidnet/zims`. Copy those folders separately.
- Rules, favorites and scores for a pack that is not installed are skipped. Install the packs first, then restore.

## 5. Hardware Verification (QA-01 to QA-12)

Run these on the real device before trusting it. `docs/05-implementation-plan.md` has the full pass criteria.

### QA-01: air gap, from a laptop on the KidNet Wi-Fi

Leave the Pi's Ethernet connected to a router with internet access. Turn off the laptop's other connections.

```bash
ping -c 3 1.1.1.1                                   # no reply
traceroute -n 1.1.1.1                               # goes nowhere
curl -m 5 https://1.1.1.1                           # times out
nslookup example.com                                # 10.42.0.1
nslookup example.com 1.1.1.1                        # times out
curl -m 5 http://10.42.0.1:3000/api/health          # times out
curl -m 5 http://10.42.0.1:8081/                    # times out
nc -vz -w 5 10.42.0.1 22                            # times out
curl -m 5 http://10.42.0.1/api/health               # works
```

Repeat all of it while a maintenance window is open. The results must be the same.

To confirm nothing leaks, run `sudo tcpdump -ni eth0 net 10.42.0.0/24` on the Pi at the same time (`sudo apt-get install tcpdump`). It must stay silent.

### QA-02: captive portal, on iOS, Android, Windows 11 and macOS

1. Forget the network, then join it. The welcome page should open by itself.
2. Tap **Enter KidNet**. The sign-in window should close or offer **Done**, and `http://kid.net` should open in the normal browser.
3. Leave the device idle for 10 minutes. It should still be on the KidNet Wi-Fi.

### QA-03: client isolation and multiplayer

Join two devices. `ping` from one to the other must fail. Then play *Four-in-a-Row* between them.

### QA-04: age gates and quotas

Signed in as a Tier 1 child, open `/apps/<tier-3 slug>/` and `/kiwix/content/<blocked zim>/` directly. Both must answer `403`, and so must any game once the daily time is used up.

### QA-05: time limits, idle and grace

Play, then leave the tablet alone for 6 minutes: the timer stops after 5. Continue in Paint Studio until the time runs out: warnings appear at 10, 5 and 1 minutes, and the drawing is saved after 2 minutes of grace.

### QA-06: changing Wi-Fi addresses

Bind a tablet that has its private Wi-Fi address turned off, then turn it on and join again. The child is asked for a PIN, or for approval under `approval_required`.

### QA-07: power loss and clock drift

Pull the power while a child is playing, and again while a pack is being imported. After each restart:

```bash
sudo -u kidnet sqlite3 /var/lib/kidnet/kidnet.db 'PRAGMA integrity_check;'   # ok
sudo ls -A /srv/kidnet/packs /srv/kidnet/zims                                # no .usb-* folders
```

At most 30 seconds of play time may be lost. A board without a clock battery shows the drift warning in `/parent`, and one tap corrects it.

### QA-08: four devices at once

For 30 minutes: two devices search and read ZIM libraries, one paints, one plays. Watch `/api/admin/system/health` (temperature, memory) and `journalctl -k | grep -i oom`, which must stay empty.

### QA-09: USB safety

Prepare a drive with a valid `.kidpack`, one with a changed file, one with a `../` path, one that loads a script from the internet, and one that contains a `.sh` file. Only the first may install. Check the mount while the drive is plugged in, then eject it:

```bash
findmnt -rn -o TARGET,FSTYPE,OPTIONS | grep /run/kidnet/usb   # ro,nosuid,nodev,noexec
systemctl status 'kidnet-usb-mount@*'
```

### QA-10: forgotten passcode

Create an empty `KIDNET_RESET_PIN` file on the boot partition and restart. `/parent` asks for a new passcode, the file is gone, and all children, creations and packs are still there.

### QA-11: hundreds of games

Install 500 or more titles. Filter by **Touch Friendly** and play on four devices. `top` should show the processor nearly idle, because `nginx` sends the files and the tablets do the work.

### QA-12: licenses

`npx vitest run --project tools/pack-builder` in the source checkout covers the accepted and rejected licenses. On the device, check that the Credits page lists every installed pack.

## Troubleshooting

```bash
systemctl status hostapd dnsmasq nginx kidnet-server kidnet-wlan0
journalctl -u hostapd -b
sudo nft list ruleset
```

- **No Wi-Fi network appears:** check the country code, and try `KIDNET_WIFI_BAND=2.4` with `--reset-wifi`.
- **Lost the password:** `sudo grep -E '^(ssid|wpa_passphrase)=' /etc/hostapd/hostapd.conf`
- **A USB drive does not appear:** `systemctl status 'kidnet-usb-mount@*'` and `lsblk -f`. It must be FAT32, exFAT or ext4. A drive that was already plugged in during installation must be plugged in again.
- **Ejecting or maintenance fails:** `journalctl -u polkit -u 'kidnet-maintenance@*' -b`
- **`apt` cannot connect:** open a maintenance window first (section 4).
