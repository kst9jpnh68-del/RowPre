import test from 'node:test';
import assert from 'node:assert/strict';
import { RECIPES, recipeFor, recipeIngredients, recipeNutrition, recipeWeight } from '../recipes.js';
import { FOODS, nutrientsFor, sumNutrition } from '../nutrition.js';

test('all recipes reference real foods and have complete cooking instructions', () => {
  assert.equal(new Set(RECIPES.map(recipe => recipe.id)).size,RECIPES.length);
  for (const recipe of RECIPES) {
    assert.ok(recipe.title && recipe.note && recipe.steps.length >= 3);
    assert.ok(recipe.ingredients.every(item => FOODS.some(food => food.id === item.foodId) && item.grams > 0));
    assert.ok(recipeWeight(recipe,8) <= 10000);
  }
});
test('recipe nutrition uses unrounded catalog ingredient values', () => {
  const expected = sumNutrition(recipeFor('chicken-buckwheat').ingredients.map(item => ({nutrients:nutrientsFor(FOODS.find(food => food.id===item.foodId),item.grams)})));
  assert.deepEqual(recipeNutrition('chicken-buckwheat'),expected);
  const doubled = recipeNutrition('chicken-buckwheat',2);
  for (const key of Object.keys(expected)) assert.ok(Math.abs(doubled[key]-expected[key]*2)<1e-8);
});
test('planner-sized portions keep matching ingredients, weight, and nutrition', () => {
  const count = 0.87;
  const ingredients = recipeIngredients('salmon-potato',count);
  assert.equal(ingredients.reduce((sum,item)=>sum+item.grams,0),recipeWeight('salmon-potato',count));
  assert.ok(Math.abs(recipeNutrition('salmon-potato',count).kcal/recipeNutrition('salmon-potato').kcal-count)<1e-10);
});
test('missing tofu sugars stay unknown rather than becoming zero', () => {
  assert.equal(recipeNutrition('tofu-potato').sugar,null);
  assert.equal(recipeNutrition('tofu-rice',2).sugar,null);
});
test('invalid recipes and invalid servings cannot produce misleading totals', () => {
  for (const count of [NaN,Infinity,-1,0,0.09,9,'2']) assert.throws(()=>recipeIngredients('salmon-potato',count));
  assert.equal(recipeFor('missing'),null);
  assert.throws(()=>recipeNutrition('missing'));
  assert.throws(()=>recipeIngredients({id:'missing'}));
});
