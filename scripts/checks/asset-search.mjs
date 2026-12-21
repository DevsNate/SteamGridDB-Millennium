// Artwork search timing: the first search runs at once, repeats collapse.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const load = (path, context) => {
  const source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(source, { module, exports: module.exports, JSON, Date, ...context });
  return module.exports;
};

// leadingDebounce: first call now, later calls in the window collapse into one with the latest arguments.
const timers = [];
const { default: leadingDebounce } = load('../../src/utils/leadingDebounce.ts', {
  clearTimeout: () => {},
  setTimeout: (callback, delay) => { timers.push({ callback, delay }); return timers.length; },
});
const calls = [];
const search = leadingDebounce((...args) => calls.push(args), 500);
search('first');
assert.deepEqual(calls, [['first']], 'The first search must not wait out the debounce');
search('second');
search('third');
assert.equal(calls.length, 1);
timers.shift().callback();
assert.deepEqual(calls.at(-1), ['third'], 'Calls inside the window collapse to the latest');
timers.shift().callback();
assert.equal(calls.length, 2, 'No trailing call without a new request');
search('fourth');
assert.deepEqual(calls.at(-1), ['fourth'], 'After a quiet window the next call runs at once');

console.log('Asset search checks passed: immediate first search and collapsed repeats.');

// Exercise the real provider with controlled responses, not just its debounce.
const effects = [];
const react = {
  useState: initial => [initial, () => {}], useRef: current => ({current}),
  useMemo: create => create(), useCallback: fn => fn, useEffect: fn => effects.push(fn),
  createContext: () => ({Provider: 'provider'}),
};
let reply;
let picked = 0;
const signals = [];
const db = {
  appOverview: { display_name: 'fixture', BIsModOrShortcut: () => false },
  searchAssets: async (_, {signal}) => { signals.push(signal); return reply; },
};
const imports = {
  react, 'react/jsx-runtime': { jsx: (_, props) => props },
  '@decky/ui': { showModal: () => picked++ }, '@decky/api': { toaster: { toast() {} } },
  './useSettings': { default: () => ({ set: () => assert.fail('failure changed settings') }) },
  './useSGDB': { useSGDB: () => db }, '../utils/leadingDebounce': {default: leadingDebounce},
};
const provider = load('../../src/hooks/useAssetSearch.tsx', {
  require: key => imports[key] ?? {default: () => false}, AbortController,
}).AssetSearchContext;
const first = provider({}).value;
const second = provider({}).value;
let finished = 0;
const run = context => context.searchAndSetAssets('grid_p', 0, null, () => finished++);
const settle = () => new Promise(resolve => setImmediate(resolve));
reply = [];
run(first);
run(second);
assert.equal(signals.length, 2);
assert.equal(signals[0].aborted, false, 'independent windows');
await settle();
assert.equal(finished, 2);
while (timers.length) timers.shift().callback();
reply = Promise.reject(Object.assign(Error('Missing'), {status:404}));
run(first);
await settle();
assert.equal(picked, 1);
assert.equal(finished, 3, 'a failed request ends loading');
timers.shift().callback();
reply = [];
run(first);
run(first);
assert.ok(signals.at(-1).aborted);
timers.shift().callback();
await settle();
assert.equal(finished, 4, 'only latest search completes');

// Game picker: run the real effect against delayed, out-of-order results.
{
  let effect, query, pendingTimer;
  const replies = [], results = [];
  const picker = load('../../src/modals/GameSelectionModal.tsx', {
    require: name => name === 'react' ? {
      useEffect: fn => { effect = fn; },
      useState: initial => typeof initial === 'string' ? [query] : [initial, v => {
        if (Array.isArray(v)) results.push([...v]);
      }],
    } : { jsx: () => ({}), jsxs: () => ({}) },
    setTimeout: fn => { pendingTimer = fn; return 1; },
    clearTimeout: id => { if (id) pendingTimer = undefined; },
  }).default;
  const run = text => {
    query = text;
    picker({ defaultTerm: 'First', searchGames: term => new Promise(resolve => replies.push({ term, resolve })) });
    return effect();
  };
  const cancel = run('First');
  assert.equal(replies[0].term, 'First');
  cancel();
  run('Se')();
  assert.equal(pendingTimer, undefined);
  const close = run('Second');
  assert.equal(replies.length, 1);
  const latest = pendingTimer();
  replies[1].resolve(['new']);
  await latest;
  replies[0].resolve(['old']);
  await Promise.resolve();
  assert.deepEqual(results.at(-1), ['new']);
  close();
  run(' ');
  assert.deepEqual(results.at(-1), []);
  assert.equal(replies.length, 2);
}
