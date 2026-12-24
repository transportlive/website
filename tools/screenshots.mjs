/**
 * Takes the pictures of the app that the site shows, again after each change of the app:
 *
 *   node tools/screenshots.mjs http://localhost:18802 [name ...]
 *
 * The app must run on recorded data (server in `replay` mode): the captions of the site say so.
 * README.md tells how to start both. Look at every picture before you keep it.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser, until, wait } from './browser.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'screens');
const STATION = '/stop/sncb:S8814001';
const [app, ...names] = process.argv.slice(2);
if (!app) throw new Error('usage: node tools/screenshots.mjs <address of the app> [name ...]');

/** `clip` is [x, y, width, height] in CSS pixels; `scale` is the density of the file. */
const SHOTS = [
  { name: 'country-wide', path: '/', view: [1560, 580], clip: [468, 0, 1092, 580], scale: 1.3, quality: 40 },
  { name: 'country-phone', path: '/', view: [390, 1000], clip: [15, 185, 312, 275], scale: 2.5, quality: 55 },
  { name: 'station', path: STATION, view: [390, 844], scale: 2, quality: 62, act: raiseSheet },
  { name: 'signs', path: STATION, view: [1168, 560], clip: [468, 0, 700, 530], scale: 1.6, quality: 60 },
  { name: 'journey', path: '/trip', view: [390, 844], scale: 2, quality: 62, act: planJourney },
  { name: 'train', path: STATION, view: [390, 844], scale: 2, quality: 62, act: openTrain },
];

/** Middle of the smallest visible element whose text or label matches. */
const locate = (page, pattern) => page.evaluate(`(() => {
  const wanted = ${pattern};
  const found = [...document.querySelectorAll('*')].filter((e) => {
    const box = e.getBoundingClientRect();
    return box.width && box.height && box.top >= 0 && box.bottom <= innerHeight
      && (wanted.test(e.getAttribute('aria-label') ?? '') || wanted.test(e.getAttribute('placeholder') ?? '') || wanted.test(e.innerText ?? ''));
  }).map((e) => e.getBoundingClientRect()).sort((a, b) => a.width * a.height - b.width * b.height)[0];
  return found && { x: found.x + found.width / 2, y: found.y + found.height / 2 };
})()`);

async function click(page, at) {
  for (const type of ['mousePressed', 'mouseReleased']) {
    await page.command('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
  }
}
const tap = async (page, pattern) => click(page, await until(() => locate(page, pattern), String(pattern)));

/** The sheet of the app is a slider for the keyboard: one step up opens it. */
async function raiseSheet(page) {
  await page.evaluate(`document.querySelector('[role=slider]').focus()`);
  await page.press('ArrowUp', 'ArrowUp', 38);
  await page.evaluate('document.activeElement.blur()');
}

async function planJourney(page) {
  for (const [field, text, result] of [['/^De/', 'Namur', '/^Namur$/'], ['/^À/', 'Bruges', '/^Bruges$/']]) {
    await tap(page, field);
    await wait(1200);
    await page.command('Input.insertText', { text });
    await wait(1500);
    await tap(page, result);
    await wait(1200);
  }
  await tap(page, '/^Voir les trajets$/');
}

/** Trains always have an estimated position. They move: tries the places around the station. */
async function openTrain(page) {
  for (const [x, y] of [[75, 258], [60, 190], [110, 160], [170, 280], [90, 220], [130, 200], [50, 300]]) {
    await click(page, { x, y });
    await wait(1500);
    if (await page.evaluate(`/Position estimée/.test(document.body.innerText)`)) return;
  }
  throw new Error('no train found near the station: try again');
}

const browser = await openBrowser();
mkdirSync(OUT, { recursive: true });
try {
  for (const shot of SHOTS.filter(({ name }) => names.length === 0 || names.includes(name))) {
    for (const scheme of ['light', 'dark']) {
      const [width, height] = shot.view;
      const page = await browser.openPage({ width, height, scale: shot.scale, dark: scheme === 'dark' });
      await page.goto(app + shot.path);
      await wait(8000);
      if (shot.act) {
        await shot.act(page);
        await wait(5000);
      }
      const [x, y, w, h] = shot.clip ?? [0, 0, width, height];
      const picture = await page.screenshot({ format: 'webp', quality: shot.quality, clip: { x, y, width: w, height: h, scale: 1 } });
      writeFileSync(join(OUT, `${shot.name}-${scheme}.webp`), picture);
      console.log(`${shot.name}-${scheme}.webp ${Math.round(picture.length / 1024)} KB`, page.problems.join(' '));
      await page.close();
    }
  }
} finally {
  await browser.close();
}
