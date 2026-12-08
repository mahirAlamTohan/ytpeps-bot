/** @type {import('next').NextConfig} */
const nextConfig = {
  // Native module — must stay outside the bundler.
  serverExternalPackages: ['better-sqlite3'],
  // Single self-contained server for the VPS.
  output: 'standalone',
  poweredByHeader: false,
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
  // Dev-only. Without these, opening the app on 127.0.0.1 or through a tunnel
  // blocks /_next/hmr and Server Actions as cross-origin — which looks like a
  // dead UI (clicks do nothing, no console error).
  allowedDevOrigins: ['127.0.0.1', 'localhost', '*.asse.devtunnels.ms', '*.ngrok-free.app', '*.ngrok.io'],
  experimental: {
    serverActions: {
      allowedOrigins: [
        'localhost:3000',
        '127.0.0.1:3000',
        '*.asse.devtunnels.ms',
        '**.asse.devtunnels.ms',
        '*.ngrok-free.app',
        '*.ngrok.io',
      ],
    },
  },
};

export default nextConfig;
