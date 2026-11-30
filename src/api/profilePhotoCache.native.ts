import { Directory, File, Paths } from 'expo-file-system';

const pending = new Map<string, Promise<string>>();
function identity(account: string, uri: string) {
  const url = new URL(uri);
  for (const key of Array.from(url.searchParams.keys())) {
    if (/^x-amz-/i.test(key) || (url.pathname.includes('/storage/v1/object/sign/') && key === 'token')) url.searchParams.delete(key);
  }
  return JSON.stringify([account, url.toString()]);
}
function entry(account: string, uri: string) {
  const key = identity(account, uri);
  // The sidecar verifies the full key as well, so hash collisions cannot mix accounts.
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  const directory = new Directory(Paths.cache, 'profile-photos');
  const id = (hash >>> 0).toString(16);
  return { key, directory, photo: new File(directory, `${id}-${Date.now()}-${Math.random().toString(36).slice(2)}.img`), meta: new File(directory, `${id}.json`) };
}
export function getCachedProfilePhoto(account: string, uri: string): string {
  if (!account || !/^https?:\/\//.test(uri)) return uri;
  try {
    const { key, meta } = entry(account, uri);
    if (meta.exists) {
      const saved = JSON.parse(meta.textSync());
      if (saved.key === key && new File(saved.uri).exists) return saved.uri;
    }
  } catch {}
  return uri;
}
export function forgetProfilePhoto(account: string, uri: string): void {
  try {
    const { key, meta } = entry(account, uri);
    if (meta.exists && JSON.parse(meta.textSync()).key === key) meta.delete();
  } catch {}
}
export async function cacheProfilePhoto(account: string, uri: string): Promise<string> {
  if (!account || !/^https?:\/\//.test(uri)) return uri;
  const cached = getCachedProfilePhoto(account, uri);
  if (cached !== uri) return cached;
  try {
    const { key, directory, photo, meta } = entry(account, uri);
    if (pending.has(key)) return pending.get(key)!;
    const request = (async () => {
      try {
        directory.create({ idempotent: true, intermediates: true });
        await File.downloadFileAsync(uri, photo, { idempotent: true });
        await meta.write(JSON.stringify({ key, uri: photo.uri }));
        return photo.uri;
      } catch { return uri; }
      finally { pending.delete(key); }
    })();
    pending.set(key, request);
    return request;
  } catch { return uri; }
}
