# Caloria photo API — Cloudflare-compatible implementation

This directory is a deployable server module, **not an already running service**. It adapts the Python service to the Workers `fetch(request, env, ctx)` interface. It does not create hosting, obtain a key, enable API billing or update the public application URL. No paid API request is made by the tests.

The normal flow needs only a photograph: the model identifies the dish and visible ingredients, estimates grams, and returns calories, protein, fat and carbohydrates. A user note is optional. Nutrition is an estimate; photographs cannot establish exact weight or reveal every ingredient.

## Runtime contract

- Entrypoint: `worker.mjs`, default export `{ fetch }`.
- `CALORIA_VISION_PROVIDER`: `openai`, `yandex` or `gemini`. Omission defaults to `openai` for existing deployments; an empty or unknown value fails closed. Credentials never select the provider automatically, and errors never cause a switch to another provider.
- With `openai`: required server secret `OPENAI_API_KEY`; optional `VISION_MODEL` defaults to `gpt-4.1-mini`. Existing OpenAI configuration remains compatible.
- With `gemini`: required server secret `GEMINI_API_KEY`; optional `GEMINI_MODEL` defaults to `gemini-2.5-flash`. Google AI Studio keys are created by the Google account owner and saved only in the server's secret settings; never put the key into GitHub Pages HTML, browser localStorage or a Telegram chat. Google AI Studio may offer free-tier usage with model and rate limits; usage and data handling depend on the account's plan. This repository change alone neither creates a Google account/key nor deploys/reconfigures the running Sites service.
- With `yandex`: required server secret `YANDEX_API_KEY` and server setting `YANDEX_FOLDER_ID`; optional `YANDEX_VISION_MODEL` defaults to `qwen3.6-35b-a3b`. Supply the API key's secret value, not its ID. The model URI is built as `gpt://<YANDEX_FOLDER_ID>/<YANDEX_VISION_MODEL>`; do not enter a full URI in either setting.
- Only the selected provider's credentials and model settings are checked. API keys must contain 20–4096 visible ASCII characters after trimming; folder IDs must be a single lowercase identifier of 2–64 letters, digits or hyphens, beginning with a letter; model names accept 1–100 ASCII letters, digits, dots, underscores or hyphens. These are local configuration checks, not proof that the key, folder or model is valid at the provider.
- Required binding: migrated **D1 database named `DB`**. Apply `migrations/0001_photo_quota.sql` through the host's schema-migration workflow before enabling traffic. This migration contains only the quota table and index, with no seed/marker rows. For a Sites Vinext host, declare the equivalent table/index in its Drizzle schema and use the generated migration. Never execute migrations during a request.
- Optional `CALORIA_DAILY_REQUEST_LIMIT`: integer 1–10000, defaults to **100 requests per UTC day for the whole service**. This is a request cap, not a financial budget guarantee. Provider-side spending controls are separate.
- Optional `CALORIA_TELEGRAM_ALLOWED_IDS`: comma-separated Telegram user IDs. Empty allows correctly authenticated users of this bot. A malformed list fails closed.
- Optional `CALORIA_ANALYSIS_ENABLED=false`: disables analysis without deleting the key.
- No bot token, browser API key, generic bearer bypass, or request-supplied model/provider URL is accepted. Provider endpoints are fixed in source. Settings such as `OPENAI_BASE_URL` or `YANDEX_AI_ENDPOINT` cannot redirect the request or credentials.

The bot ID `9126319213` and allowed browser origin `https://kst9jpnh68-del.github.io` are fixed in source. The backend does not need to be on the GitHub Pages origin; the application must use its actual HTTPS API base URL after publication. Do not invent a URL or put a secret in that public configuration.

For Sites hosting, preserve the current publishing workflow and source identity. The deployed Worker artifact must contain this module as `dist/server/index.js`; a minimal manifest declares the real Site ID and D1 binding and omits the static-only setting. Provision migrations through the host's supported migration mechanism. Hosted API routes must be reachable by intended Telegram visitors; do not silently change a private Site's audience to bypass platform authentication. Runtime values belong in the host's secret/environment settings, never `.openai/hosting.json`, the repository, or frontend code.

## Endpoints

### `GET /api/status`

```json
{"analysisAvailable": false}
```

Returns `false` until the selected provider's configuration, database binding and required schema are present. Yandex readiness requires its key and folder ID and does not require an OpenAI key; OpenAI readiness ignores Yandex settings. Readiness selects the required `bucket`, `used` and `expires_at` columns from `caloria_photo_quota`; an empty migrated table is ready, and missing tables/columns fail closed. No marker row is required. It also returns `false` when analysis is disabled or configuration is invalid. The endpoint does not make a paid provider call, validate billing on every load, or expose provider/secret details. `true` means server configuration is ready; a genuine authenticated photo request is still required to verify provider access end to end.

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

The provider request uses the Responses API with image input, strict JSON schema, a 35-second timeout, no automatic retry, no redirects and `store: false`, `background: false`, `stream: false`. Server validation rejects incomplete/refused output, invalid field types, extra fields, implausible mass/energy, and ranges that do not contain the total. `store: false` disables response-resource storage; it does not promise that every provider retention mechanism is disabled.

## Yandex AI Studio connection

Select `CALORIA_VISION_PROVIDER=yandex` and configure `YANDEX_API_KEY` and `YANDEX_FOLDER_ID` through the hosting platform's server environment/secret settings. The frontend configuration still contains only the public Caloria API base URL. A Yandex ID alone does not establish API access: the cloud needs an active linked billing account (`ACTIVE` or `TRIAL_ACTIVE`), the relevant service-account permissions, and a usable API key. The official multimodal guide specifies `ai.languageModels.user` and API key scope `yc.ai.foundationModels.execute`. Any payment or card setup belongs to the account owner. API usage is billed separately from ordinary account access; do not promise a free allowance.

Requests go only to `https://ai.api.cloud.yandex.net/v1/responses`, with `Authorization: Api-Key …`, `OpenAI-Project: <folder ID>`, and `x-data-logging-enabled: false`. The normalized JPEG is sent inline as a Base64 data URL with `detail: auto`; no external file upload, photo URL, conversation history or tool is needed. The OpenAI path keeps its original endpoint, bearer authentication and `detail: high`.

Yandex supports `text.format` JSON Schema with `strict: true`. The local nutrition validator remains authoritative for both providers. In addition to the normal `output` message array, Yandex documents a completed envelope with top-level `output_text`. This form is accepted only when the `output` field is absent. A top-level convenience field cannot override an empty, malformed or refused `output` array, an error, or an incomplete response. The nutrition response sent to the frontend is unchanged.

Yandex's `store: false` disables saving the Responses object for later retrieval; the default response retention is 30 days. The separate `x-data-logging-enabled: false` header disables using request/response contents to improve the service. It does not disable service/audit metadata or independently enabled tracing. Do not enable tracing for this integration or claim that all provider retention has been eliminated. The application itself does not log or persist the photo, key, prompt or model response.

Provider requests consume the same Telegram and global quotas as OpenAI. There is no fallback to another credential or model if access, billing, schema, timeout or provider processing fails. A successful mocked test confirms the integration contract only; acceptance still requires one authorized photo request after the owner has connected the account.

## Verification

From the repository root with Node 24 (the tests use built-in `node:sqlite`):

```sh
node --check photo-api/worker.mjs
node --test photo-api/worker.test.mjs
```

Tests verify actual Ed25519 signatures with generated test keys, use real SQLite for the D1-compatible quota SQL, and mock both external providers. They cover provider-specific readiness and isolation, invalid configuration, fixed endpoints/headers, synchronous structured Yandex requests and response variants, schema/binding failure, CORS, auth tampering/age/user restrictions, bounded uploads, JPEG validation/metadata removal, simultaneous quota reservations, provider refusal/incomplete results, and non-food handling. `test-photo.b64` contains a generated solid-color JPEG solely for transport tests; it is not used as a model result or a sample user meal.

Production acceptance still requires deployment, secure API connection, then a real photo sent from the intended Telegram Mini App. Unit tests alone do not prove that hosted recognition or provider billing works.

## Primary technical references

- [Telegram third-party initData validation](https://core.telegram.org/bots/webapps#validating-data-for-third-party-use)
- [Cloudflare Workers Web Crypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/)
- [D1 conditional atomic updates](https://developers.cloudflare.com/d1/best-practices/query-d1/)
- [OpenAI image inputs](https://developers.openai.com/api/docs/guides/images-vision)
- [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
- [GPT-4.1 mini capabilities](https://developers.openai.com/api/docs/models/gpt-4.1-mini)
- [Yandex multimodal Responses API and Qwen3.6](https://aistudio.yandex.ru/ru/docs/ai-studio/operations/generation/multimodels-request-responses)
- [Yandex Responses API reference and JSON Schema](https://aistudio.yandex.ru/ru/docs/ai-studio/api/Responses/createResponse)
- [Yandex provider data retention](https://aistudio.yandex.ru/ru/docs/ai-studio/concepts/security/data-storage)
- [Yandex disable request-content logging](https://aistudio.yandex.ru/ru/docs/ai-studio/operations/disable-logging)
- [Yandex account, billing and API setup](https://aistudio.yandex.ru/ru/docs/ai-studio/quickstart/)
- [Yandex AI Studio usage pricing](https://aistudio.yandex.ru/ru/docs/ai-studio/pricing)

## Google Gemini setup (prepared, not yet enabled)

1. The account owner signs in at [Google AI Studio API keys](https://aistudio.google.com/api-keys), accepts any required terms and creates a key. An AI assistant cannot substitute for Google login/verification. Never share keys in chat or commit them to the repository.
2. In the actual hosted backend, set `CALORIA_VISION_PROVIDER=gemini` and securely set `GEMINI_API_KEY`; `GEMINI_MODEL=gemini-2.5-flash` is optional. Remove the unused Yandex/OpenAI keys from that backend when appropriate, without affecting unrelated services. Preserve the existing D1 `DB` binding and Telegram Ed25519 verification.
3. Keep `CALORIA_ANALYSIS_ENABLED=false` until the backend is deployed with the new Gemini code, the key is configured, and the project's usage limits/billing settings are reviewed. Turn it on only after a controlled end-to-end test is authorized. The quota table limits requests but is **not** a monetary spending cap.
4. Check `GET /api/status` (it only verifies configuration), then test one actual food photo within Telegram and confirm the values reflect a genuine provider response. If Google rejects access, retain the unavailable state; never invent a result or silently fall back to another provider.

Gemini's native REST `generateContent` endpoint is fixed to `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`. It receives a JPEG as Base64 `inlineData`, text instructions, and a `generationConfig` specifying JSON Schema. The server validates the returned nutrition JSON, requires exactly one completed candidate, and never includes the key in the response. The endpoint is not called until the server configuration and authenticated Telegram request pass all checks.

Google's [Gemini API guide](https://ai.google.dev/gemini-api/docs/get-started), [structured output documentation](https://ai.google.dev/gemini-api/docs/structured-output) and [pricing](https://ai.google.dev/gemini-api/docs/pricing) explain the contract, free-tier limits, billing and possible use of free-tier content to improve Google products.

```sh
node --test photo-api/gemini.test.mjs
```
