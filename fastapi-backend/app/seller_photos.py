"""Resolve optional seller portraits through the existing authenticated media service."""
import re
import time

from fastapi import HTTPException

from .products import media

_STORED_PHOTO_KEY = re.compile(r'^users/[^/]+/[a-f0-9-]+$')
_INLINE_PHOTO = re.compile(r'^data:image/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$')
_URL_CACHE_SECONDS = 50 * 60
_url_cache: dict[str, tuple[float, str]] = {}


async def with_seller_photos(request, rows):
    now = time.monotonic()
    keys = list(dict.fromkeys(row['photo_key'] for row in rows
                              if isinstance(row.get('photo_key'), str)
                              and _STORED_PHOTO_KEY.fullmatch(row['photo_key'])))
    missing = [key for key in keys if key not in _url_cache or _url_cache[key][0] <= now]
    try:
        urls = await media(request, '/media/resolve', missing) if missing else {}
        for key, url in urls.items():
            if isinstance(url, str) and url:
                _url_cache[key] = (now + _URL_CACHE_SECONDS, url)
    except HTTPException:
        # A portrait outage must not prevent reviewing seller applications.
        urls = {}
    if len(_url_cache) > 5000:
        for key, (expires_at, _) in list(_url_cache.items()):
            if expires_at <= now:
                _url_cache.pop(key, None)
    result = []
    for row in rows:
        photo = row.get('photo_key')
        if isinstance(photo, str) and photo.startswith(('http://', 'https://')):
            resolved = photo
        elif isinstance(photo, str) and _INLINE_PHOTO.fullmatch(photo):
            resolved = photo
        else:
            resolved = urls.get(photo, _url_cache.get(photo, (0, ''))[1])
        result.append({**{key: value for key, value in row.items() if key != 'photo_key'},
                       'photo': resolved})
    return result
