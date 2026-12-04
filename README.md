# Caloria

Caloria is a Russian-language Telegram Mini App for a food diary, ingredient-based nutrition, original recipes, and an approximate adult meal planner. It replaces the former rowing interface while keeping the existing bot and published address.

- Application: https://kst9jpnh68-del.github.io/RowPre/
- Telegram: https://t.me/RowProSport_bot/rowprosport

## Included

- Responsive mobile-first interface with Telegram WebApp lifecycle/back-button integration.
- Separate local diary, four meal categories, dates, water in adjustable 250 ml steps, editing, undo, and seven-day statistics.
- Reference calories, protein, fat, carbohydrates, fiber, total sugars, and sodium, calculated from explicit portion weights without rounding intermediate values.
- A searchable USDA food catalogue with category filters, separate dry and cooked weights where available, and manual entry from a product label.
- Original recipes searchable by dish or ingredient, with adjustable portions, cooking steps and editable diary entries.
- An approximate adult calorie planner using height, weight, age, activity, and a user-selected goal. No guaranteed outcome or arrival date; the calorie goal is saved only by an explicit action.
- JSON backup/import with validation and confirmation. Diary and planner profile remain local to the current browser; they do not sync across devices automatically.
- Photo-first camera/gallery flow: automatic dish identification and calories/protein/fat/carbs when the recognition service is connected. Optional whole-portion correction scales all estimated ingredients; only an explicit save writes to the diary.

## Photo analysis: deployment status

The public GitHub Pages host serves static files only. **Automatic recognition is not active until a reachable backend and secure AI connection are configured.** The app currently explains this limitation and never substitutes invented food labels or nutrition results. A photo alone is sufficient for the implemented analysis flow; a product selection or note is not a required step.

The recommended runtime is `photo-api/worker.mjs`, an authenticated Cloudflare-compatible service with Telegram Ed25519 verification, strict image/result validation and durable D1 quotas. It requires a server-only OpenAI API key and a migrated `DB` binding, **not a Telegram bot token**. See [photo-api/README.md](photo-api/README.md). A Sites/Vinext host is prepared at `https://caloria-photo-service.afloatsong64.chatgpt.site`; its private access and missing AI connection mean it is not yet a working public photo endpoint.

Set the public `caloria-photo-api` meta tag in `index.html` to the actual HTTPS backend origin only after it is accessible to the intended Telegram audience. An empty value deliberately disables analysis on `github.io` and uses same-origin API paths on other hosts. Never put API keys or auth tokens in this meta tag or any browser code.

Selecting a camera/gallery image starts one automatic request after service readiness. Dish name and nutrition appear together; portions/ingredients can be edited optionally. Failed, stale or non-food responses never write a diary entry. Uploads are disclosed before selection, and photo requests send neither diary entries nor profile measurements.

`server.py` remains an alternative Flask implementation for a same-origin Python deployment. Its own authentication/configuration requirements are documented in [README-backend.md](README-backend.md).

## Development and verification

The frontend is buildless HTML, CSS, and ES modules. Serve this directory with a static HTTP server; opening `index.html` through `file://` will not load ES modules reliably. GitHub Pages publishes the root of `main` and `.nojekyll` preserves the files as supplied.

```sh
npm test
npm run check
node --test photo-api/worker.test.mjs
```

The optional DOM suite in `tests/photo-flow.test.mjs` runs when jsdom is installed or `CALORIA_JSDOM_PATH` points to a separate jsdom installation. It covers camera/gallery automation, error and stale-result handling, portion scaling and deliberate saving with mocked camera/network boundaries; it does not verify a paid live provider.

The optional backend uses Python 3.11+ and the pinned dependencies in `requirements.txt`:

```sh
python -m pip install -r requirements.txt
python -m unittest discover -s tests -p test_server.py -v
```

Tests do not call the paid vision API. Source data, recipe scaling, entry validation, state import, planner boundaries, Telegram authentication, image validation, and backend error handling are covered.

## Data and estimates

Reference foods in `nutrition.js` were extracted from the USDA FoodData Central SR Legacy April 2018 CSV archive. Each item preserves its `fdcId`. Nutrition is per 100 g of the named edible/cooked food. Preparation and weight basis matter: cooked rice must not be weighed as dry rice, for example. Brand-specific label data should take priority for a specific packaged product.

Missing optional nutrients remain `null`, displayed as a dash; missing data is not zero. Total sugars and fiber are not added a second time to carbohydrate or calorie totals. Sodium is in milligrams, not grams of salt.

The recipes and planner share `recipes.js`; displayed meal recommendations and recipe portions therefore use identical ingredients and arithmetic. A proposed menu is never recorded as eaten automatically.

## Primary sources

- [USDA FoodData Central](https://fdc.nal.usda.gov/)
- [USDA downloadable datasets](https://fdc.nal.usda.gov/download-datasets/)
- [Mifflin–St Jeor resting-energy equation, original study](https://pubmed.ncbi.nlm.nih.gov/2305711/)
- [NIDDK Body Weight Planner](https://www.niddk.nih.gov/bwp)
- [NIDDK adult-use limitations](https://www.niddk.nih.gov/health-information/weight-management/body-weight-planner)
- [NICE dietary guidance](https://www.nice.org.uk/guidance/ng246/chapter/Physical-activity-and-diet)
- [FoodSafety.gov minimum cooking temperatures](https://www.foodsafety.gov/food-safety-charts/safe-minimum-internal-temperatures)

The illustrative planner is not a clinical prescription. It provides no deficit recommendation for minors, pregnancy/breastfeeding, underweight targets, or unsupported input ranges. Recipe photographs and illustrations are illustrative; they are not evidence of an analyzed user meal.
