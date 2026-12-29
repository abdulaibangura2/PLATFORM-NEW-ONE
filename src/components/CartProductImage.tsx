import React, { useMemo, useState } from 'react';
import { Image, View, type ImageStyle, type StyleProp } from 'react-native';

// Keep successful image URLs across screen remounts, without retaining bytes or
// stripping credentials from actual requests. Failed/expired URLs use the latest URL.
const loadedImages = new Map<string, { uri: string; at: number }>();

export function cartImageIdentity(uri: string) {
  // Ignore only authentication parameters; retain image versions/transforms.
  try {
    const url = new URL(uri);
    const signedObject = url.pathname.includes('/storage/v1/object/sign/');
    for (const key of Array.from(url.searchParams.keys())) {
      if (/^x-amz-/i.test(key) || (signedObject && key === 'token')) url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return uri;
  }
}

export function CartProductImage({ uri, style }: { uri: string; style: StyleProp<ImageStyle> }) {
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const identity = cartImageIdentity(uri);
  const cached = loadedImages.get(identity);
  const reusableUri = loadedUri || (cached && Date.now() - cached.at < 10 * 60_000 ? cached.uri : null);
  const displayedUri = reusableUri && cartImageIdentity(reusableUri) === identity ? reusableUri : uri;
  if (!displayedUri) return <View style={[style, { backgroundColor: '#EEF4F0' }]} />;
  const source = useMemo(() => ({ uri: displayedUri }), [displayedUri]);
  return <Image source={source} style={style} fadeDuration={0}
    onLoad={() => {
      loadedImages.delete(identity);
      loadedImages.set(identity, { uri: displayedUri, at: Date.now() });
      if (loadedImages.size > 100) loadedImages.delete(loadedImages.keys().next().value!);
      setLoadedUri(displayedUri);
    }}
    onError={() => { loadedImages.delete(identity); setLoadedUri(uri); }} />;
}
