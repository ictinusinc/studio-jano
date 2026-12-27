import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPage, rewriteCSS, pagePath } from './crawl.mjs';

const sample = `<!doctype html><html lang="en"><head>
<title>Studio Jano</title><link href="https://studiojano.ca/wp-content/themes/studiojano/assets/bundle.css?v=2.8" rel="stylesheet">
<link href="https://fonts.googleapis.com/css?family=Rubik" rel="stylesheet">
</head><body>
<div class="mobile-navbar"><img src="https://studiojano.ca/wp-content/themes/studiojano/assets/img/studiologo.png"></div>
<nav class="main__nav"><a href="http://studiojano.ca/">Works</a></nav>
<section class="main-container paintings"><a href="https://studiojano.ca/painting/1148/"><img src="/wp-content/uploads/2026/10/painting.jpg" srcset="/wp-content/uploads/2026/10/painting.jpg 1x, /wp-content/uploads/2026/10/large.jpg 2x"></a></section>
<script src="https://code.jquery.com/jquery-3.4.1.slim.min.js"></script>
<script src="https://studiojano.ca/wp-content/themes/studiojano/assets/bundle.js"></script>
</body></html>`;

test('retains original navigation, content and scripts in separate fragments', () => {
  const pages = new Set(), assets = new Map();
  const page = extractPage(sample, 'https://studiojano.ca/', {
    onPage: p => pages.add(p),
    onAsset: (url, path) => assets.set(path, url),
  });
  assert.match(page.headerHTML, /mobile-navbar/);
  assert.match(page.headerHTML, /href="\/"[^>]*>Works/);
  assert.match(page.content, /href="\/painting\/1148\/"/);
  assert.match(page.content, /src="\/wp-content\/uploads\/2026\/10\/painting.jpg"/);
  assert.doesNotMatch(page.content, /main__nav|<script/);
  assert.match(page.footerHTML, /https:\/\/code.jquery.com/);
  assert.match(page.footerHTML, /src="\/wp-content\/themes\/studiojano\/assets\/bundle.js"/);
  assert.match(page.head, /bundle.css\?v=2.8/);
  assert.match(page.head, /fonts.googleapis.com/);
  assert.deepEqual([...pages], ['/', '/painting/1148/']);
  assert.equal(assets.size, 5);
});

test('normalizes page paths and excludes WordPress administration and media', () => {
  assert.equal(pagePath(new URL('http://studiojano.ca/painting/1148')), '/painting/1148/');
  assert.equal(pagePath(new URL('https://studiojano.ca/wp-admin/')), null);
  assert.equal(pagePath(new URL('https://studiojano.ca/file.jpg')), null);
  assert.equal(pagePath(new URL('https://example.com/page/')), null);
});

test('preserves data URLs and rewrites stylesheet references', () => {
  assert.equal(rewriteCSS('a{background:url(img/a.jpg)} b{background:url(data:image/png;base64,abc)}', raw => '/assets/' + raw), 'a{background:url("/assets/img/a.jpg")} b{background:url(data:image/png;base64,abc)}');
});
