import { glob, readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { load } from 'cheerio';
const root = resolve('dist');
const snapshot = JSON.parse(await readFile('src/data/site.json', 'utf8'));
const knownRoutes = new Set(snapshot.pages.map(p => p.path));
for await (const file of glob('theme/*/painting/*/index.html', { cwd: root })) {
  knownRoutes.add('/' + file.slice(0, -'index.html'.length));
}
for (const path of [...knownRoutes]) knownRoutes.add('/fr' + path);
const failures = [];
for (const route of knownRoutes) {
  const file = resolve(root, '.' + route, 'index.html');
  let html;
  try { html = await readFile(file, 'utf8'); }
  catch { failures.push('Missing page: ' + route); continue; }
  const $ = load(html);
  if ($('.mobile-navbar').length !== 1 || $('nav.main__nav').length !== 1) failures.push('Invalid shared navigation: ' + route);
  const french = route.startsWith('/fr/');
  const otherLanguage = french ? route.slice(3) : '/fr' + route;
  if ($('html').attr('lang') !== (french ? 'fr' : 'en') ||
      $('.language-switch').length !== 1 ||
      $('.language-switch').attr('href') !== otherLanguage ||
      $('nav .menu a, .painting-nav a, .painting-thumb a').toArray()
        .some(link => link.attribs.href.startsWith('/fr/') !== french)) {
    failures.push('Invalid language navigation: ' + route);
  }
  const candidates = [];
  $('a[href], area[href], link[href], [src], [poster], [data-src], [data-srcset], [srcset]').each((_, el) => {
    const node = $(el);
    for (const attr of ['href', 'src', 'poster', 'data-src']) {
      const value = node.attr(attr);
      if (value?.startsWith('/') && !value.startsWith('//')) candidates.push(value);
    }
    for (const attr of ['srcset', 'data-srcset']) {
      const value = node.attr(attr);
      if (value) for (const entry of value.split(',')) {
        const src = entry.trim().split(/\s+/)[0];
        if (src.startsWith('/') && !src.startsWith('//')) candidates.push(src);
      }
    }
  });
  for (const raw of new Set(candidates)) {
    const path = new URL(raw, 'https://studiojano.ca').pathname;
    if (knownRoutes.has(path)) continue;
    try {
      const info = await stat(resolve(root, '.' + decodeURIComponent(path)));
      if (!info.isFile()) throw new Error('Not a file');
    } catch { failures.push(route + ': missing internal resource ' + path); }
  }
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else console.log('Verified ' + knownRoutes.size + ' static pages and internal HTML links/assets.');
