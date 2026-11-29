#!/usr/bin/env node
// content/ -> dist/.  Flags: --check (validate only), --strict (missing translations fail).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent, formatProblem } from './lib/parse.mjs';
import { renderSite } from './lib/render.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const unknown = args.filter((a) => a !== '--check' && a !== '--strict');
if (unknown.length) {
  console.error(`unknown argument: ${unknown.join(' ')} (use --check, --strict)`);
  process.exit(2);
}
const strict = args.includes('--strict');
const check = args.includes('--check');

const content = loadContent(root);
const errors = strict ? [...content.errors, ...content.warnings] : content.errors;
if (!strict) for (const w of content.warnings) console.warn(`warning: ${formatProblem(w)}`);
if (errors.length) {
  for (const e of errors) console.error(formatProblem(e));
  console.error(`${errors.length} error(s)`);
  process.exit(1);
}

const summary = `${content.pieces.length} pieces from ${content.numbers.length} number files, ${content.productions.length} productions, ${content.warnings.length} warning(s)`;
if (check) {
  console.log(`OK: ${summary}`);
} else {
  const files = renderSite(content, root);
  const dist = path.join(root, 'dist');
  fs.rmSync(dist, { recursive: true, force: true });
  for (const [name, data] of files) {
    const target = path.join(dist, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
  console.log(`Built ${files.size} files into dist/: ${summary}`);
}
