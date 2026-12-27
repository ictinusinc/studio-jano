import { glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { load } from 'cheerio';
import {
  awards, descriptions, exhibitionNotes, exhibitionTitles, menuLabels, paintingNotes, themeLabels,
} from './french.mjs';

const months = {
  Jan: 'janv.', Feb: 'févr.', Mar: 'mars', Apr: 'avr.', May: 'mai', Jun: 'juin',
  Jul: 'juill.', Aug: 'août', Sep: 'sept.', Oct: 'oct.', Nov: 'nov.', Dec: 'déc.',
};

const bilingualPaintings = new Set([
  '1097', '1098', 'baseball', 'cinematographer', 'competitive-sailor', 'composer',
  'conductor', 'f1-driver', 'firefighter', 'jockey',
]);

function selectLanguage($, path, french) {
  if (path === '/about-the-artist/') {
    const separators = $('.content > hr');
    const first = separators.first();
    if (french) first.prevAll().remove();
    else first.nextUntil('hr').remove();
    first.remove();
  } else if (path === '/contact/') {
    $('.content > p').filter(french ? ':eq(0), :eq(3)' : ':eq(1), :eq(4)').remove();
  } else if (path === '/event/2021-mosaic-mosaique-trinity-art-gallery/') {
    $('.content p').filter((_, el) => $(el).text().trim()).eq(french ? 0 : 1).remove();
  } else if (path.startsWith('/painting/') && bilingualPaintings.has(path.split('/')[2])) {
    const frenchFirst = path === '/painting/1097/' || path === '/painting/1098/';
    $('.painting__description > p').eq(french === frenchFirst ? 1 : 0).remove();
  }
  $('.content p').filter((_, el) => /^\[:(?:en)?\]$/.test($(el).text().trim())).remove();
}

function translateParagraphs($, selector, notes, path) {
  const paragraphs = $(selector).filter((_, el) => $(el).text().trim());
  if (paragraphs.length !== notes.length) throw new Error('Translation count mismatch: ' + path);
  paragraphs.each((index, el) => $(el).html(notes[index]));
}

function translateAbout($) {
  const headings = $('.content > h2');
  headings.first().text('Prix et distinctions');
  headings.last().text('Sélection de salons et d’expositions');
  headings.first().nextUntil('hr', 'p').each((index, el) => {
    const links = $(el).find('a');
    const painting = links.first();
    const event = links.last();
    const title = exhibitionTitles[event.attr('href').split('/')[2]];
    event.text(title);
    $(el).empty().append(awards[index] + ' pour « ', painting, ' » — ', event);
  });
  $('.event').each((_, el) => {
    const key = $(el).attr('href').split('/')[2];
    $(el).find('h2').text(exhibitionTitles[key]);
  });
}

function translateContent($, path) {
  const key = path.split('/')[2];
  if (path === '/about-the-artist/') translateAbout($);
  if (path === '/themes/') {
    $('.event').each((_, el) => $(el).find('h2').text(themeLabels[$(el).attr('href')]));
  }
  if (themeLabels[path]) $('h1').text(themeLabels[path]);
  if (path.startsWith('/event/')) {
    const title = exhibitionTitles[key];
    if (!title) throw new Error('Missing French exhibition title: ' + path);
    $('.content > h1, .content > h2').filter((_, el) => $(el).text().trim()).text(title);
    if (exhibitionNotes[key]) translateParagraphs($, '.content p', exhibitionNotes[key], path);
  }
  if (paintingNotes[key] && path.startsWith('/painting/')) {
    translateParagraphs($, '.painting__description p', paintingNotes[key], path);
  }
  $('.date').each((_, el) => {
    $(el).text($(el).text().replace(/\b[A-Z][a-z]{2}\b/g, month => months[month] || month));
  });
  $('.painting__medium').each((_, el) => {
    const medium = $(el).text().trim().toLowerCase();
    if (medium === 'oil on canvas') $(el).text('Huile sur toile');
    if (medium === 'acrylic on canvas' || medium === 'airylic on canvas') $(el).text('Acrylique sur toile');
  });
}

function frenchMetadata($, path) {
  const painting = path.startsWith('/painting/');
  const label = menuLabels[path] || themeLabels[path] || $('h1').text().trim();
  let name = label;
  let description = descriptions[path];
  if (painting) {
    const medium = $('.painting__medium').text().trim();
    const year = $('.painting__year').text().trim();
    const size = $('.painting__dimension').text().trim();
    const title = $('.painting__title').text().trim();
    const fallback = 'Tableau ' + path.split('/')[2];
    name = title || [fallback, medium, year].filter(Boolean).join(' · ');
    description = [title || fallback, [medium, size, year].filter(Boolean).join(' · '), 'Studio Jano'].join(' — ');
    $('.painting__image').attr('alt', [name, title && medium].filter(Boolean).join(' — '));
    $('meta[property="og:image:alt"]').attr('content', name);
  } else if (themeLabels[path]) {
    name = 'Tableaux — ' + label;
    description = 'Explorez les œuvres de Studio Jano dans la catégorie « ' + label + ' ». Sélectionnez un tableau pour découvrir son médium, ses dimensions et son année de création.';
  } else if (path.startsWith('/event/')) {
    description = [name, $('.date').text().trim(), $('.venue').text().trim()].filter(Boolean).join(' — ');
  }
  const title = path === '/' ? 'Studio Jano | Tableaux et œuvres' : name + ' | Studio Jano';
  $('h1.sr-only').text(path === '/' ? 'Tableaux de Studio Jano' : name);
  $('title').text(title);
  $('meta[property="og:title"]').attr('content', title);
  $('meta[name="description"], meta[property="og:description"]').attr('content', description);
  return { name, description };
}

function addLanguageSwitch($, path, french) {
  const lang = french ? 'en' : 'fr';
  const link = $('<a class="language-switch">').attr({
    href: french ? path : '/fr' + path,
    lang,
    hreflang: lang,
    'aria-label': french ? 'English' : 'Français',
  }).text(lang.toUpperCase());
  $('.navee').append(link);
}

function setMetadata($, canonical, french, description) {
  $('html').attr('lang', french ? 'fr' : 'en');
  const url = french ? canonical.replace('studiojano.ca/', 'studiojano.ca/fr/') : canonical;
  $('link[rel="canonical"]').attr('href', url);
  $('meta[property="og:url"]').attr('content', url);
  $('head').append($('<meta>').attr({ property: 'og:locale', content: french ? 'fr_CA' : 'en_CA' }));
  for (const [lang, href] of [['en', canonical], ['fr', canonical.replace('studiojano.ca/', 'studiojano.ca/fr/')]]) {
    $('head').append($('<link>').attr({ rel: 'alternate', hreflang: lang, href }));
  }
  const script = $('script[type="application/ld+json"]');
  if (script.length) {
    const data = JSON.parse(script.text());
    data.url = url;
    data.inLanguage = french ? 'fr' : 'en';
    if (french && data['@type'] === 'VisualArtwork') {
      data.artMedium = $('.painting__medium').text().trim();
      data.description = description;
    }
    script.text(JSON.stringify(data).replaceAll('<', '\\u003c'));
  }
}

export async function localizeSite() {
  const files = [];
  for await (const file of glob('**/index.html', { cwd: 'dist' })) files.push(file);
  const routes = new Set(files.map(file => '/' + file.slice(0, -'index.html'.length)));
  const frenchNames = new Map();
  for (const path of routes) {
    const file = 'dist' + path + 'index.html';
    const html = await readFile(file, 'utf8');
    for (const french of [false, true]) {
      const $ = load(html);
      const canonical = $('link[rel="canonical"]').attr('href');
      selectLanguage($, path, french);
      let description;
      if (french) {
        translateContent($, path);
        const metadata = frenchMetadata($, path);
        description = metadata.description;
        frenchNames.set(path, metadata.name);
        $('nav .menu a').each((_, el) => $(el).text(menuLabels[$(el).attr('href')]));
        $('a[href]').each((_, el) => {
          const href = $(el).attr('href');
          if (routes.has(href)) $(el).attr('href', '/fr' + href);
        });
      }
      setMetadata($, canonical, french, description);
      addLanguageSwitch($, path, french);
      const directory = 'dist' + (french ? '/fr' : '') + path;
      if (french) await mkdir(directory, { recursive: true });
      await writeFile(directory + 'index.html', $.html());
    }
  }
  for (const path of routes) {
    const file = 'dist/fr' + path + 'index.html';
    const $ = load(await readFile(file, 'utf8'));
    $('.painting-thumb a, .painting-nav a').each((_, el) => {
      const name = frenchNames.get($(el).attr('href').slice(3));
      if ($(el).hasClass('painting-np')) $(el).attr({ title: name, 'aria-label': name });
      else $(el).find('img').attr('alt', name);
    });
    await writeFile(file, $.html());
  }
  const sitemap = await readFile('dist/sitemap.xml', 'utf8');
  const frenchEntries = sitemap.match(/<url>.*?<\/url>/g)
    .map(entry => entry.replace('<loc>https://studiojano.ca/', '<loc>https://studiojano.ca/fr/'));
  await writeFile('dist/sitemap.xml', sitemap.replace('</urlset>', '\n' + frenchEntries.join('\n') + '</urlset>'));
}
