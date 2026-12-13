/**
 * Turns `next build` into something that can be shipped.
 *
 *   1. copy .next/static into the standalone bundle (the standalone server does
 *      not serve static assets by itself),
 *   2. drop every env file Next traced into the bundle,
 *   3. copy .env.production back in, and only that, when it exists.
 *
 * Without step 2 a `.next/standalone` folder carries the developer's `.env` —
 * passwords, secrets, credentials key — wherever it is copied.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const standalone = path.join(root, '.next', 'standalone');

if (!fs.existsSync(standalone)) {
  console.error('[prepare-standalone] .next/standalone is missing — did next build run?');
  process.exit(1);
}

// 1. static assets
const staticSrc = path.join(root, '.next', 'static');
const staticDest = path.join(standalone, '.next', 'static');
fs.rmSync(staticDest, { recursive: true, force: true });
fs.cpSync(staticSrc, staticDest, { recursive: true });
console.log('[prepare-standalone] copied .next/static');

// 2. no env files travel with the build
for (const entry of fs.readdirSync(standalone)) {
  if (entry === '.env' || entry.startsWith('.env.')) {
    fs.rmSync(path.join(standalone, entry), { recursive: true, force: true });
    console.log(`[prepare-standalone] removed ${entry} from the bundle`);
  }
}

// 3. production env only, when the operator keeps one next to the app
const prodEnv = path.join(root, '.env.production');
if (fs.existsSync(prodEnv)) {
  fs.copyFileSync(prodEnv, path.join(standalone, '.env.production'));
  console.log('[prepare-standalone] copied .env.production');
} else {
  console.log('[prepare-standalone] no .env.production — the bundle ships without env files');
}
