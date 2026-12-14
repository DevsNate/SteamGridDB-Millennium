// The desktop window's Appearance setting: which colours are rewritten, that a declaration block
// restores exactly, and that the theme's file is the only theme stylesheet isolation lets through.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const load = (path, context = {}) => {
  const source = ts.transpileModule(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(source, { exports, URL, ...context });
  return exports;
};

const { remapValue, changesFor } = load('frontend/desktop-window/appearance-remap.ts');
const SURFACE = (v, a = '') => `rgb(from rgb(${v} ${v} ${v}${a}) calc((r + var(--sgdb-lift, 0)) * var(--sgdb-factor, 1)) calc((g + var(--sgdb-lift, 0)) * var(--sgdb-factor, 1)) calc((b + var(--sgdb-lift, 0)) * var(--sgdb-factor, 1)) / alpha)`;

// Big Picture's blue-greys become neutral greys of the same brightness; surfaces take the factor.
assert.equal(remapValue('background-color', 'rgb(14, 20, 27)'), SURFACE(19));
assert.equal(remapValue('background-color', '#23262e'), SURFACE(38));
assert.equal(remapValue('background-color', 'rgba(14, 20, 27, 0.45)'), SURFACE(19, ' / 0.45'));
assert.equal(remapValue('color', 'rgb(220, 222, 223)'), 'rgb(220, 222, 223)', 'near-neutral text is left alone');
assert.equal(remapValue('color', 'rgb(139, 146, 154)'), 'rgb(145 145 145)', 'text is not darkened');
// Light surfaces keep their brightness.
assert.match(remapValue('background-color', 'rgb(184, 188, 196)'), /^rgb\(\d+ \d+ \d+\)$/);
// Accent, status and neutral colours are not blue-grey.
for (const keep of ['rgb(26, 159, 255)', 'rgb(89, 191, 64)', 'rgb(255, 255, 255)', 'rgb(0, 0, 0)', 'rgba(255, 255, 255, 0.15)', 'rgb(42, 71, 94)']) {
  assert.equal(remapValue('background-color', keep), keep);
}
// Only colour-bearing properties are touched; gradients and shadows are rewritten stop by stop.
assert.equal(remapValue('width', 'rgb(14, 20, 27)'), 'rgb(14, 20, 27)');
assert.equal(remapValue('background-image', 'linear-gradient(rgb(14, 20, 27), rgb(26, 159, 255))'), `linear-gradient(${SURFACE(19)}, rgb(26, 159, 255))`);
assert.equal(remapValue('--gpSystemDarkestGrey', '#0E141B'), SURFACE(19));
assert.equal(remapValue('--text-color', '#8b929a'), 'rgb(145 145 145)');

// A declaration block: longhands, plus a shorthand whose colour hides in a var() fallback.
const block = (decls) => {
  const map = new Map(decls);
  const names = () => [...map.keys()].filter((name) => !/^(background|border|outline)$/.test(name));
  return new Proxy({
    get length() { return names().length; },
    getPropertyValue: (name) => map.get(name)?.[0] ?? '',
    getPropertyPriority: (name) => map.get(name)?.[1] ?? '',
  }, { get: (target, key) => (typeof key === 'string' && /^\d+$/.test(key) ? names()[Number(key)] : target[key]) });
};
const changes = changesFor(block([
  ['background-color', ['rgb(14, 20, 27)', 'important']],
  ['color', ['rgb(255, 255, 255)', '']],
  ['width', ['100%', '']],
  ['background', ['var(--gpSystemDarkestGrey, #0E141B)', '']],
]));
// Compared as text: the module runs in its own realm, so its arrays aren't this realm's.
assert.equal(JSON.stringify(changes.map(({ prop, priority }) => [prop, priority])), JSON.stringify([['background-color', 'important'], ['background', '']]));
assert.equal(changes[0].from, 'rgb(14, 20, 27)');
assert.equal(changes[1].to, `var(--gpSystemDarkestGrey, ${SURFACE(19)})`);
assert.equal(changesFor(block([['color', ['rgb(255, 255, 255)', '']]])).length, 0);
// `background: <gradient>, <colour>`: Chromium reports the colour layer's image as "initial",
// which would make the rewritten gradient invalid. It has to come out as "none".
const layered = changesFor(block([['background-image', ['radial-gradient(circle at left top, rgba(74, 81, 92, 0.4) 0%, rgba(75, 81, 92, 0) 60%), initial', '']]]));
assert.equal(layered.length, 1);
assert.match(layered[0].to, /, none$/);
assert.doesNotMatch(layered[0].to, /initial/);
// Restoring puts each block's whole original text back, and never leaves a rewritten value.
const appearanceSource = readFileSync(new URL('../../frontend/desktop-window/appearance.ts', import.meta.url), 'utf8');
assert.ok(appearanceSource.includes('saved.set(style, style.cssText)'), 'the original block text is saved before rewriting');
assert.ok(appearanceSource.includes('style.cssText = text'), 'restore writes the whole block back');

// Theme isolation: every theme stylesheet is switched off, except a file named steamgriddb.css
// while it is allowed, and switching the allowance off turns that file off again.
class HTMLLinkElement {
  constructor(href, id = '') { this.href = href; this.id = id; this.media = null; this.ownerDocument = doc; }
  getAttribute() { return this.media; }
  setAttribute(_name, value) { this.media = value; }
  removeAttribute() { this.media = null; }
}
class HTMLStyleElement extends HTMLLinkElement {}
const nodes = [];
const doc = {
  defaultView: { HTMLLinkElement, HTMLStyleElement, MutationObserver: class { observe() {} disconnect() {} } },
  head: { querySelectorAll: (selector) => (selector === 'link' ? nodes.filter((node) => !(node instanceof HTMLStyleElement)) : nodes) },
};
doc.ownerDocument = doc;
const themeFile = new HTMLLinkElement('https://millennium.host/v1/themes/Any/src/styles/plugins/steamgriddb.css');
const themeMain = new HTMLLinkElement('https://millennium.host/v1/themes/Any/src/styles/variables.css');
const steam = new HTMLLinkElement('https://steamloopback.host/css/sp.css');
const elsewhere = new HTMLLinkElement('https://example.com/steamgriddb.css');
nodes.push(themeFile, themeMain, steam, elsewhere);
const isolation = load('frontend/desktop-window/theme-isolation.ts', { window: doc.defaultView, WeakMap, Map, Set, Array });
const release = isolation.isolateFromTheme(doc);
assert.deepEqual([themeFile.media, themeMain.media, steam.media, elsewhere.media], ['not all', 'not all', null, null]);
assert.equal(isolation.hasThemeFile(doc), true);
isolation.setThemeFileAllowed(doc, true);
assert.deepEqual([themeFile.media, themeMain.media], [null, 'not all'], 'only the theme file comes through');
isolation.setThemeFileAllowed(doc, false);
assert.equal(themeFile.media, 'not all');
release();
assert.deepEqual([themeFile.media, themeMain.media], [null, null], 'releasing restores every stylesheet');
nodes.splice(0, 1);
assert.equal(isolation.hasThemeFile(doc), false);

console.log('Appearance checks passed: blue-greys only, surfaces take factor and lift, text keeps brightness, var() fallbacks, layered backgrounds, whole-block restore, and the theme file door.');
