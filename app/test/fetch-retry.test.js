import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/fetch-retry.js';

const withFetch = async (results, run) => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    const next = results.shift();
    if (next instanceof Error) throw next;
    return { status: next, ok: next < 400 };
  };
  try { return await run(calls); } finally { globalThis.fetch = original; }
};

test('retries server errors and network failures until a response succeeds', async () => {
  await withFetch([503, new TypeError('network'), 200], async calls => {
    const retries = [];
    const response = await fetchWithRetry('/api/dashboard', {}, { delays: [1, 1], onRetry: n => retries.push(n) });
    assert.equal(response.status, 200);
    assert.equal(calls.length, 3);
    assert.deepEqual(retries, [1, 2]);
  });
});

test('returns client errors and the last server error without extra requests', async () => {
  await withFetch([404], async calls => {
    assert.equal((await fetchWithRetry('/api/jobs', {}, { delays: [1] })).status, 404);
    assert.equal(calls.length, 1);
  });
  await withFetch([503, 503], async calls => {
    assert.equal((await fetchWithRetry('/api/jobs', {}, { delays: [1] })).status, 503);
    assert.equal(calls.length, 2);
  });
});

test('stops waiting when the request is aborted', async () => {
  await withFetch([503, 200], async calls => {
    const controller = new AbortController();
    const pending = fetchWithRetry('/api/jobs', { signal: controller.signal }, { delays: [10_000] });
    controller.abort();
    await assert.rejects(pending);
    assert.equal(calls.length, 1);
  });
});
