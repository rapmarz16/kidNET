import { defineConfig } from 'vitest/config';

// Resolve @kidnet/* to TypeScript source, so tests never run against a stale build.
const conditions = ['kidnet-source'];

export default defineConfig({
  test: {
    projects: [
      'packages/shared',
      'packages/content-sdk',
      'tools/pack-builder',
      'apps/server',
      'apps/portal',
    ].map((root) => ({
      resolve: { conditions },
      ssr: { resolve: { conditions } },
      test: { name: root, root, environment: 'node', include: ['tests/**/*.test.ts'] },
    })),
  },
});
