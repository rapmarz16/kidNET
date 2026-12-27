import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig } from 'vite';

const server = `http://127.0.0.1:${process.env.KIDNET_PORT ?? '3000'}`;

const probePaths = [
  '/hotspot-detect.html',
  '/generate_204',
  '/gen_204',
  '/connecttest.txt',
  '/ncsi.txt',
  '/canonical.html',
];

export default defineConfig({
  plugins: [react()],
  // Bundle workspace packages from source, so the portal never needs them built first.
  resolve: { conditions: ['kidnet-source', ...defaultClientConditions] },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': server,
      '/apps': server,
      '/kiwix': server,
      '/ws': { target: server, ws: true },
      ...Object.fromEntries(probePaths.map((path) => [path, server])),
    },
  },
});
