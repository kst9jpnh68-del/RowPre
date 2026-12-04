# Caloria photo API — Cloudflare-compatible implementation

This directory is a deployable server module, **not an already running service**. It adapts the Python service to the Workers `fetch(request, env, ctx)` interface. It does not create hosting, obtain a key, enable API billing or update the public application URL. No paid API request is made by the tests.

The normal flow needs only a photograph: the model identifies the dish and visible ingredients, estimates grams, and returns calories, protein, fat and carbohydrates. A user note is optional. Nutrition is an estimate; photographs cannot establish exact weight or reveal every ingredient.

## Runtime contract

- Entrypoint: `worker.mjs`, default export `{ fetch }`.
- Required secret: `OPENAI_API_KEY`, with access and usage capacity for the vision model.
- Required binding: migrated **D1 database named `DB`**. Apply `migrations/0001_photo_quota.sql` through the host's schema-migration workflow before enabling traffic. This migration contains only the quota table and index, with no seed/marker rows. For a Sites Vinext host, declare the equivalent table/index in its Drizzle schema and use the generated migration. Never execute migrations during a request.
- Optional `VISION_MODEL`: defaults to `gpt-4.1-mini`, preserving the existing integration.
- Optional `CALORIA_DAILY_REQUEST_LIMIT`: integer 1–10000, defaults to **100 requests per UTC day for the whole service**. This is a request cap, not a financial budget guarantee. Provider-side spending controls are separate.
- Optional `CALORIA_TELEGRAM_ALLOWED_IDS`: comma-separated Telegram user IDs. Empty allows correctly authenticated users of this bot. A malformed list fails closed.
- Optional `CALORIA_ANALYSIS_ENABLED=false`: disables analysis without deleting the key.
- No bot token, browser API key, generic bearer bypass, or request-supplied model/provider URL is accepted.

The bot ID `9126319213` and allowed browser origin `https://kst9jpnh68-del.github.io` are fixed in source. The backend does not need to be on the GitHub Pages origin; the application must use its actual HTTPS API base URL after publication. Do not invent a URL or put a secret in that public configuration.

For Sites hosting, preserve the current publishing workflow and source identity. The deployed Worker artifact must contain this module as `dist/server/index.js`; a minimal manifest declares the real Site ID and D1 binding and omits the static-only setting. Provision migrations through the host's supported migration mechanism. Hosted API routes must be reachable by intended Telegram visitors; do not silently change a private Site's audience to bypass platform authentication. Runtime values belong in the host's secret/environment settings, never `.openai/hosting.json`, the repository, or frontend code.

## Endpoints

### `GET /api/status`

```json
{"analysisAvailable": false}
```

Returns `false` until the API key, database binding and required schema are present. Readiness selects the required `bucket`, `used` and `expires_at` columns from `caloria_photo_quota`; an empty migrated table is ready, and missing tables/columns fail closed. No marker row is required. It also returns `false` when analysis is disabled or configuration is invalid. The endpoint does not make a paid provider call, validate billing on every load, or expose which secret is absent. `true` means server configuration is ready; a genuine authenticated photo request is still required to verify provider access end to end.

### `POST /api/analyze`

Send multipart form data containing one `photo` file and, optionally, one `context` string of at most 1000 characters. Do not set `Content-Type` manually; the browser supplies the multipart boundary.

```js
const form = new FormData();
form.append('photo', preparedJpegBlob, 'meal.jpg');
const response = await fetch(`${configuredApiBase}/api/analyze`, {
  method: 'POST',
  headers: { 'X-Telegram-Init-Data': window.Telegram.WebApp.initData },
  body: form,
});
```

The existing client accepts user JPEG/PNG/WebP, decodes it through Canvas, removes metadata and exports JPEG with a longest side of 1200 px. This Worker **accepts that prepared JPEG only**. It limits the total request to 8 MiB, the JPEG to 6 MiB, and dimensions to 2048 px per side / 4,194,304 pixels. It validates JPEG marker structure, baseline/progressive 8-bit encoding and dimensions, removes APP/COM metadata, and rejects trailing data. It does not implement a full JPEG coefficient decoder; an otherwise structurally valid but undecodable file may still be rejected by the provider. The service never fetches a user-supplied image URL.

Successful response, compatible with the existing client:

```json
{
  "dish": "Яблоко",
  "items": [
    {"name": "Яблоко", "grams": 150, "kcal": 78, "protein": 0.4, "fat": 0.2, "carbs": 20.7}
  ],
  "kcal_low": 60,
  "kcal_high": 100,
  "assumptions": "Масса порции оценена по фото.",
  "clarification": ""
}
```

Numbers in `items` are **totals for the estimated item portion**, not per 100 g. The example is illustrative, not an actual analyzed photograph. Show the dish and totals immediately; corrections are optional. If the user changes grams, scale that item's values from its estimated baseline. Preserve the approximate label and uncertainty range.

For a photograph without identifiable food, the server returns an empty `dish`, an empty `items` array, a zero range, an empty `assumptions` string, and a short `clarification` asking for a clearer food photo. The client must display a retry state, not save a zero-calorie meal.

Errors are `{"error":"Russian user-facing message","code":"..."}` with status:

| Status | Code | Client action |
| --- | --- | --- |
| 400 | `PHOTO_REQUIRED` / `CONTEXT_TOO_LONG` | Correct the upload or note. |
| 401 | `AUTH_REQUIRED` | Reopen the Mini App through Telegram. |
| 403 | `ORIGIN_NOT_ALLOWED` | Do not retry from an unsupported web origin. |
| 413 | `PHOTO_TOO_LARGE` | Prepare a smaller image. |
| 415 | `INVALID_PHOTO` | Retake or choose another photograph. |
| 429 | `RATE_LIMITED` | Respect `Retry-After`; never automatically replay the upload. |
| 502 | `ANALYSIS_FAILED` | Offer a deliberate retry; no fabricated result. |
| 503 | `ANALYSIS_UNAVAILABLE` | Show unavailable state; no ingredient-selection step masquerading as recognition. |

## Authentication and cost controls

Telegram's third-party Ed25519 signature validates `initData` with the production Telegram public key and this bot's ID. It excludes both `hash` and `signature` from the alphabetically sorted check-string, prefixes `${bot_id}:WebAppData\n`, and verifies the signature. It also rejects duplicate fields, malformed encoding, unsafe user IDs, authentication older than one hour, and timestamps more than 30 seconds in the future. Unsigned `initDataUnsafe`, browser-provided user IDs and origin headers cannot authenticate a user.

CORS allows only the configured GitHub Pages origin, the required methods, and `Content-Type` / `X-Telegram-Init-Data` request headers. CORS is not the authorization boundary: all analysis requests must pass signature verification, including service requests without an Origin header.

D1 uses atomic guarded `INSERT ... ON CONFLICT ... DO UPDATE ... WHERE ... RETURNING` reservations. Limits are six attempts per fixed UTC minute and thirty attempts per fixed UTC hour for each verified user, plus the daily global cap. User quota is reserved before parsing the image; global quota is reserved only after image validation and before the provider call. If a later quota fails, earlier reservations remain consumed. Provider failures also consume a reservation. This conservative policy prevents retries or concurrent isolates from exceeding the limits. A database/binding/schema error blocks analysis; there is no process-memory fallback.

Counters store only time buckets, verified numeric user IDs and counts. Cleanup deletes expired buckets older than one day in bounded batches after successful requests; quiet deployments may retain those counters until another successful request or an operator invokes `pruneQuotas`. No photos, notes, diary entries, raw authentication, model output or keys are stored in the database or application logs.

The provider request uses the Responses API with image input, strict JSON schema, a 35-second timeout, no automatic retry and `store: false`. Server validation rejects incomplete/refused output, invalid field types, extra fields, implausible mass/energy, and ranges that do not contain the total. `store: false` disables response-resource storage; it does not promise that every provider retention mechanism is disabled.

## Verification

From the repository root with Node 24 (the tests use built-in `node:sqlite`):

```sh
node --check photo-api/worker.mjs
node --test photo-api/worker.test.mjs
```

Tests verify actual Ed25519 signatures with generated test keys, use real SQLite for the D1-compatible quota SQL, and mock the external provider. They cover missing configuration, schema/binding failure, CORS, auth tampering/age/user restrictions, bounded uploads, JPEG validation/metadata removal, simultaneous quota reservations, provider refusal/incomplete results, and non-food handling. `test-photo.b64` contains a generated solid-color JPEG solely for transport tests; it is not used as a model result or a sample user meal.

Production acceptance still requires deployment, secure API connection, then a real photo sent from the intended Telegram Mini App. Unit tests alone do not prove that hosted recognition or provider billing works.

## Primary technical references

- [Telegram third-party initData validation](https://core.telegram.org/bots/webapps#validating-data-for-third-party-use)
- [Cloudflare Workers Web Crypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/)
- [D1 conditional atomic updates](https://developers.cloudflare.com/d1/best-practices/query-d1/)
- [OpenAI image inputs](https://developers.openai.com/api/docs/guides/images-vision)
- [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
- [GPT-4.1 mini capabilities](https://developers.openai.com/api/docs/models/gpt-4.1-mini)
