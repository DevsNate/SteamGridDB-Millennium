import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(path, imports = {}, globals = {}) {
  const module = { exports: {} };
  const source = ts.transpileModule(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(source, {
    exports: module.exports,
    require(name) {
      assert.ok(name in imports, `Unexpected import: ${name}`);
      return imports[name];
    },
    URL,
    ...globals,
  }, { filename: path });
  return module.exports;
}

const responses = load('frontend/services/sgdb-response.ts');
let response;
const calls = [];
let rejections = 0;
const backend = {
  async sgdb_request(path) { calls.push(['request', path]); return response; },
  async add_asset_to_collection(...args) { calls.push(['collection', ...args]); return response; },
};
const api = load('frontend/services/backend.ts', { './sgdb-response': responses }, { backend });
const shim = load('frontend/shims/decky-api/index.ts', {
  millennium: { routerHook: {}, toaster: {} },
  '../../services/sgdb-response': responses,
  '../../services/backend': api,
  '../../services/icon-images': {},
  '../../steam/app-overview-refresh': {},
  '../../settings/store': {},
  '../../settings/key-rejected': { notifyApiKeyRejected: () => { rejections++; } },
});

for (const envelope of [
  { success: true, data: [] },
  { success: true, data: [{ id: 1, nested: [], nullable: null }] },
  { success: true, data: null },
  { success: false, errors: ['Own key required'] },
]) {
  for (const value of [envelope, JSON.stringify(envelope)]) {
    response = value;
    const reply = await shim.fetchNoCors('https://www.steamgriddb.com/api/v2/grids/steam/367520');
    assert.equal(reply.ok, envelope.success);
    assert.equal(JSON.stringify(await reply.json()), JSON.stringify(envelope));
    assert.equal(JSON.stringify(JSON.parse(await reply.text())), JSON.stringify(envelope));
    if (envelope.success) {
      assert.equal(JSON.stringify(responses.parseResponse(value)), JSON.stringify(envelope.data));
    } else {
      assert.throws(() => responses.parseResponse(value), /Own key required/);
    }
  }
}
for (const value of [{ success: true, data: null }, JSON.stringify({ success: true, data: null })]) {
  response = value;
  await api.addAssetToCollection(123, { id: 456 }, 'logo');
  assert.equal(JSON.stringify(calls.at(-1)), JSON.stringify(['collection', 123, 'logo:456']));
}
for (const value of [false, null, undefined, '', true, 123, [], {}, { success: 'yes' }, 'not JSON']) {
  assert.throws(() => responses.decodeResponse(value));
}
assert.equal(rejections, 0, 'Other failures leave the setup view alone');
response = { success: false, key_rejected: true, errors: ['rejected'] };
assert.equal((await shim.fetchNoCors('https://www.steamgriddb.com/api/v2/grids/steam/367520')).ok, false);
assert.equal(rejections, 1, 'A rejected Key tells the artwork page');
for (const status of [404, 429, 503]) {
  response = { success: false, http_status: status, retry_after: '10', errors: ['test'] };
  const failed = await shim.fetchNoCors('https://www.steamgriddb.com/api/v2/grids/steam/1');
  assert.equal(failed.status, status);
  assert.equal((await failed.json()).retry_after, '10');
}
response = false;
assert.equal((await shim.fetchNoCors('https://www.steamgriddb.com/api/v2/search/autocomplete/none')).status, 502);
await assert.rejects(shim.fetchNoCors('https://example.com/api/v2/grids/steam/367520'), /only supports/);
// An HTML error page is a failed reply with a readable message, never a thrown parse error.
response = '<!doctype html><title>502 Bad Gateway</title>';
const htmlReply = await shim.fetchNoCors('https://www.steamgriddb.com/api/v2/grids/steam/367520');
assert.equal(htmlReply.ok, false);
assert.match((await htmlReply.json()).errors[0], /unexpected response/);
assert.throws(() => responses.parseResponse(response), /unexpected response/);
// Exercise the Decky hook through the real Millennium adapter. A rejected
// response must reach the caller even when the API omits its errors array.
const defaults = { grid_p: { default: [] } };
const { SGDBProvider } = load('src/hooks/useSGDB.tsx', {
  react: {
    createContext: () => ({ Provider: 'provider' }), useCallback: fn => fn,
    useEffect() {}, useMemo: create => create(), useState: initial => [initial, () => {}],
  },
  'react/jsx-runtime': { jsx: (_, props) => props },
  '@decky/api': shim,
  '../../frontend/shims/decky-env': { process: { env: {} } },
  '../../frontend/services/backend': api,
  '../constants': { STYLES: defaults, MIMES: defaults, DIMENSIONS: defaults },
  '../utils/log': { default() {} },
  '../components/Icons/MenuIcon': {}, '../utils/getAppOverview': {}, '../utils/getAppDetails': {},
  '../utils/showRestartConfirm': {}, '../utils/getCurrentSteamUserId': {}, '../utils/getCustomLogoPosition': {},
}, { window: {}, URLSearchParams, DOMException });
const { searchAssets } = SGDBProvider({}).value;
const search = signal => searchAssets('grid_p', { signal });
response = { success: false };
await assert.rejects(search(), /request failed/);
response = { success: false, http_status: 404 };
await assert.rejects(search(), { status: 404 });
response = { success: false, http_status: 429, retry_after: '10' };
await assert.rejects(search(), { status: 429, retryAfter: '10' });
response = { success: true, data: {} };
await assert.rejects(search(), /invalid artwork/);
response = Promise.reject(Error('timeout'));
await assert.rejects(search(), /timeout/);
const abort = new AbortController();
let finish;
response = new Promise(resolve => { finish = resolve; });
const pending = search(abort.signal);
abort.abort();
await assert.rejects(pending, { name: 'AbortError' });
finish({ success: true, data: [] });
response = { success: true, data: [{ id: 2 }] };
assert.equal((await search())[0].id, 2);
console.log('SGDB response checks passed: native objects, JSON text, empty arrays/null, errors, rejected Key, collections and Decky fetch contract.');
