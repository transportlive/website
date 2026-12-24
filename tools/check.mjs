/** Checks the files of dist/: links, metadata, languages, structured data. Run it after a build. */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { daysOfSecurity, LANGUAGES, PAGES, readConfig, readResults, ROOT } from './build/config.mjs';

const { config } = readConfig();
const out = join(ROOT, 'dist', 'public');
const problems = [];
const expect = (isRight, message) => isRight || problems.push(message);
const listFiles = (folder) => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
const all = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);
const fileOf = (path) => [path, `${path}.html`, `${path}index.html`].map((name) => join(out, name)).find((name) => existsSync(name) && statSync(name).isFile());

const files = listFiles(out).filter((name) => name.endsWith('.html'));
const pages = new Map();
const seen = { title: new Map(), description: new Map() };
for (const file of files) {
  const name = relative(out, file);
  const html = readFileSync(file, 'utf8');
  const canonical = all(html, /<link rel="canonical" href="([^"]+)"/g)[0];
  expect(!/\{\{|undefined|\[object/.test(html), `${name}: a block was not replaced`);
  expect(!/navibee/i.test(html), `${name}: the old name`);
  expect(all(html, /<(h1)\b/g).length === 1, `${name}: one h1 wanted`);
  expect(!/\sstyle=|<style|\son\w+=/.test(html), `${name}: inline style or script, refused by the policy of the server`);
  expect(all(html, /<script(?! type="application\/ld\+json")([^>]*)>/g).length === 0, `${name}: a script`);
  expect(all(html, /<img(?![^>]*\salt=)([^>]*)>/g).length === 0, `${name}: a picture without alt`);
  const ids = all(html, /\sid="([^"]+)"/g);
  expect(new Set(ids).size === ids.length, `${name}: an id is used twice`);
  const levels = all(html, /<h([1-6])\b/g).map(Number);
  expect(levels.every((level, at) => at === 0 || level <= levels[at - 1] + 1), `${name}: a heading level is skipped`);

  for (const address of [...all(html, /\s(?:href|src|srcset)="([^"]+)"/g)]) {
    const [path, fragment] = address.split('#');
    if (address.startsWith('/')) expect(fileOf(path) && (!fragment || readFileSync(fileOf(path), 'utf8').includes(` id="${fragment}"`)), `${name}: ${address} does not exist`);
    else if (address.startsWith('#')) expect(ids.includes(address.slice(1)), `${name}: ${address} does not exist`);
    else expect(/^(https:\/\/|mailto:)/.test(address), `${name}: unexpected address ${address}`);
  }
  expect(all(html, /<(?:img|source|script|link rel="(?:stylesheet|preload|icon)")[^>]*(?:src|srcset|href)="(https?:[^"]+)"/g).length === 0, `${name}: something is loaded from elsewhere`);
  if (config.appStatus === 'soon') expect(!html.includes(`href="${config.appUrl}`), `${name}: a link to the app, which is not open`);
  const forms = [...html.matchAll(/<form method="post" action="([^"]+)">([\s\S]*?)<\/form>/g)];
  expect(forms.length === all(html, /<(form)\b/g).length, `${name}: a form of another kind`);
  for (const [, action, fields] of forms) {
    expect(action === `${config.apiUrl}/contributions`, `${name}: a form goes to ${action}`);
    const labels = all(fields, /<label for="([^"]+)"/g);
    for (const [field] of fields.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)) {
      expect(/type="hidden"/.test(field) || labels.includes(field.match(/ id="([^"]+)"/)?.[1]), `${name}: no label for ${field}`);
    }
  }
  expect(!/<(input|select|textarea|button type="submit")\b/.test(html.replace(/<form[\s\S]*?<\/form>/g, '')), `${name}: a field outside a form`);
  if (!canonical) {
    expect(/<meta name="robots" content="noindex">/.test(html), `${name}: neither an address nor closed to robots`);
    continue;
  }

  const [title, description] = [all(html, /<title>([^<]+)/g)[0], all(html, /<meta name="description" content="([^"]+)"/g)[0]];
  for (const [kind, value, most] of [['title', title, 68], ['description', description, 170]]) {
    expect(!seen[kind].has(value), `${name}: same ${kind} as ${seen[kind].get(value)}`);
    seen[kind].set(value, name);
    expect(value.length <= most, `${name}: ${kind} of ${value.length} characters`);
  }
  const data = JSON.parse(all(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)[0]);
  const page = data['@graph'].find((item) => item['@id']?.endsWith('#page'));
  expect(page.url === canonical, `${name}: the structured data has another address`);
  for (const question of page.mainEntity ?? []) {
    const text = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, '').replace(/[\s\u00a0]+/g, ' ');
    const visible = [question.name, question.acceptedAnswer.text].map((part) => part.replace(/[\s\u00a0]+/g, ' '));
    expect(visible.every((part) => text.includes(part)), `${name}: "${question.name}" is not on the page in these words`);
  }
  if (page.mainEntity) expect(page.mainEntity.length >= 10, `${name}: questions are missing in the structured data`);
  const others = Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map(([, language, href]) => [language, href]));
  pages.set(canonical, { name, language: all(html, /<html lang="([^"]+)"/g)[0], others });
}

expect(pages.size === LANGUAGES.length * PAGES.length, `${pages.size} pages with an address`);
for (const [address, { name, language, others }] of pages) {
  expect(others[language] === address, `${name}: does not name itself among the languages`);
  expect(others['x-default'] === others.fr, `${name}: x-default is not the French page`);
  for (const other of LANGUAGES) {
    expect(JSON.stringify(pages.get(others[other])?.others) === JSON.stringify(others), `${name}: ${other} does not answer`);
  }
}
const sitemap = readFileSync(join(out, 'sitemap.xml'), 'utf8');
assert.deepEqual(all(sitemap, /<loc>([^<]+)/g).sort(), [...pages.keys()].sort(), 'the sitemap and the pages differ');
for (const { path } of readResults()) expect(fileOf(path) && !sitemap.includes(`${path}<`), `${path}: missing, or in the sitemap`);
const hasForm = [...pages.values()].filter(({ name }) => readFileSync(join(out, name), 'utf8').includes('<form'));
expect(hasForm.length === (config.contributionsOpen ? LANGUAGES.length : 0), `${hasForm.length} pages with a form`);
const daysLeft = Math.floor(daysOfSecurity(config));
expect(daysLeft > 30, `security.txt expires in ${daysLeft} days: check its address, then renew securityExpires in site.config.json`);
const guide = readFileSync(join(out, 'llms.txt'), 'utf8');
for (const address of all(guide, /\]\((https:[^)]+)\)/g)) expect(fileOf(new URL(address).pathname), `llms.txt: ${address} does not exist`);

// Short files are read; long ones are not.
for (const file of [...listFiles(join(ROOT, 'tools')), ...listFiles(join(ROOT, 'content')), join(ROOT, 'assets', 'style.css')]) {
  expect(readFileSync(file, 'utf8').split('\n').length <= 500, `${relative(ROOT, file)}: more than 500 lines`);
}

for (const problem of problems) console.error(problem);
console.log(`${files.length} files, ${problems.length} problems`);
process.exit(problems.length ? 1 : 0);
