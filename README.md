# Studio Jano

Static Astro migration of https://studiojano.ca/. This is not a redesign. The importer preserves the public WordPress theme HTML, artwork, original URLs, typography, CSS, JavaScript and navigation state.

## First migration

Node.js 22.12+ and internet access are required.

```sh
npm install
npm run migrate
npm run dev
```

The migration recursively discovers internal public HTML pages from the homepage, including paintings, themes, artist information, contact, awards and linked exhibitions. It downloads same-origin assets into `public/`, retaining their original directory structure, and rewrites same-origin links so the static site does not depend on the old WordPress server. Original third-party CDN dependencies (Bootstrap, Rubik, jQuery, Popper, Font Awesome) are retained unchanged for frontend fidelity.

`npm run crawl` writes the snapshot only when all required routes and assets have been imported. Inspect `src/data/crawl-report.json` if it fails. A missing legacy favicon is reported and omitted. The current workspace could inspect the live site in a browser, but its shell could not access the internet, so the initial crawl needs to run in an environment with network access.

## Astro structure

- `src/components/Header.astro` — shared mobile and desktop navigation. Variants retain the original WordPress menu state.
- `src/components/Footer.astro` — shared original end-of-body scripts (the source has no visible footer).
- `src/layouts/SiteLayout.astro` — shared document shell.
- `src/pages/[...path].astro` — prerenders all crawled routes, including the homepage.
- `src/data/site.json` — imported page content and deduplicated header/footer markup.
- `public/wp-content/` — original theme files and artwork.
- `scripts/crawl.mjs` — repeatable read-only migration.
- `scripts/verify.mjs` — checks generated routes, navigation and local HTML references.

## Build and deploy

After a complete migration, commit the snapshot and public assets. The build is then fully static; it does not contact WordPress.

```sh
npm run build
npm run preview
```

Publish `dist/` to a static host. Keep the existing route paths and trailing slashes. Verify the live site and static preview side by side before switching DNS.

## GitHub

Target: https://github.com/ictinusinc/studio-jano

The local repository is initialized on `main` with this remote. To publish after the first successful migration:

```sh
git add .
git commit -m "Migrate Studio Jano to Astro"
git push -u origin main
```

No deployment or DNS changes are performed by the importer.
