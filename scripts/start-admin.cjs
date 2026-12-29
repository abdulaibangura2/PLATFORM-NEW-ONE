const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const net = require('node:net');
const { pathToFileURL } = require('node:url');

const adminRoot = path.resolve(__dirname, '..', 'admin');
const address = 'http://127.0.0.1:5173';
const args = process.argv.slice(2);
let child;
const services = [];

async function healthy(url) {
  try {
    const response = await fetch(`${url}/health`, { signal: AbortSignal.timeout(4000) });
    return response.ok && (await response.json()).ok === true;
  } catch { return false; }
}

function portOpen(url) {
  return new Promise(resolve => {
    const target = new URL(url);
    const socket = net.createConnection({ host: target.hostname, port: Number(target.port) }, () => {
      socket.destroy(); resolve(true);
    });
    socket.setTimeout(1000, () => { socket.destroy(); resolve(false); });
    socket.on('error', () => resolve(false));
  });
}

async function ensureBackend() {
  const { loadEnv } = await import(pathToFileURL(require.resolve('vite', { paths: [adminRoot] })).href);
  const modeIndex = args.indexOf('--mode');
  const mode = modeIndex >= 0 ? args[modeIndex + 1] : 'development';
  const env = loadEnv(mode, adminRoot, 'VITE_');
  const endpoint = (process.env.VITE_API_URL || env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');
  const url = new URL(endpoint);
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.port !== '8000') {
    if (!await healthy(endpoint)) throw new Error('The configured API is unavailable. Start it before opening admin.');
    return;
  }
  const root = path.resolve(adminRoot, '..');
  const backend = path.join(root, 'fastapi-backend');
  const python = path.join(backend, '.venv', 'Scripts', 'python.exe');
  async function ensure(url, command, commandArgs, cwd, env = process.env) {
    if (await healthy(url)) return;
    // The auth/media service may return a non-OK health response while still
    // owning the port. Never launch a second copy into an occupied port.
    if (new URL(url).port === '3001' && await portOpen(url)) return;
    console.log(`Starting backend service at ${url}...`);
    const service = spawn(command, commandArgs, { cwd, env, stdio: 'inherit', windowsHide: true });
    services.push(service);
    let failure;
    service.on('error', error => { failure = error; });
    const deadline = Date.now() + 45000;
    while (!await healthy(url)) {
      if (failure) throw failure;
      if (service.exitCode !== null || Date.now() > deadline) {
        throw new Error(`Backend at ${url} failed to start. Check its startup output and database connectivity.`);
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  if (!fs.existsSync(python)) throw new Error('Set up the API first with fastapi-backend\\start.cmd.');
  await ensure('http://127.0.0.1:3001', process.execPath, [path.join(root, 'server', 'index.mjs')], root,
    { ...process.env, HOST: '127.0.0.1', PORT: '3001' });
  await ensure(endpoint, python, ['-m', 'uvicorn', 'app.main:app', '--host', '0.0.0.0', '--port', '8000', '--no-access-log', '--reload', '--reload-dir', 'app'], backend);
  console.log('Authentication and shared API are ready.');
}

async function start() {
  await ensureBackend();
  // Reuse this project's Vite page, without terminating any existing server.
  if (args.length === 0) {
    try {
      const response = await fetch(address, { signal: AbortSignal.timeout(2000) });
      const html = await response.text();
      const expectedTitle = fs.readFileSync(path.join(adminRoot, 'index.html'), 'utf8').match(/<title>(.*?)<\/title>/s)?.[1];
      const actualTitle = html.match(/<title>(.*?)<\/title>/s)?.[1];
      if (response.ok && expectedTitle && actualTitle === expectedTitle && html.includes('/@vite/client')) {
        console.log(`Admin is already running: ${address}`);
        console.log('Open that address in your browser. No second server is needed.');
        return;
      }
    } catch {
      // No matching dashboard responded; let Vite start with its normal port checks.
    }
  }

  const viteRoot = path.dirname(require.resolve('vite/package.json', { paths: [adminRoot] }));
  child = spawn(process.execPath, [path.join(viteRoot, 'bin', 'vite.js'), '--host', '127.0.0.1', ...args], {
    cwd: adminRoot, stdio: 'inherit', windowsHide: true,
  });
  child.on('error', error => { console.error(`Could not start admin: ${error.message}`); process.exitCode = 1; });
  child.on('exit', code => { process.exitCode = code ?? 1; });
}

process.on('SIGINT', () => { child?.kill(); process.exit(130); });
process.on('SIGTERM', () => { child?.kill(); process.exit(143); });
process.on('exit', () => { services.forEach(service => service.kill()); });
start().catch(error => { console.error(`Could not start admin: ${error.message}`); process.exit(1); });
