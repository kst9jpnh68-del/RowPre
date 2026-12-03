# Caloria: optional photo-analysis backend

The published GitHub Pages application runs the food diary and portion calculator in the browser. **GitHub Pages does not run this Python server.** Without a separately configured backend, photo analysis is unavailable; the UI must offer manual ingredient entry instead of simulated nutrition values.

## Run the service

Use Python 3.11 or newer and install `requirements.txt` in an isolated environment. Configure secrets through the host's runtime environment. `.env.example` documents the names; it is not loaded automatically and must never contain real secrets in Git.

Required configuration:

- `OPENAI_API_KEY`: a server-only API key with access to the selected vision model and billing/usage capacity.
- `TELEGRAM_BOT_TOKEN`: the existing bot's server-only token. Telegram users authenticate with signed `Telegram.WebApp.initData`.
- `VISION_MODEL`: defaults to `gpt-4.1-mini`, which supports image input and structured outputs.

Optional configuration:

- `CALORIA_TELEGRAM_ALLOWED_IDS`: comma-separated Telegram user IDs. Set this for a personal deployment to restrict access to paid analysis. If empty, any correctly authenticated user of this bot can request analysis within the configured request limits.
- `CALORIA_ACCESS_TOKEN`: at least 24 random characters, for private service testing. Its legacy alias `ROWPRO_ACCESS_TOKEN` remains accepted only as a runtime environment fallback. The normal Telegram interface does not request or embed this token.

Run behind HTTPS, serving the application and API on the same origin:

```sh
python -m pip install -r requirements.txt
gunicorn --bind 0.0.0.0:8000 --workers 1 --threads 4 --timeout 50 server:app
```

Adjust the port for the selected host. `python server.py` is a loopback-only development command, not a production host. The request limiter is process-local: one worker with threads preserves its limits. A multi-worker or multi-instance deployment needs a shared rate-limit store before scaling.

This code does not deploy itself, configure billing, or change BotFather. The owner must configure the backend host and secrets before the hosted URL is used in Telegram. No API billing calls are made during the included tests.

## Client contract

### `GET /api/status`

```json
{"analysisAvailable": false}
```

The boolean reflects server configuration; it does not expose secret values or validate provider billing on every page load. On static GitHub Pages, this route does not exist. The client should treat a missing/non-JSON endpoint or request failure as unavailable.

### `POST /api/analyze`

Send `multipart/form-data` with exactly one file field named `photo` and an optional text field `context` (at most 1000 characters). Do not set `Content-Type` manually when sending `FormData`; the browser supplies the boundary.

The normal Telegram request uses this header:

```js
headers: {
  'X-Telegram-Init-Data': window.Telegram.WebApp.initData
}
```

`initDataUnsafe` is not accepted. The server verifies the HMAC using the bot token, requires a valid user ID, checks that `auth_date` is at most one hour old (allowing 30 seconds of future clock skew), rejects duplicate fields, and enforces the optional user allowlist. Reopen the Mini App to refresh expired authentication.

Private testing can instead send `Authorization: Bearer <private-access-token>`. This token must never be embedded into a public page, persisted in localStorage, or confused with the OpenAI API key.

Successful JSON:

```json
{
  "dish": "Яблоко",
  "items": [
    {"name": "Яблоко", "grams": 150, "kcal": 78, "protein": 0.4, "fat": 0.2, "carbs": 20.7}
  ],
  "kcal_low": 60,
  "kcal_high": 100,
  "assumptions": "Масса порции оценена по фото.",
  "clarification": "Уточните массу, если она известна."
}
```

The sample is an API example, not a photo result. **Item nutrition values are totals for that item's portion, not values per 100 g.** To let a user edit grams, scale that item's totals proportionally from the original estimated mass. Present the range and assumptions. Confirmed weights and label data should take priority over a photographic estimate.

An image without recognizable food returns an empty `items` array and a zero range. It must not be added as a normal zero-calorie meal. Show the clarification and allow a new photo or manual entry.

Errors have the stable shape `{"error":"Russian user-facing message","code":"ERROR_CODE"}`:

| HTTP | Code | Meaning |
| --- | --- | --- |
| 503 | `ANALYSIS_UNAVAILABLE` | Required server configuration is absent. |
| 401 | `AUTH_REQUIRED` | Telegram authentication or private access is missing, invalid, expired, or disallowed. |
| 400 | `PHOTO_REQUIRED` / `CONTEXT_TOO_LONG` | The request is incomplete or invalid. |
| 413 | `PHOTO_TOO_LARGE` | Upload/request or decoded-image limits were exceeded. |
| 415 | `INVALID_PHOTO` | Invalid, animated, unsupported, or too-small image. |
| 429 | `RATE_LIMITED` | Request limit exceeded; observe the `Retry-After` header. |
| 502 | `ANALYSIS_FAILED` | Provider error, incomplete/refused output, invalid schema, or inconsistent nutrition values. |

## Data handling and limits

- Supported files are ordinary JPEG, PNG, and WebP images, up to 6 MiB and 20 megapixels. The entire multipart request is limited to 8 MiB. HEIC is not accepted by this deployment; the client should export a JPEG first or ask the user to choose one.
- Decode and verify the actual image; filename and MIME declarations are not trusted. Apply EXIF orientation, reduce the image to at most 1200 px on its longest side, and strip metadata before sending it to the model.
- The service processes the image in memory, does not upload it to an application file store, and does not log the image, user context, authentication data, provider output, or secrets. Provider data handling remains governed by the selected API's terms and policies; `store=False` disables response-resource storage, not every provider retention mechanism.
- The OpenAI request uses a strict JSON schema. The application additionally checks numeric types, finite values, portion and energy limits, and that the total lies within the returned range.
- Requests are limited to six per minute and thirty per hour per authenticated principal. Invalid image attempts also count. No client can replace another user's identifier to bypass these limits.
- Only the named UI files and permitted image/font files under `assets/` are served. Source code, requirements, `.env`, tests, and arbitrary paths are not exposed by the Python server.

## Verification

```sh
python -m unittest discover -s tests -p test_server.py -v
```

The tests use synthetic images, fake test credentials, and mocked AI. They cover unconfigured service state, unauthenticated access, signed Telegram data, stale/tampered/duplicate data, private access, invalid files, decoded-size limits, rate limits, output consistency, orientation/metadata normalization, and static-file boundaries.

## Primary technical references

- [Telegram: validate Mini App data](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app)
- [OpenAI: image input](https://developers.openai.com/api/docs/guides/images-vision)
- [OpenAI: structured outputs and incomplete/refused responses](https://developers.openai.com/api/docs/guides/structured-outputs)
- [OpenAI: GPT-4.1 mini capabilities](https://developers.openai.com/api/docs/models/gpt-4.1-mini)
