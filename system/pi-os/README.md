# KidNet on Raspberry Pi OS

Turns a Raspberry Pi 4 or 5 into an offline KidNet Wi-Fi access point.

| File | Purpose |
| :--- | :--- |
| `install.sh` | Installs and configures everything. Safe to run again. |
| `verify-airgap.sh` | Checks the air gap and captive portal on the Pi. |
| `templates/` | Every config file that gets installed. |
| `scripts/start-kiwix.sh` | Starts `kiwix-serve`, or exits cleanly when there are no ZIM files. |
| `scripts/check-reset-pin.sh` | Hands off `/boot/firmware/KIDNET_RESET_PIN` to `kidnet-server` as a `kidnet`-owned trigger file. |
| `scripts/set-clock.sh` | Sets the UTC wall clock from a validated ISO-8601 timestamp and updates RTCs if present. |

## 1. Flash the Pi

1. In Raspberry Pi Imager, choose your **Pi 4** or **Pi 5** and **Raspberry Pi OS Lite (64-bit)**, Bookworm or Trixie.
2. In the settings, create a user. Enable SSH if you want to work over the network. Skip the Wi-Fi settings.
3. Boot the Pi with **Ethernet connected**. The installer needs internet access; KidNet does not once it is running.

Use Ethernet or a keyboard and screen, not Wi-Fi: `wlan0` becomes the access point during installation.

### Clock

Bedtimes and daily limits need the right time while offline.

- **Pi 5:** has a clock on board. Plug an RTC battery into the `BAT` (J5) connector. To charge the official rechargeable battery, add `dtparam=rtc_bbat_vchg=3000000` to `/boot/firmware/config.txt`. Never do this with a non-rechargeable cell.
- **Pi 4:** has no clock. Add a DS3231 I2C module, then put `dtparam=i2c_arm=on` and `dtoverlay=i2c-rtc,ds3231` in `/boot/firmware/config.txt`. Without one, `fake-hwclock` resumes from the last saved time, so the clock runs behind after every power cut.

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
| `KIDNET_WIFI_COUNTRY` | `US` | Two-letter country code. Set the country you are in; it controls the legal channels and power. |
| `KIDNET_WIFI_BAND` | `2.4` | `2.4` works with the most tablets. `5` is faster but has less range. |
| `KIDNET_ALLOW_ETH_SSH` | `0` | `1` allows SSH from `eth0`. Saved in `/etc/kidnet/install.env` across re-runs. SSH from the kids' Wi-Fi is always blocked. |
| `KIDNET_SETUP_SSID` | `KidNet-Setup-XXXX` | Network name. `XXXX` comes from the Wi-Fi MAC address. |
| `KIDNET_SETUP_PSK` | random | Wi-Fi password, 8–63 printable ASCII characters. Use at least 12. |

With `KIDNET_ALLOW_ETH_SSH=0`, no new SSH connection is possible after installation. You then need a keyboard and screen.

### Running it again

- `KIDNET_ALLOW_ETH_SSH` is saved in `/etc/kidnet/install.env` and reused on later runs if you omit it from the environment. Pass `KIDNET_ALLOW_ETH_SSH=0` explicitly to turn Ethernet SSH back off (or `=1` to enable it).
- The Wi-Fi name, password, country and band are kept. To change any of them, add `--reset-wifi`, which replaces them all; every device must then join again.
- The application is rebuilt only if its source changed, so `--reset-wifi` works without internet.

### Key system wiring

- **Host DNS preserved for Ethernet maintenance:** `/etc/default/dnsmasq` sets `DNSMASQ_EXCEPT="lo"` and `IGNORE_RESOLVCONF=yes` (while keeping `CONFIG_DIR=/etc/dnsmasq.d,...`), so `dnsmasq` serves only `wlan0` and never rewrites the Pi's own `/etc/resolv.conf`.
- **Service ordering on boot and restart:** systemd drop-ins under `/etc/systemd/system/{hostapd,dnsmasq,nginx}.service.d/kidnet.conf` declare `Requires=kidnet-wlan0.service` and `After=kidnet-wlan0.service` (plus `After=systemd-tmpfiles-setup.service` on `dnsmasq.service`), and `net.ipv4.ip_nonlocal_bind = 1` prevents bind crash-loops if `wlan0` bounces.
- **Local server overrides:** `kidnet-server.service` optionally loads `/etc/kidnet/server.env` (`EnvironmentFile=-/etc/kidnet/server.env`) and puts `/usr/local/bin` first in `PATH`.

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

To confirm nothing leaks, run `sudo tcpdump -ni eth0 net 10.42.0.0/24` on the Pi at the same time (`sudo apt-get install tcpdump`). It must stay silent.

### QA-02: captive portal, on iOS, Android, Windows 11 and macOS

1. Forget the network, then join it. The welcome page should open by itself.
2. Tap **Enter KidNet**. The sign-in window should close or offer **Done**, and `http://kid.net` should open in the normal browser.
3. Leave the device idle for 10 minutes. It should still be on the KidNet Wi-Fi.

## Troubleshooting

```bash
systemctl status hostapd dnsmasq nginx kidnet-server kidnet-wlan0
journalctl -u hostapd -b
sudo nft list ruleset
```

- **No Wi-Fi network appears:** check the country code, and try `KIDNET_WIFI_BAND=2.4` with `--reset-wifi`.
- **Lost the password:** `sudo grep -E '^(ssid|wpa_passphrase)=' /etc/hostapd/hostapd.conf`
- **Added a ZIM file:** put it in `/srv/kidnet/zims`, readable by the `kidnet` user, then `sudo systemctl restart kiwix-serve`.
