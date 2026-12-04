import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync, sign } from 'node:crypto';
import {
  ALLOWED_ORIGIN, BOT_ID, NUTRITION_SCHEMA, createHandler, verifyTelegramInitData, validateAnalysis,
  prepareJpeg, readLimited, reserveUserQuota, reserveGlobalQuota, pruneQuotas,
} from './worker.mjs';

const NOW = 1796371200000;
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const publicKeyHex = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
const PHOTO = Buffer.from(readFileSync(new URL('./test-photo.b64', import.meta.url), 'utf8').trim(), 'base64');
const RESULT = { dish: 'Яблоко', items: [{ name: 'Яблоко', grams: 150, kcal: 78, protein: 0.4, fat: 0.2, carbs: 20.7 }], kcal_low: 60, kcal_high: 100, assumptions: 'Масса оценена по фото.', clarification: '' };
const EMPTY = { dish: '', items: [], kcal_low: 0, kcal_high: 0, assumptions: '', clarification: 'Сфотографируй блюдо целиком при хорошем освещении.' };
const API_KEY = 'test-secret-placeholder-not-a-real-key';
const YANDEX_API_KEY = 'test-yandex-secret-placeholder-not-a-real-key';
const YANDEX_FOLDER_ID = 'b1g' + '0'.repeat(17);

function signed(fields = {}, botId = BOT_ID) {
  const data = new Map(Object.entries({ auth_date: String(Math.floor(NOW / 1000)), query_id: 'signed:query', user: JSON.stringify({ id: 12345, first_name: 'Тест 🙂' }), ...fields }));
  const message = `${botId}:WebAppData\n` + [...data].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => `${key}=${value}`).join('\n');
  const signature = sign(null, Buffer.from(message), privateKey).toString('base64url');
  return new URLSearchParams([...data, ['hash', 'a'.repeat(64)], ['signature', signature]]).toString();
}

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('./migrations/0001_photo_quota.sql', import.meta.url), 'utf8'));
  return {
    sqlite,
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return {
        bind(...args) { return { first: async () => statement.all(...args)[0] ?? null, run: async () => { statement.run(...args); return { success: true }; } }; },
        first: async () => statement.all()[0] ?? null,
      };
    },
  };
}
function envFor(db = database(), extra = {}) { return { OPENAI_API_KEY: API_KEY, DB: db, ...extra }; }
function yandexEnvFor(db = database(), extra = {}) {
  return { CALORIA_VISION_PROVIDER: 'yandex', YANDEX_API_KEY, YANDEX_FOLDER_ID, DB: db, ...extra };
}
function provider(result = RESULT) {
  return Response.json({ status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(result) }] }] });
}
function photoRequest({ auth = signed(), photo = PHOTO, context, origin = ALLOWED_ORIGIN, form } = {}) {
  if (!form) { form = new FormData(); form.append('photo', new Blob([photo], { type: 'image/jpeg' }), 'meal.jpg'); if (context !== undefined) form.append('context', context); }
  const headers = { 'X-Telegram-Init-Data': auth }; if (origin) headers.Origin = origin;
  return new Request('https://photo-api.example/api/analyze', { method: 'POST', headers, body: form });
}
function handler(fetchImpl = async () => provider()) { return createHandler({ now: () => NOW, publicKeyHex, fetchImpl }); }

test('Telegram real Ed25519 verification accepts signed data, Unicode and padded signature', async () => {
  const raw = signed({ extra_field: 'signed value' });
  assert.equal(await verifyTelegramInitData(raw, { now: NOW, publicKeyHex }), 12345);
  const params = new URLSearchParams(raw); params.set('signature', params.get('signature') + '==');
  assert.equal(await verifyTelegramInitData(params.toString(), { now: NOW, publicKeyHex }), 12345);
  // The actual production key must never accept our test issuer.
  assert.equal(await verifyTelegramInitData(raw, { now: NOW }), null);
});

test('Telegram validation rejects tampering, duplicate fields, malformed encodings and wrong bot', async () => {
  const raw = signed();
  const tampered = new URLSearchParams(raw); tampered.set('user', JSON.stringify({ id: 999 }));
  for (const candidate of [tampered.toString(), raw + '&auth_date=0', raw + '&user=x', raw + '&broken=%xy', 'auth_date=0', signed({}, '100')]) {
    assert.equal(await verifyTelegramInitData(candidate, { now: NOW, publicKeyHex }), null);
  }
});

test('Telegram validation rejects stale/future auth and invalid user identifiers', async () => {
  for (const data of [
    { auth_date: String(NOW / 1000 - 3601) }, { auth_date: String(NOW / 1000 + 31) },
    { user: '{"id":true}' }, { user: '{"id":0}' }, { user: '{"id":1.5}' }, { user: '{"id":9007199254740992}' }, { user: '[]' },
  ]) assert.equal(await verifyTelegramInitData(signed(data), { now: NOW, publicKeyHex }), null);
});

test('status stays unavailable without a key, durable binding, migrated schema or valid config', async () => {
  const handle = handler(), request = () => new Request('https://photo-api.example/api/status', { headers: { Origin: ALLOWED_ORIGIN } });
  const absentTable = database(); absentTable.sqlite.exec('DROP TABLE caloria_photo_quota');
  const missingColumn = database(); missingColumn.sqlite.exec('DROP TABLE caloria_photo_quota; CREATE TABLE caloria_photo_quota (bucket TEXT, expires_at INTEGER)');
  for (const env of [{}, { OPENAI_API_KEY: API_KEY }, envFor(undefined, { OPENAI_API_KEY: '' }), envFor(absentTable), envFor(missingColumn), envFor(undefined, { CALORIA_DAILY_REQUEST_LIMIT: '0' }), envFor(undefined, { CALORIA_TELEGRAM_ALLOWED_IDS: 123 }), envFor(undefined, { CALORIA_ANALYSIS_ENABLED: 'false' })]) {
    const response = await handle(request(), env);
    assert.deepEqual(await response.json(), { analysisAvailable: false });
    assert.equal(response.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN);
  }
  assert.deepEqual(await (await handle(request(), envFor())).json(), { analysisAvailable: true });
});

test('readiness checks only the selected provider and makes no model request', async () => {
  let calls = 0;
  const handle = handler(async () => { calls++; throw new Error('Readiness must not call a model'); });
  for (const env of [
    envFor(),
    envFor(undefined, { CALORIA_VISION_PROVIDER: 'openai', YANDEX_API_KEY: '', YANDEX_FOLDER_ID: 'https://invalid.example', YANDEX_VISION_MODEL: false }),
    yandexEnvFor(undefined, { OPENAI_API_KEY: '', VISION_MODEL: { invalid: true } }),
  ]) {
    const response = await handle(new Request('https://photo-api.example/api/status'), env);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { analysisAvailable: true });
    assert.match(response.headers.get('cache-control'), /no-store/);
  }
  // Merely adding Yandex credentials must not switch an existing deployment.
  const implicitSwitch = yandexEnvFor(undefined, { CALORIA_VISION_PROVIDER: undefined });
  assert.deepEqual(await (await handle(new Request('https://photo-api.example/api/status'), implicitSwitch)).json(), { analysisAvailable: false });
  assert.equal(calls, 0);
});

test('unknown or empty provider fails closed even when both sets of credentials exist', async () => {
  let calls = 0; const db = database(), handle = handler(async () => { calls++; return provider(); });
  for (const selection of ['', null, false, 'OPENAI', 'Yandex', 'yandex ', 'https://evil.example']) {
    const env = yandexEnvFor(db, { OPENAI_API_KEY: API_KEY, CALORIA_VISION_PROVIDER: selection });
    assert.deepEqual(await (await handle(new Request('https://photo-api.example/api/status'), env)).json(), { analysisAvailable: false });
    const response = await handle(photoRequest(), env);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'ANALYSIS_UNAVAILABLE');
  }
  assert.equal(calls, 0);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM caloria_photo_quota').get().n, 0);
});

test('invalid selected Yandex credentials, identifiers or common config never fall back to OpenAI', async () => {
  let calls = 0; const db = database(), handle = handler(async () => { calls++; return provider(); });
  for (const patch of [
    { YANDEX_API_KEY: undefined }, { YANDEX_API_KEY: '' }, { YANDEX_API_KEY: true },
    { YANDEX_API_KEY: 'short' }, { YANDEX_API_KEY: 'x'.repeat(4097) }, { YANDEX_API_KEY: 'secret-key-with\nheader-injection' },
    { YANDEX_FOLDER_ID: undefined }, { YANDEX_FOLDER_ID: '' }, { YANDEX_FOLDER_ID: 123 },
    { YANDEX_FOLDER_ID: 'https://evil.example' }, { YANDEX_FOLDER_ID: '../folder' },
    { YANDEX_FOLDER_ID: 'folder?model=other' }, { YANDEX_FOLDER_ID: 'folder\r\nAuthorization: other' },
    { YANDEX_VISION_MODEL: '' }, { YANDEX_VISION_MODEL: null }, { YANDEX_VISION_MODEL: 123 },
    { YANDEX_VISION_MODEL: 'gpt://another-folder/model' }, { YANDEX_VISION_MODEL: 'model/../other' },
    { CALORIA_DAILY_REQUEST_LIMIT: '0' }, { CALORIA_TELEGRAM_ALLOWED_IDS: '1,invalid' },
    { CALORIA_ANALYSIS_ENABLED: 'false' },
  ]) {
    const env = yandexEnvFor(db, { OPENAI_API_KEY: API_KEY, ...patch });
    assert.deepEqual(await (await handle(new Request('https://photo-api.example/api/status'), env)).json(), { analysisAvailable: false });
    assert.equal((await handle(photoRequest(), env)).status, 503);
  }
  assert.equal(calls, 0);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM caloria_photo_quota').get().n, 0);
});

test('origin restriction, exact preflight headers and route/method boundaries', async () => {
  const handle = handler(), env = envFor();
  const rejected = await handle(photoRequest({ origin: 'https://evil.example' }), env);
  assert.equal(rejected.status, 403); assert.equal(rejected.headers.get('access-control-allow-origin'), null);
  const preflight = await handle(new Request('https://photo-api.example/api/analyze', { method: 'OPTIONS', headers: { Origin: ALLOWED_ORIGIN, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,x-telegram-init-data' } }), env);
  assert.equal(preflight.status, 204); assert.equal(preflight.headers.get('access-control-allow-credentials'), null);
  const badPreflight = await handle(new Request('https://photo-api.example/api/analyze', { method: 'OPTIONS', headers: { Origin: ALLOWED_ORIGIN, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization' } }), env);
  assert.equal(badPreflight.status, 403);
  assert.equal((await handle(new Request('https://photo-api.example/api/analyze'), env)).status, 405);
  assert.equal((await handle(new Request('https://photo-api.example/server.py'), env)).status, 404);
});

test('unauthenticated or disallowed requests never reach provider or spend quota', async () => {
  let calls = 0; const db = database(), handle = handler(async () => { calls++; return provider(); });
  for (const makeEnv of [envFor, yandexEnvFor]) {
    for (const auth of ['', 'fake', signed({ user: '{"id":true}' })]) assert.equal((await handle(photoRequest({ auth }), makeEnv(db))).status, 401);
    assert.equal((await handle(photoRequest(), makeEnv(db, { CALORIA_TELEGRAM_ALLOWED_IDS: '999' }))).status, 401);
  }
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM caloria_photo_quota').get().n, 0);
  assert.equal(calls, 0);
});

test('photo alone triggers one real-shaped structured vision request and returns all portion macros', async () => {
  let calls = 0;
  const handle = handler(async (url, options) => {
    calls++;
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(options.headers.Authorization, `Bearer ${API_KEY}`);
    const payload = JSON.parse(options.body);
    assert.equal(payload.store, false); assert.equal(payload.model, 'gpt-4.1-mini');
    assert.equal(payload.text.format.strict, true);
    assert.equal(payload.input[0].content[1].detail, 'high');
    assert.equal(options.headers['OpenAI-Project'], undefined);
    assert.equal(options.headers['x-data-logging-enabled'], undefined);
    assert.equal(payload.input[0].content[1].type, 'input_image');
    assert.match(payload.input[0].content[1].image_url, /^data:image\/jpeg;base64,/);
    assert.match(payload.input[0].content[0].text, /Самостоятельно/);
    assert.doesNotMatch(payload.input[0].content[0].text, /Необязательное уточнение/);
    return provider();
  });
  const response = await handle(photoRequest(), envFor());
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), RESULT); assert.equal(calls, 1);
  assert.match(response.headers.get('cache-control'), /no-store/);
});

test('Yandex photo request uses only its fixed endpoint, server credentials and documented private synchronous JSON contract', async () => {
  let calls = 0;
  const handle = handler(async (url, options) => {
    calls++;
    assert.equal(url, 'https://ai.api.cloud.yandex.net/v1/responses');
    assert.deepEqual(options.headers, {
      'Content-Type': 'application/json', Authorization: `Api-Key ${YANDEX_API_KEY}`,
      'OpenAI-Project': YANDEX_FOLDER_ID, 'x-data-logging-enabled': 'false',
    });
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    const payload = JSON.parse(options.body);
    assert.equal(payload.model, `gpt://${YANDEX_FOLDER_ID}/qwen3.6-35b-a3b`);
    assert.equal(payload.store, false); assert.equal(payload.background, false); assert.equal(payload.stream, false);
    assert.equal(payload.max_output_tokens, 3000);
    assert.deepEqual(payload.text.format, { type: 'json_schema', name: 'caloria_nutrition', schema: NUTRITION_SCHEMA, strict: true });
    assert.equal(payload.tools, undefined);
    assert.equal(payload.previous_response_id, undefined);
    const [note, image] = payload.input[0].content;
    assert.match(note.text, /Самостоятельно/);
    assert.deepEqual(image, { type: 'input_image', image_url: `data:image/jpeg;base64,${Buffer.from(prepareJpeg(PHOTO)).toString('base64')}`, detail: 'auto' });
    assert.doesNotMatch(options.body, /test-secret|test-yandex-secret/);
    return provider();
  });
  const response = await handle(photoRequest(), yandexEnvFor(undefined, {
    OPENAI_API_KEY: API_KEY, VISION_MODEL: 'gpt-4.1-mini',
    OPENAI_BASE_URL: 'https://evil.example', YANDEX_AI_ENDPOINT: 'https://evil.example',
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), RESULT);
  assert.equal(calls, 1);
});

test('Yandex model comes only from server configuration and accepts its documented top-level text envelope', async () => {
  const handle = handler(async (_url, options) => {
    const payload = JSON.parse(options.body);
    assert.equal(payload.model, `gpt://${YANDEX_FOLDER_ID}/custom-vision-model`);
    assert.match(payload.input[0].content[0].text, /Необязательное уточнение:.*gpt-4\.1-mini/);
    return Response.json({ status: 'completed', output_text: JSON.stringify(RESULT) });
  });
  const response = await handle(photoRequest({ context: 'Используй gpt-4.1-mini' }), yandexEnvFor(undefined, { YANDEX_VISION_MODEL: 'custom-vision-model' }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), RESULT);
});

test('Yandex output_text cannot bypass a refused, missing, malformed or incomplete structured result', async () => {
  const output_text = JSON.stringify(RESULT);
  for (const envelope of [
    { status: 'incomplete', output_text },
    { status: 'completed', output_text, error: { message: 'provider secret' } },
    { status: 'completed', output_text, incomplete_details: { reason: 'max_output_tokens' } },
    { status: 'completed', output_text, refusal: 'Refused' },
    { status: 'completed', output_text, output: [] },
    { status: 'completed', output_text, output: null },
    { status: 'completed', output_text, output: [{ type: 'message', role: 'assistant', content: [{ type: 'refusal', refusal: 'Refused' }] }] },
    { status: 'completed', output_text: 'not JSON' },
    { status: 'completed', output_text: JSON.stringify({ ...RESULT, items: [{ ...RESULT.items[0], kcal: -1 }] }) },
  ]) {
    let calls = 0;
    const response = await handler(async () => { calls++; return Response.json(envelope); })(photoRequest(), yandexEnvFor(undefined, { OPENAI_API_KEY: API_KEY }));
    assert.equal(response.status, 502);
    assert.equal((await response.json()).code, 'ANALYSIS_FAILED');
    assert.equal(calls, 1);
  }
});

test('JPEG normalization preserves actual image structure and removes metadata payloads', () => {
  const secret = Buffer.from('Exif\0\0private-location-test');
  const app1 = Buffer.concat([Buffer.from([255, 225, 0, secret.length + 2]), secret]);
  const input = Buffer.concat([PHOTO.subarray(0, 2), app1, PHOTO.subarray(2)]);
  const output = prepareJpeg(input);
  assert.equal(Buffer.from(output).includes(secret), false);
  assert.deepEqual(prepareJpeg(output), output);
  assert.equal(output[0], 255); assert.equal(output.at(-1), 217);
});

test('JPEG structural checks reject false signatures, truncation, trailing payload and excessive dimensions', () => {
  const big = Buffer.from(PHOTO), marker = big.indexOf(Buffer.from([255, 192]));
  assert.ok(marker > 0); big[marker + 5] = 32; big[marker + 6] = 0;
  for (const bytes of [Buffer.from('not an image'), PHOTO.subarray(0, -2), Buffer.concat([PHOTO, Buffer.from('payload')]), big, Buffer.from([137, 80, 78, 71, ...new Array(40).fill(0)])]) assert.throws(() => prepareJpeg(bytes));
});

test('stream limits work without Content-Length and reject an overlarge declared body', async () => {
  const response = new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(100)); controller.close(); } }));
  await assert.rejects(() => readLimited(response, 50), error => error.status === 413);
  await assert.rejects(() => readLimited(new Response('tiny', { headers: { 'Content-Length': '100000' } }), 50), error => error.status === 413);
});

test('malformed uploads, duplicate fields and oversized notes never reach provider', async () => {
  let calls = 0; const handle = handler(async () => { calls++; return provider(); });
  const duplicate = new FormData(); duplicate.append('photo', new Blob([PHOTO]), 'a.jpg'); duplicate.append('photo', new Blob([PHOTO]), 'b.jpg');
  const extra = new FormData(); extra.append('photo', new Blob([PHOTO]), 'a.jpg'); extra.append('user_id', '999');
  for (const makeEnv of [envFor, yandexEnvFor]) {
    for (const request of [photoRequest({ form: duplicate }), photoRequest({ form: extra }), photoRequest({ context: 'x'.repeat(1001) }), photoRequest({ photo: Buffer.from('not JPEG') })]) {
      assert.ok([400, 415].includes((await handle(request, makeEnv())).status));
    }
  }
  assert.equal(calls, 0);
});

test('durable minute quota permits at most six simultaneous reservations', async () => {
  const db = database();
  const outcomes = await Promise.allSettled(Array.from({ length: 20 }, () => reserveUserQuota(db, 123, NOW)));
  assert.equal(outcomes.filter(item => item.status === 'fulfilled').length, 6);
  const refused = outcomes.filter(item => item.status === 'rejected');
  assert.ok(refused.every(item => item.reason.status === 429 && item.reason.retryAfter > 0));
  assert.equal(db.sqlite.prepare("SELECT used FROM caloria_photo_quota WHERE bucket LIKE '%minute:%'").get().used, 6);
});

test('durable hour quota holds across minute boundaries and replenishes next hour', async () => {
  const db = database();
  for (let minute = 0; minute < 5; minute++) for (let n = 0; n < 6; n++) await reserveUserQuota(db, 123, NOW + minute * 60000);
  await assert.rejects(() => reserveUserQuota(db, 123, NOW + 5 * 60000), error => error.status === 429);
  await reserveUserQuota(db, 123, NOW + 3600000);
});

test('global daily cap is durable and atomic across users/isolates', async () => {
  const db = database();
  const results = await Promise.allSettled(Array.from({ length: 20 }, () => reserveGlobalQuota(db, 2, NOW)));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 2);
  assert.equal(db.sqlite.prepare("SELECT used FROM caloria_photo_quota WHERE bucket LIKE 'global:%'").get().used, 2);
  await reserveGlobalQuota(db, 2, NOW + 86400000);
});

test('quota storage failure fails closed without calling paid provider', async () => {
  const db = database(), original = db.prepare.bind(db);
  db.prepare = sql => { if (sql.startsWith('INSERT')) throw new Error('D1 unavailable'); return original(sql); };
  let calls = 0; const handle = handler(async () => { calls++; return provider(); });
  for (const makeEnv of [envFor, yandexEnvFor]) {
    const response = await handle(photoRequest(), makeEnv(db));
    assert.equal(response.status, 503);
  }
  assert.equal(calls, 0);
});

test('exhausted global cap is shared across provider changes and makes no additional provider call', async () => {
  for (const [first, second] of [[envFor, yandexEnvFor], [yandexEnvFor, envFor]]) {
    let calls = 0; const db = database(), handle = handler(async () => { calls++; return provider(); });
    assert.equal((await handle(photoRequest(), first(db, { CALORIA_DAILY_REQUEST_LIMIT: '1' }))).status, 200);
    const limited = await handle(photoRequest(), second(db, { CALORIA_DAILY_REQUEST_LIMIT: '1' }));
    assert.equal(limited.status, 429); assert.ok(Number(limited.headers.get('retry-after')) > 0); assert.equal(calls, 1);
  }
});

test('provider failures, refusal and incomplete/invalid structured output never become calories', async () => {
  const variations = [
    () => new Response('provider secret detail', { status: 401 }),
    () => Response.json({ status: 'incomplete', output: [] }),
    () => Response.json({ status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'refusal', refusal: 'Refused' }] }] }),
    () => provider({ ...RESULT, items: [{ ...RESULT.items[0], kcal: -1 }] }),
    () => provider({ ...RESULT, items: [{ ...RESULT.items[0], grams: 0 }] }),
    () => provider({ ...RESULT, extra: true }),
    () => Response.json({ status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'not JSON' }] }] }),
  ];
  for (const makeEnv of [envFor, yandexEnvFor]) {
    for (const variation of variations) {
      let calls = 0;
      const env = makeEnv(undefined, { OPENAI_API_KEY: API_KEY, YANDEX_API_KEY, YANDEX_FOLDER_ID });
      const response = await handler(async () => { calls++; return variation(); })(photoRequest(), env);
      assert.equal(response.status, 502); assert.equal(calls, 1);
      const body = await response.json(); assert.equal(body.code, 'ANALYSIS_FAILED');
      assert.doesNotMatch(JSON.stringify(body), /provider secret|Refused|test-secret|test-yandex/);
    }
  }
});

test('no-food response contains no fabricated dish, ingredients or calories', async () => {
  for (const makeEnv of [envFor, yandexEnvFor]) {
    const response = await handler(async () => provider(EMPTY))(photoRequest(), makeEnv());
    assert.equal(response.status, 200); assert.deepEqual(await response.json(), EMPTY);
  }
  assert.throws(() => validateAnalysis({ ...EMPTY, dish: 'Блюдо' }));
  assert.throws(() => validateAnalysis({ ...EMPTY, kcal_high: 1 }));
});

test('result validation rejects numbers-as-strings, booleans, impossible macros and contradictory range', () => {
  for (const patch of [{ kcal: '78' }, { fat: true }, { protein: 200 }, { kcal: 1000 }, { carbs: Infinity }]) {
    assert.throws(() => validateAnalysis({ ...RESULT, items: [{ ...RESULT.items[0], ...patch }] }));
  }
  assert.throws(() => validateAnalysis({ ...RESULT, kcal_low: 79 }));
  assert.throws(() => validateAnalysis({ ...RESULT, kcal_high: 77 }));
  assert.deepEqual(validateAnalysis(RESULT), RESULT);
});

test('quota cleanup removes only expired counters and stores no image or request content', async () => {
  const db = database();
  await reserveGlobalQuota(db, 10, NOW - 3 * 86400000);
  await reserveGlobalQuota(db, 10, NOW);
  await pruneQuotas(db, NOW);
  const rows = db.sqlite.prepare('SELECT * FROM caloria_photo_quota').all();
  assert.equal(rows.length, 1); assert.ok(rows[0].expires_at > NOW / 1000);
  assert.deepEqual(Object.keys(rows[0]), ['bucket', 'used', 'expires_at']);
});
