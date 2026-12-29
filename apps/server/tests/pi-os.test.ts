import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NETWORK, PORTS, PORTAL_URL, WELCOME_URL } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import { CONTENT_SECURITY_POLICY } from '../src/app.js';
import { loadConfig } from '../src/config/index.js';
import { tempDir } from './helpers.js';

const PI_OS = fileURLToPath(new URL('../../../system/pi-os/', import.meta.url));
const FILES = readdirSync(PI_OS, { recursive: true, encoding: 'utf8' })
  .filter((name) => statSync(join(PI_OS, name)).isFile())
  .map((name) => name.replaceAll('\\', '/'));
const SCRIPTS = FILES.filter((name) => name.endsWith('.sh'));

const read = (name: string) => readFileSync(join(PI_OS, name), 'utf8');
/** Config lines without comments, indentation or blank lines. */
const directives = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim().replace(/\s+/g, ' '))
    .filter((line) => line !== '' && !line.startsWith('#'));
const template = (name: string) => directives(read(`templates/${name}`));

const { gatewayIp, domain } = NETWORK;
const SERVER = `127.0.0.1:${PORTS.server}`;

describe('system/pi-os files', () => {
  it('has the expected scripts', () => {
    expect(SCRIPTS.sort()).toEqual([
      'install.sh',
      'scripts/check-reset-pin.sh',
      'scripts/eject-usb.sh',
      'scripts/maintenance-mode.sh',
      'scripts/reload-kiwix.sh',
      'scripts/set-clock.sh',
      'scripts/start-kiwix.sh',
      'scripts/usb-watcher.sh',
      'verify-airgap.sh',
    ]);
  });

  it.each(FILES)('%s has LF line endings', (name) => {
    expect(readFileSync(join(PI_OS, name)).includes('\r')).toBe(false);
  });

  it.each(SCRIPTS)('%s is a strict bash script', (name) => {
    const text = read(name);
    expect(text.startsWith('#!/usr/bin/env bash\n')).toBe(true);
    expect(text).toMatch(/^set -euo pipefail$/m);
  });

  it('installs every template, and every template exists', () => {
    const manifest = [...read('install.sh').matchAll(/^ {2}"([^|"]+)\|\/[^|"]+\|\d{4}"$/gm)];
    const installed = manifest.map((match) => `templates/${match[1]}`);
    expect(installed.sort()).toEqual(FILES.filter((name) => name.startsWith('templates/')).sort());
  });

  it('never runs hostapd -t, which starts the access point instead of testing its config', () => {
    expect(directives(read('install.sh')).filter((line) => /\bhostapd -t/.test(line))).toEqual([]);
  });

  it('uses numeric nft output and verifies key air-gap invariants in verify-airgap.sh', () => {
    const verify = read('verify-airgap.sh');
    expect(verify).toContain('nft -n list chain inet kidnet_filter forward');
    expect(verify).toContain('nft -n list chain inet kidnet_filter input');
    expect(verify).not.toMatch(/\bnft list chain\b/);
    expect(verify).toContain('ct state invalid drop');
    expect(verify).toContain('net.ipv4.ip_nonlocal_bind=1');
    expect(verify).toContain('clients3.google.com /gen_204 204');
    expect(verify).toContain('DNSMASQ_EXCEPT="lo"');
    expect(verify).toContain('IGNORE_RESOLVCONF=yes');
  });

  it('excludes dev artifacts, pins arm64 and x64 Node SHA-256s, and supports multi-hardware preflight', () => {
    const install = read('install.sh');
    expect(install).toMatch(/VERSION_CODENAME=.*tr -d/);
    expect(install).toMatch(/^APP_SOURCES=\(.* apps packages tools system scripts\)$/m);
    expect(install).toMatch(/^APP_SOURCES=\(.*\bLICENSE\b.*\)$/m);
    expect(install).toContain('-name .dev-data -o -name coverage');
    expect(install).toContain('--exclude=.dev-data --exclude=coverage');
    expect(install).toContain('NODE_SHA256_ARM64=c43161714546e5d65752727747aa2cec49248b03429bc26d406a8c1b097cee85');
    expect(install).toContain('NODE_SHA256_X64=041b90ba23e6cdf953295aa9eb437e4eba1e161eb492d52b63c1860ae428a463');
    expect(install).not.toContain('This is not a Raspberry Pi');
    expect(install).toContain('1536000');
    expect(install).toContain('install -d -m 0750 -o kidnet -g kidnet /var/lib/kidnet /srv/kidnet/zims /srv/kidnet/creations');
    expect(install).toContain('chown -R kidnet:www-data "$target.new"');
    expect(install).toContain('chmod -R u=rwX,g=rX,o=rX "$target.new"');
  });
});

describe('air gap', () => {
  it('leaves only the configured kids interface unmanaged by NetworkManager', () => {
    expect(template('NetworkManager/kidnet-unmanaged.conf')).toEqual([
      '[keyfile]',
      'unmanaged-devices=interface-name:@KIDNET_WLAN_IF@',
    ]);
  });

  it('disables forwarding and allows nonlocal bind in the kernel', () => {
    expect(template('sysctl/99-kidnet-airgap.conf')).toEqual([
      'net.ipv4.ip_forward = 0',
      'net.ipv6.conf.all.forwarding = 0',
      'net.ipv6.conf.default.forwarding = 0',
      'net.ipv6.conf.@KIDNET_WLAN_IF@.disable_ipv6 = 1',
      'net.ipv4.conf.all.send_redirects = 0',
      'net.ipv4.conf.@KIDNET_WLAN_IF@.send_redirects = 0',
      'net.ipv4.ip_nonlocal_bind = 1',
    ]);
  });

  it('has exactly the intended firewall rules', () => {
    expect(template('nftables/kidnet.nft.tmpl')).toEqual([
      'flush ruleset',
      'table inet kidnet_filter {',
      'chain forward {',
      'type filter hook forward priority 0; policy drop;',
      '}',
      'chain input {',
      'type filter hook input priority 0; policy drop;',
      'iifname "lo" accept',
      'ct state established,related accept',
      'ct state invalid drop',
      'iifname "@KIDNET_WLAN_IF@" udp dport { 53, 67, 68 } accept',
      `iifname "@KIDNET_WLAN_IF@" tcp dport { 53, ${PORTS.nginx} } accept`,
      'iifname "@KIDNET_WLAN_IF@" icmp type echo-request limit rate 5/second burst 10 packets accept',
      '@KIDNET_ETH_SSH_RULE@',
      '}',
      'chain output {',
      'type filter hook output priority 0; policy accept;',
      '}',
      '}',
    ]);
  });
});

describe('Wi-Fi services', () => {
  it('configures hostapd for WPA2 with client isolation', () => {
    expect(template('hostapd/hostapd.conf.tmpl')).toEqual(
      expect.arrayContaining([
        'interface=@KIDNET_WLAN_IF@',
        'driver=nl80211',
        'country_code=@KIDNET_WIFI_COUNTRY@',
        'ieee80211d=1',
        'ssid=@KIDNET_SSID@',
        'ignore_broadcast_ssid=0',
        'wmm_enabled=1',
        'auth_algs=1',
        'wpa=2',
        'wpa_key_mgmt=WPA-PSK',
        'rsn_pairwise=CCMP',
        'wpa_passphrase=@KIDNET_PSK@',
        'ap_isolate=1',
      ]),
    );
  });

  it('configures dnsmasq from the shared network constants', () => {
    const conf = template('dnsmasq/kidnet.conf');
    expect(conf).toEqual(
      expect.arrayContaining([
        'interface=@KIDNET_WLAN_IF@',
        'bind-interfaces',
        'no-resolv',
        'no-poll',
        `listen-address=${gatewayIp}`,
        `dhcp-range=${NETWORK.dhcpPoolStart},${NETWORK.dhcpPoolEnd},255.255.255.0,12h`,
        `dhcp-option=option:router,${gatewayIp}`,
        `dhcp-option=option:dns-server,${gatewayIp}`,
        `dhcp-option=114,${PORTAL_URL}/api/capport`,
        'dhcp-leasefile=/run/kidnet/dnsmasq.leases',
        `address=/#/${gatewayIp}`,
      ]),
    );
    expect(conf).not.toContain('domain-needed');
    expect(conf.filter((line) => line.startsWith('server='))).toEqual([]);
  });

  it('keeps dnsmasq off loopback and resolvconf in /etc/default/dnsmasq', () => {
    expect(template('dnsmasq/default')).toEqual([
      'ENABLED=1',
      'CONFIG_DIR=/etc/dnsmasq.d,.dpkg-dist,.dpkg-old,.dpkg-new',
      'DNSMASQ_EXCEPT="lo"',
      'IGNORE_RESOLVCONF=yes',
    ]);
  });
});

describe('nginx', () => {
  const text = read('templates/nginx/kidnet.conf');
  const conf = template('nginx/kidnet.conf');

  it('listens on the Wi-Fi address only and proxies only to kidnet-server', () => {
    expect(conf.filter((line) => line.startsWith('listen '))).toEqual([
      `listen ${gatewayIp}:${PORTS.nginx} default_server;`,
    ]);
    const targets = [...conf.join('\n').matchAll(/proxy_pass ([^;]+);/g)].map((match) => match[1]);
    expect(new Set(targets)).toEqual(new Set([`http://${SERVER}`]));
  });

  it.each([
    '/hotspot-detect.html',
    '/generate_204',
    '/gen_204',
    '/connecttest.txt',
    '/ncsi.txt',
    '/canonical.html',
  ])('proxies the %s probe for any host', (path) => {
    expect(conf).toContain(`location = ${path} { proxy_pass http://${SERVER}; }`);
  });

  it('proxies the API and WebSockets with the real client address, and raises the body limit only for creations and backups', () => {
    expect(conf).toEqual(
      expect.arrayContaining([
        'location /api/creations {',
        'client_max_body_size 4m;',
        'location /api/ {',
        'location /ws/ {',
        'proxy_read_timeout 3600s;',
        'proxy_set_header X-Real-IP $remote_addr;',
        'proxy_set_header X-Forwarded-For $remote_addr;',
        'proxy_set_header Upgrade $http_upgrade;',
        'proxy_set_header Connection $kidnet_connection;',
      ]),
    );
    expect(text).toMatch(/location \/api\/creations \{\s+client_max_body_size 4m;\s+proxy_pass http:\/\/127\.0\.0\.1:3000;\s+\}/);
    expect(conf.filter((line) => line.startsWith('client_max_body_size'))).toEqual([
      'client_max_body_size 4m;',
      'client_max_body_size 32m;',
    ]);
    expect(text).toMatch(/location \/api\/admin\/backup\/ \{\s+client_max_body_size 32m;/);
  });

  it('sends games and articles through kidnet-server, never straight from disk', () => {
    expect(text).toMatch(/location \/apps\/ \{\s+proxy_pass http:\/\/127\.0\.0\.1:3000;\s+\}/);
    expect(conf).toContain(`location = /kiwix { proxy_pass http://${SERVER}; }`);
    expect(text).toMatch(
      /location \/kiwix\/ \{\s+proxy_pass http:\/\/127\.0\.0\.1:3000;\s+#[^\n]+\s+proxy_max_temp_file_size 0;\s+\}/,
    );
    expect(text.match(/\/srv\/kidnet/g)).toHaveLength(1);
  });

  it('serves the portal with the same security headers as kidnet-server', () => {
    expect(conf).toEqual(
      expect.arrayContaining([
        'root /opt/kidnet/apps/portal/dist;',
        `add_header Content-Security-Policy "${CONTENT_SECURITY_POLICY}" always;`,
        'add_header Referrer-Policy "no-referrer" always;',
        'add_header X-Content-Type-Options "nosniff" always;',
      ]),
    );
  });

  it('redirects foreign hosts and keeps packs internal and hardened', () => {
    expect(conf).toEqual(
      expect.arrayContaining(['default 1;', `.${domain} 0;`, `${gatewayIp} 0;`, `return 302 ${WELCOME_URL};`]),
    );
    expect(text).toMatch(
      /location \/_internal\/packs\/ \{\s+internal;\s+alias \/srv\/kidnet\/packs\/;\s+autoindex off;\s+sendfile on;\s+tcp_nopush on;\s+add_header X-Content-Type-Options "nosniff" always;\s+#[^\n]+\s+add_header Content-Security-Policy \$upstream_http_content_security_policy always;\s+add_header Referrer-Policy \$upstream_http_referrer_policy always;\s+\}/,
    );
  });
});

describe('systemd', () => {
  it('assigns the gateway address before the services that need it', () => {
    expect(template('systemd/kidnet-wlan0.service')).toEqual(
      expect.arrayContaining([
        'Type=oneshot',
        'RemainAfterExit=yes',
        'Before=@KIDNET_HOSTAPD_BEFORE@dnsmasq.service nginx.service',
        expect.stringMatching(/^After=sys-subsystem-net-devices-@KIDNET_WLAN_IF_UNIT@\.device\b/),
        '@KIDNET_RFKILL_EXEC@',
        `ExecStart=/usr/bin/env ip address replace ${NETWORK.subnetCidr} dev @KIDNET_WLAN_IF@`,
      ]),
    );
  });

  it('orders hostapd, dnsmasq, and nginx after kidnet-wlan0 via systemd drop-ins', () => {
    expect(template('systemd/hostapd-kidnet.conf')).toEqual([
      '[Unit]',
      'Requires=kidnet-wlan0.service',
      'After=kidnet-wlan0.service',
    ]);
    expect(template('systemd/dnsmasq-kidnet.conf')).toEqual([
      '[Unit]',
      'Requires=kidnet-wlan0.service',
      'After=kidnet-wlan0.service systemd-tmpfiles-setup.service',
    ]);
    expect(template('systemd/nginx-kidnet.conf')).toEqual([
      '[Unit]',
      'Requires=kidnet-wlan0.service',
      'After=kidnet-wlan0.service',
    ]);
  });

  it('runs kidnet-server hardened, on loopback, without the simulator', () => {
    const unit = template('systemd/kidnet-server.service');
    expect(unit).toEqual(
      expect.arrayContaining([
        'After=network.target systemd-tmpfiles-setup.service',
        'Wants=dnsmasq.service',
        'User=kidnet',
        'EnvironmentFile=-/etc/kidnet/server.env',
        'ExecStartPre=+/opt/kidnet/system/pi-os/scripts/check-reset-pin.sh',
        'AmbientCapabilities=CAP_SYS_TIME',
        'CapabilityBoundingSet=CAP_SYS_TIME',
        'NoNewPrivileges=yes',
        'ProtectSystem=strict',
        'PrivateTmp=yes',
        'EnvironmentFile=-/etc/kidnet/install.env',
        'ReadWritePaths=/srv/kidnet/packs /srv/kidnet/zims /srv/kidnet/creations /var/lib/kidnet',
        'ReadOnlyPaths=-/run/kidnet',
      ]),
    );
    const env = Object.fromEntries(
      unit
        .filter((line) => line.startsWith('Environment='))
        .map((line) => {
          const rest = line.slice('Environment='.length);
          const eq = rest.indexOf('=');
          return [rest.slice(0, eq), rest.slice(eq + 1)] as [string, string];
        }),
    );
    expect(env).toEqual({
      PATH: '/usr/local/bin:/usr/bin:/bin',
      NODE_ENV: 'production',
      NODE_OPTIONS: '--max-old-space-size=512',
      KIDNET_DEV_SIM: '0',
      KIDNET_HOST: '127.0.0.1',
      KIDNET_PORT: String(PORTS.server),
      KIDNET_DB_PATH: '/var/lib/kidnet/kidnet.db',
      KIDNET_LEASE_FILE: '/run/kidnet/dnsmasq.leases',
      KIDNET_RESET_PIN_FILE: '/var/lib/kidnet/reset-pin.trigger',
      KIDNET_CLOCK_COMMAND: '/opt/kidnet/system/pi-os/scripts/set-clock.sh',
      KIDNET_PACKS_DIR: '/srv/kidnet/packs',
      KIDNET_CREATIONS_DIR: '/srv/kidnet/creations',
      KIDNET_KIWIX_URL: `http://127.0.0.1:${PORTS.kiwix}`,
      KIDNET_USE_X_ACCEL: '1',
      KIDNET_USB_ROOT: '/run/kidnet/usb',
      KIDNET_ZIMS_DIR: '/srv/kidnet/zims',
      KIDNET_USB_EJECT_COMMAND: '/opt/kidnet/system/pi-os/scripts/eject-usb.sh',
      KIDNET_KIWIX_RELOAD_COMMAND: '/opt/kidnet/system/pi-os/scripts/reload-kiwix.sh',
      KIDNET_MAINTENANCE_COMMAND: '/opt/kidnet/system/pi-os/scripts/maintenance-mode.sh',
    });
    expect(loadConfig(env)).toMatchObject({
      devSim: false,
      host: '127.0.0.1',
      port: PORTS.server,
      clockCommand: '/opt/kidnet/system/pi-os/scripts/set-clock.sh',
      packsDir: resolve('/srv/kidnet/packs'),
      creationsDir: resolve('/srv/kidnet/creations'),
      usbRoot: resolve('/run/kidnet/usb'),
      zimsDir: resolve('/srv/kidnet/zims'),
      ethInterface: 'eth0',
      kiwixUrl: `http://127.0.0.1:${PORTS.kiwix}`,
      useXAccel: true,
    });
  });

  it('hands off both /boot/firmware/KIDNET_RESET_PIN and /boot/KIDNET_RESET_PIN safely in check-reset-pin.sh', () => {
    const script = read('scripts/check-reset-pin.sh');
    expect(script).toContain('/boot/firmware/KIDNET_RESET_PIN');
    expect(script).toContain('/boot/KIDNET_RESET_PIN');
    expect(script).toContain('reset-pin.trigger');
    expect(script).toContain('chown kidnet:kidnet');
    expect(script).toContain('chmod 0600');
    expect(script).toContain('rm -- "$flag"');
    expect(script).toContain('mv -f "$tmp" "$TRIGGER_FILE"');
  });

  it('validates UTC ISO-8601 and updates RTCs in set-clock.sh', () => {
    const script = read('scripts/set-clock.sh');
    expect(script).toContain(
      "ISO_REGEX='^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]{1,3})?Z$'",
    );
    expect(script).toContain('date -u -s "$1"');
    expect(script).toContain('hwclock -w');
    expect(script).toContain('fake-hwclock save');
  });

  it('runs kiwix-serve on loopback and treats an empty library as success', () => {
    const script = read('scripts/start-kiwix.sh');
    expect(script).toContain(`--address=127.0.0.1 --port=${PORTS.kiwix}`);
    expect(script).toMatch(/== 0\)\); then\n[^\n]+\n {2}exit 0/);
    expect(template('systemd/kiwix-serve.service')).toEqual(
      expect.arrayContaining(['User=kidnet', 'Restart=on-failure']),
    );
  });

  it('shares the lease directory and caps the journal', () => {
    expect(template('systemd/tmpfiles-kidnet.conf')).toEqual(['d /run/kidnet 2750 dnsmasq kidnet -']);
    expect(template('systemd/journald-kidnet.conf')).toEqual([
      '[Journal]',
      'SystemMaxUse=64M',
      'RuntimeMaxUse=32M',
    ]);
  });
});

describe('USB, maintenance and wear', () => {
  it('hands only USB file systems to a unit that stops when the drive is gone', () => {
    const [rule, ...rest] = template('udev/99-kidnet-usb.rules');
    expect(rest).toEqual([]);
    for (const part of [
      'SUBSYSTEM=="block"',
      'ENV{ID_BUS}=="usb"',
      'ENV{ID_FS_TYPE}=="vfat|exfat|ext4"',
      'TAG+="systemd"',
      'ENV{SYSTEMD_WANTS}+="kidnet-usb-mount@%k.service"',
    ]) {
      expect(rule).toContain(part);
    }
    // udev kills long-running programs and mounts made by them stay invisible to services.
    expect(rule).not.toContain('RUN');
    const unit = template('systemd/kidnet-usb-mount@.service');
    expect(unit).toEqual(
      expect.arrayContaining([
        'BindsTo=dev-%i.device',
        'RemainAfterExit=yes',
        'ExecStart=/opt/kidnet/system/pi-os/scripts/usb-watcher.sh mount %i',
        'ExecStop=/opt/kidnet/system/pi-os/scripts/usb-watcher.sh unmount %i',
      ]),
    );
    expect(unit.join('\n')).not.toMatch(/Protect|PrivateTmp|ReadOnlyPaths/);
  });

  it('mounts drives read-only without programs, setuid or devices', () => {
    const script = read('scripts/usb-watcher.sh');
    expect(script).toMatch(/^MOUNT_OPTIONS=ro,noexec,nosuid,nodev$/m);
    expect(script).toContain('USB_ROOT=$RUN_DIR/usb');
    expect(script).toContain('mount -t "$fstype" -o "$options" -- "$DEVICE" "$TARGET"');
    expect(script).toContain('noload');
    expect(script).not.toMatch(/\brw\b|remount/);
  });

  it('lets kidnet-server control only its own units', () => {
    type Result = 'yes' | 'pass';
    let rule: ((action: object, subject: object) => Result) | undefined;
    const polkit = {
      Result: { YES: 'yes', NOT_HANDLED: 'pass' },
      addRule: (added: typeof rule) => (rule = added),
    };
    new Function('polkit', read('templates/polkit/50-kidnet.rules'))(polkit);
    const ask = (unit: string, verb: string, user = 'kidnet', id = 'org.freedesktop.systemd1.manage-units') =>
      rule!({ id, lookup: (key: string) => ({ unit, verb })[key] }, { user });

    expect(ask('kiwix-serve.service', 'restart')).toBe('yes');
    expect(ask('kidnet-usb-mount@sda1.service', 'stop')).toBe('yes');
    expect(ask('kidnet-maintenance@open-30.service', 'start')).toBe('yes');
    expect(ask('kidnet-maintenance@close.service', 'start')).toBe('yes');
    for (const [unit, verb] of [
      ['kiwix-serve.service', 'stop'],
      ['nftables.service', 'stop'],
      ['kidnet-usb-mount@sda1.service', 'start'],
      ['kidnet-usb-mount@sda1.service.evil.service', 'stop'],
      ['kidnet-maintenance@open-600.service', 'start'],
      ['ssh.service', 'start'],
    ] as const) {
      expect(ask(unit, verb), `${verb} ${unit}`).toBe('pass');
    }
    expect(ask('kiwix-serve.service', 'restart', 'www-data')).toBe('pass');
    expect(ask('kiwix-serve.service', 'restart', 'kidnet', 'org.freedesktop.login1.reboot')).toBe('pass');
  });

  it('opens only outgoing traffic of the appliance itself, for a time the kernel enforces', () => {
    const script = read('scripts/maintenance-mode.sh');
    expect(script).toContain('type filter hook output');
    expect(script).not.toMatch(/hook (?:forward|input)|masquerade|ip_forward/);
    expect(script).toContain('timeout ${MINUTES}m');
    expect(script).toMatch(/oifname @open_uplink accept\n {4}drop\n/);
    expect(script).toContain('open-15 | open-30 | open-60)');
    expect(template('systemd/kidnet-maintenance@.service')).toEqual(
      expect.arrayContaining([
        'ExecStart=/opt/kidnet/system/pi-os/scripts/maintenance-mode.sh %i',
        'CapabilityBoundingSet=CAP_NET_ADMIN',
      ]),
    );
  });

  it('checks wear, USB and maintenance in verify-airgap.sh', () => {
    const verify = read('verify-airgap.sh');
    for (const part of [
      'journald_setting SystemMaxUse',
      'findmnt -n -o FSTYPE --target /run/kidnet',
      'access_log off;',
      'MOUNT_OPTIONS=ro,noexec,nosuid,nodev',
      'nft -n list table inet kidnet_maintenance',
    ]) {
      expect(verify).toContain(part);
    }
  });

  it('installs polkit and reopens the uplink for its own downloads', () => {
    const install = read('install.sh');
    expect(install).toMatch(/^ {2}nginx .*\bpolkitd$/m);
    expect(install).toMatch(/\n {2}open_uplink\n {2}install_packages\n/);
    expect(install).toContain('udevadm control --reload');
  });
});

// Git's bash on Windows, because plain `bash` there may be WSL.
const BASH = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash';

describe.skipIf(!existsSync(BASH))('install.sh --stage-dir', { timeout: 60_000 }, () => {
  function stage(dir: string, env: Record<string, string> = {}, ...args: string[]) {
    const inherited = Object.fromEntries(
      Object.entries(process.env).filter(([name]) => !name.startsWith('KIDNET_')),
    );
    const result = spawnSync(BASH, [join(PI_OS, 'install.sh'), '--stage-dir', dir, ...args], {
      env: { ...inherited, ...env },
      encoding: 'utf8',
    });
    return { status: result.status, output: result.stdout + result.stderr };
  }
  const staged = (dir: string, path: string) => directives(readFileSync(join(dir, path), 'utf8'));
  const hostapd = (dir: string) => staged(dir, 'etc/hostapd/hostapd.conf');
  const SSH_RULE = 'iifname "eth0" tcp dport 22 accept';

  it('renders defaults, then keeps the credentials until --reset-wifi', () => {
    const dir = tempDir();
    const first = stage(dir);
    expect(first.output).toContain('Password:');
    expect(first.status).toBe(0);
    const before = hostapd(dir);
    expect(before).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^ssid=KidNet-Setup-[0-9A-F]{4}$/),
        expect.stringMatching(/^wpa_passphrase=[A-Za-z2-9]{16}$/),
        'country_code=US',
        'hw_mode=g',
        'channel=6',
      ]),
    );
    expect(staged(dir, 'etc/nftables.conf')).not.toContain(SSH_RULE);
    expect(staged(dir, 'etc/kidnet/install.env')).toEqual([
      'KIDNET_ALLOW_ETH_SSH=0',
      'KIDNET_WIFI_ENABLED=1',
      'KIDNET_WLAN_IF=wlan0',
      'KIDNET_ETH_IF=eth0',
    ]);
    expect(staged(dir, 'etc/systemd/system/kidnet-wlan0.service')).toEqual(
      expect.arrayContaining([
        'Wants=sys-subsystem-net-devices-wlan0.device',
        'After=sys-subsystem-net-devices-wlan0.device systemd-rfkill.service NetworkManager.service',
        'Before=hostapd.service dnsmasq.service nginx.service',
        'ExecStart=/usr/bin/env rfkill unblock wifi',
        `ExecStart=/usr/bin/env ip address replace ${NETWORK.subnetCidr} dev wlan0`,
      ]),
    );
    expect(staged(dir, 'etc/default/dnsmasq')).toEqual(
      expect.arrayContaining(['DNSMASQ_EXCEPT="lo"', 'IGNORE_RESOLVCONF=yes']),
    );
    expect(staged(dir, 'etc/systemd/system/hostapd.service.d/kidnet.conf')).toEqual(
      expect.arrayContaining(['Requires=kidnet-wlan0.service', 'After=kidnet-wlan0.service']),
    );
    expect(staged(dir, 'etc/systemd/system/dnsmasq.service.d/kidnet.conf')).toEqual(
      expect.arrayContaining([
        'Requires=kidnet-wlan0.service',
        'After=kidnet-wlan0.service systemd-tmpfiles-setup.service',
      ]),
    );
    expect(staged(dir, 'etc/systemd/system/nginx.service.d/kidnet.conf')).toEqual(
      expect.arrayContaining(['Requires=kidnet-wlan0.service', 'After=kidnet-wlan0.service']),
    );
    expect(existsSync(join(dir, 'opt/kidnet/LICENSE'))).toBe(true);
    expect(existsSync(join(dir, 'opt/kidnet/system/pi-os/scripts/check-reset-pin.sh'))).toBe(true);
    expect(existsSync(join(dir, 'opt/kidnet/system/pi-os/scripts/set-clock.sh'))).toBe(true);
    for (const name of ['usb-watcher', 'eject-usb', 'maintenance-mode', 'reload-kiwix']) {
      expect(existsSync(join(dir, `opt/kidnet/system/pi-os/scripts/${name}.sh`)), name).toBe(true);
    }
    for (const path of [
      'etc/udev/rules.d/99-kidnet-usb.rules',
      'etc/polkit-1/rules.d/50-kidnet.rules',
      'etc/systemd/system/kidnet-usb-mount@.service',
      'etc/systemd/system/kidnet-maintenance@.service',
    ]) {
      expect(existsSync(join(dir, path)), path).toBe(true);
    }
    expect(existsSync(join(dir, 'srv/kidnet/creations'))).toBe(true);
    expect(existsSync(join(dir, 'srv/kidnet/zims'))).toBe(true);
    for (const slug of [
      'create-studios',
      'explore-starter',
      'play-arcade',
      'play-starter',
      'worlds-3d-play',
      'labs-3d-learn',
      'learn-academy',
      'play-deluxe',
      'play-favorites',
      'geo-explorer',
    ]) {
      expect(existsSync(join(dir, 'srv/kidnet/packs', slug, 'manifest.json')), slug).toBe(true);
    }
    const leftovers = readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((name) => statSync(join(dir, name)).isFile() && !name.endsWith('.sh'))
      .filter((name) => /@KIDNET_/.test(readFileSync(join(dir, name), 'utf8')));
    expect(leftovers).toEqual([]);

    const second = stage(dir);
    expect(second.output).not.toContain('Password:');
    expect(hostapd(dir)).toEqual(before);

    expect(stage(dir, {}, '--reset-wifi').status).toBe(0);
    expect(hostapd(dir)).not.toEqual(before);
  });

  it('persists KIDNET_ALLOW_ETH_SSH=1 across re-runs until explicitly disabled', () => {
    const dir = tempDir();

    const first = stage(dir, { KIDNET_ALLOW_ETH_SSH: '1' });
    expect(first.status).toBe(0);
    expect(staged(dir, 'etc/nftables.conf')).toContain(SSH_RULE);
    expect(staged(dir, 'etc/kidnet/install.env')).toContain('KIDNET_ALLOW_ETH_SSH=1');

    // Re-running without KIDNET_ALLOW_ETH_SSH preserves SSH access and logs the saved choice.
    const rerun = stage(dir);
    expect(rerun.status).toBe(0);
    expect(rerun.output).toContain('Keeping saved KIDNET_ALLOW_ETH_SSH=1');
    expect(staged(dir, 'etc/nftables.conf')).toContain(SSH_RULE);
    expect(staged(dir, 'etc/kidnet/install.env')).toContain('KIDNET_ALLOW_ETH_SSH=1');

    // Explicitly passing KIDNET_ALLOW_ETH_SSH=0 turns it back off and saves the override.
    const disabled = stage(dir, { KIDNET_ALLOW_ETH_SSH: '0' });
    expect(disabled.status).toBe(0);
    expect(staged(dir, 'etc/nftables.conf')).not.toContain(SSH_RULE);
    expect(staged(dir, 'etc/kidnet/install.env')).toContain('KIDNET_ALLOW_ETH_SSH=0');

    const afterDisable = stage(dir);
    expect(afterDisable.status).toBe(0);
    expect(staged(dir, 'etc/nftables.conf')).not.toContain(SSH_RULE);
  });

  it('supports custom KIDNET_WLAN_IF / KIDNET_ETH_IF and --lan-only VM mode with persistence', () => {
    const dir = tempDir();
    const first = stage(
      dir,
      { KIDNET_WLAN_IF: 'enp0s8', KIDNET_ETH_IF: 'enp0s3', KIDNET_ALLOW_ETH_SSH: '1' },
      '--lan-only',
    );
    expect(first.status, first.output).toBe(0);
    expect(first.output).not.toContain('Password:');
    expect(existsSync(join(dir, 'etc/hostapd/hostapd.conf'))).toBe(false);
    expect(existsSync(join(dir, 'etc/systemd/system/hostapd.service.d/kidnet.conf'))).toBe(false);
    expect(staged(dir, 'etc/kidnet/install.env')).toEqual([
      'KIDNET_ALLOW_ETH_SSH=1',
      'KIDNET_WIFI_ENABLED=0',
      'KIDNET_WLAN_IF=enp0s8',
      'KIDNET_ETH_IF=enp0s3',
    ]);
    expect(staged(dir, 'etc/NetworkManager/conf.d/kidnet-unmanaged.conf')).toEqual([
      '[keyfile]',
      'unmanaged-devices=interface-name:enp0s8',
    ]);
    expect(staged(dir, 'etc/sysctl.d/99-kidnet-airgap.conf')).toEqual(
      expect.arrayContaining([
        'net.ipv6.conf.enp0s8.disable_ipv6 = 1',
        'net.ipv4.conf.enp0s8.send_redirects = 0',
      ]),
    );
    expect(staged(dir, 'etc/dnsmasq.d/kidnet.conf')).toContain('interface=enp0s8');
    expect(staged(dir, 'etc/nftables.conf')).toEqual(
      expect.arrayContaining([
        'iifname "enp0s8" udp dport { 53, 67, 68 } accept',
        `iifname "enp0s8" tcp dport { 53, ${PORTS.nginx} } accept`,
        'iifname "enp0s3" tcp dport 22 accept',
      ]),
    );
    const wlanUnit = staged(dir, 'etc/systemd/system/kidnet-wlan0.service');
    expect(wlanUnit).toEqual(
      expect.arrayContaining([
        'Wants=sys-subsystem-net-devices-enp0s8.device',
        'After=sys-subsystem-net-devices-enp0s8.device NetworkManager.service',
        'Before=dnsmasq.service nginx.service',
        `ExecStart=/usr/bin/env ip address replace ${NETWORK.subnetCidr} dev enp0s8`,
      ]),
    );
    expect(wlanUnit.join('\n')).not.toContain('rfkill');
    expect(wlanUnit.join('\n')).not.toContain('hostapd');

    // Re-running without flags or env vars preserves --lan-only and custom interfaces.
    const rerun = stage(dir);
    expect(rerun.status, rerun.output).toBe(0);
    expect(existsSync(join(dir, 'etc/hostapd/hostapd.conf'))).toBe(false);
    expect(staged(dir, 'etc/kidnet/install.env')).toEqual([
      'KIDNET_ALLOW_ETH_SSH=1',
      'KIDNET_WIFI_ENABLED=0',
      'KIDNET_WLAN_IF=enp0s8',
      'KIDNET_ETH_IF=enp0s3',
    ]);
    expect(staged(dir, 'etc/dnsmasq.d/kidnet.conf')).toContain('interface=enp0s8');
  });

  it('copies special characters literally and applies the options', () => {
    const dir = tempDir();
    const ssid = 'A&/\\$|@KIDNET_PSK@';
    const psk = 'p&a\\1/$HOME "x@KIDNET_SSID@';
    const result = stage(dir, {
      KIDNET_SETUP_SSID: ssid,
      KIDNET_SETUP_PSK: psk,
      KIDNET_WIFI_COUNTRY: 'DE',
      KIDNET_WIFI_BAND: '5',
      KIDNET_ALLOW_ETH_SSH: '1',
    });
    expect(result.status).toBe(0);
    expect(hostapd(dir)).toEqual(
      expect.arrayContaining([
        `ssid=${ssid}`,
        `wpa_passphrase=${psk}`,
        'country_code=DE',
        'hw_mode=a',
        'channel=36',
        'ieee80211ac=1',
      ]),
    );
    expect(staged(dir, 'etc/nftables.conf')).toContain(SSH_RULE);
  });

  it.each<Record<string, string>>([
    { KIDNET_SETUP_PSK: 'short' },
    { KIDNET_SETUP_PSK: 'line one\nwpa=0' },
    { KIDNET_SETUP_SSID: 'a\nap_isolate=0' },
    { KIDNET_WIFI_COUNTRY: 'us' },
    { KIDNET_WIFI_BAND: '6' },
    { KIDNET_ALLOW_ETH_SSH: 'yes' },
    { KIDNET_WIFI_ENABLED: 'maybe' },
    { KIDNET_WLAN_IF: 'lo' },
    { KIDNET_WLAN_IF: 'bad/iface' },
    { KIDNET_WLAN_IF: 'waytoolonginterface' },
    { KIDNET_ETH_IF: 'bad iface' },
    { KIDNET_WLAN_IF: 'enp0s8', KIDNET_ETH_IF: 'enp0s8', KIDNET_ALLOW_ETH_SSH: '1' },
  ])('rejects %j', (env) => {
    const dir = tempDir();
    expect(stage(dir, env).status).toBe(1);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('writes nothing under --dry-run', () => {
    const dir = tempDir();
    expect(stage(dir, {}, '--dry-run').status).toBe(0);
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe.skipIf(!existsSync(BASH))('pi-os bash scripts', () => {
  it.each(SCRIPTS)('passes bash -n syntax check for %s', (name) => {
    const result = spawnSync(BASH, ['-n', join(PI_OS, name)], { encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
  });

  it.each<string[]>([
    [],
    ['2026-07-15T12:00:00Z', 'extra'],
    ['2026-07-15'],
    ['2026-07-15T12:00:00+02:00'],
    ['2026-07-15T12:00:00.1234Z'],
    ['--set=2026-07-15T12:00:00Z'],
    ['2026-07-15T12:00:00Z; id'],
    ['$(whoami)'],
    ['2026-07-15T12:00:00Z\n$(id)'],
  ])('set-clock.sh rejects invalid args %j', (...args) => {
    const result = spawnSync(BASH, [join(PI_OS, 'scripts/set-clock.sh'), ...args], {
      encoding: 'utf8',
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('UTC ISO-8601');
  });

  it.each<[script: string, ...args: string[]]>([
    ['usb-watcher.sh'],
    ['usb-watcher.sh', 'mount'],
    ['usb-watcher.sh', 'format', 'sda1'],
    ['usb-watcher.sh', 'mount', '../sda1'],
    ['usb-watcher.sh', 'mount', 'mmcblk0p2'],
    ['usb-watcher.sh', 'mount', 'sda1; id'],
    ['usb-watcher.sh', 'unmount', 'sda1\n$(id)'],
    ['eject-usb.sh'],
    ['eject-usb.sh', 'sda1', 'sdb1'],
    ['eject-usb.sh', '--help'],
    ['eject-usb.sh', '../../etc'],
    ['eject-usb.sh', 'sda1 kiwix-serve'],
    ['reload-kiwix.sh', 'nginx'],
    ['maintenance-mode.sh'],
    ['maintenance-mode.sh', 'open'],
    ['maintenance-mode.sh', 'open', '600'],
    ['maintenance-mode.sh', 'open', '15; id'],
    ['maintenance-mode.sh', 'open', '15', '30'],
    ['maintenance-mode.sh', 'open-99'],
    ['maintenance-mode.sh', 'close', 'now'],
  ])('%s rejects invalid args %j %j', (script, ...args) => {
    const result = spawnSync(BASH, [join(PI_OS, 'scripts', script), ...args], { encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('ERROR:');
  });
});
