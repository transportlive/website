/**
 * Builds the site in dist/: the shared header, footer, tables and metadata around the texts of content/.
 * Plain Node, no package: pages in three languages would drift apart if they were written by hand.
 *
 *   node tools/build.mjs                a preview, closed to robots, with the missing fields marked
 *   node tools/build.mjs --production   the public site; stops while a required field is empty
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createAssets } from './build/assets.mjs';
import { createBlocks } from './build/blocks.mjs';
import { readCarriers, readConfig, readFeatures, readPages, readResults, readTexts, ROOT } from './build/config.mjs';
import { createDocument } from './build/document.mjs';
import { formAddress } from './build/form.mjs';
import { llms, robots, security, sitemap } from './build/robots.mjs';

const isProduction = process.argv.includes('--production');
const { config, missing } = readConfig();
if (missing.length > 0) {
  console[isProduction ? 'error' : 'warn'](`${isProduction ? 'Refused' : 'Preview only'}: fill in site.config.json: ${missing.join(', ')}`);
  if (isProduction) process.exit(1);
}
if (isProduction && !config.providersConfirmed) console.warn('The privacy page says that the providers are not confirmed: see providersConfirmed.');

const dist = join(ROOT, 'dist');
const out = join(dist, 'public');
rmSync(dist, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const write = (path, content) => {
  mkdirSync(dirname(join(out, path)), { recursive: true });
  writeFileSync(join(out, path), content);
};

const [features, carriers, texts, pages] = [readFeatures(config), readCarriers(), readTexts(), readPages()];
const assets = createAssets(out);
const render = createBlocks({ config, features, carriers, texts, assets, pages });
const documents = createDocument({ config, texts, assets, pages, style: assets.useStyle('style.css'), isProduction });

const results = readResults();
for (const page of [...pages, ...results]) {
  write(page.path.endsWith('/') ? `${page.path}index.html` : `${page.path}.html`, documents.wrap(page, render(page)));
}
write('404.html', documents.notFound());
write('favicon.png', assets.content('brand/favicon.png'));
write('apple-touch-icon.png', assets.content('brand/apple-touch-icon.png'));
write('.well-known/security.txt', security(config));
write('robots.txt', robots(config, isProduction));
write('sitemap.xml', sitemap(config, pages));
write('llms.txt', llms(config, pages, features, carriers));

// For nginx: every way to write the address of a page, and the page. The other domains use the same list.
const spellings = (path) => (path.endsWith('/')
  ? [path, ...(path === '/' ? [] : [path.slice(0, -1)]), `${path}index.html`]
  : [path, `${path}/`, `${path}.html`]);
writeFileSync(join(dist, 'pages.map'), [...pages, ...results].flatMap(({ path }) => spellings(path).map((from) => `"${from}" "${path}";\n`)).join(''));
// Also for nginx: the pages that may send a form, and where. Chromium applies the rule to the answer too: 'self' is for the page it leads to.
const forms = config.contributionsOpen ? pages.filter(({ id }) => id === 'join') : [];
writeFileSync(join(dist, 'forms.map'), forms.map(({ path }) => `"${path}" "${formAddress(config)} 'self'";\n`).join(''));
console.log(`${pages.length} pages, ${isProduction ? 'production' : 'preview'}, in dist/`);
