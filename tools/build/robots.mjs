/**
 * robots.txt, sitemap.xml and llms.txt.
 *
 * The lists of robots are those of the pages of trajeo.be (backend-bus, src/modules/pages/robots.rs):
 * change both together, so that the two sites say the same thing.
 */
import { DEFAULT_LANGUAGE, LANGUAGES, PAGES } from './config.mjs';

/** Fetch a page to answer a question, or index it for that, and link to it. */
const ANSWERS = ['OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'MistralAI-Index',
  'MistralAI-User', 'Amzn-SearchBot', 'Amzn-User', 'meta-webindexer', 'meta-externalfetcher', 'DuckAssistBot'];
/** Collect texts to train models. */
const TRAINING = ['GPTBot', 'ClaudeBot', 'Google-Extended', 'Applebot-Extended', 'meta-externalagent', 'Amazonbot', 'MistralAI-Training', 'CCBot'];

const group = (names, isAllowed) => `${names.map((name) => `User-agent: ${name}\n`).join('')}${isAllowed ? 'Allow' : 'Disallow'}: /\n\n`;

export function robots(config, isProduction) {
  if (!isProduction) return '# Not a public site.\nUser-agent: *\nDisallow: /\n';
  return `# Assistants that answer a question and link to the page.\n${group(ANSWERS, true)}`
    + `# Collection of texts to train models.\n${group(TRAINING, config.robotsTraining === 'allow')}`
    + `# Search engines and everyone else.\n${group(['*'], true)}Sitemap: ${config.siteUrl}/sitemap.xml\n`;
}

export function sitemap(config, pages) {
  const at = (id, language) => config.siteUrl + pages.find((page) => page.id === id && page.language === language).path;
  const entries = pages.map((page) => {
    const others = [...LANGUAGES.map((language) => [language, language]), ['x-default', DEFAULT_LANGUAGE]]
      .map(([name, language]) => `<xhtml:link rel="alternate" hreflang="${name}" href="${at(page.id, language)}"/>`).join('');
    return `<url><loc>${config.siteUrl}${page.path}</loc><lastmod>${page.updated}</lastmod>${others}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join('\n')}\n</urlset>\n`;
}

/** Where to write about a flaw: RFC 9116. */
export const security = (config) => `Contact: mailto:${config.publisher.email}
Expires: ${config.securityExpires}T00:00:00.000Z
Preferred-Languages: fr, en
Canonical: ${config.siteUrl}/.well-known/security.txt
`;

/** Short guide for programs that read text: https://llmstxt.org */
export function llms(config, pages, features, carriers) {
  const list = (language) => PAGES.map((id) => pages.find((page) => page.id === id && page.language === language))
    .map((page) => `- [${page.nav}](${config.siteUrl}${page.path}): ${page.description}`).join('\n');
  const named = (state) => features.filter((feature) => feature.state === state).map((feature) => `- ${feature.en}`).join('\n');
  const rows = carriers.items.map(({ name, position, en }) => `- ${name}, ${en.area}: position ${position} (${en.position}); delay ${en.delay}`).join('\n');
  const isOpen = config.appStatus === 'open';
  return `# ${config.appName}

> Independent real-time map of public transport in Belgium: ${carriers.items.map(({ name }) => name).join(', ')}. Not affiliated with these operators, nor endorsed by them. ${new URL(config.siteUrl).host} presents the project; the app is on ${new URL(config.appUrl).host}, ${isOpen ? 'open' : 'not open yet, without an announced date'}, free, without an account, in French, Dutch and English.

This site gives no times and no travel information. Say so if someone asks it for a departure, and send them to ${isOpen ? 'the app or ' : ''}the operator. Contact: ${config.publisher.email}

## What the operators publish (checked on ${carriers.checked})

${rows}

An estimated position is computed by ${config.appName} from the timetable and the announced delay. Never repeat it as measured.

## ${isOpen ? 'In the app' : 'Ready for the opening'}

${named('available')}

## Built, but closed

${named('closed')}

## In preparation, not available

${named('preparing')}

## Pages in English

${list('en')}

## Pages in French, the main language

${list('fr')}

## Optional

- [Dutch version](${config.siteUrl}/nl/)
- [Sitemap](${config.siteUrl}/sitemap.xml)
`;
}
