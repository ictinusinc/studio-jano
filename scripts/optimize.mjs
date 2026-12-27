import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import sharp from 'sharp';

const origin = 'https://studiojano.ca';
const { pages } = JSON.parse(await readFile('src/data/site.json', 'utf8'));
const titles = new Map();
const images = new Map();
const sitemap = [];
await mkdir('dist/images', { recursive: true });

for (const page of pages) {
  const $ = load(page.content);
  const title = $('h1, .painting__title').first().text().trim();
  const details = $('.painting__medium, .painting__year').toArray()
    .map(element => $(element).text().trim()).filter(Boolean);
  const fallback = page.path.split('/').at(-2).replaceAll('-', ' ').replace(/^./, c => c.toUpperCase());
  const label = details.length ? ['Painting ' + fallback, ...details].join(' · ') : fallback;
  titles.set(page.path, title || label);
}

const works = load(pages.find(page => page.path === '/').content)('.painting-thumb a')
  .toArray().map(link => link.attribs.href);

function setPaintingNavigation($, paintings, index, route) {
  if (index < 0 || paintings.length < 2) return;
  const nav = $('.painting-nav').empty();
  for (const [offset, direction, arrow] of [[-1, 'next', '←'], [1, 'prev', '→']]) {
    const neighbor = paintings[(index + offset + paintings.length) % paintings.length];
    const label = titles.get(neighbor);
    nav.append($('<a>').attr({
      href: route(neighbor), rel: direction, class: 'painting-np painting-' + direction,
      title: label, 'aria-label': label,
    }).text(arrow));
  }
}

async function optimize(src) {
  const input = 'dist' + decodeURIComponent(src);
  const { width, height } = await sharp(input).metadata();
  const data = await sharp(input).webp({ quality: 88 }).toBuffer();
  if (data.length >= (await stat(input)).size) return { width, height, url: src };
  const hash = createHash('sha256').update(data).digest('hex').slice(0, 16);
  const url = '/images/' + hash + '.webp';
  await writeFile('dist' + url, data);
  return { width, height, url };
}

for (const { path } of pages) {
  const file = 'dist' + path + 'index.html';
  const $ = load(await readFile(file, 'utf8'));
  const name = titles.get(path);
  const title = path === '/' ? 'Studio Jano | Works' : name + ' | Studio Jano';
  const canonical = origin + path;
  const description = path.startsWith('/painting/')
    ? [name, $('.painting__dimension').text().trim(), 'Studio Jano'].filter(Boolean).join(' — ')
    : $('.content p').first().text().trim().slice(0, 155) || name + ' — Studio Jano';
  $('title').text(title);
  $('meta[name=description]').attr('content', description);
  $('meta[property="og:title"]').attr('content', title);
  $('meta[property="og:url"]').attr('content', canonical);
  $('meta[property="og:description"]').attr('content', description);
  $('head').append($('<link rel="canonical">').attr('href', canonical));
  sitemap.push('<url><loc>' + canonical.replaceAll('&', '&amp;') + '</loc></url>');
  $('link[href*="fonts.googleapis.com"]').attr('href', (_, href) => href + '&display=swap');
  $('link[href*="bundle.css"]').attr('href', (_, href) => href.split('?')[0] + '?v=2.10');
  $('link[href*="fontawesome"], #global-styles-inline-css, script').remove();
  $('body').append('<script src="/menu.js?v=2" defer></script>');
  $('.hamburger').replaceWith('<button type="button" class="hamburger" aria-label="Menu" aria-expanded="false" aria-controls="navigation"><span class="bar1"></span><span class="bar2"></span><span class="bar3"></span></button>');
  $('nav.main__nav').attr('id', 'navigation');
  $('nav a[href="' + path + '"]').attr('aria-current', 'page');
  $('.logo img').attr('alt', 'Studio Jano');
  $('.mobile-nabar__logo').attr('alt', '');
  if (path.startsWith('/painting/')) {
    setPaintingNavigation($, works, works.indexOf(path), painting => painting);
  }
  $('.painting__image').attr('alt', name).attr('fetchpriority', 'high');
  for (const [index, el] of $('.painting-thumb img, .painting__image').toArray().entries()) {
    const img = $(el);
    const src = img.attr('src');
    const target = img.closest('a').attr('href');
    if (target && !img.attr('alt')) img.attr('alt', titles.get(target));
    if (index >= 8) img.attr('loading', 'lazy');
    img.attr('decoding', 'async');
    if (!images.has(src)) images.set(src, await optimize(src));
    const { width, height, url } = images.get(src);
    img.attr({ width: String(width), height: String(height) });
    if (url !== src) img.wrap('<picture></picture>').before($('<source type="image/webp">').attr('srcset', url));
  }
  await writeFile(file, $.html());
}
await writeFile('dist/sitemap.xml', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + sitemap.join('\n') + '</urlset>');

// Each gallery has its own sequence, including paintings shared by multiple themes.
for (const { path } of pages.filter(page => page.path.startsWith('/theme/'))) {
  const galleryFile = 'dist' + path + 'index.html';
  const gallery = load(await readFile(galleryFile, 'utf8'));
  const links = gallery('.painting-thumb a').toArray();
  const paintings = links.map(link => gallery(link).attr('href'));
  const route = painting => path + painting.slice(1);
  for (const [index, painting] of paintings.entries()) {
    gallery(links[index]).attr('href', route(painting));
    const $ = load(await readFile('dist' + painting + 'index.html', 'utf8'));
    setPaintingNavigation($, paintings, index, route);
    const directory = 'dist' + route(painting);
    await mkdir(directory, { recursive: true });
    await writeFile(directory + 'index.html', $.html());
  }
  await writeFile(galleryFile, gallery.html());
}
