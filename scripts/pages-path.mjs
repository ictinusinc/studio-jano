import { glob, readFile, writeFile } from 'node:fs/promises';

const base = process.env.PAGES_BASE_PATH;
if (base && base !== '/') {
  for await (const file of glob('dist/**/*.html')) {
    const html = await readFile(file, 'utf8');
    const updated = html.replace(
      /(\s(?:href|src|poster|data-src|srcset|data-srcset)=["'])([^"']*)/gi,
      (attribute, prefix, value) => {
        const paths = prefix.includes('srcset') ? /(^|,\s*)\/(?!\/)/g : /^\/(?!\/)/;
        return prefix + value.replace(paths, (_, separator) => (separator ?? '') + base + '/');
      }
    );
    await writeFile(file, updated);
  }
}
