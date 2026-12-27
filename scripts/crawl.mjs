/**
 * Import the publicly served Studio Jano HTML, not the WordPress backend.
 * Run once against the live site before deploying the static build.
 */
import { load } from 'cheerio';
import { mkdir, writeFile, rename } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const ROOT = new URL(process.env.STUDIO_JANO_SOURCE || 'https://studiojano.ca/');
const BASE = ROOT.origin;
const MAX_PAGES = Number(process.env.MAX_PAGES || 1000);
const BATCH_SIZE = 4;
const MEDIA = /\.(?:avif|bmp|gif|ico|jpe?g|png|svg|webp|tiff?|pdf|css|js|mjs|woff2?|ttf|eot|otf|mp4|webm|mp3|zip|xml|txt)$/i;
const ADMIN = /^\/(?:wp-admin(?:\/|$)|wp-login\.php|wp-json(?:\/|$)|wp-includes\/|wp-content\/|xmlrpc\.php|feed(?:\/|$))/i;
const ATTRS = ['src', 'poster', 'data-src', 'data-lazy-src', 'data-original', 'data-background'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function absolute(value, base) {
  if (!value || /^\s*(?:#|data:|blob:|javascript:|mailto:|tel:)/i.test(value)) return null;
  try {
    const url = new URL(value, base);
    return ['https:', 'http:'].includes(url.protocol) ? url : null;
  } catch { return null; }
}
const sameSite = (url) => url && url.hostname.replace(/^www\./, '') === ROOT.hostname.replace(/^www\./, '');
function sourceURL(url) {
  const copy = new URL(url);
  copy.protocol = ROOT.protocol;
  copy.host = ROOT.host;
  copy.hash = '';
  return copy;
}
export function pagePath(url) {
  if (!sameSite(url) || url.search || ADMIN.test(url.pathname) || MEDIA.test(url.pathname) || /\.php$/i.test(url.pathname)) return null;
  return url.pathname.replace(/\/+$/, '') + '/';
}
function assetPath(url) {
  // Preserve the original WordPress directory hierarchy so relative CSS URLs still work.
  const path = url.pathname;
  if (!path || path.endsWith('/') || decodeURIComponent(path).split('/').some((s) => s === '..' || s.includes('\\'))) {
    throw new Error('Unsafe asset pathname: ' + path);
  }
  return path;
}
function digest(value) {
  return createHash('sha256').update(value).digest('hex').slice(0, 16);
}
function attrMap($, selector) { return { ...($(selector).get(0)?.attribs || {}) }; }
function fragment($, nodes) {
  return nodes.map((node) => $.html(node)).join('\n');
}

async function request(url, fetcher, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    try {
      const response = await fetcher(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(30000),
        headers: { 'User-Agent': 'StudioJanoStaticMigration/1.0 (site owner migration)' },
      });
      if (!response.ok) {
        if (response.status >= 500 && i < retries) { await sleep(500 * (i + 1)); continue; }
        throw new Error('HTTP ' + response.status);
      }
      return response;
    } catch (err) {
      if (i === retries || /^HTTP [34]/.test(err.message)) throw err;
      await sleep(500 * (i + 1));
    }
  }
}

export function extractPage(html, url, { onPage, onAsset }) {
  const $ = load(html);
  const localAsset = (raw, base = url, optional = false) => {
    const resolved = absolute(raw, base);
    if (!sameSite(resolved)) return raw;
    const normalized = sourceURL(resolved);
    const pathname = assetPath(normalized);
    onAsset(normalized.href, pathname, optional);
    return pathname + normalized.search + resolved.hash;
  };
  const localAnchor = (raw) => {
    const resolved = absolute(raw, url);
    if (!sameSite(resolved)) return raw;
    const pathname = pagePath(resolved);
    if (pathname) {
      onPage(pathname);
      return pathname + resolved.hash;
    }
    if (MEDIA.test(resolved.pathname) || resolved.pathname.startsWith('/wp-content/uploads/')) return localAsset(raw);
    // Non-page WordPress routes must stay on the original origin, not become dead local routes.
    return resolved.href;
  };
  $('a[href], area[href]').each((_, el) => {
    const node = $(el);
    node.attr('href', localAnchor(node.attr('href')));
  });
  for (const attr of ATTRS) {
    $('[' + attr + ']').each((_, el) => {
      const node = $(el);
      if (node.attr(attr)) node.attr(attr, localAsset(node.attr(attr)));
    });
  }
  $('link[href]').each((_, el) => {
    const node = $(el);
    const rel = (node.attr('rel') || '').toLowerCase();
    const raw = node.attr('href');
    if (/\b(?:stylesheet|icon|apple-touch-icon|preload|modulepreload)\b/.test(rel)) {
      // The old theme writes a relative favicon on all pages; treat it as the root icon.
      const icon = /\bicon\b/.test(rel);
      node.attr('href', localAsset(raw, icon ? ROOT : url, icon));
    }
  });
  $('[srcset], [data-srcset]').each((_, el) => {
    const node = $(el);
    for (const attr of ['srcset', 'data-srcset']) {
      const raw = node.attr(attr);
      if (!raw || raw.trim().startsWith('data:')) continue;
      node.attr(attr, raw.split(',').map((part) => {
        const [src, ...descriptors] = part.trim().split(/\s+/);
        return [localAsset(src), ...descriptors].join(' ');
      }).join(', '));
    }
  });
  // Keep production social metadata absolute, while copying the underlying images.
  $('meta[property="og:image"], meta[property="og:image:secure_url"], meta[name="twitter:image"]').each((_, el) => {
    const raw = $(el).attr('content');
    if (sameSite(absolute(raw, url))) localAsset(raw);
  });
  $('[style]').each((_, el) => {
    const node = $(el);
    node.attr('style', rewriteCSS(node.attr('style'), (raw) => localAsset(raw)));
  });
  $('style').each((_, el) => {
    const node = $(el);
    node.text(rewriteCSS(node.text(), (raw) => localAsset(raw)));
  });

  const children = $('body').children().toArray();
  const headers = children.filter((el) => $(el).is('.mobile-navbar, nav.main__nav'));
  if (headers.length !== 2) throw new Error('Expected original mobile and desktop nav; got ' + headers.length);
  const lastContent = children.findLastIndex((el) => !$(el).is('script, footer'));
  const footers = children.filter((el, index) => $(el).is('footer') || (index > lastContent && $(el).is('script')));
  const content = children.filter((el) => !headers.includes(el) && !footers.includes(el));
  if (!content.length) throw new Error('No page content found');
  return {
    path: pagePath(new URL(url)),
    head: $('head').html(),
    headerHTML: fragment($, headers),
    footerHTML: fragment($, footers),
    content: fragment($, content),
    htmlAttributes: attrMap($, 'html'),
    bodyAttributes: attrMap($, 'body'),
  };
}

export function rewriteCSS(css, rewrite) {
  return css.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (match, quote, raw) => {
    if (!raw || raw.startsWith('data:') || raw.startsWith('#')) return match;
    return 'url("' + rewrite(raw) + '")';
  }).replace(/(@import\s+)(['"])(.*?)\2/gi, (_, prefix, quote, raw) => prefix + quote + rewrite(raw) + quote);
}

export async function crawl({ output = process.cwd(), fetcher = fetch } = {}) {
  const pages = new Map(), headers = {}, footers = {};
  const queued = new Set(['/']), pageQueue = ['/'];
  const assets = new Map(), failures = [];
  const addPage = (path) => {
    if (!queued.has(path)) { queued.add(path); pageQueue.push(path); }
  };
  const addAsset = (url, path, optional = false) => {
    const key = url;
    const previous = assets.get(key);
    if (previous) previous.optional &&= optional;
    else assets.set(key, { url, path, optional, done: false });
  };

  while (pageQueue.length) {
    if (queued.size > MAX_PAGES) throw new Error('Page limit exceeded: ' + MAX_PAGES);
    const batch = pageQueue.splice(0, BATCH_SIZE);
    await Promise.all(batch.map(async (path) => {
      try {
        const url = new URL(path, BASE).href;
        const response = await request(url, fetcher);
        const final = new URL(response.url || url);
        if (!sameSite(final)) throw new Error('Unexpected external redirect: ' + final.href);
        if (pagePath(final) !== path) throw new Error('Route redirects to ' + final.pathname + '; review before migrating');
        const contentType = response.headers.get('content-type') || '';
        if (contentType && !contentType.includes('html')) throw new Error('Expected HTML, got ' + contentType);
        const page = extractPage(await response.text(), url, { onPage: addPage, onAsset: addAsset });
        const { headerHTML, footerHTML, ...data } = page;
        const header = digest(headerHTML), footer = digest(footerHTML);
        headers[header] = headerHTML;
        footers[footer] = footerHTML;
        pages.set(path, { ...data, header, footer });
        console.log('Page', path);
      } catch (err) { failures.push({ type: 'page', path, error: err.message }); }
    }));
    if (pageQueue.length) await sleep(150);
  }

  // Stylesheets can introduce additional assets, so drain the queue until stable.
  const byPath = new Map();
  while (true) {
    const pending = [...assets.values()].filter((asset) => !asset.done);
    if (!pending.length) break;
    await Promise.all(pending.slice(0, 6).map(async (asset) => {
      asset.done = true;
      try {
        const response = await request(asset.url, fetcher);
        const type = response.headers.get('content-type') || '';
        if (type.includes('text/html')) throw new Error('Asset returned HTML');
        let bytes = Buffer.from(await response.arrayBuffer());
        if (/\.css$/i.test(asset.path) || type.includes('text/css')) {
          const css = rewriteCSS(bytes.toString('utf8'), (raw) => {
            const resolved = absolute(raw, asset.url);
            if (!sameSite(resolved)) {
              // Relative references into a CDN stay absolute after localization.
              return resolved ? resolved.href : raw;
            }
            const normalized = sourceURL(resolved);
            const path = assetPath(normalized);
            addAsset(normalized.href, path);
            return path + normalized.search + resolved.hash;
          });
          bytes = Buffer.from(css);
        }
        const hash = digest(bytes);
        const existing = byPath.get(asset.path);
        if (existing && existing !== hash) throw new Error('Different assets share pathname ' + asset.path);
        byPath.set(asset.path, hash);
        const publicDir = resolve(output, 'public');
        const target = resolve(publicDir, '.' + decodeURIComponent(asset.path));
        if (relative(publicDir, target).startsWith('..')) throw new Error('Unsafe asset path');
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, bytes);
        console.log('Asset', asset.path);
      } catch (err) {
        failures.push({ type: 'asset', url: asset.url, path: asset.path, optional: asset.optional, error: err.message });
      }
    }));
  }

  const report = { source: BASE, crawledPages: pages.size, discoveredPages: queued.size, assets: byPath.size, failures };
  const dataDir = resolve(output, 'src/data');
  await mkdir(dataDir, { recursive: true });
  await writeFile(resolve(dataDir, 'crawl-report.json'), JSON.stringify(report, null, 2) + '\n');

  const blocking = failures.filter((f) => !f.optional);
  if (blocking.length || pages.size !== queued.size) {
    throw new Error('Incomplete migration: ' + blocking.length + ' required page/asset errors. See src/data/crawl-report.json.');
  }
  // Missing legacy favicon is recorded and omitted instead of leaving a broken local reference.
  const optionalMissing = new Set(failures.filter((f) => f.optional).map((f) => f.path));
  for (const page of pages.values()) {
    if (optionalMissing.size) {
      const $ = load(page.head, {}, false);
      $('link[href]').each((_, el) => {
        if (optionalMissing.has(($(el).attr('href') || '').split('?')[0])) $(el).remove();
      });
      page.head = $.html();
    }
  }

  const snapshot = {
    source: BASE,
    pages: [...pages.values()].sort((a, b) => a.path.localeCompare(b.path)),
    headers,
    footers,
  };
  const destination = resolve(dataDir, 'site.json');
  await writeFile(destination + '.tmp', JSON.stringify(snapshot, null, 2) + '\n');
  await rename(destination + '.tmp', destination);
  console.log('Migration complete:', report);
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  crawl().catch((err) => { console.error(err.message); process.exitCode = 1; });
}
