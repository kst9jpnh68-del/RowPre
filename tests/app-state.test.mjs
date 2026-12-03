import test from 'node:test';
import assert from 'node:assert/strict';
import {sanitizeState, scaleNutrients, isCalendarDate, recipeToDraft, getAppSnapshot} from '../app.js';
import {RECIPES, recipeIngredients, recipeNutrition} from '../recipes.js';

const nutrition = {kcal: 130, protein: 2.69, fat: 0.28, carbs: 28.17, fiber: .4, sugar: null, sodium: 1};
const entry = overrides => ({id:'entry-1',name:'Рис',date:'2026-12-03',meal:'lunch',grams:100,nutrients:{...nutrition},source:'database',...overrides});
const state = overrides => ({version:2,entries:[entry()],settings:{name:'',calorieGoal:null},water:{'2026-12-03':250},...overrides});
const close = (actual,expected) => assert.ok(Math.abs(actual-expected)<1e-10, `${actual} != ${expected}`);

test('safe state round trip preserves measured amounts, nullable extras and an optional goal',()=>{
  const original=state();
  original.entries[0].grams=37.5;
  original.entries[0].nutrients=scaleNutrients(nutrition,.375);
  const saved=sanitizeState(JSON.parse(JSON.stringify(original)),{strict:true});
  close(saved.entries[0].nutrients.protein,1.00875);
  assert.equal(saved.entries[0].nutrients.sugar,null);
  assert.equal(saved.settings.calorieGoal,null);
  assert.equal(saved.water['2026-12-03'],250);
  saved.entries[0].nutrients.kcal=1;
  assert.notEqual(original.entries[0].nutrients.kcal,1);
});

test('weight scaling includes all nutrients and does not invent missing measurements',()=>{
  const scaled=scaleNutrients(nutrition,2.5);
  assert.deepEqual(scaled,{kcal:325,protein:6.725,fat:.7000000000000001,carbs:70.42500000000001,fiber:1,sugar:null,sodium:2.5});
  const back=scaleNutrients(scaled,.4);
  for(const key of ['kcal','protein','fat','carbs','fiber','sodium'])close(back[key],nutrition[key]);
  for(const ratio of [-1,NaN,Infinity,'2'])assert.throws(()=>scaleNutrients(nutrition,ratio));
  assert.throws(()=>scaleNutrients(nutrition,1e308));
});

test('strict import rejects invalid records instead of quietly replacing a valid diary',()=>{
  for(const invalid of [entry({grams:0}),entry({date:'2026-02-29'}),entry({meal:'invalid'}),entry({nutrients:{...nutrition,protein:-1}}),entry({photo:'javascript:alert(1)'})]){
    assert.throws(()=>sanitizeState(state({entries:[entry(),invalid]}),{strict:true}));
  }
  assert.throws(()=>sanitizeState(state({entries:[entry(),entry()]}),{strict:true}));
  assert.throws(()=>sanitizeState(state({settings:{name:'',calorieGoal:NaN}}),{strict:true}));
  assert.throws(()=>sanitizeState(state({water:{'2026-02-30':250}}),{strict:true}));
  assert.throws(()=>sanitizeState({...state(),version:1},{strict:true}));
});

test('recovery retains valid data while dropping corrupted records and invalid settings',()=>{
  const recovered=sanitizeState(state({entries:[entry(),entry({id:'broken',grams:-1})],settings:{name:'Anna',calorieGoal:-1},water:{'2026-12-03':500,'bad-date':500}}));
  assert.equal(recovered.entries.length,1);
  assert.deepEqual(recovered.settings,{name:'Anna',calorieGoal:null});
  assert.deepEqual(recovered.water,{'2026-12-03':500});
});

test('external fields and unsafe photo locations never enter persistent state',()=>{
  const raw=JSON.parse(JSON.stringify(state()));
  raw.apiKey='do-not-store';raw.settings.token='do-not-store';raw.entries[0].html='<script>bad()</script>';
  const saved=sanitizeState(raw,{strict:true});
  assert.equal(Object.hasOwn(saved,'apiKey'),false);
  assert.equal(Object.hasOwn(saved.settings,'token'),false);
  assert.equal(Object.hasOwn(saved.entries[0],'html'),false);
  for(const photo of ['https://example.test/a.jpg','data:image/svg+xml;base64,PHN2Zz4=','data:image/jpeg;base64,'+'A'.repeat(200001)])assert.throws(()=>sanitizeState(state({entries:[entry({photo})]}),{strict:true}));
  const name='<img src=x onerror=alert(1)>';
  assert.equal(sanitizeState(state({entries:[entry({name})]}),{strict:true}).entries[0].name,name);
});

test('calendar validation includes leap-century and malformed date boundaries',()=>{
  for(const date of ['2000-02-29','2024-02-29','2026-12-03'])assert.equal(isCalendarDate(date),true);
  for(const date of ['1900-02-29','2026-02-29','2026-04-31','2026-00-01','0000-01-01','2026-1-01',null])assert.equal(isCalendarDate(date),false);
});

test('recipe bridge computes actual portion nutrition from catalog IDs, not supplied claims',()=>{
  const recipe=recipeToDraft({name:'Рис с курицей',ingredients:[{foodId:'rice',grams:150,kcal:1},{foodId:'chicken',grams:150}]});
  assert.equal(recipe.name,'Рис с курицей');
  assert.equal(recipe.items.length,2);
  close(recipe.items.reduce((sum,item)=>sum+item.nutrients.kcal,0),442.5);
  assert.ok(recipe.items.every(item=>item.source==='database'));
  assert.equal(recipe.photo,undefined);
});

test('recipe bridge refuses unknown foods, oversized quantities and untrusted images',()=>{
  for(const recipe of [{name:'a',ingredients:[]},{name:'a',ingredients:[{foodId:'unknown',grams:100}]},{name:'a',ingredients:[{foodId:'rice',grams:'100'}]},{name:'a',ingredients:[{foodId:'rice',grams:6000},{foodId:'chicken',grams:6000}]},{name:'a',ingredients:[{foodId:'rice',grams:100}],photo:'https://example.test/image.jpg'}])assert.throws(()=>recipeToDraft(recipe));
});

test('every real recipe can prepare a draft at minimum, planner and maximum servings',()=>{
  for (const recipe of RECIPES) for (const servings of [.1,.25,.35,1,1.37,8]) {
    const prepared=recipeToDraft({name:recipe.title,ingredients:recipeIngredients(recipe,servings)});
    const expected=recipeNutrition(recipe,servings);
    for (const key of ['kcal','protein','fat','carbs']) close(prepared.items.reduce((sum,item)=>sum+item.nutrients[key],0),expected[key]);
    assert.ok(prepared.items.every(item=>item.grams>0));
  }
});

test('recipe bridge accepts only the four optional meal identifiers',()=>{
  const recipe={name:'Рис',ingredients:[{foodId:'rice',grams:100}]};
  for(const meal of ['breakfast','lunch','dinner','snack'])assert.equal(recipeToDraft({...recipe,meal}).meal,meal);
  assert.equal(Object.hasOwn(recipeToDraft(recipe),'meal'),false);
  for(const meal of ['unknown','',null,1])assert.throws(()=>recipeToDraft({...recipe,meal}));
});

test('importing core logic alone starts no browser state or invented records',()=>{
  assert.equal(getAppSnapshot(),null);
});
