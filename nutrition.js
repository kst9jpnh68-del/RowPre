/**
 * Caloria's local reference catalogue. Values are per 100 g edible portion.
 * Extracted directly from the USDA FoodData Central SR Legacy April 2018 CSV
 * archive on 2026-12-03. Each food retains its original fdcId for traceability.
 * Source: https://fdc.nal.usda.gov/download-datasets/
 * Archive: https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip
 * Public-domain data / CC0: https://fdc.nal.usda.gov/api-guide/
 * Fiber (1079) and total sugars (2000) are in grams; sodium (1093) is in mg.
 * Missing source measurements remain null; an absent measurement is not zero.
 * These are reference averages, not measurements of the user's meal. The food's
 * preparation and packaging label take precedence over a generic catalogue item.
 * No food pictures or values are presented as an AI photo analysis.
 */

export const FOOD_SOURCE = Object.freeze({
  name: 'USDA FoodData Central',
  url: 'https://fdc.nal.usda.gov/',
  dataset: 'SR Legacy, апрель 2018',
  license: 'CC0 / общественное достояние',
  note: 'Справочные значения на 100 г. Состав зависит от продукта и приготовления; данные на упаковке точнее для конкретного продукта.'
});

export const FOODS = Object.freeze([
  Object.freeze({"id":"oatmeal","name":"Овсяная каша на воде, без масла","category":"Крупы","kcal":71.0,"protein":2.54,"fat":1.52,"carbs":12.0,"emoji":"🥣","defaultGrams":200,"aliases":"овсянка овес овёс геркулес","fdcId":173905,"fiber":1.7,"sugar":0.27,"sodium":4.0}),
  Object.freeze({"id":"rice","name":"Рис белый, варёный","category":"Крупы","kcal":130.0,"protein":2.69,"fat":0.28,"carbs":28.17,"emoji":"🍚","defaultGrams":150,"aliases":"рис гарнир","fdcId":168878,"fiber":0.4,"sugar":0.05,"sodium":1.0}),
  Object.freeze({"id":"buckwheat","name":"Гречка, варёная","category":"Крупы","kcal":92.0,"protein":3.38,"fat":0.62,"carbs":19.94,"emoji":"🌾","defaultGrams":150,"aliases":"гречневая каша","fdcId":170686,"fiber":2.7,"sugar":0.9,"sodium":4.0}),
  Object.freeze({"id":"quinoa","name":"Киноа, варёная","category":"Крупы","kcal":120.0,"protein":4.4,"fat":1.92,"carbs":21.3,"emoji":"🌾","defaultGrams":150,"aliases":"крупа гарнир","fdcId":168917,"fiber":2.8,"sugar":0.87,"sodium":7.0}),
  Object.freeze({"id":"pasta","name":"Макароны, варёные без масла","category":"Крупы","kcal":158.0,"protein":5.8,"fat":0.93,"carbs":30.86,"emoji":"🍝","defaultGrams":180,"aliases":"паста спагетти","fdcId":168928,"fiber":1.8,"sugar":0.56,"sodium":1.0}),
  Object.freeze({"id":"bread","name":"Хлеб цельнозерновой","category":"Хлеб","kcal":252.0,"protein":12.45,"fat":3.5,"carbs":42.71,"emoji":"🍞","defaultGrams":40,"aliases":"тост пшеничный хлеб","fdcId":172688,"fiber":6.0,"sugar":4.34,"sodium":455.0}),
  Object.freeze({"id":"chicken","name":"Куриная грудка, запечённая без кожи","category":"Белок","kcal":165.0,"protein":31.02,"fat":3.57,"carbs":0.0,"emoji":"🍗","defaultGrams":150,"aliases":"курица куриная грудка филе","fdcId":171477,"fiber":0.0,"sugar":0.0,"sodium":74.0}),
  Object.freeze({"id":"turkey","name":"Филе индейки, запечённое без кожи","category":"Белок","kcal":147.0,"protein":30.13,"fat":2.08,"carbs":0.0,"emoji":"🍗","defaultGrams":150,"aliases":"индейка грудка","fdcId":171496,"fiber":0.0,"sugar":0.0,"sodium":99.0}),
  Object.freeze({"id":"salmon","name":"Лосось атлантический, запечённый","category":"Белок","kcal":206.0,"protein":22.1,"fat":12.35,"carbs":0.0,"emoji":"🐟","defaultGrams":150,"aliases":"рыба семга сёмга","fdcId":175168,"fiber":0.0,"sugar":0.0,"sodium":61.0}),
  Object.freeze({"id":"tuna","name":"Тунец в воде, без жидкости","category":"Белок","kcal":86.0,"protein":19.44,"fat":0.96,"carbs":0.0,"emoji":"🐟","defaultGrams":100,"aliases":"рыба консервы консервированный","fdcId":173709,"fiber":0.0,"sugar":0.0,"sodium":247.0}),
  Object.freeze({"id":"egg","name":"Яйцо куриное, варёное","category":"Белок","kcal":155.0,"protein":12.58,"fat":10.61,"carbs":1.12,"emoji":"🥚","defaultGrams":50,"aliases":"яйца вкрутую вареное варёное","fdcId":173424,"fiber":0.0,"sugar":1.12,"sodium":124.0}),
  Object.freeze({"id":"tofu","name":"Тофу твёрдый","category":"Белок","kcal":144.0,"protein":17.27,"fat":8.72,"carbs":2.78,"emoji":"🥡","defaultGrams":100,"aliases":"тофу соевый сыр","fdcId":172475,"fiber":2.3,"sugar":null,"sodium":14.0}),
  Object.freeze({"id":"lentils","name":"Чечевица, варёная","category":"Белок","kcal":116.0,"protein":9.02,"fat":0.38,"carbs":20.13,"emoji":"🫘","defaultGrams":150,"aliases":"бобовые чечевичный","fdcId":172421,"fiber":7.9,"sugar":1.8,"sodium":2.0}),
  Object.freeze({"id":"chickpeas","name":"Нут, варёный","category":"Белок","kcal":164.0,"protein":8.86,"fat":2.59,"carbs":27.42,"emoji":"🫘","defaultGrams":150,"aliases":"бобовые турецкий горох","fdcId":173757,"fiber":7.6,"sugar":4.8,"sodium":7.0}),
  Object.freeze({"id":"yogurt","name":"Йогурт греческий 2%, без добавок","category":"Молочные","kcal":73.0,"protein":9.95,"fat":1.92,"carbs":3.94,"emoji":"🥛","defaultGrams":150,"aliases":"йогурт натуральный","fdcId":170903,"fiber":0.0,"sugar":3.56,"sodium":34.0}),
  Object.freeze({"id":"milk","name":"Молоко 2%","category":"Молочные","kcal":50.0,"protein":3.3,"fat":1.98,"carbs":4.8,"emoji":"🥛","defaultGrams":200,"aliases":"молоко молочный","fdcId":171267,"fiber":0.0,"sugar":5.06,"sodium":47.0}),
  Object.freeze({"id":"cottage","name":"Зернёный творог 2%","category":"Молочные","kcal":81.0,"protein":10.45,"fat":2.27,"carbs":4.76,"emoji":"🥣","defaultGrams":150,"aliases":"творог творожный сыр зерненый зернёный","fdcId":172182,"fiber":0.0,"sugar":4.0,"sodium":308.0}),
  Object.freeze({"id":"cheddar","name":"Сыр чеддер","category":"Молочные","kcal":403.0,"protein":22.87,"fat":33.31,"carbs":3.37,"emoji":"🧀","defaultGrams":30,"aliases":"сыр твердый твёрдый","fdcId":173414,"fiber":0.0,"sugar":0.48,"sodium":653.0}),
  Object.freeze({"id":"banana","name":"Банан, свежий без кожуры","category":"Фрукты","kcal":89.0,"protein":1.09,"fat":0.33,"carbs":22.84,"emoji":"🍌","defaultGrams":120,"aliases":"банан","fdcId":173944,"fiber":2.6,"sugar":12.23,"sodium":1.0}),
  Object.freeze({"id":"apple","name":"Яблоко свежее, с кожурой","category":"Фрукты","kcal":52.0,"protein":0.26,"fat":0.17,"carbs":13.81,"emoji":"🍎","defaultGrams":150,"aliases":"яблоко яблоки","fdcId":171688,"fiber":2.4,"sugar":10.39,"sodium":1.0}),
  Object.freeze({"id":"avocado","name":"Авокадо свежее, мякоть","category":"Фрукты","kcal":160.0,"protein":2.0,"fat":14.66,"carbs":8.53,"emoji":"🥑","defaultGrams":70,"aliases":"авокадо","fdcId":171705,"fiber":6.7,"sugar":0.66,"sodium":7.0}),
  Object.freeze({"id":"strawberry","name":"Клубника свежая","category":"Фрукты","kcal":32.0,"protein":0.67,"fat":0.3,"carbs":7.68,"emoji":"🍓","defaultGrams":150,"aliases":"клубника ягоды земляника","fdcId":167762,"fiber":2.0,"sugar":4.89,"sodium":1.0}),
  Object.freeze({"id":"blueberry","name":"Голубика свежая","category":"Фрукты","kcal":57.0,"protein":0.74,"fat":0.33,"carbs":14.49,"emoji":"🫐","defaultGrams":100,"aliases":"голубика ягоды","fdcId":171711,"fiber":2.4,"sugar":9.96,"sodium":1.0}),
  Object.freeze({"id":"broccoli","name":"Брокколи, варёная без масла","category":"Овощи","kcal":35.0,"protein":2.38,"fat":0.41,"carbs":7.18,"emoji":"🥦","defaultGrams":150,"aliases":"брокколи капуста","fdcId":169967,"fiber":3.3,"sugar":1.39,"sodium":41.0}),
  Object.freeze({"id":"carrot","name":"Морковь сырая","category":"Овощи","kcal":41.0,"protein":0.93,"fat":0.24,"carbs":9.58,"emoji":"🥕","defaultGrams":100,"aliases":"морковь морковка","fdcId":170393,"fiber":2.8,"sugar":4.74,"sodium":69.0}),
  Object.freeze({"id":"cucumber","name":"Огурец свежий, с кожурой","category":"Овощи","kcal":15.0,"protein":0.65,"fat":0.11,"carbs":3.63,"emoji":"🥒","defaultGrams":100,"aliases":"огурец огурцы","fdcId":168409,"fiber":0.5,"sugar":1.67,"sodium":2.0}),
  Object.freeze({"id":"tomato","name":"Помидор свежий","category":"Овощи","kcal":18.0,"protein":0.88,"fat":0.2,"carbs":3.89,"emoji":"🍅","defaultGrams":120,"aliases":"помидор помидоры томат томаты","fdcId":170457,"fiber":1.2,"sugar":2.63,"sodium":5.0}),
  Object.freeze({"id":"potato","name":"Картофель, варёный без кожуры","category":"Овощи","kcal":86.0,"protein":1.71,"fat":0.1,"carbs":20.01,"emoji":"🥔","defaultGrams":180,"aliases":"картошка картофель","fdcId":170440,"fiber":1.8,"sugar":0.89,"sodium":5.0}),
  Object.freeze({"id":"almonds","name":"Миндаль, сырой","category":"Орехи","kcal":579.0,"protein":21.15,"fat":49.93,"carbs":21.55,"emoji":"🌰","defaultGrams":25,"aliases":"миндаль орехи","fdcId":170567,"fiber":12.5,"sugar":4.35,"sodium":1.0}),
  Object.freeze({"id":"olive-oil","name":"Оливковое масло","category":"Добавки","kcal":884.0,"protein":0.0,"fat":100.0,"carbs":0.0,"emoji":"🫒","defaultGrams":10,"aliases":"масло оливковое заправка","fdcId":171413,"fiber":0.0,"sugar":0.0,"sodium":2.0}),
  Object.freeze({"id":"butter","name":"Сливочное масло, несолёное","category":"Добавки","kcal":717.0,"protein":0.85,"fat":81.11,"carbs":0.06,"emoji":"🧈","defaultGrams":10,"aliases":"масло сливочное","fdcId":173430,"fiber":0.0,"sugar":0.06,"sodium":11.0}),
  Object.freeze({"id":"honey","name":"Мёд","category":"Добавки","kcal":304.0,"protein":0.3,"fat":0.0,"carbs":82.4,"emoji":"🍯","defaultGrams":15,"aliases":"мед мёд","fdcId":169640,"fiber":0.2,"sugar":82.12,"sodium":4.0}),
  Object.freeze({"id":"chocolate","name":"Тёмный шоколад 70–85%","category":"Десерты","kcal":598.0,"protein":7.79,"fat":42.63,"carbs":45.9,"emoji":"🍫","defaultGrams":20,"aliases":"шоколад темный тёмный горький","fdcId":170273,"fiber":10.9,"sugar":23.99,"sodium":20.0}),
  Object.freeze({"id":"coffee","name":"Кофе чёрный, без молока и сахара","category":"Напитки","kcal":1.0,"protein":0.12,"fat":0.02,"carbs":0.0,"emoji":"☕","defaultGrams":200,"aliases":"кофе американо черный чёрный","fdcId":171890,"fiber":0.0,"sugar":0.0,"sodium":2.0}),
  Object.freeze({"id":"peanut-butter","name":"Арахисовая паста, без соли","category":"Орехи","kcal":598.0,"protein":22.21,"fat":51.36,"carbs":22.31,"emoji":"🥜","defaultGrams":20,"aliases":"арахисовая паста арахис масло","fdcId":172470,"fiber":5.0,"sugar":10.49,"sodium":17.0})
]);

export const MEALS = Object.freeze([
  Object.freeze({id: 'breakfast', name: 'Завтрак', icon: 'sunrise'}),
  Object.freeze({id: 'lunch', name: 'Обед', icon: 'sun'}),
  Object.freeze({id: 'dinner', name: 'Ужин', icon: 'moon'}),
  Object.freeze({id: 'snack', name: 'Перекус', icon: 'apple'})
]);

const NUTRIENTS = ['kcal', 'protein', 'fat', 'carbs'];
const OPTIONAL_NUTRIENTS = ['fiber', 'sugar', 'sodium'];
const MEAL_IDS = new Set(MEALS.map(meal => meal.id));
const SOURCE_IDS = new Set(['database', 'manual', 'photo']);
const record = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const finite = value => typeof value === 'number' && Number.isFinite(value);
const emptyNutrition = () => ({kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0, sugar: 0, sodium: 0});

function validNutrients(value) {
  return record(value) && NUTRIENTS.every(key => finite(value[key]) && value[key] >= 0
    && value[key] <= (key === 'kcal' ? 100000 : 10000))
    && OPTIONAL_NUTRIENTS.every(key => value[key] == null || (finite(value[key])
      && value[key] >= 0 && value[key] <= (key === 'sodium' ? 1000000 : 10000)));
}

/** A local calendar key: deliberately does not use UTC / toISOString(). */
export function localDate(date = new Date()) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new RangeError('Дата некорректна.');
  }
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Scale per-100-g reference values. Zero grams supports an empty form preview. */
export function nutrientsFor(food, grams) {
  if (!finite(grams) || grams < 0 || grams > 10000) {
    throw new RangeError('Вес должен быть числом от 0 до 10 000 г.');
  }
  if (!validNutrients(food)) throw new TypeError('Пищевая ценность заполнена некорректно.');
  return {
    ...Object.fromEntries(NUTRIENTS.map(key => [key, food[key] * (grams / 100)])),
    ...Object.fromEntries(OPTIONAL_NUTRIENTS.map(key => [key, food[key] == null ? null : food[key] * (grams / 100)]))
  };
}

/**
 * Add unrounded values, leaving display rounding to the UI. Invalid records are skipped.
 * An optional total is null if any included portion lacks that measurement.
 * Empty days have zero totals; no food has yet contributed an unknown value.
 */
export function sumNutrition(entries = []) {
  const total = emptyNutrition();
  if (!Array.isArray(entries)) return total;
  for (const entry of entries) {
    if (!record(entry) || !validNutrients(entry.nutrients)) continue;
    for (const key of NUTRIENTS) total[key] += entry.nutrients[key];
    for (const key of OPTIONAL_NUTRIENTS) {
      if (total[key] === null) continue;
      if (entry.nutrients[key] == null) total[key] = null;
      else total[key] += entry.nutrients[key];
    }
  }
  return total;
}

const normalize = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('ru-RU')
  .replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** A local search; no meal/query data leaves the device. */
export function searchFoods(query = '') {
  const tokens = normalize(query).split(/\s+/u).filter(Boolean);
  return FOODS.filter(food => {
    const haystack = normalize(`${food.name} ${food.category} ${food.aliases}`);
    return tokens.every(token => haystack.includes(token));
  });
}

function validCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1];
}

/** Validate persisted/imported entries before they enter the user's diary. */
export function validateEntry(entry) {
  if (!record(entry) || typeof entry.id !== 'string' || !entry.id.trim()
      || entry.id.length > 200 || !validCalendarDate(entry.date)
      || !MEAL_IDS.has(entry.meal) || typeof entry.name !== 'string'
      || !entry.name.trim() || entry.name.trim().length > 160
      || !finite(entry.grams) || entry.grams <= 0 || entry.grams > 10000
      || !validNutrients(entry.nutrients)) return false;
  if (entry.source !== undefined && !SOURCE_IDS.has(entry.source)) return false;
  if (entry.photo !== undefined && typeof entry.photo !== 'string') return false;
  return true;
}
