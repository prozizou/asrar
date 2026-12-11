import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Safari avant 16.4 (anciens iPhone) refuse tout le fichier qui contient une
// expression régulière avec « lookbehind » : la page entière plante au
// chargement (SyntaxError remontée par les diagnostics sur /geomancie).
const root = path.join(__dirname, '..');
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(js|jsx|ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name)) files.push(p);
  }
})(path.join(root, 'lib'));
for (const d of ['app', 'components']) (function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(js|jsx|ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name)) files.push(p);
  }
})(path.join(root, d));

describe('Code compatible avec les anciens Safari', () => {
  it('aucune expression régulière avec lookbehind', () => {
    const bad = files.filter((f) => /\(\?<[=!]/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(root, f));
    expect(bad).toEqual([]);
  });
});
