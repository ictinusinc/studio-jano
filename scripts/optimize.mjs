import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import sharp from 'sharp';
import { localizeSite } from './localize.mjs';

const origin = 'https://studiojano.ca';
const { pages } = JSON.parse(await readFile('src/data/site.json', 'utf8'));
const titles = new Map();
const artworks = new Map();
const descriptions = new Map([
  ['/', 'Explore Studio Jano’s paintings, including landscapes, cityscapes, abstract works and models. Browse the gallery or explore by theme.'],
  ['/themes/', 'Browse Studio Jano paintings by theme: landscapes, cityscapes, abstract works and models.'],
  ['/about-the-artist/', 'Read the Studio Jano artist’s statement and explore awards, shows and exhibitions.'],
  ['/contact/', 'Contact Studio Jano by email to ask about the paintings or arrange a private studio visit. Find Studio Jano on Instagram.'],
]);

function textOf($, selector) {
  return $(selector).text().replace(/\s+/g, ' ').trim();
}

function escapeXml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}
const images = new Map();
const sitemap = [];
await mkdir('dist/images', { recursive: true });

for (const page of pages) {
  const $ = load(page.content);
  const title = textOf($, 'h1, .painting__title');
  if (page.path.startsWith('/painting/')) {
    const medium = textOf($, '.painting__medium');
    const dimensions = textOf($, '.painting__dimension');
    const year = textOf($, '.painting__year');
    const image = new URL($('.painting__image').attr('src'), origin).href;
    const id = page.path.split('/').at(-2);
    const name = title || ['Painting ' + id, medium, year].filter(Boolean).join(' · ');
    titles.set(page.path, name);
    artworks.set(page.path, { title, medium, year, image });
    const details = [medium, dimensions, year].filter(Boolean).join(' · ');
    descriptions.set(page.path, [title || 'Painting ' + id, details, 'Studio Jano'].join(' — '));
  } else if (page.path.startsWith('/theme/')) {
    titles.set(page.path, title + ' paintings');
    descriptions.set(page.path, 'Explore ' + title.toLowerCase() + ' paintings by Studio Jano. Select a work to see the painting, its medium, dimensions and year.');
  } else if (page.path.startsWith('/event/')) {
    titles.set(page.path, title);
    descriptions.set(page.path, [title, textOf($, '.date'), textOf($, '.venue')].filter(Boolean).join(' — '));
  } else {
    const fallback = page.path.split('/').at(-2).replaceAll('-', ' ');
    titles.set(page.path, title || fallback.charAt(0).toUpperCase() + fallback.slice(1));
  }
}

const works = load(pages.find(page => page.path === '/').content)('.painting-thumb a')
  .toArray().map(link => link.attribs.href);

function highlightSection($, href) {
  const menu = $('nav.main__nav .menu');
  menu.find('a').removeAttr('aria-current');
  menu.find('li').removeClass('current-menu-item');
  menu.find('a[href="' + href + '"]')
    .attr('aria-current', 'location')
    .parent('li').addClass('current-menu-item');
}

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

async function optimizedImage(src) {
  if (!images.has(src)) images.set(src, await optimize(src));
  return images.get(src);
}

async function optimizeExhibitionImages($) {
  for (const [index, element] of $('.content img').toArray().entries()) {
    const img = $(element);
    if (index > 0) img.attr('loading', 'lazy');
    const candidates = (img.attr('srcset') || img.attr('src')).split(',');
    const sources = [];
    for (const candidate of candidates) {
      const [src, size] = candidate.trim().split(/\s+/);
      const { url } = await optimizedImage(src);
      if (url !== src) sources.push([url, size].filter(Boolean).join(' '));
    }
    // Preserve the original responsive choices when any conversion would increase size.
    if (sources.length !== candidates.length) continue;
    const source = $('<source type="image/webp">').attr('srcset', sources.join(', '));
    if (img.attr('sizes')) source.attr('sizes', img.attr('sizes'));
    img.wrap('<picture></picture>').before(source);
  }
}

for (const { path } of pages) {
  const file = 'dist' + path + 'index.html';
  const $ = load(await readFile(file, 'utf8'));
  const name = titles.get(path);
  const artwork = artworks.get(path);
  const title = path === '/' ? 'Studio Jano | Paintings and Works' : name + ' | Studio Jano';
  const canonical = origin + path;
  const description = descriptions.get(path) || textOf($, '.content').slice(0, 155);
  $('meta[name="author"], meta[property^="article:"], link[rel="canonical"]').remove();
  $('meta[property="og:type"]').attr('content', 'website');
  if (artwork) {
    $('meta[property="og:image"]').attr('content', artwork.image);
    $('head').append($('<meta>').attr({ property: 'og:image:alt', content: name }));
  }
  $('title').text(title);
  $('meta[name=description]').attr('content', description);
  $('meta[property="og:title"]').attr('content', title);
  $('meta[property="og:url"]').attr('content', canonical);
  $('meta[property="og:description"]').attr('content', description);
  $('head').append($('<link rel="canonical">').attr('href', canonical));
  const imageEntry = artwork ? '<image:image><image:loc>' + escapeXml(artwork.image) + '</image:loc></image:image>' : '';
  sitemap.push('<url><loc>' + escapeXml(canonical) + '</loc>' + imageEntry + '</url>');
  const structuredData = artwork ? {
    '@context': 'https://schema.org',
    '@type': 'VisualArtwork',
    url: canonical,
    image: artwork.image,
    name: artwork.title || undefined,
    artMedium: artwork.medium || undefined,
    dateCreated: /^\d{4}$/.test(artwork.year) ? artwork.year : undefined,
    description,
  } : path === '/' ? {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Studio Jano',
    url: origin + '/',
  } : null;
  $('link[href*="fonts.googleapis.com"]').attr('href', (_, href) => href + '&display=swap');
  $('link[href*="bundle.css"]').attr('href', (_, href) => href.split('?')[0] + '?v=2.21');
  $('link[href*="fontawesome"], #global-styles-inline-css, script:not([data-logo-intro])').remove();
  if (structuredData) {
    const json = JSON.stringify(structuredData).replaceAll('<', '\\u003c');
    $('head').append($('<script type="application/ld+json">').text(json));
  }
  $('body').append('<script src="/menu.js?v=4" defer></script>');
  $('.hamburger').replaceWith('<button type="button" class="hamburger" aria-label="Menu" aria-expanded="false" aria-controls="navigation"><span class="bar1"></span><span class="bar2"></span><span class="bar3"></span></button>');
  $('nav.main__nav').attr('id', 'navigation');
  if (path === '/themes/') $('.content h1').addClass('sr-only themes-heading');
  if (path.startsWith('/theme/')) $('.content h1').addClass('theme-title');
  // Use the Works grid on every page, including the copies generated for each theme.
  $('.main-container .content')
    .removeClass('offset-lg-2').addClass('offset-lg-1')
    .parent('.row').addClass('justify-content-center');
  $('nav a[href="' + path + '"]').attr('aria-current', 'page');
  if (path.startsWith('/theme/')) highlightSection($, '/themes/');
  $('.logo img').attr('alt', 'Studio Jano');
  $('.mobile-nabar__logo').attr('alt', 'Studio Jano').wrap('<a href="/" class="logo"></a>');
  if (path.startsWith('/painting/')) {
    highlightSection($, '/');
    setPaintingNavigation($, works, works.indexOf(path), painting => painting);
  }
  if (artwork) {
    const details = $('.info-card').parent();
    details.attr('class', 'painting-details');
    $('.painting__description').before(details);
    const heading = $('.painting__title');
    if (artwork.title) {
      heading.replaceWith($('<h1 class="painting__title h2">').text(artwork.title));
    } else {
      heading.replaceWith('<div class="painting__title"></div>');
      $('.main-container').prepend($('<h1 class="sr-only">').text(name));
    }
    $('.painting__image').attr('alt', [name, artwork.title && artwork.medium].filter(Boolean).join(' — ')).attr('fetchpriority', 'high');
  } else if (!$('h1').length) {
    $('.main-container').prepend($('<h1 class="sr-only">').text(path === '/' ? 'Studio Jano paintings' : name));
  }
  for (const [index, el] of $('.painting-thumb img, .painting__image').toArray().entries()) {
    const img = $(el);
    const src = img.attr('src');
    const target = img.closest('a').attr('href');
    if (target && !img.attr('alt')) img.attr('alt', titles.get(target));
    if (index === 0 && target) img.attr('fetchpriority', 'high');
    if (index >= 8) img.attr('loading', 'lazy');
    img.attr('decoding', 'async');
    const { width, height, url } = await optimizedImage(src);
    img.attr({ width: String(width), height: String(height) });
    if (url !== src) img.wrap('<picture></picture>').before($('<source type="image/webp">').attr('srcset', url));
  }
  if (path.startsWith('/event/')) await optimizeExhibitionImages($);
  await writeFile(file, $.html());
}
await writeFile('dist/sitemap.xml', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">' + sitemap.join('\n') + '</urlset>');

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
    highlightSection($, '/themes/');
    setPaintingNavigation($, paintings, index, route);
    const directory = 'dist' + route(painting);
    await mkdir(directory, { recursive: true });
    await writeFile(directory + 'index.html', $.html());
  }
  await writeFile(galleryFile, gallery.html());
}

await localizeSite();
