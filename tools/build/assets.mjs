/** Copies the files that never change under a name that holds their content, so that browsers keep them for good. */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { ROOT } from './config.mjs';

/** Width and height of a WebP file, lossy or extended. */
export function webpSize(file) {
  const kind = file.toString('latin1', 12, 16);
  if (kind === 'VP8 ') return { width: file.readUInt16LE(26) & 0x3fff, height: file.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8X') return { width: file.readUIntLE(24, 3) + 1, height: file.readUIntLE(27, 3) + 1 };
  throw new Error(`unexpected WebP file: ${kind}`);
}

export function createAssets(out) {
  const known = new Map();
  mkdirSync(join(out, 'assets'), { recursive: true });

  function publish(name, content) {
    const hash = createHash('sha256').update(content).digest('hex').slice(0, 10);
    const extension = extname(name);
    const address = `/assets/${name.slice(name.lastIndexOf('/') + 1, -extension.length)}.${hash}${extension}`;
    writeFileSync(join(out, address), content);
    return { address, content };
  }

  /** `name` is a path under assets/. */
  function use(name) {
    if (!known.has(name)) known.set(name, publish(name, readFileSync(join(ROOT, 'assets', name))));
    return known.get(name);
  }

  /** The style sheet, with the addresses of its fonts. */
  function useStyle(name) {
    const source = readFileSync(join(ROOT, 'assets', name), 'utf8');
    return publish(name, source.replace(/url\("([^"]+)"\)/g, (_, font) => `url("${use(font).address}")`)).address;
  }
  return { address: (name) => use(name).address, content: (name) => use(name).content, useStyle };
}
