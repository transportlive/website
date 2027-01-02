/** The document around the content of a page: head, structured data, header and footer. */
import { DEFAULT_LANGUAGE, LANGUAGES, MAIN_PAGES, PAGES } from './config.mjs';
import { escape } from './blocks.mjs';

const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').replace(/&amp;/g, '&').trim();

/** French puts a space before some signs, which must not start a line. */
function typography(html, language) {
  if (language !== 'fr') return html;
  return html.split(/(<(?:pre|script)[\s\S]*?<\/(?:pre|script)>|<[^>]+>)/).map((part) => (part.startsWith('<')
    ? part
    : part.replace(/ ([:;?!»%])/g, '\u00a0$1').replace(/« /g, '«\u00a0').replace(/(\d) (?=\d{3}(?!\d))/g, '$1\u00a0'))).join('');
}

export function createDocument({ config, texts, assets, pages, style, isProduction }) {
  const { siteUrl, publisher } = config;
  const absolute = (path) => siteUrl + path;
  const sibling = (id, language) => pages.find((page) => page.id === id && page.language === language);
  const organizationId = `${siteUrl}/#organization`;
  const siteId = `${siteUrl}/#website`;

  function structuredData(page, main) {
    const t = texts[page.language];
    const url = absolute(page.path);
    const home = sibling('home', page.language);
    const organization = {
      '@type': 'Organization', '@id': organizationId, name: publisher.name, url: `${siteUrl}/`,
      logo: absolute(assets.address('brand/icon-512.png')), email: publisher.email,
      description: 'Projet belge indépendant de mobilité : Trajeo réunit les transports en commun de Belgique sur une carte en temps réel.',
      areaServed: { '@type': 'Country', name: 'Belgique' },
      contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: publisher.email, availableLanguage: 'fr' },
    };
    const site = { '@type': 'WebSite', '@id': siteId, url: `${siteUrl}/`, name: config.siteName, inLanguage: LANGUAGES, publisher: { '@id': organizationId } };
    const webPage = {
      '@type': page.type ? ['WebPage', page.type] : 'WebPage', '@id': `${url}#page`, url, name: page.title, description: page.description,
      inLanguage: page.language, dateModified: page.updated, isPartOf: { '@id': siteId }, about: { '@id': organizationId },
    };
    const graph = [organization, site, webPage];
    if (page.type === 'FAQPage') {
      const questions = main.slice(main.indexOf('<div class="qa">')).matchAll(/<h2>([\s\S]*?)<\/h2>\s*<p>([\s\S]*?)<\/p>/g);
      webPage.mainEntity = [...questions].map(([, question, answer]) => ({
        '@type': 'Question', name: plain(question), acceptedAnswer: { '@type': 'Answer', text: plain(answer) },
      }));
    }
    if (page.id === 'home' && config.appStatus === 'open') {
      graph.push({
        '@type': 'WebApplication', '@id': `${config.appUrl}/#app`, name: config.appName, url: `${config.appUrl}/`, applicationCategory: 'TravelApplication',
        operatingSystem: 'Web', inLanguage: LANGUAGES, isAccessibleForFree: true, offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR' }, publisher: { '@id': organizationId },
      });
    }
    if (page !== home) {
      webPage.breadcrumb = { '@type': 'BreadcrumbList', itemListElement: [[t.home, home.path], [page.nav, page.path]].map(([name, path], at) => ({ '@type': 'ListItem', position: at + 1, name, item: absolute(path) })) };
    }
    return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
  }

  function head(page, main) {
    const t = texts[page.language];
    const lines = [
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      `<title>${escape(page.title)}</title>`,
      ...['sofia-sans-400', 'sofia-sans-extra-condensed-800'].map((font) => `<link rel="preload" href="${assets.address(`fonts/${font}.woff2`)}" as="font" type="font/woff2" crossorigin>`),
      `<link rel="stylesheet" href="${style}">`,
      '<link rel="icon" href="/favicon.png" type="image/png" sizes="96x96">',
      '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
      '<meta name="color-scheme" content="light dark">',
      '<meta name="theme-color" content="#15181A">',
    ];
    if (!isProduction || !page.path || page.isResult) lines.push('<meta name="robots" content="noindex">');
    if (!page.path || page.isResult) return lines.join('\n');
    lines.push(
      `<meta name="description" content="${escape(page.description)}">`,
      `<link rel="canonical" href="${absolute(page.path)}">`,
      ...LANGUAGES.map((language) => `<link rel="alternate" hreflang="${language}" href="${absolute(sibling(page.id, language).path)}">`),
      `<link rel="alternate" hreflang="x-default" href="${absolute(sibling(page.id, DEFAULT_LANGUAGE).path)}">`,
      '<meta property="og:type" content="website">',
      `<meta property="og:site_name" content="${escape(config.siteName)}">`,
      `<meta property="og:locale" content="${t.locale}">`,
      ...LANGUAGES.filter((language) => language !== page.language).map((language) => `<meta property="og:locale:alternate" content="${texts[language].locale}">`),
      `<meta property="og:url" content="${absolute(page.path)}">`,
      `<meta property="og:title" content="${escape(page.title)}">`,
      `<meta property="og:description" content="${escape(page.description)}">`,
      `<meta property="og:image" content="${absolute(assets.address(`share/share-${page.language}.jpg`))}">`,
      '<meta property="og:image:width" content="1200">',
      '<meta property="og:image:height" content="630">',
      `<meta property="og:image:alt" content="${escape(t.shareAlt)}">`,
      '<meta name="twitter:card" content="summary_large_image">',
      `<script type="application/ld+json">${structuredData(page, main)}</script>`,
    );
    return lines.join('\n');
  }

  const links = (ids, page) => ids.map((id) => sibling(id, page.language))
    .map((other) => `<li><a href="${other.path}"${other === page ? ' aria-current="page"' : ''}>${escape(other.nav)}</a></li>`).join('');

  function header(page) {
    const t = texts[page.language];
    const languages = LANGUAGES.map((language) => {
      const other = sibling(page.isResult ? 'join' : page.id, language) ?? sibling('home', language);
      const { language: name, code } = texts[language];
      return `<li><a href="${other.path}" lang="${language}" hreflang="${language}"${other === page ? ' aria-current="true"' : ''}><abbr title="${name}">${code}</abbr></a></li>`;
    }).join('');
    // The menu is a popover on a phone, without a script, and a plain list on a wide screen.
    return `<a class="skip" href="#content">${t.skip}</a>
<header class="top">
<a class="brand" href="${sibling('home', page.language).path}"${page.id === 'home' ? ' aria-current="page"' : ''}><span class="mascot"><img src="${assets.address('brand/mascot.webp')}" width="203" height="224" alt=""></span>${config.appName}</a>
<nav aria-label="${t.mainNav}"><button type="button" popovertarget="menu">${t.menu}</button><ul id="menu" popover>${links(MAIN_PAGES, page)}</ul></nav>
<nav class="languages" aria-label="${t.languages}"><ul>${languages}</ul></nav>
</header>`;
  }

  function footer(page) {
    const t = texts[page.language];
    return `<footer>
<nav aria-label="${t.footerNav}"><ul>${links(PAGES, page)}</ul></nav>
<div><p>${t.independent}</p><p>${t.sources}</p><p><a href="mailto:${escape(publisher.email)}">${escape(publisher.email)}</a></p></div>
</footer>`;
  }

  const wrap = (page, main) => `<!DOCTYPE html>
<html lang="${page.language}">
<head>
${head(page, main)}
</head>
<body class="page-${page.id}">
${typography(`${header(page)}
<main id="content" tabindex="-1">
<div class="band"><h1>${page.heading}</h1></div>
${main}</main>
${footer(page)}`, page.language)}
</body>
</html>
`;

  /** One page for the three languages: the server does not know which one the visitor reads. */
  function notFound() {
    const page = { id: '404', language: DEFAULT_LANGUAGE, title: `404 | ${config.siteName}`, heading: '404' };
    return wrap(page, LANGUAGES.map((language) => {
      const { title, text, home } = texts[language].notFound ? { ...texts[language].notFound, home: texts[language].home } : {};
      return `<section lang="${language}"><h2>${title}</h2><p>${text} <a href="${sibling('home', language).path}">${home}</a></p></section>\n`;
    }).join(''));
  }
  return { wrap, notFound };
}
