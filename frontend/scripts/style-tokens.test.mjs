// Guards the design-token convention: shared and redesigned UI folders must
// take colours from the `--mw-*` tokens (src/styles/tokens.css), never from
// raw hex values. Legacy folders join the list as their redesign lands.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const GUARDED_FOLDERS = ['src/app/ui', 'src/app/shell', 'src/app/home', 'src/app/inventory', 'src/app/boxes', 'src/app/scan', 'src/app/batches'];

const HEX = /#[0-9a-fA-F]{3,8}\b/g;
const COMPONENT_STYLES = /styles\s*:\s*(\[[\s\S]*?\]|`[\s\S]*?`)/g;

/** Returns the style text of a source file: whole stylesheets, or the inline `styles` of a component. */
export function styleTextOf(path, source) {
  if (/\.(s?css)$/.test(path)) return source;
  if (path.endsWith('.ts') && !path.endsWith('.spec.ts')) {
    return [...source.matchAll(COMPONENT_STYLES)].map((match) => match[1]).join('\n');
  }
  return '';
}

export function hexViolations(path, source) {
  return [...styleTextOf(path, source).matchAll(HEX)].map((match) => `${path}: ${match[0]}`);
}

function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

test('the checker flags hex colours in stylesheets and component styles', () => {
  assert.deepEqual(hexViolations('a.css', '.x { color: #fff; border-color: #2457d6aa; }'), ['a.css: #fff', 'a.css: #2457d6aa']);
  assert.deepEqual(
    hexViolations('b.component.ts', "@Component({ template: '<b #add></b>', styles: [`.y { background: #123456; }`] })"),
    ['b.component.ts: #123456'],
  );
  assert.deepEqual(hexViolations('c.css', '.z { color: var(--mw-color-ink); }'), []);
  assert.deepEqual(hexViolations('d.spec.ts', 'styles: [`.q { color: #000; }`]'), []);
});

test('shared and redesigned folders use design tokens instead of raw hex colours', () => {
  const violations = GUARDED_FOLDERS.flatMap((folder) =>
    filesUnder(join(ROOT, folder)).flatMap((file) => hexViolations(relative(ROOT, file), readFileSync(file, 'utf8'))),
  );
  assert.deepEqual(violations, [], `Use --mw-* tokens instead of raw hex colours:\n${violations.join('\n')}`);
});
