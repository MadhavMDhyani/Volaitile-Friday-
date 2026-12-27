import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSseEventsFromChunk, streamAiRequest } from '../src/utils/aiStream.js';

test('parseSseEventsFromChunk handles partial chunks across boundaries cleanly', () => {
  const chunk1 = 'event: meta\ndata: {"model":"gemini-3.8-flash"}\n\nevent: token\ndata: {"del';
  const res1 = parseSseEventsFromChunk(chunk1);

  assert.equal(res1.events.length, 1);
  assert.equal(res1.events[0].event, 'meta');
  assert.equal(res1.events[0].data.model, 'gemini-3.8-flash');
  assert.equal(res1.remainder, 'event: token\ndata: {"del');

  const chunk2 = `${res1.remainder}ta":"Hello "}\n\nevent: done\ndata: {"text":"Hello "}\n\n`;
  const res2 = parseSseEventsFromChunk(chunk2);

  assert.equal(res2.events.length, 2);
  assert.equal(res2.events[0].event, 'token');
  assert.equal(res2.events[0].data.delta, 'Hello ');
  assert.equal(res2.events[1].event, 'done');
});

test('streamAiRequest delivers tokens incrementally and supports AbortController cancellation', async () => {
  const originalFetch = globalThis.fetch;
  const encoder = new TextEncoder();

  try {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      body: new ReadableStream({
        async start(controller) {
          controller.enqueue(encoder.encode('event: meta\ndata: {"model":"gemini-3.5-flash","usedContextFiles":[{"path":"src/app.js","startLine":1,"endLine":10}]}\n\n'));
          controller.enqueue(encoder.encode('event: token\ndata: {"delta":"Chunk 1 "}\n\n'));
          controller.enqueue(encoder.encode('event: token\ndata: {"delta":"Chunk 2"}\n\n'));
          controller.enqueue(encoder.encode('event: done\ndata: {"text":"Chunk 1 Chunk 2","model":"gemini-3.5-flash","latencyMs":12,"usedContextFiles":[{"path":"src/app.js","startLine":1,"endLine":10}]}\n\n'));
          controller.close();
        },
      }),
    });

    const deltas = [];
    let metaSeen = null;
    const result = await streamAiRequest({
      baseUrl: 'http://localhost:3000',
      token: 'mock-jwt',
      path: '/ai/chat/stream',
      body: { message: 'Hello' },
      onMeta: (m) => {
        metaSeen = m;
      },
      onToken: (delta) => deltas.push(delta),
    });

    assert.deepEqual(deltas, ['Chunk 1 ', 'Chunk 2']);
    assert.equal(metaSeen?.usedContextFiles?.[0]?.path, 'src/app.js');
    assert.equal(result.text, 'Chunk 1 Chunk 2');

    // Verify AbortController aborts clean
    const abortController = new AbortController();
    globalThis.fetch = async (_url, opts) => {
      assert.equal(opts.signal, abortController.signal);
      abortController.abort();
      const err = new Error('Aborted');
      err.name = 'AbortError';
      throw err;
    };

    await assert.rejects(
      streamAiRequest({
        baseUrl: 'http://localhost:3000',
        token: 'mock-jwt',
        signal: abortController.signal,
        body: { message: 'Cancel me' },
      }),
      { name: 'AbortError' }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
