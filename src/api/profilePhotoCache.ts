// Browsers retain their own HTTP image cache; native builds use the disk adapter.
export function getCachedProfilePhoto(account: string, uri: string): string { return uri; }
export async function cacheProfilePhoto(account: string, uri: string): Promise<string> { return uri; }
export function forgetProfilePhoto(account: string, uri: string): void {}
