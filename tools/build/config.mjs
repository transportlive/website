/** Reads the settings and the content files, and refuses what does not fit together. */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const ROOT = join(import.meta.dirname, '..', '..');
export const LANGUAGES = ['fr', 'nl', 'en'];
/** French first: it is the main language, and the one for visitors without a match. */
export const DEFAULT_LANGUAGE = 'fr';
export const MAIN_PAGES = ['how', 'carriers', 'data', 'project', 'faq'];
export const PAGES = ['home', ...MAIN_PAGES, 'contact', 'privacy', 'legal'];

const REQUIRED = ['name', 'responsible', 'street', 'city', 'email', 'hosting', 'mail'];
const STATES = ['available', 'closed', 'preparing'];

const readJson = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));

function demand(isRight, message) {
  if (!isRight) throw new Error(message);
}

export function readConfig() {
  const config = readJson('site.config.json');
  for (const key of ['siteUrl', 'appUrl', 'apiUrl']) {
    demand(/^https:\/\/[a-z0-9.-]+(\/[a-z0-9/]*[a-z0-9])?$/.test(config[key]), `${key} must be an https address without a final slash`);
  }
  demand(['soon', 'open'].includes(config.appStatus), 'appStatus must be "soon" or "open"');
  demand(['allow', 'refuse'].includes(config.robotsTraining), 'robotsTraining must be "allow" or "refuse"');
  const missing = REQUIRED.filter((key) => !config.publisher[key]?.trim()).map((key) => `publisher.${key}`);
  if (!config.codeLicense) missing.push('codeLicense');
  return { config, missing };
}

export function readFeatures() {
  const { items } = readJson('content/features.json');
  for (const item of items) {
    demand(STATES.includes(item.state), `features.json: ${item.id} has an unknown state "${item.state}"`);
    demand(LANGUAGES.every((language) => item[language]), `features.json: ${item.id} lacks a language`);
  }
  return items;
}

export const readCarriers = () => readJson('content/carriers.json');
export const readTexts = () => Object.fromEntries(LANGUAGES.map((language) => [language, readJson(`content/${language}/common.json`)]));

/** A content file is a list of `key: value`, a line `---`, then HTML. */
function readPage(language, id) {
  const source = readFileSync(join(ROOT, 'content', language, `${id}.html`), 'utf8');
  const cut = source.indexOf('\n---\n');
  demand(cut > 0, `${language}/${id}.html has no header`);
  const header = Object.fromEntries(source.slice(0, cut).split('\n').map((line) => {
    const colon = line.indexOf(': ');
    return [line.slice(0, colon), line.slice(colon + 2)];
  }));
  for (const key of ['path', 'nav', 'title', 'description', 'heading', 'updated']) {
    demand(header[key], `${language}/${id}.html lacks "${key}"`);
  }
  return { id, language, body: source.slice(cut + 5), ...header };
}

export function readPages() {
  for (const language of LANGUAGES) {
    const extra = readdirSync(join(ROOT, 'content', language)).filter((name) => name.endsWith('.html') && !PAGES.includes(name.slice(0, -5)));
    demand(extra.length === 0, `unknown pages in ${language}: ${extra.join(', ')}. Add them to PAGES`);
  }
  return LANGUAGES.flatMap((language) => PAGES.map((id) => readPage(language, id)));
}
