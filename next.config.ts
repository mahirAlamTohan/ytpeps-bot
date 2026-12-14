import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Native module — must stay outside the bundler.
  serverExternalPackages: ['better-sqlite3'],
  // Single self-contained server for the VPS.
  output: 'standalone',
  // The SQLite file is runtime state, not a build input: without this, Next
  // traces data/app.db into .next/standalone and a deploy can ship the
  // developer's database over the live one.
  outputFileTracingExcludes: {
    '/*': ['./data/**'],
  },
  poweredByHeader: false,
  // The floating N badge sits on top of form fields in development.
  devIndicators: false,
  // Baseline hardening for a desk that only ever talks to itself.
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'x-frame-options', value: 'DENY' },
          { key: 'x-content-type-options', value: 'nosniff' },
          { key: 'referrer-policy', value: 'no-referrer' },
          { key: 'permissions-policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
