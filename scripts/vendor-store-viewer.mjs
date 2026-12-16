#!/usr/bin/env node
// makeitours#253: copy a python-cad-tools viewer build (viewer/dist, store mode) into store-viewer/.
// Usage: node scripts/vendor-store-viewer.mjs <python-cad-tools checkout at a release tag>
import { cp, rm, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const source = process.argv[2];
if (!source) { console.error('Give the python-cad-tools checkout to vendor from.'); process.exit(2); }
const dist = path.join(source, 'viewer', 'dist');
const target = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'store-viewer');
const tag = execFileSync('git', ['describe', '--tags', '--exact-match'], { cwd: source, encoding: 'utf8' }).trim();
await rm(target, { recursive: true, force: true });
await cp(dist, target, { recursive: true });
// Store mode never registers the offline cache, so the site does not serve one.
await rm(path.join(target, 'sw.js'), { force: true });
const html = await readFile(path.join(target, 'index.html'), 'utf8');
await writeFile(path.join(target, 'index.html'), html.replace('<head>', `<head>\n<!-- Vendored from python-cad-tools ${tag} by scripts/vendor-store-viewer.mjs. Do not edit by hand. -->`));
console.log(`store-viewer/ now holds the python-cad-tools ${tag} viewer.`);
