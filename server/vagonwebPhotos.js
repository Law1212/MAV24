const galleryOrigin = 'https://www.vagonweb.cz';
const galleryCacheDurationMs = 24 * 60 * 60_000;
const maximumCacheEntries = 256;
const maximumGalleryBytes = 1_000_000;
const galleryCache = new Map();
const requestsInFlight = new Map();

function createPhotoError(message, statusCode, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function normalizeGalleryUrl(value) {
  if (typeof value !== 'string' || value.length > 2_048) {
    throw createPhotoError('A valid VagonWeb photo gallery URL is required.', 400, 'invalid_gallery_url');
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw createPhotoError('A valid VagonWeb photo gallery URL is required.', 400, 'invalid_gallery_url');
  }
  if (
    url.origin !== galleryOrigin
    || url.username
    || url.password
    || !url.pathname.startsWith('/fotogalerie/')
    || url.pathname.startsWith('/fotogalerie/foto/')
  ) {
    throw createPhotoError('Only VagonWeb photo gallery URLs are supported.', 400, 'invalid_gallery_url');
  }
  url.search = '';
  url.hash = '';
  return url.href;
}

function readAttribute(attributes, name) {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
    .exec(attributes);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? null;
}

function decodeHtmlEntities(value) {
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&copy;', '©')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)));
}

function getGalleryImageUrl(value, baseUrl) {
  if (!value) return null;
  let url;
  try {
    url = new URL(decodeHtmlEntities(value), baseUrl);
  } catch {
    return null;
  }
  if (
    url.origin !== galleryOrigin
    || url.username
    || url.password
    || !url.pathname.startsWith('/fotogalerie/foto/')
    || url.pathname.includes('..')
    || !/\.(?:jpe?g|png|webp)$/i.test(url.pathname)
  ) {
    return null;
  }
  return url.href;
}

export function extractVagonWebGalleryPhoto(html, galleryUrl) {
  const anchorPattern = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
  let match;
  while ((match = anchorPattern.exec(html))) {
    const attributes = match[1];
    const contents = match[2];
    const imageUrl = getGalleryImageUrl(readAttribute(attributes, 'href'), galleryUrl);
    if (!imageUrl) continue;

    const imageTag = /<img\b([^>]*)>/i.exec(contents);
    const thumbnailUrl = imageTag
      ? getGalleryImageUrl(readAttribute(imageTag[1], 'src'), galleryUrl)
      : null;
    const credit = decodeHtmlEntities(contents.replace(/<[^>]*>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    if (!credit.includes('©')) continue;

    return { url: thumbnailUrl ?? imageUrl, credit };
  }
  return null;
}

function cachePhoto(url, photo) {
  galleryCache.delete(url);
  galleryCache.set(url, { photo, expiresAt: Date.now() + galleryCacheDurationMs });
  if (galleryCache.size > maximumCacheEntries) {
    galleryCache.delete(galleryCache.keys().next().value);
  }
}

export async function getVagonWebGalleryPhoto(value) {
  const galleryUrl = normalizeGalleryUrl(value);
  const cached = galleryCache.get(galleryUrl);
  if (cached && cached.expiresAt > Date.now()) return cached.photo;
  if (requestsInFlight.has(galleryUrl)) return requestsInFlight.get(galleryUrl);

  const request = (async () => {
    let response;
    try {
      response = await fetch(galleryUrl, {
        headers: { Accept: 'text/html' },
        redirect: 'manual',
        signal: AbortSignal.timeout(8_000),
      });
    } catch {
      throw createPhotoError(
        'The VagonWeb photo gallery could not be reached.',
        502,
        'gallery_unavailable',
      );
    }

    if (response.status === 404) {
      cachePhoto(galleryUrl, null);
      return null;
    }
    if (!response.ok) {
      throw createPhotoError(
        'The VagonWeb photo gallery did not allow this request.',
        502,
        'gallery_unavailable',
      );
    }
    const contentLength = Number(response.headers.get('content-length'));
    if (Number.isFinite(contentLength) && contentLength > maximumGalleryBytes) {
      throw createPhotoError(
        'The VagonWeb photo gallery response is too large.',
        502,
        'gallery_response_too_large',
      );
    }

    const html = await response.text();
    if (html.length > maximumGalleryBytes) {
      throw createPhotoError(
        'The VagonWeb photo gallery response is too large.',
        502,
        'gallery_response_too_large',
      );
    }
    const photo = extractVagonWebGalleryPhoto(html, galleryUrl);
    cachePhoto(galleryUrl, photo);
    return photo;
  })().finally(() => {
    requestsInFlight.delete(galleryUrl);
  });

  requestsInFlight.set(galleryUrl, request);
  return request;
}
