# Caloria

Caloria is a Russian-language Telegram Mini App for a food diary, ingredient-based nutrition, original recipes, and an approximate adult meal planner. It replaces the former rowing interface while keeping the existing bot and published address.

- Application: https://kst9jpnh68-del.github.io/RowPre/
- Telegram: https://t.me/RowProSport_bot/rowprosport

## Included

- Responsive mobile-first interface with Telegram WebApp lifecycle/back-button integration.
- Separate local diary, four meal categories, dates, water, editing, undo, and seven-day statistics.
- Reference calories, protein, fat, carbohydrates, fiber, total sugars, and sodium, calculated from explicit portion weights without rounding intermediate values.
- 35 traceable USDA reference foods and manual entry from a product label.
- Ten original recipes, adjustable portions, cooking steps, ingredient preparation notes, and direct preparation of editable diary entries.
- An approximate adult calorie planner using height, weight, age, activity, and a user-selected goal. No guaranteed outcome or arrival date; the calorie goal is saved only by an explicit action.
- JSON backup/import with validation and confirmation. Diary and planner profile remain local to the current browser; they do not sync across devices automatically.
- Optional photo attachment and a separate, authenticated photo-analysis backend.

## Photo analysis: deployment status

The public GitHub Pages host serves static files only. **It does not run the optional AI analysis service.** On this host the interface explains that photo analysis is unavailable and supports manual ingredients alongside a photo. It never substitutes randomly generated nutrition values.

`server.py` implements the authenticated service, but it requires a separately deployed HTTPS host, a server-only OpenAI API key, and the Telegram bot token. See [README-backend.md](README-backend.md) for deployment, authentication, rate limiting, data handling, and tests. Secrets must never be embedded in the frontend or committed to Git.

## Development and verification

The frontend is buildless HTML, CSS, and ES modules. Serve this directory with a static HTTP server; opening `index.html` through `file://` will not load ES modules reliably. GitHub Pages publishes the root of `main` and `.nojekyll` preserves the files as supplied.

```sh
npm test
npm run check
```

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
