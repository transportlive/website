/**
 * The few browser commands that the tools need, spoken directly to Chromium.
 * Node has a WebSocket of its own, so no package is needed.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BROWSERS = [
  process.env.BROWSER_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function until(check, what, timeoutMs = 15_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await wait(100);
  }
  throw new Error(`timeout: ${what}`);
}

/** `hosts` sends names to an address: { 'example.org': '127.0.0.1:18800' }. */
export async function openBrowser({ hosts = {} } = {}) {
  const path = BROWSERS.find((candidate) => candidate && existsSync(candidate));
  if (!path) throw new Error('no Chromium browser found: set BROWSER_PATH');
  const profile = mkdtempSync(join(tmpdir(), 'site-browser-'));
  const rules = Object.entries(hosts).map(([name, address]) => `MAP ${name}:80 ${address}`);
  const args = [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    // Google Chrome tries https first, which leaves for the real site: only port 80 is sent to `hosts`.
    '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable',
    '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--hide-scrollbars',
    ...(rules.length ? [`--host-resolver-rules=${rules.join(',')}`] : []),
    ...(process.env.CI ? ['--no-sandbox'] : []),
    'about:blank',
  ];
  const child = spawn(path, args, { stdio: 'ignore' });
  let ending = null;
  child.once('exit', (code, signal) => { ending = `the browser stopped: ${signal ?? `code ${code}`}`; });
  const portFile = join(profile, 'DevToolsActivePort');
  const [port, address] = await until(() => {
    if (ending) throw new Error(ending);
    return existsSync(portFile) && readFileSync(portFile, 'utf8').trim().split('\n').length === 2
      && readFileSync(portFile, 'utf8').trim().split('\n');
  }, 'start of the browser');
  const socket = new WebSocket(`ws://127.0.0.1:${port}${address}`);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('no connection to the browser')); });

  let last = 0;
  const waiting = new Map();
  const listeners = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const { resolve, reject } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    } else listeners.get(message.sessionId)?.(message.method, message.params);
  };
  // Without this, a command sent to a browser that is gone would wait for ever.
  socket.onclose = () => {
    for (const { reject } of waiting.values()) reject(new Error(ending ?? 'the connection to the browser was closed'));
    waiting.clear();
  };
  const send = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => {
    if (socket.readyState !== WebSocket.OPEN) throw new Error(ending ?? 'the browser is closed');
    last += 1;
    waiting.set(last, { resolve, reject });
    socket.send(JSON.stringify({ id: last, method, params, sessionId }));
  });

  /** A page in a profile of its own, with what it asked for and complained about. */
  async function openPage({ width, height = 844, scale = 1, dark = false, mobile = width < 700 }) {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const command = (method, params) => send(method, params, sessionId);
    const page = { requests: [], problems: [], loaded: new Set(), command };
    listeners.set(sessionId, (method, params) => {
      if (method === 'Network.requestWillBeSent') page.requests.push(params.request.url);
      if (method === 'Page.lifecycleEvent' && params.name === 'load') page.loaded.add(params.loaderId);
      if (method === 'Runtime.exceptionThrown') page.problems.push(params.exceptionDetails.text);
      if (method === 'Log.entryAdded' && params.entry.level === 'error') page.problems.push(`${params.entry.text} ${params.entry.url ?? ''}`);
      if (method === 'Runtime.consoleAPICalled' && params.type === 'error') page.problems.push('console.error');
    });
    for (const domain of ['Page', 'Network', 'Runtime', 'Log']) await command(`${domain}.enable`);
    await command('Page.setLifecycleEventsEnabled', { enabled: true });
    page.resize = (size) => command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile, ...size });
    await page.resize({});
    await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    page.goto = async (url) => {
      const { errorText, loaderId } = await command('Page.navigate', { url });
      if (errorText) throw new Error(`${url}: ${errorText}`);
      // The load of this page, not that of the empty page before it, which may end later.
      await until(() => page.loaded.has(loaderId), `load of ${url}`, 30_000);
    };
    page.evaluate = async (expression) => {
      const { result, exceptionDetails } = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    page.press = async (key, code, keyCode) => {
      await command('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode, text: key === 'Enter' ? '\r' : undefined });
      await command('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
    };
    page.screenshot = async (options = {}) => Buffer.from((await command('Page.captureScreenshot', options)).data, 'base64');
    page.close = async () => {
      listeners.delete(sessionId);
      await send('Target.disposeBrowserContext', { browserContextId });
    };
    return page;
  }

  async function close() {
    const ended = ending ? null : new Promise((resolve) => { child.once('exit', resolve); });
    await send('Browser.close').catch(() => {});
    await ended;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
  return { openPage, close };
}
