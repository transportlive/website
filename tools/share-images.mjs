/** Draws the pictures shown when a page is shared, one for each language: assets/share/share-<language>.jpg. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, wait } from './browser.mjs';
import { LANGUAGES, readConfig, readPages, readTexts, ROOT } from './build/config.mjs';

const inline = (path, type) => `data:${type};base64,${readFileSync(join(ROOT, 'assets', path)).toString('base64')}`;
const { config } = readConfig();
const texts = readTexts();
const homes = readPages().filter(({ id }) => id === 'home');
const browser = await openBrowser();
mkdirSync(join(ROOT, 'assets', 'share'), { recursive: true });
for (const language of LANGUAGES) {
  const { heading } = homes.find((page) => page.language === language);
  const html = `<!DOCTYPE html><style>
    @font-face { font-family: Sign; src: url(${inline('fonts/sofia-sans-extra-condensed-800.woff2', 'font/woff2')}) }
    @font-face { font-family: Text; src: url(${inline('fonts/sofia-sans-400.woff2', 'font/woff2')}) }
    body { margin: 0; width: 1200px; height: 630px; overflow: hidden; display: grid; grid-template-rows: auto 1fr; font-family: Sign; color: #edf1f2 }
    main { background: url(${inline('screens/country-wide-light.webp', 'image/webp')}) 50% 34% / 1200px; display: grid; align-items: end; justify-items: start }
    small { background: #ffffffd9; color: #141a1c; font: 18px Text; padding: 4px 10px }
    div { background: #15181a; padding: 36px 48px 34px; display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 40px }
    h1 { margin: 0; font-size: 84px; line-height: .94; font-weight: 400; text-wrap: balance } p { margin: 10px 0 0; font: 28px Text; color: #aebabe }
    span { display: grid; place-items: center; width: 190px; height: 190px; border-radius: 50%; background: #d3e5f6 } img { height: 156px }
  </style><div><section><h1>${heading}</h1><p>${config.appName} · ${new URL(config.siteUrl).host}</p></section><span><img src="${inline('brand/mascot.webp', 'image/webp')}"></span></div><main><small>OpenFreeMap © OpenMapTiles © OpenStreetMap</small></main>`;
  const page = await browser.openPage({ width: 1200, height: 630 });
  await page.evaluate(`document.open(); document.write(${JSON.stringify(html)}); document.close(); document.fonts.ready.then(() => 1)`);
  await wait(500);
  const picture = await page.screenshot({ format: 'jpeg', quality: 74 });
  writeFileSync(join(ROOT, 'assets', 'share', `share-${language}.jpg`), picture);
  console.log(`share-${language}.jpg ${Math.round(picture.length / 1024)} KB, ${texts[language].shareAlt}`);
  await page.close();
}
await browser.close();
