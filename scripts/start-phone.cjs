const { spawn, spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
// Explicitly load the configured public URL so an older inherited environment
// cannot keep bundling the retired port after .env changes.
const envFile = path.join(__dirname, '..', '.env');
let configuredUrl = fs.existsSync(envFile)
  ? fs.readFileSync(envFile, 'utf8').match(/^EXPO_PUBLIC_API_URL=(.*)$/m)?.[1].trim().replace(/^(['"])(.*)\1$/, '$2')
  : undefined;
const expoCli = path.join(path.dirname(require.resolve('expo/package.json')), 'bin', 'cli');
let api;
let child;
async function healthy(url) {
  try {
    const response = await fetch(`${url}/health`, { signal: AbortSignal.timeout(4000) });
    return response.ok && (await response.json()).ok === true;
  } catch { return false; }
}
async function start() {
  if (!configuredUrl) throw new Error('Configure the phone API first: npm.cmd run api:phone');
  const url = new URL(configuredUrl);
  const localAddresses = Object.values(os.networkInterfaces()).flat().filter(Boolean).map(a => a.address);
  if (['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname)) {
    throw new Error('A phone cannot reach this computer through localhost. Run npm.cmd run api:phone first.');
  }
  if (net.isIP(url.hostname) && url.protocol === 'http:' && !localAddresses.includes(url.hostname)) {
    // Refresh only a local development endpoint, preserving hosted API URLs.
    const privateIPv4 = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname);
    if (!privateIPv4 || url.port !== '8000') {
      throw new Error('The configured API IP is no longer on this computer. Run npm.cmd run api:phone to refresh it.');
    }
    const refreshed = spawnSync(process.execPath, [path.join(__dirname, 'configure-phone-api.cjs')], { stdio: 'inherit', windowsHide: true });
    if (refreshed.error) throw refreshed.error;
    if (refreshed.status !== 0) throw new Error('Choose the LAN address using npm.cmd run api:phone -- YOUR_LAN_IP.');
    configuredUrl = fs.readFileSync(envFile, 'utf8').match(/^EXPO_PUBLIC_API_URL=(.*)$/m)[1].trim();
    url.href = configuredUrl;
  }
  if (!await healthy(configuredUrl)) {
    if (!localAddresses.includes(url.hostname) || url.port !== '8000') {
      throw new Error('The configured API is unavailable. Start that API before opening the phone app.');
    }
    const root = path.join(__dirname, '..');
    const python = path.join(root, 'fastapi-backend', '.venv', 'Scripts', 'python.exe');
    if (!fs.existsSync(python)) throw new Error('Set up the API first with fastapi-backend\\start.cmd.');
    console.log('Starting login and shared API services; waiting for database readiness...');
    api = spawn(python, [path.join(root, 'fastapi-backend', 'run.py')], {
      cwd: root, stdio: 'inherit', windowsHide: true, env: { ...process.env, API_PORT: '8000' },
    });
    let startupError;
    api.on('error', error => { startupError = error; });
    const deadline = Date.now() + 45000;
    while (!await healthy(configuredUrl)) {
      if (startupError) throw startupError;
      if (api.exitCode !== null || Date.now() >= deadline) {
        throw new Error('API startup failed. Check the database/network connection and fastapi-backend startup output above.');
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  console.log('API is ready for login.');
// Expo Go gets one native bundle. Production bundles are checked through expo export instead.
child = spawn(process.execPath, [expoCli, 'start', '--go', '--lan', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, ...(configuredUrl ? { EXPO_PUBLIC_API_URL: configuredUrl } : {}), NODE_ENV: 'development', EXPO_NO_METRO_LAZY: '1' },
  windowsHide: true,
});
child.on('exit', code => process.exit(code ?? 1));
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
}
process.on('exit', () => { api?.kill(); });
process.on('SIGINT', () => { child?.kill(); process.exit(130); });
process.on('SIGTERM', () => { child?.kill(); process.exit(143); });
start().catch(error => { console.error(error.message); process.exit(1); });
