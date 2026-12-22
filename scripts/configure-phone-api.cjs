const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const candidates = Object.entries(os.networkInterfaces())
  .filter(([name]) => !/loopback|vethernet|virtual|vmware|wsl|docker/i.test(name))
  .flatMap(([, addresses]) => (addresses || []).filter(address => address.family === 'IPv4' && !address.internal).map(address => address.address));
const addresses = [...new Set(candidates)];
// Prefer the physical Wi-Fi/LAN address automatically. Windows often exposes
// a second 192.168.137.1 hotspot adapter that phones cannot use for Expo LAN.
const preferred = addresses.filter(address => !/^192\.168\.137\./.test(address) && !/^169\.254\./.test(address));
const host = process.argv[2] || preferred[0] || addresses[0];
if (!host || net.isIP(host) !== 4 || !addresses.includes(host)) {
  console.error('No active LAN IPv4 address was found. Connect this computer and phone to the same Wi-Fi network, then retry npm.cmd run phone.');
  process.exit(1);
}
const filename = path.join(__dirname, '..', '.env');
const current = fs.existsSync(filename) ? fs.readFileSync(filename, 'utf8') : '';
const line = `EXPO_PUBLIC_API_URL=http://${host}:8000`;
fs.writeFileSync(filename, /^EXPO_PUBLIC_API_URL=/m.test(current)
  ? current.replace(/^EXPO_PUBLIC_API_URL=.*$/m, line)
  : `${current.trimEnd()}\n${line}\n`);
console.log('Mobile API URL configured for the active LAN adapter on port 8000. Restart Expo to load it.');
