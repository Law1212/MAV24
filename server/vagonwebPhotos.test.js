import assert from 'node:assert/strict';
import test from 'node:test';
import { extractVagonWebGalleryPhoto, getVagonWebGalleryPhoto } from './vagonwebPhotos.js';

const galleryUrl = 'https://www.vagonweb.cz/fotogalerie/H/MAV/Bhv';
const galleryHtml = `
  <a href="/fotogalerie/foto/2026/05/1000018710.jpg">
    <img src="/fotogalerie/foto/2026/05/n/1000018710.jpg">
    &copy; VM036 (2026)
  </a>
`;

test('extracts an attributed preview image from a VagonWeb gallery', () => {
  assert.deepEqual(extractVagonWebGalleryPhoto(galleryHtml, galleryUrl), {
    url: 'https://www.vagonweb.cz/fotogalerie/foto/2026/05/n/1000018710.jpg',
    credit: '© VM036 (2026)',
  });
});

test('ignores gallery images without a photographer credit', () => {
  assert.equal(
    extractVagonWebGalleryPhoto(
      '<a href="/fotogalerie/foto/one.jpg"><img src="/fotogalerie/foto/one.jpg"></a>',
      galleryUrl,
    ),
    null,
  );
});

test('loads and caches a gallery photo once per VagonWeb gallery URL', async () => {
  const previousFetch = globalThis.fetch;
  let requestCount = 0;
  globalThis.fetch = async (url, options) => {
    requestCount += 1;
    assert.equal(url, galleryUrl);
    assert.equal(options.redirect, 'manual');
    return new Response(galleryHtml, {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    });
  };

  try {
    const first = await getVagonWebGalleryPhoto(galleryUrl);
    const second = await getVagonWebGalleryPhoto(`${galleryUrl}#photo`);
    assert.deepEqual(second, first);
    assert.equal(requestCount, 1);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('rejects gallery URLs outside VagonWeb before making a request', async () => {
  const previousFetch = globalThis.fetch;
  let requestCount = 0;
  globalThis.fetch = async () => {
    requestCount += 1;
    throw new Error('Unexpected upstream request');
  };

  try {
    await assert.rejects(
      getVagonWebGalleryPhoto('https://example.com/fotogalerie/H/MAV/Bhv'),
      { code: 'invalid_gallery_url', statusCode: 400 },
    );
    assert.equal(requestCount, 0);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
