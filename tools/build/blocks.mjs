/** The parts that content files ask for between braces: {{table}}, {{shot name|description}}... */
import { webpSize } from './assets.mjs';
import { DEFAULT_LANGUAGE } from './config.mjs';
import { createForms } from './form.mjs';

export const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const LOCALES = { fr: 'fr-BE', nl: 'nl-BE', en: 'en-GB' };
export const formatDate = (day, language) => new Intl.DateTimeFormat(LOCALES[language], { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));

const PRESS_SHOTS = ['country-wide', 'signs', 'journey', 'station', 'train'];

export function createBlocks({ config, features, carriers, texts, assets, pages }) {
  const isOpen = config.appStatus === 'open';
  const conditions = { open: isOpen, providers: config.providersConfirmed, form: config.contributionsOpen, github: Boolean(config.githubUrl),
    licensed: Boolean(config.codeLicense) && config.codeLicense !== 'unpublished', unpublished: config.codeLicense === 'unpublished', undecided: !config.codeLicense,
    ...Object.fromEntries(features.map(({ id, state }) => [id, state === 'available'])) };
  const { publisher } = config;

  const time = (day, language) => `<time datetime="${day}">${formatDate(day, language)}</time>`;
  const todo = (field, t) => `<mark>[${t.todo} : ${t.fields[field]}]</mark>`;
  const mail = `<a href="mailto:${escape(publisher.email)}">${escape(publisher.email)}</a>`;

  const linkTo = (id, language) => pages.find((page) => page.id === id && page.language === language).path;
  const join = createForms({ config, texts, mail, privacyPath: (language) => linkTo('privacy', language) });

  function valueOf(field, t) {
    if (field === 'email') return mail;
    if (field === 'codeLicense') {
      if (config.codeLicense === 'unpublished') return t.unpublished;
      const name = config.codeLicense ? escape(config.codeLicense) : todo(field, t);
      return config.repositoryUrl ? `<a href="${escape(config.repositoryUrl)}">${name}</a>` : name;
    }
    return publisher[field] ? escape(publisher[field]) : todo(field, t);
  }

  function picture(name, alt, { phone, lazy = true, className = '' } = {}) {
    const { width, height } = webpSize(assets.content(`screens/${name}-light.webp`));
    const source = (file, scheme, media) => `<source media="${[media, scheme === 'dark' && '(prefers-color-scheme: dark)'].filter(Boolean).join(' and ')}" srcset="${assets.address(`screens/${file}-${scheme}.webp`)}"`;
    const size = phone && webpSize(assets.content(`screens/${phone}-light.webp`));
    const small = phone ? ['dark', 'light'].map((scheme) => `${source(phone, scheme, '(max-width: 40rem)')} width="${size.width}" height="${size.height}">`).join('') : '';
    return `<picture${className && ` class="${className}"`}>${small}${source(name, 'dark')}><img src="${assets.address(`screens/${name}-light.webp`)}" width="${width}" height="${height}" alt="${escape(alt)}"${lazy ? ' loading="lazy" decoding="async"' : ' fetchpriority="high"'}></picture>`;
  }

  function table(language, t) {
    const head = ['carrier', 'area', 'position', 'delay', 'lines'];
    const rows = carriers.items.map((carrier) => {
      const own = carrier[language];
      const cells = [
        ['area', `${own.area}<small>${own.kinds}</small>`],
        ['position', `<span class="way ${carrier.position}">${t.table[carrier.position]}</span><small>${own.position}</small>`],
        ['delay', own.delay],
        ['lines', carrier.lines.toLocaleString(LOCALES[language])],
      ];
      return `<tr role="row"><th role="rowheader" scope="row">${carrier.name}</th>${cells.map(([key, value]) => `<td role="cell" data-label="${t.table[key]}"><div>${value}</div></td>`).join('')}</tr>`;
    });
    // The roles stay when the style sheet turns the rows into blocks on a phone.
    return `<table role="table"><caption>${t.table.caption} ${time(carriers.checked, language)}</caption><thead role="rowgroup"><tr role="row">${head.map((key) => `<th role="columnheader" scope="col">${t.table[key]}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows.join('')}</tbody></table>`;
  }

  function featureList(state, language, t) {
    const items = features.filter((feature) => feature.state === state);
    if (items.length === 0) return '';
    const title = state === 'available' ? t.states.available[config.appStatus] : t.states[state];
    return `<div class="state ${state}"><h3>${title}</h3><ul>${items.map((item) => `<li>${item[language]}</li>`).join('')}</ul></div>`;
  }

  function publisherList(t) {
    // What the owner may leave out: without a value, the line does not appear.
    const fields = Object.keys(t.fields).filter((field) => !['street', 'companyNumber', 'vatNumber'].includes(field) || publisher[field]);
    return `<dl class="facts">${fields.map((field) => `<dt>${t.fields[field]}</dt><dd>${valueOf(field, t)}</dd>`).join('')}</dl>`;
  }

  /** The app opens in the language of this page. */
  function app(language, t) {
    const sign = isOpen
      ? `<a class="sign" href="${config.appUrl}/${language === DEFAULT_LANGUAGE ? '' : `?lang=${language}`}"><strong>${t.openApp}</strong><span>${new URL(config.appUrl).host}</span></a>`
      : `<p class="sign"><strong>${t.soon}</strong><span>${new URL(config.appUrl).host}</span></p>`;
    return sign;
  }

  const downloads = (language, t) => `<ul class="downloads">${PRESS_SHOTS.map((name) => {
    const links = ['light', 'dark'].map((scheme) => `<a href="${assets.address(`screens/${name}-${scheme}.webp`)}" download="trajeo-${name}-${scheme}.webp">${t.downloads[scheme]}</a>`);
    return `<li>${picture(name, t.downloads[name])}<p>${t.downloads[name]}<br>${links.join(' ')}</p></li>`;
  }).join('')}</ul><p class="note">${t.recorded}</p>`;

  function render(command, argument, page) {
    const { language } = page;
    const t = texts[language];
    const [name, alt] = argument.split('|');
    switch (command) {
      case 'link': return linkTo(name, language);
      case 'join': return join(name, language);
      case 'github': return name ? new URL(config.githubUrl).host + new URL(config.githubUrl).pathname : config.githubUrl;
      case 'hero': return `<figure class="hero">${picture('country-wide', name, { phone: 'country-phone', lazy: false })}<figcaption>${t.recorded}</figcaption></figure>`;
      case 'shot': return `<figure class="shot ${name}">${picture(name, alt)}<figcaption>${name === 'signs' || name === 'train' ? t.recorded : t.recordedShort}</figcaption></figure>`;
      case 'vehicle': return `<img src="${assets.address(`brand/${name}@2x.png`)}" width="120" height="100" alt="" loading="lazy">`;
      case 'mascot': return `<span class="mascot"><img src="${assets.address('brand/mascot.webp')}" width="203" height="224" alt=""></span>`;
      case 'table': return table(language, t);
      case 'features': return featureList(name, language, t);
      case 'checked': return `<p class="checked">${t.checked} ${time(page.updated, language)}.${['privacy', 'project'].includes(page.id) ? '' : ` ${t.sources}`}</p>`;
      case 'app': return app(language, t);
      case 'email': return mail;
      case 'publisher': return name ? valueOf(name, t) : publisherList(t);
      case 'license': return valueOf('codeLicense', t);
      case 'downloads': return downloads(language, t);
      case 'api': return config.apiUrl;
      case 'font': return assets.address('fonts/OFL.txt');
      default: throw new Error(`${language}/${page.id}.html: unknown block {{${command}}}`);
    }
  }

  return (page) => page.body
    .replace(/\{\{#if (\w+)\}\}([\s\S]*?)(?:\{\{else\}\}([\s\S]*?))?\{\{\/if\}\}/g, (_, name, yes, no = '') => {
      if (!(name in conditions)) throw new Error(`${page.language}/${page.id}.html: unknown condition ${name}`);
      return conditions[name] ? yes : no;
    })
    .replace(/\{\{(\w+)(?: ([^}]*))?\}\}/g, (_, command, argument = '') => render(command, argument, page));
}
