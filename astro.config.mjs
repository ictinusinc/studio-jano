import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://studiojano.ca',
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
});
