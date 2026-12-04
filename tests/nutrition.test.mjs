import test from 'node:test';
import assert from 'node:assert/strict';
import {FOODS, MEALS, FOOD_SOURCE, localDate, nutrientsFor, sumNutrition, searchFoods, validateEntry} from '../nutrition.js';

const food = id => FOODS.find(item => item.id === id);
const entry = overrides => ({
  id: 'entry-example', date: '2026-12-03', meal: 'lunch', name: 'Рис', grams: 150,
  nutrients: nutrientsFor(food('rice'), 150), source: 'database',
  createdAt: '2026-12-03T11:00:00.000Z', ...overrides
});
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test('catalogue has traceable IDs, distinct products and per-100-g nutrients', () => {
  assert.ok(FOODS.length >= 85);
  assert.equal(new Set(FOODS.map(item => item.fdcId)).size, FOODS.length);
  assert.equal(new Set(FOODS.map(item => item.id)).size, FOODS.length);
  assert.equal(MEALS.length, 4);
  assert.match(FOOD_SOURCE.url, /^https:\/\/fdc\.nal\.usda\.gov\//);
  for (const item of FOODS) {
    assert.ok(Number.isInteger(item.fdcId));
    assert.ok(item.name && item.category);
    assert.ok(item.defaultGrams > 0);
    assert.deepEqual(nutrientsFor(item, 100), {
      kcal: item.kcal, protein: item.protein, fat: item.fat, carbs: item.carbs,
      fiber: item.fiber, sugar: item.sugar, sodium: item.sodium
    });
  }
});

test('scaling retains fractional protein, fat and carbs until display rounding', () => {
  const scaled = nutrientsFor(food('rice'), 37.5);
  close(scaled.kcal, 48.75);
  close(scaled.protein, 1.00875);
  close(scaled.fat, 0.105);
  close(scaled.carbs, 10.56375);
  assert.deepEqual(nutrientsFor(food('egg'), 0), {kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0, sugar: 0, sodium: 0});
});

test('scaling rejects invalid inputs instead of producing NaN or negative calories', () => {
  for (const grams of [-1, NaN, Infinity, '150', 10001, null]) {
    assert.throws(() => nutrientsFor(food('rice'), grams), RangeError);
  }
  assert.throws(() => nutrientsFor({...food('rice'), protein: NaN}, 150), TypeError);
  assert.throws(() => nutrientsFor(null, 150), TypeError);
});

test('daily totals combine saved portions, without adding per-100-g values', () => {
  const total = sumNutrition([
    entry({id: 'rice'}),
    entry({id: 'chicken', name: 'Курица', nutrients: nutrientsFor(food('chicken'), 150)})
  ]);
  close(total.kcal, 442.5);
  close(total.protein, 50.565);
  close(total.fat, 5.775);
  close(total.carbs, 42.255);
});

test('malformed totals cannot leak NaN into the interface', () => {
  assert.deepEqual(sumNutrition(null), {kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0, sugar: 0, sodium: 0});
  assert.deepEqual(sumNutrition([null, {}, {nutrients: {kcal: NaN, protein: 0, fat: 0, carbs: 0}}, entry()]), entry().nutrients);
});

test('search tolerates ё/е, case, punctuation and common food synonyms', () => {
  assert.ok(searchFoods('МЕД').some(item => item.id === 'honey'));
  assert.ok(searchFoods('тёмный шоколад').some(item => item.id === 'chocolate'));
  assert.ok(searchFoods('курица').some(item => item.id === 'chicken'));
  assert.ok(searchFoods('ГРЕЧНЕВАЯ, КАША').some(item => item.id === 'buckwheat'));
  assert.deepEqual(searchFoods('макароны сухие').map(item => item.id), ['pasta-dry']);
  assert.deepEqual(searchFoods('паста готовые').map(item => item.id), ['pasta']);
  assert.deepEqual(searchFoods('картошка сырая').map(item => item.id), ['potato-raw']);
  assert.equal(searchFoods('Несуществующийпродукт').length, 0);
  assert.equal(searchFoods('').length, FOODS.length);
});

test('local dates use the local day, including an offset that crosses UTC midnight', () => {
  const old = process.env.TZ;
  process.env.TZ = 'Pacific/Kiritimati';
  try {
    const date = new Date(2026, 0, 1, 0, 5);
    assert.ok(date.toISOString().startsWith('2025-12-31'));
    assert.equal(localDate(date), '2026-01-01');
  } finally {
    if (old === undefined) delete process.env.TZ;
    else process.env.TZ = old;
  }
  assert.throws(() => localDate(new Date(NaN)), RangeError);
});

test('validation checks real calendar dates, leap years and valid meal IDs', () => {
  assert.equal(validateEntry(entry()), true);
  assert.equal(validateEntry(entry({date: '2024-02-29'})), true);
  assert.equal(validateEntry(entry({date: '2000-02-29'})), true);
  for (const date of ['2026-02-29', '1900-02-29', '2026-04-31', '2026-13-01', '2026-00-01', '2026-01-00', '0000-01-01', '03.12.2026']) {
    assert.equal(validateEntry(entry({date})), false, date);
  }
  assert.equal(validateEntry(entry({meal: 'unknown'})), false);
});

test('import validation rejects out-of-range numbers and malformed records', () => {
  for (const grams of [0, -1, NaN, Infinity, 10001, '100']) {
    assert.equal(validateEntry(entry({grams})), false);
  }
  for (const field of ['kcal', 'protein', 'fat', 'carbs']) {
    for (const value of [-1, NaN, Infinity, '12', 100001]) {
      assert.equal(validateEntry(entry({nutrients: {...entry().nutrients, [field]: value}})), false);
    }
  }
  assert.equal(validateEntry(entry({name: ' '})), false);
  assert.equal(validateEntry(entry({name: 'а'.repeat(161)})), false);
  assert.equal(validateEntry(entry({id: ''})), false);
  assert.equal(validateEntry(entry({source: 'invented'})), false);
  assert.equal(validateEntry(null), false);
  assert.equal(validateEntry([]), false);
});

test('zero-calorie entries are valid and no personal calorie target is implied', () => {
  assert.equal(validateEntry(entry({name: 'Вода', nutrients: {kcal: 0, protein: 0, fat: 0, carbs: 0}})), true);
  assert.equal(Object.hasOwn(FOOD_SOURCE, 'calorieGoal'), false);
});

test('fiber and sugars scale in grams, while sodium scales in milligrams', () => {
  const scaled = nutrientsFor(food('rice'), 37.5);
  close(scaled.fiber, 0.15);
  close(scaled.sugar, 0.01875);
  close(scaled.sodium, 0.375);
  const toast = nutrientsFor(food('bread'), 40);
  close(toast.sodium, 182);
  close(toast.fiber, 2.4);
});

test('missing source measurements remain null instead of appearing as zero', () => {
  assert.equal(food('tofu').sugar, null);
  assert.equal(nutrientsFor(food('tofu'), 150).sugar, null);
  assert.equal(nutrientsFor(food('tofu'), 0).sugar, null);
  const manual = {kcal: 100, protein: 3, fat: 2, carbs: 18};
  assert.deepEqual(nutrientsFor(manual, 50), {
    kcal: 50, protein: 1.5, fat: 1, carbs: 9, fiber: null, sugar: null, sodium: null
  });
});

test('one unknown optional measurement propagates to its total, in either order', () => {
  const known = entry();
  const unknownSugar = entry({nutrients: nutrientsFor(food('tofu'), 100)});
  for (const entries of [[known, unknownSugar], [unknownSugar, known]]) {
    const total = sumNutrition(entries);
    assert.equal(total.sugar, null);
    close(total.fiber, 2.9);
    close(total.sodium, 15.5);
    close(total.kcal, 339);
  }
  const legacy = entry({nutrients: {kcal: 10, protein: 1, fat: 0, carbs: 2}});
  const combined = sumNutrition([known, legacy]);
  assert.equal(combined.fiber, null);
  assert.equal(combined.sugar, null);
  assert.equal(combined.sodium, null);
  assert.equal(combined.kcal, 205);
  assert.deepEqual(sumNutrition([]), {kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0, sugar: 0, sodium: 0});
});

test('optional nutrients permit missing/null values but reject invalid input', () => {
  for (const key of ['fiber', 'sugar', 'sodium']) {
    assert.equal(validateEntry(entry({nutrients: {...entry().nutrients, [key]: null}})), true);
    assert.equal(validateEntry(entry({nutrients: {...entry().nutrients, [key]: undefined}})), true);
    for (const value of [-1, NaN, Infinity, '0', 1000001]) {
      assert.equal(validateEntry(entry({nutrients: {...entry().nutrients, [key]: value}})), false);
    }
  }
});
