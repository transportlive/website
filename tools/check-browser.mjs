/**
 * Opens every page in Chromium: width, zoom, contrast, keyboard, console, requests, weight.
 *
 *   node tools/check-browser.mjs 127.0.0.1:18800 [--shots]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, wait } from './browser.mjs';
import { readConfig, readPages, readResults, ROOT } from './build/config.mjs';

const address = process.argv[2] ?? '127.0.0.1:8080';
const withShots = process.argv.includes('--shots');
const folder = join(ROOT, 'report');
if (withShots) mkdirSync(folder, { recursive: true });

/** 320 = the narrowest screen of WCAG 1.4.10, and 1280 at 400 %. 640 = 1280 at 200 %. */
const VIEWS = [{ width: 320 }, { width: 390 }, { width: 640, scale: 2 }, { width: 820 }, { width: 1280, height: 900 }, { width: 1920, height: 1000 }];

/** Runs in the page. */
function inspect() {
  const problems = [];
  const root = document.documentElement;
  if (root.scrollWidth > innerWidth) {
    const wide = [...document.body.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('pre, .skip'));
    problems.push(`scrolls sideways: ${wide.slice(0, 3).map((e) => `${e.tagName}.${e.className}`).join(' ')}`);
  }
  const numbers = (color) => color.match(/[\d.]+/g).map(Number);
  const luminance = (color) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, at) => {
    const value = color[at] / 255;
    return sum + weight * (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  }, 0);
  const background = (element) => {
    for (let e = element; e; e = e.parentElement) {
      const color = numbers(getComputedStyle(e).backgroundColor);
      if (color.length === 3 || color[3] === 1) return color;
    }
    return [255, 255, 255];
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let lowest = 21;
  while (walker.nextNode()) {
    const { parentElement } = walker.currentNode;
    if (!walker.currentNode.textContent.trim() || !parentElement.checkVisibility()) continue;
    const [a, b] = [luminance(numbers(getComputedStyle(parentElement).color)), luminance(background(parentElement))].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05);
    lowest = Math.min(lowest, ratio);
    if (ratio < 4.5) problems.push(`contrast ${ratio.toFixed(1)}: ${walker.currentNode.textContent.trim().slice(0, 30)}`);
  }
  for (const target of document.querySelectorAll('a, button, select, textarea, input:not([type=hidden])')) {
    if (target.closest('.trap')) continue;
    // The label of a box is part of what can be touched.
    const { width, height } = (target.type === 'checkbox' ? target.closest('li') : target).getBoundingClientRect();
    const isInText = target.closest('p, dd, li')?.textContent.trim() !== target.textContent.trim();
    if (width && height && !isInText && (height < 24 || width < 24)) problems.push(`small target: ${target.textContent}`);
  }
  for (const image of document.images) if (image.complete && !image.naturalWidth) problems.push(`broken picture: ${image.src}`);
  return { problems, lowest };
}

/** On GitHub, also shown on the page of the run, where no log has to be opened. It keeps ten of them for a step. */
const announce = (text) => {
  if (process.env.GITHUB_ACTIONS) console.log(`::error title=check:browser::${text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}`);
};
process.on('uncaughtExceptionMonitor', (error) => announce(String(error?.stack ?? error)));

const browser = await openBrowser({ hosts: { 'transportlive.be': address } });
const pages = [...readPages(), ...readResults(), ...readResults().filter(({ id }) => id === 'not-sent').map((page) => ({ ...page, id: 'not-sent-github', path: `${page.path}#github` })), { id: '404', language: 'fr', path: '/unknown' }];
let failures = 0;
let lowest = 21;
const report = (where, problems) => problems.forEach((problem) => { failures += 1; console.error(`${where}: ${problem}`); if (failures <= 8) announce(`${where}: ${problem}`); });

try {
  for (const page of pages) {
    const name = `${page.language}-${page.id}`;
    for (const view of VIEWS) {
      for (const dark of [false, true]) {
        const tab = await browser.openPage({ ...view, dark });
        await tab.goto(`http://transportlive.be${page.path}`);
        const result = await tab.evaluate(`(${inspect})()`);
        lowest = Math.min(lowest, result.lowest);
        const outside = tab.requests.filter((url) => !url.startsWith('http://transportlive.be/'));
        const console_ = tab.problems.filter((text) => page.id !== '404' || !text.includes('404'));
        const cookies = await tab.evaluate('document.cookie');
        report(`${name} ${view.width} ${dark ? 'dark' : 'light'}`, [...result.problems, ...console_, ...outside.map((url) => `request to ${url}`), ...(cookies ? ['a cookie'] : [])]);
        if (withShots && (view.width === 390 || view.width === 1280)) {
          const height = await tab.evaluate('document.documentElement.scrollHeight');
          await tab.resize({ height });
          await tab.evaluate(`Promise.all([...document.images].map((image) => { image.loading = 'eager'; return image.decode().catch(() => 0); }))`);
          await wait(150);
          writeFileSync(join(folder, `${name}-${view.width}-${dark ? 'dark' : 'light'}.png`), await tab.screenshot());
        }
        await tab.close();
      }
    }
  }
  await checkKeyboard('/');
  if (readConfig().config.contributionsOpen) await checkKeyboard('/participer');
  await weigh();
} finally {
  await browser.close();
}
console.log(`browser: ${pages.length} pages, ${VIEWS.length} widths, 2 themes; lowest contrast ${lowest.toFixed(1)}; ${failures} problems`);
process.exit(failures ? 1 : 0);

/** Tab reaches every link in the order of the page, each with a visible outline; the menu opens and closes. */
async function checkKeyboard(path) {
  const tab = await browser.openPage({ width: 390 });
  await tab.goto(`http://transportlive.be${path}`);
  const current = `(() => { const e = document.activeElement; const s = getComputedStyle(e); return { text: (e.textContent.trim() || e.id).slice(0, 30), outline: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2, order: [...document.querySelectorAll('*')].indexOf(e) }; })()`;
  const wanted = await tab.evaluate(`[...document.querySelectorAll('a, button, select, textarea, input:not([type=hidden])')].filter((e) => e.checkVisibility() && e.tabIndex >= 0).length`);
  let last = -1;
  for (let step = 0; step < wanted; step += 1) {
    await tab.press('Tab', 'Tab', 9);
    const { text, outline, order } = await tab.evaluate(current);
    if (!outline) report('keyboard', [`no outline on "${text}"`]);
    if (order <= last) report('keyboard', [`"${text}" comes out of order`]);
    last = order;
  }
  const isOpen = `document.querySelector('#menu').matches(':popover-open')`;
  await tab.evaluate(`document.querySelector('[popovertarget]').focus()`);
  await tab.press('Enter', 'Enter', 13);
  if (!(await tab.evaluate(isOpen))) report('keyboard', ['Enter does not open the menu']);
  if (withShots) writeFileSync(join(folder, 'fr-menu-390-light.png'), await tab.screenshot());
  await tab.press('Tab', 'Tab', 9);
  if (!(await tab.evaluate(`document.querySelector('#menu').contains(document.activeElement)`))) report('keyboard', ['Tab does not enter the menu']);
  await tab.press('Escape', 'Escape', 27);
  if (await tab.evaluate(isOpen)) report('keyboard', ['Escape does not close the menu']);
  await tab.close();
}

/** What a first visit downloads, pictures lower on the page left aside as the browser does. */
async function weigh() {
  for (const [path, width, height, scale] of [['/', 390, 844, 2], ['/', 1280, 900, 1], ['/fonctionnement', 390, 844, 2]]) {
    const tab = await browser.openPage({ width, height, scale });
    await tab.goto(`http://transportlive.be${path}`);
    const sizes = () => tab.evaluate(`[...performance.getEntriesByType('resource'), performance.getEntriesByType('navigation')[0]].reduce((sum, e) => sum + e.encodedBodySize, 0)`);
    const first = await sizes();
    await tab.evaluate(`(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } })()`);
    await wait(400);
    console.log(`weight of ${path} at ${width}: ${Math.round(first / 1000)} kB, ${Math.round((await sizes()) / 1000)} kB once read to the end`);
    await tab.close();
  }
}
