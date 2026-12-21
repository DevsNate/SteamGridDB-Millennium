// Applies backend/main.lua's serve-time patches to the installed Steam client's UI code
// (sp.js in older builds, hashed chunk~*.js files since December 2026) the way Millennium's
// loopback engine does (first `find` match, then each transform replaced throughout that
// region), and checks the result.
// Set STEAM_PATH if Steam isn't in the default folder.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { lua, lauxlib, lualib, to_luastring, to_jsstring } = require('fengari');

const steam = process.env.STEAM_PATH ?? 'C:/Program Files (x86)/Steam';
const uiPath = join(steam, 'steamui');
const uiFiles = existsSync(uiPath) ? readdirSync(uiPath).filter((name) => name.endsWith('.js')) : [];
if (!uiFiles.length) {
  console.log(`Serve patch check skipped: no Steam UI code in ${uiPath}.`);
  process.exit(0);
}
const original = new Map();
const readUi = (name) => {
  if (!original.has(name)) original.set(name, readFileSync(join(uiPath, name), 'utf8'));
  return original.get(name);
};
// Chunk files are ES modules, sp.js is a classic script.
const tmp = mkdtempSync(join(tmpdir(), 'sgdb-serve-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const assertParses = (name, text, message) => {
  if (!/^\s*(?:import|export)\b/m.test(text)) {
    assert.doesNotThrow(() => new vm.Script(text, { filename: name }), message);
    return;
  }
  const file = join(tmp, name.replace(/[^\w.-]/g, '_') + '.mjs');
  writeFileSync(file, text);
  assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }), message);
};

// Loads main.lua with stub modules and returns its patches table as JSON.
const state = lauxlib.luaL_newstate();
lualib.luaL_openlibs(state);
const source = readFileSync(new URL('../../backend/main.lua', import.meta.url), 'utf8');
const script = `
for _, name in ipairs({'http','logger','millennium','fs','json','utils'}) do
  package.preload[name] = function() return setmetatable({}, {__index=function() return function() end end}) end
end
local plugin = (function() ${source} end)()
local out = {}
for _, p in ipairs(plugin.patches) do
  local t = {}
  for _, x in ipairs(p.transforms) do t[#t+1] = {x.match, x.replace} end
  out[#out+1] = {p.file, p.find, t}
end
patches_out = out`;
if (lauxlib.luaL_dostring(state, to_luastring(script)) !== lua.LUA_OK) throw Error(to_jsstring(lua.lua_tostring(state, -1)));
const read = (index) => {
  if (lua.lua_isstring(state, index)) return to_jsstring(lua.lua_tostring(state, index));
  const list = [];
  for (let i = 1; lua.lua_rawgeti(state, index, i) !== lua.LUA_TNIL; i++) {
    list.push(read(lua.lua_gettop(state)));
    lua.lua_pop(state, 1);
  }
  lua.lua_pop(state, 1);
  return list;
};
lua.lua_getglobal(state, to_luastring('patches_out'));
const patches = read(lua.lua_gettop(state));

// Millennium's expand_self and re2_to_rust_rep; JS replacement strings share Rust's `$N` and `$$`.
const replacement = (text) => text
  .replaceAll('#{{self}}', "window.PLUGIN_LIST['steamgriddb']")
  .replace(/\$|\\(\d)/g, (match, digit) => digit ? `$${digit}` : '$$$$');

// Each patch's find must match exactly once across the files its `file` pattern selects.
const patched = new Map();
const locate = (file, find, read) => {
  const names = uiFiles.filter((name) => new RegExp(file).test(name));
  assert.ok(names.length, `${file} must select Steam's UI code`);
  const hits = names.flatMap((name) => [...read(name).matchAll(new RegExp(find, 'g'))].map(() => name));
  assert.equal(hits.length, 1, `find must match once: ${find}`);
  return hits[0];
};
const applyPatch = (text, find, transforms) => {
  const found = new RegExp(find).exec(text);
  let region = found[0];
  for (const [match, replace] of transforms) {
    const hits = [...region.matchAll(new RegExp(match, 'g'))].length;
    assert.equal(hits, 1, `transform must match once in its region: ${match}`);
    region = region.replace(new RegExp(match, 'g'), replacement(replace));
  }
  return text.slice(0, found.index) + region + text.slice(found.index + found[0].length);
};
const current = (name) => patched.get(name) ?? readUi(name);
for (const [file, find, transforms] of patches) {
  const name = locate(file, find, current);
  patched.set(name, applyPatch(current(name), find, transforms));
}
for (const [name, text] of patched) assertParses(name, text, `Patched ${name} must still parse`);
const sp = [...patched.values()].join('\n');

assert.match(sp, /=window\.__sgdbNavGlyph=[\w$]+\([\w$]+=>\{let\{button:[\w$]+,bKnockout:[\w$]+,bAllowKeyboard:/);
const glyphSource = readFileSync(new URL('../../src/components/AdaptiveNavGlyph.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(glyphSource, /fakeRenderComponent|findModuleByExport/);
assert.match(glyphSource, /__sgdbNavGlyph/);
const fallback = readFileSync(new URL('../../frontend/steam/serve-fallbacks.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(fallback, /fakeRenderComponent/);

const self = "(window.PLUGIN_LIST&&window.PLUGIN_LIST['steamgriddb'])";
assert.match(sp, /&&this\.BuildManageSubmenu\(([\w$]+),[\w$]+,[\w$]+\),(![\w$.]+\.BKioskModeLocked\(\))&&\(window\.PLUGIN_LIST&&window\.PLUGIN_LIST\['steamgriddb'\]\)\?\.libraryMenuItem\?\.\(\1\),/);
assert.match(sp, /static CreatePopup\(([\w$]+),([\w$]+)\)\{\2=\(window\.PLUGIN_LIST&&window\.PLUGIN_LIST\['steamgriddb'\]\)\?\.popupParams\?\.\(\1,\2\)\?\?\2;/);
assert.match(sp, /\?\.popupCreated\?\.\(arguments\[0\],([\w$]+)\),\{popup:\1,element:/);

// Millennium applies plugins' patches in name order, so Epic Games (k0d13/steam-epic-games)
// wraps the Manage call before the menu patch runs. Its patch, as published:
{
  const [file, find, transforms] = patches.find(([, find]) => find.includes('BuildManageSubmenu'));
  const name = locate(file, find, readUi);
  let other = readUi(name);
  const epicFind = /this\.BuildManageSubmenu\([^)]*\)/.exec(other);
  const epicRegion = epicFind[0].replace(/this\.BuildManageSubmenu\(([\w$]+),([\w$]+),([\w$]+)\)/g,
    "(window.PLUGIN_LIST['epic-games']?.ManageSubmenu??(m=>m))(this.BuildManageSubmenu($1,$2,$3),$1)");
  other = other.slice(0, epicFind.index) + epicRegion + other.slice(epicFind.index + epicFind[0].length);
  assert.equal([...other.matchAll(new RegExp(find, 'g'))].length, 1, 'The menu patch must still match after Epic Games');
  other = applyPatch(other, find, transforms);
  assertParses(name, other, `${name} with both menu patches must still parse`);
  assert.match(other, /\(m=>m\)\)\(this\.BuildManageSubmenu\(([\w$]+),[\w$]+,[\w$]+\),\1\),(![\w$.]+\.BKioskModeLocked\(\))&&\(window\.PLUGIN_LIST&&window\.PLUGIN_LIST\['steamgriddb'\]\)\?\.libraryMenuItem\?\.\(\1\),/);
}

// Older and newer forms of the menu line, and the Epic-wrapped one, all get the item.
{
  const [, find, [[match, replace]]] = patches.find(([, find]) => find.includes('BuildManageSubmenu'));
  for (const line of [
    '!T.Ih.BKioskModeLocked()&&this.BuildManageSubmenu(a,b,c),',
    '!XF.BKioskModeLocked()&&this.BuildManageSubmenu(e,o,t),',
    "!XF.BKioskModeLocked()&&(window.PLUGIN_LIST['epic-games']?.ManageSubmenu??(m=>m))(this.BuildManageSubmenu(e,o,t),e),",
  ]) {
    assert.equal([...line.matchAll(new RegExp(find, 'g'))].length, 1, `menu find matches ${line}`);
    assert.match(line.replace(new RegExp(match, 'g'), replacement(replace)), /\?\.libraryMenuItem\?\.\([aeo]\),$/, `menu item added to ${line}`);
  }
  for (const name of ['sp.js', 'chunk~5ad53110ba.js']) assert.ok(new RegExp(patches[0][0]).test(name), `file pattern selects ${name}`);
}

// The guard keeps CreatePopup working before Millennium defines PLUGIN_LIST.
const guard = new Function('window', `return ${self}?.popupParams?.('SP BPM_uid0', 1) ?? 1;`);
assert.equal(guard({}), 1);
assert.equal(guard({ PLUGIN_LIST: {} }), 1);
assert.equal(guard({ PLUGIN_LIST: { steamgriddb: { popupParams: () => 2 } } }), 2);
// The frontend side of the hooks.
const { default: ts } = await import('typescript');
const attached = [];
const early = [];
const restore = new Map([['SteamGridDBDesktopPopout', 'saved-geometry']]);
const hooks = {};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../../frontend/steam/serve-hooks.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText, {
  exports: hooks, console: { error() {} },
  g_PopupManager: { GetRestoreDetails: (key) => restore.get(key), SetRestoreDetails: (key, value) => restore.set(key, value) },
  require: (name) => ({
    millennium: { MenuItem: 'MenuItem' },
    'react/jsx-runtime': { jsx: (type, props, key) => ({ type, props, key }) },
    '../library/styles': { attachLibraryStyles: (owner) => attached.push(owner) },
    './windows': { BIG_PICTURE_POPUP: /^SP BPM(_uid\d+)?$/ },
    '../desktop-window/theme-isolation': { isolateFromTheme: (doc) => { early.push(['isolate', doc]); return () => early.push(['restore', doc]); } },
    '../desktop-window/appearance': { startAppearance: (doc) => { early.push(['appearance', doc]); return () => early.push(['stop', doc]); } },
  })[name],
});
const other = { eCreationFlags: 1 };
assert.equal(hooks.popupParams('SP Desktop_uid0', other), other, 'Other popups keep their params');
const popout = hooks.popupParams('SteamGridDB', { eCreationFlags: 1, center_on_window: 'main' });
assert.deepEqual([popout.eCreationFlags, popout.strRestoreDetails, popout.center_on_window], [17, 'saved-geometry', undefined]);
restore.clear();
assert.equal(hooks.popupParams('SteamGridDB', { center_on_window: 'main' }).center_on_window, 'main', 'First open centers');
const bigPicture = {};
hooks.popupCreated('SP BPM_uid0', bigPicture);
hooks.popupCreated('SP Desktop_uid0', {});
assert.deepEqual(attached, [bigPicture], 'Only Big Picture windows get library styles');
assert.doesNotThrow(() => hooks.popupCreated('SteamGridDB', { get SteamClient() { throw Error('gone'); } }), 'Hooks never throw into Steam');
// The popout's colours start before Steam's loading screen paints, and stop when it closes.
const popoutDoc = { head: {} };
let hide;
hooks.popupCreated('SteamGridDB', { document: popoutDoc, addEventListener: (type, fn) => { if (type === 'pagehide') hide = fn; } });
assert.deepEqual(early, [['isolate', popoutDoc], ['appearance', popoutDoc]], 'Isolation, then appearance, at creation');
hide();
assert.deepEqual(early.slice(2), [['stop', popoutDoc], ['restore', popoutDoc]], 'Both released when the popout closes');
const opened = [];
const item = hooks.createLibraryMenuItem((appid) => opened.push(appid));
assert.equal(item([{ appid: 1 }, { appid: 2 }]), null, 'No item for a multi-selection');
item([{ appid: 620 }]).props.onSelected();
assert.deepEqual(opened, [620]);
console.log(`Serve patch checks passed: ${patches.length} patches apply once each to this Steam's UI code (${[...patched.keys()].join(', ')}), which still parses; guarded before the plugin loads; popout params, window setup and menu item.`);
