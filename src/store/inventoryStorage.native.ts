import { Directory, File, Paths } from 'expo-file-system';
import type { StateStorage } from 'zustand/middleware';

function inventoryFile(key: string) {
  return new File(Paths.document, `${encodeURIComponent(key)}.json`);
}

export const inventoryStorage: StateStorage = {
  getItem: key => {
    const file = inventoryFile(key);
    return file.exists ? file.textSync() : null;
  },
  setItem: (key, value) => {
    const file = inventoryFile(key);
    if (file.exists && file.textSync() === value) return;
    file.writeSync(value);
  },
  removeItem: key => {
    const file = inventoryFile(key);
    if (file.exists) file.delete();
  },
};

export async function preserveProductImage(uri: string): Promise<string> {
  if (!/^(file|content):\/\//.test(uri)) return uri;
  const directory = new Directory(Paths.document, 'product-photos');
  directory.create({ idempotent: true, intermediates: true });
  if (uri.startsWith(`${directory.uri}/`)) return uri;
  const source = new File(uri);
  const extension = /\.(jpe?g|png|webp|heic|avif)$/i.exec(uri)?.[1] ?? 'jpg';
  const destination = new File(directory, `${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`);
  await source.copy(destination);
  return destination.uri;
}
