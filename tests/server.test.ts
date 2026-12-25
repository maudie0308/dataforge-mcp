import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import SwaggerParser from '@apidevtools/swagger-parser';
import { Ajv } from 'ajv';
import { actions, schemas } from '../src/schemas.js';
import { createApp } from '../src/mcp.js';
import { runBatch } from '../src/execute.js';
import { fetchBytes } from '../src/source.js';

const schema = JSON.parse(readFileSync('.actor/input_schema.json', 'utf8'));
const prefills = Object.fromEntries(
  Object.entries<{ prefill: unknown }>(schema.properties).map(([key, p]) => [key, p.prefill]),
);
function mockPlatform() {
  const calls: string[] = [];
  return {
    calls,
    async save(key: string, b: Buffer) {
      calls.push('stored');
      assert.ok(b.length);
      return 'https://example.org/' + key;
    },
    async publish(summary: Record<string, unknown>) {
      assert.ok(summary.downloadUrl);
      calls.push('published');
    },
    async charge(action: string) {
      calls.push(action);
    },
  };
}
test('OpenAPI 3.1 and all five offline Actor prefills validate and execute in order', async () => {
  const api = await SwaggerParser.validate('.actor/openapi.json');
  const validate = new Ajv({ strict: false }).compile(schema);
  assert.deepEqual(schema.properties.action.enum, actions);
  for (const action of actions) {
    const services = mockPlatform();
    const input: Record<string, unknown> = { ...prefills, action };
    assert.ok(validate(input));
    schemas[action].parse(input[action]);
    assert.ok(api.paths!['/api/tools/' + action]);
    await runBatch(input, services);
    assert.deepEqual(services.calls, ['stored', 'published', action]);
  }
});
test('empty, invalid and unpublished batches never bill', async () => {
  const services = mockPlatform();
  const input = { action: 'transform_dedupe_dataset', datasets: [[{ a: 1 }]] };
  await runBatch({ ...input, datasets: [[]] }, services);
  await assert.rejects(runBatch({ ...input, datasets: [] }, services));
  await assert.rejects(
    runBatch(input, {
      ...services,
      async save() {
        throw Error('storage failure');
      },
    }),
  );
  await assert.rejects(
    runBatch(input, {
      ...services,
      async publish() {
        throw Error('publish failure');
      },
    }),
  );
  assert.deepEqual(services.calls, ['stored', 'published', 'stored']);
});
for (const [action, key] of Object.entries({
  extract_pdf_text: 'pdfUrl',
  extract_spreadsheet: 'fileUrl',
  fetch_rss_atom: 'feedUrls',
  extract_sitemap_urls: 'sitemapUrl',
})) {
  test(action + ' rejects local/private sources before storage and billing', async () => {
    const services = mockPlatform();
    for (const url of [
      'http://127.0.0.1/x',
      'http://169.254.169.254/latest',
      'http://localhost/x',
      'file:///etc/passwd',
      'http://10.0.0.1/',
      'http://[::ffff:127.0.0.1]/',
      'https://[fd00::1]/',
      'http://user:pw@example.org/x',
      'http://[fe80::1]/',
    ]) {
      await assert.rejects(
        runBatch({ action, [key]: key === 'feedUrls' ? [url] : url }, services),
        /Blocked|Invalid sitemap/,
      );
    }
    assert.deepEqual(services.calls, []);
  });
}
test('redirect is checked before a second connection', async (t) => {
  const get = t.mock.method(http, 'get', (_opts: unknown, cb: (response: object) => void) => {
    cb({ statusCode: 302, headers: { location: 'http://192.168.1.1/private' }, destroy() {} });
    return new EventEmitter();
  });
  await assert.rejects(fetchBytes('http://8.8.8.8/file'), /Blocked/);
  assert.equal(get.mock.callCount(), 1);
});
test('port zero live readiness, OpenAPI, stateless MCP and REST', async (t) => {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = 'http://127.0.0.1:' + address.port;
  for (const path of ['/', '/health', '/openapi.json']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200);
    const json = await response.json();
    assert.equal(
      path.includes('openapi') ? json.openapi : json.status,
      path.includes('openapi') ? '3.1.0' : 'ok',
    );
  }
  const post = async (path: string, body: unknown) => {
    const res = await fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify(body),
    });
    assert.equal(res.headers.get('mcp-session-id'), null);
    const result = await res.json();
    assert.equal(res.status, 200, JSON.stringify(result).slice(0, 250));
    assert.equal(result.error, undefined);
    return result;
  };
  const rpc = async (method: string, params = {}) =>
    (await post('/mcp', { jsonrpc: '2.0', id: 1, method, params })).result;
  const init = await rpc('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'tests', version: '1.0' },
  });
  assert.equal(init.serverInfo.name, 'dataforge-mcp');
  assert.deepEqual(
    (await rpc('tools/list')).tools.map((t: { name: string }) => t.name).sort(),
    [...actions].sort(),
  );
  for (const name of actions) {
    const r = await rpc('tools/call', { name, arguments: prefills[name] });
    assert.ok(r.structuredContent?.artifact?.sizeBytes, JSON.stringify(r).slice(0, 200));
  }
  const result = await post('/api/tools/transform_dedupe_dataset', prefills.transform_dedupe_dataset);
  assert.equal(result.outputRowCount, 1);
});

test('oversize response rejected without reading the body', async (t) => {
  t.mock.method(http, 'get', (_opts: unknown, cb: (response: object) => void) => {
    cb({ statusCode: 200, headers: { 'content-length': '10485761' }, destroy() {} });
    return new EventEmitter();
  });
  await assert.rejects(fetchBytes('http://8.8.8.8/file'), /10 MB/);
});
