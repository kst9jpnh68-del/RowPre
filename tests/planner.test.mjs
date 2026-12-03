import test from 'node:test';
import assert from 'node:assert/strict';
import { estimatePlan, buildExampleMenu, sanitizeSavedProfile, ACTIVITY_LEVELS } from '../planner.js';
import { FOODS, nutrientsFor, sumNutrition } from '../nutrition.js';
import { recipeFor, recipeIngredients, recipeNutrition } from '../recipes.js';

const profile = (overrides = {}) => ({
  age: 35, heightCm: 180, currentKg: 80, targetKg: 74,
  sex: 'male', activity: 'light', mode: 'lose',
  pregnancyBreastfeeding: false, confirmed: true, vegetarian: false,
  ...overrides
});
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
const keys = ['kcal', 'protein', 'fat', 'carbs', 'fiber', 'sugar', 'sodium'];

test('known adult formula uses current weight, chosen sex and PAL with an optional 10% scenario', () => {
  const result = estimatePlan(profile());
  assert.equal(result.ok, true);
  close(result.restingKcal, 1755);
  close(result.maintenanceExact, 2808);
  assert.equal(result.maintenanceKcal, 2800);
  close(result.scenarioExact, 2527.2);
  assert.equal(result.calorieGoal, 2550);
  assert.equal(result.deficitPercent, 10);
  assert.equal(result.canApply, true);
  assert.equal('goalDate' in result, false);
  assert.equal('weeklyLoss' in result, false);
});

test('maintain mode uses no deficit and does not require a target weight', () => {
  const result = estimatePlan(profile({ mode: 'maintain', targetKg: null, sex: 'female', deficitPercent: null }));
  assert.equal(result.ok, true);
  close(result.restingKcal, 1589);
  assert.equal(result.deficitPercent, 0);
  assert.equal(result.calorieGoal, result.maintenanceKcal);
});

test('minors get no adult estimate even when other required fields are missing', () => {
  for (const age of [1, 13, 17, 17.9]) {
    const result = estimatePlan({ age });
    assert.equal(result.code, 'under-18');
    assert.equal(result.calorieGoal, null);
    assert.equal(result.currentBmi, null);
    assert.equal(result.restingKcal, null);
    assert.equal(result.canApply, false);
  }
});

test('pregnancy/breastfeeding does not receive targets in either mode', () => {
  for (const mode of ['lose', 'maintain']) {
    const result = estimatePlan(profile({ mode, pregnancyBreastfeeding: true }));
    assert.equal(result.code, 'pregnancy-breastfeeding');
    assert.equal(result.calorieGoal, null);
    assert.equal(result.maintenanceKcal, null);
  }
});

test('current or requested low BMI blocks the scenario without returning a target', () => {
  for (const overrides of [{ currentKg: 55, targetKg: 52 }, { targetKg: 55 }, { mode: 'maintain', currentKg: 55 }]) {
    const result = estimatePlan(profile(overrides));
    assert.equal(result.code, 'underweight');
    assert.equal(result.canApply, false);
    assert.equal(result.calorieGoal, null);
  }
});

test('loss target must be strictly lower than current weight', () => {
  for (const targetKg of [80, 90]) {
    const result = estimatePlan(profile({ targetKg }));
    assert.equal(result.code, 'target-not-lower');
    assert.equal(result.calorieGoal, null);
  }
});

test('missing choices, nonfinite inputs and impossible values are rejected', () => {
  for (const overrides of [
    { age: NaN }, { age: 35.5 }, { heightCm: Infinity }, { currentKg: -1 }, { currentKg: '80' },
    { sex: '' }, { sex: 'unspecified' }, { activity: '' }, { activity: 'random' },
    { mode: '' }, { targetKg: null }, { pregnancyBreastfeeding: 'false' },
    { deficitPercent: 0 }, { deficitPercent: 50 }, { deficitPercent: NaN }
  ]) {
    const result = estimatePlan(profile(overrides));
    assert.equal(result.code, 'invalid', JSON.stringify(overrides));
    assert.equal(result.canApply, false);
    assert.equal(result.calorieGoal, null);
  }
});

test('confirmation is required before calculating any default reduction', () => {
  for (const confirmed of [false, undefined, 'true', 1]) {
    const result = estimatePlan(profile({ confirmed }));
    assert.equal(result.code, 'unconfirmed');
    assert.equal(result.deficitPercent, null);
    assert.equal(result.maintenanceKcal, null);
  }
});

test('exceptional inputs are outside this simple model rather than silently clamped', () => {
  for (const overrides of [{ age: 18 }, { age: 79 }, { heightCm: 240, currentKg: 140, targetKg: 130 }, { currentKg: 260, targetKg: 240 }]) {
    assert.equal(estimatePlan(profile(overrides)).code, 'outside-scope');
  }
});

test('low-energy scenarios are stopped, including when display rounding crosses the boundary', () => {
  const low = estimatePlan(profile({ age: 70, heightCm: 145, currentKg: 40, targetKg: 39, sex: 'female', activity: 'low' }));
  assert.equal(low.code, 'low-energy');
  assert.equal(low.calorieGoal, null);
  const roundedLow = estimatePlan(profile({ age: 50, heightCm: 150, currentKg: 44.175, targetKg: 42, sex: 'female', activity: 'low' }));
  assert.equal(roundedLow.code, 'low-energy');
});

test('activity and optional reduction are deliberate inputs, not inferred defaults', () => {
  assert.deepEqual(ACTIVITY_LEVELS.map(level => level.pal), [1.4, 1.6, 1.8, 2]);
  const five = estimatePlan(profile({ deficitPercent: 5 }));
  const fifteen = estimatePlan(profile({ deficitPercent: 15 }));
  assert.ok(five.calorieGoal > fifteen.calorieGoal);
  close(five.scenarioExact, 2808 * 0.95);
  close(fifteen.scenarioExact, 2808 * 0.85);
});

test('example day uses four real recipes and recomputes nutrition from exactly their ingredients', () => {
  for (const calorieGoal of [1250, 1800, 2550, 4500]) {
    const menu = buildExampleMenu(calorieGoal);
    assert.equal(menu.meals.length, 4);
    assert.deepEqual(menu.meals.map(meal => meal.id), ['breakfast', 'lunch', 'dinner', 'snack']);
    assert.ok(Math.abs(menu.total.kcal - calorieGoal) / calorieGoal < 0.01);
    assert.ok(menu.total.kcal > 1200);
    const allItems = [];
    for (const meal of menu.meals) {
      assert.ok(recipeFor(meal.recipeId));
      assert.deepEqual(meal.items.map(({ foodId, grams }) => ({ foodId, grams })), recipeIngredients(meal.recipeId, meal.servings));
      const recipeTotal = recipeNutrition(meal.recipeId, meal.servings);
      for (const key of keys) close(meal.nutrients[key], recipeTotal[key]);
      for (const item of meal.items) {
        const food = FOODS.find(food => food.id === item.foodId);
        assert.equal(item.fdcId, food.fdcId);
        assert.deepEqual(item.nutrients, nutrientsFor(food, item.grams));
        allItems.push(item);
      }
    }
    const recomputed = sumNutrition(allItems);
    for (const key of keys) close(menu.total[key], recomputed[key]);
    assert.ok(allItems.some(item => item.foodId === 'olive-oil'));
    assert.ok(allItems.some(item => item.foodId === 'broccoli'));
    assert.ok(allItems.some(item => item.foodId === 'buckwheat'));
    assert.ok(menu.allergens.includes('Рыба'));
  }
});

test('vegetarian swaps exclude meat/fish and keep missing tofu sugar unknown', () => {
  const menu = buildExampleMenu(2000, true);
  const ids = menu.meals.flatMap(meal => meal.items.map(item => item.foodId));
  for (const id of ['chicken', 'turkey', 'salmon', 'tuna']) assert.equal(ids.includes(id), false);
  assert.ok(ids.includes('tofu'));
  assert.ok(ids.includes('lentils'));
  assert.ok(menu.allergens.includes('Соя'));
  assert.equal(menu.total.sugar, null);
  assert.ok(menu.total.fiber > 0);
  assert.ok(menu.total.sodium > 0);
});

test('invalid menu energy and malformed saved state cannot produce an accepted plan', () => {
  for (const value of [0, -1, 1200, 4501, NaN, Infinity, '2000']) assert.throws(() => buildExampleMenu(value));
  assert.throws(() => buildExampleMenu(2000, 'yes'));
  assert.equal(sanitizeSavedProfile(null), null);
  assert.equal(sanitizeSavedProfile([]), null);
  const saved = sanitizeSavedProfile({ ...profile(), confirmed: true, script: '<script>', calorieGoal: 500 });
  assert.equal(saved.confirmed, false);
  assert.equal('script' in saved, false);
  assert.equal('calorieGoal' in saved, false);
  assert.equal(estimatePlan(saved).code, 'unconfirmed');
  assert.equal(sanitizeSavedProfile({ sex: 'invalid', activity: 'random', age: Infinity }).sex, '');
});
