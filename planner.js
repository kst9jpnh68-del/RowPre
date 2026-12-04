/**
 * Optional adult planning estimates, never a diagnosis or a guaranteed outcome.
 * Mifflin–St Jeor estimates resting energy expenditure (REE), not a minimum
 * safe intake: https://pubmed.ncbi.nlm.nih.gov/2305711/ (original ages 19–78).
 * PAL range / 1.4 and 1.6 descriptions: https://www.niddk.nih.gov/bwp
 * The 1.8 / 2.0 descriptions are this app's simplified self-assessment choices.
 * Multiplying Mifflin REE by PAL is a simple approximation, NOT NIDDK's dynamic
 * Body Weight Planner and not a prediction of a date or rate of weight change.
 * Adult/pregnancy scope: https://www.niddk.nih.gov/health-information/weight-management/body-weight-planner
 * Low-energy diet scope: https://www.nice.org.uk/guidance/ng246/chapter/Physical-activity-and-diet
 * BMI screening: https://www.nhs.uk/health-assessment-tools/calculate-your-body-mass-index/calculate-bmi-for-adults
 * A chosen 5–15% reduction is an illustrative scenario, not a guideline or
 * a universally adequate prescription. >1,200 kcal does not imply adequacy.
 */
import { FOODS, MEALS, nutrientsFor, sumNutrition } from './nutrition.js?v=20261204-catalog1';
import { recipeFor, recipeIngredients } from './recipes.js?v=20261204-catalog1';

export const PLANNER_STORAGE_KEY = 'caloria-planner-v1';

export const ACTIVITY_LEVELS = Object.freeze([
  Object.freeze({ id: 'low', pal: 1.4, name: 'Мало движения', detail: 'Преимущественно сидя, мало повседневной активности · PAL 1,4' }),
  Object.freeze({ id: 'light', pal: 1.6, name: 'Немного активности', detail: 'В основном сидя, прогулки или умеренная активность хотя бы раз в неделю · PAL 1,6' }),
  Object.freeze({ id: 'active', pal: 1.8, name: 'Активный день', detail: 'Много движения в течение дня · упрощённая оценка PAL 1,8' }),
  Object.freeze({ id: 'very-active', pal: 2, name: 'Очень активный день', detail: 'Высокая повседневная нагрузка · упрощённая оценка PAL 2,0' })
]);

export const PLANNER_SOURCES = Object.freeze([
  Object.freeze({ title: 'Mifflin–St Jeor · исходная формула расхода в покое', url: 'https://pubmed.ncbi.nlm.nih.gov/2305711/' }),
  Object.freeze({ title: 'NIDDK · уровни физической активности PAL', url: 'https://www.niddk.nih.gov/bwp' }),
  Object.freeze({ title: 'NIDDK · ограничения взрослых калькуляторов', url: 'https://www.niddk.nih.gov/health-information/weight-management/body-weight-planner' }),
  Object.freeze({ title: 'NICE NG246 · низкоэнергетические рационы', url: 'https://www.nice.org.uk/guidance/ng246/chapter/Physical-activity-and-diet' }),
  Object.freeze({ title: 'NHS · применение и ограничения взрослого ИМТ', url: 'https://www.nhs.uk/health-assessment-tools/calculate-your-body-mass-index/calculate-bmi-for-adults' }),
  Object.freeze({ title: 'USDA FoodData Central · состав продуктов', url: 'https://fdc.nal.usda.gov/' })
]);

// Engineering boundaries for this simple consumer estimate, NOT biological
// limits or claims that everyone within them is represented in the study.
export const PLANNER_LIMITS = Object.freeze({
  ageMin: 19, ageMax: 78, heightMin: 120, heightMax: 230,
  weightMin: 35, weightMax: 250, bmiMin: 18.5, bmiMax: 50,
  menuMinExclusive: 1200, menuMax: 4500,
  deficitMin: 5, deficitMax: 15
});

const FOOD_BY_ID = new Map(FOODS.map(food => [food.id, food]));
const finite = value => typeof value === 'number' && Number.isFinite(value);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const round50 = value => Math.round(value / 50) * 50;
const fail = (code, message, errors = []) => ({
  ok: false, code, message, errors, canApply: false,
  restingKcal: null, maintenanceKcal: null, calorieGoal: null,
  deficitPercent: null, currentBmi: null, targetBmi: null
});

/**
 * Profile: {age, heightCm, currentKg, targetKg?, sex:'female'|'male',
 * activity:ACTIVITY_LEVELS.id, mode:'maintain'|'lose',
 * pregnancyBreastfeeding:boolean, confirmed:boolean, deficitPercent?,
 * vegetarian?:boolean}. No sex/activity/age/weight defaults are inferred.
 * Reductions are only calculated after explicit confirmation and 'lose'.
 * Returns a structured outcome; invalid or excluded profiles receive NO goal.
 */
export function estimatePlan(profile) {
  if (!record(profile)) return fail('invalid', 'Заполни данные для расчёта.');

  // Early gates cannot be bypassed by leaving another field blank. Do not
  // calculate or expose adult BMI/calorie targets for a child or adolescent.
  if (finite(profile.age) && profile.age > 0 && profile.age < 18) {
    return fail('under-18', 'До 18 лет приложение не рассчитывает цель снижения веса. Во время роста потребности меняются; обсудить питание можно с педиатром или диетологом. Дневник и рецепты остаются доступны.');
  }
  if (profile.pregnancyBreastfeeding === true) {
    return fail('pregnancy-breastfeeding', 'Во время беременности или грудного вскармливания этот расчёт не применяется. Подходящую цель лучше обсудить со специалистом; дневник и рецепты остаются доступны.');
  }

  const errors = [];
  if (!Number.isInteger(profile.age) || profile.age < 1 || profile.age > 120) errors.push({ field: 'age', message: 'Укажи возраст целым числом от 1 до 120 лет.' });
  if (!finite(profile.heightCm) || profile.heightCm < 50 || profile.heightCm > 260) errors.push({ field: 'heightCm', message: 'Проверь рост: нужны сантиметры.' });
  if (!finite(profile.currentKg) || profile.currentKg < 10 || profile.currentKg > 500) errors.push({ field: 'currentKg', message: 'Проверь текущий вес: нужны килограммы.' });
  if (profile.sex !== 'female' && profile.sex !== 'male') errors.push({ field: 'sex', message: 'Выбери вариант пола для формулы.' });
  const activity = ACTIVITY_LEVELS.find(item => item.id === profile.activity);
  if (!activity) errors.push({ field: 'activity', message: 'Выбери повседневную активность.' });
  if (profile.mode !== 'maintain' && profile.mode !== 'lose') errors.push({ field: 'mode', message: 'Выбери цель расчёта.' });
  if (typeof profile.pregnancyBreastfeeding !== 'boolean') errors.push({ field: 'pregnancyBreastfeeding', message: 'Проверь отметку о беременности и грудном вскармливании.' });
  if (profile.mode === 'lose' && (!finite(profile.targetKg) || profile.targetKg < 10 || profile.targetKg > 500)) errors.push({ field: 'targetKg', message: 'Укажи желаемый вес в килограммах.' });
  if (profile.deficitPercent != null && (!finite(profile.deficitPercent) || profile.deficitPercent < PLANNER_LIMITS.deficitMin || profile.deficitPercent > PLANNER_LIMITS.deficitMax)) errors.push({ field: 'deficitPercent', message: 'Для примера доступны значения от 5 до 15%.' });
  if (errors.length) return fail('invalid', 'Проверь отмеченные данные.', errors);
  if (profile.confirmed !== true) return fail('unconfirmed', 'Подтверди данные перед расчётом.');

  const currentBmi = profile.currentKg / (profile.heightCm / 100) ** 2;
  const targetBmi = profile.mode === 'lose' ? profile.targetKg / (profile.heightCm / 100) ** 2 : currentBmi;
  if (currentBmi < PLANNER_LIMITS.bmiMin || targetBmi < PLANNER_LIMITS.bmiMin) {
    return fail('underweight', 'Для введённого роста текущий или желаемый вес даёт ИМТ ниже 18,5. Приложение не предлагает ограничение калорий; индивидуальную цель стоит обсудить со специалистом. ИМТ — ориентир, а не диагноз.');
  }
  if (profile.mode === 'lose' && profile.targetKg >= profile.currentKg) {
    return fail('target-not-lower', 'В сценарии снижения желаемый вес должен быть меньше текущего. Если вес уже подходит, выбери поддержание.');
  }
  if (profile.age < PLANNER_LIMITS.ageMin || profile.age > PLANNER_LIMITS.ageMax ||
      profile.heightCm < PLANNER_LIMITS.heightMin || profile.heightCm > PLANNER_LIMITS.heightMax ||
      profile.currentKg < PLANNER_LIMITS.weightMin || profile.currentKg > PLANNER_LIMITS.weightMax ||
      currentBmi > PLANNER_LIMITS.bmiMax) {
    return fail('outside-scope', 'Эти параметры выходят за рамки простого расчёта Caloria. Здесь лучше использовать индивидуальную цель специалиста. Это ограничение калькулятора, а не оценка твоего здоровья.');
  }

  const restingKcal = 10 * profile.currentKg + 6.25 * profile.heightCm - 5 * profile.age + (profile.sex === 'male' ? 5 : -161);
  const maintenanceExact = restingKcal * activity.pal;
  const deficitPercent = profile.mode === 'lose' ? (profile.deficitPercent ?? 10) : 0;
  const scenarioExact = maintenanceExact * (1 - deficitPercent / 100);
  const calorieGoal = round50(scenarioExact);
  if (!finite(scenarioExact) || scenarioExact <= PLANNER_LIMITS.menuMinExclusive || calorieGoal <= PLANNER_LIMITS.menuMinExclusive) {
    return fail('low-energy', 'Получается низкоэнергетический рацион — 1 200 ккал в день или меньше. Caloria не создаёт такой план: он требует профессионального сопровождения. Более высокий результат тоже не гарантирует, что рацион подходит конкретному человеку.');
  }
  if (calorieGoal > PLANNER_LIMITS.menuMax) {
    return fail('outside-menu-range', 'Полученная оценка выходит за рамки готового меню. При высокой потребности в энергии рацион лучше подобрать индивидуально; свою цель можно задать в настройках.');
  }

  return {
    ok: true, code: 'ready', message: '', errors: [], canApply: true,
    mode: profile.mode, restingKcal, maintenanceExact,
    maintenanceKcal: round50(maintenanceExact), calorieGoal, scenarioExact,
    deficitPercent, currentBmi, targetBmi, activityPal: activity.pal,
    targetKg: profile.mode === 'lose' ? profile.targetKg : profile.currentKg,
    note: profile.mode === 'lose'
      ? 'Сценарий с выбранным уменьшением расчётной энергии. Это ориентир, а не индивидуальное назначение.'
      : 'Это приблизительный ориентир для поддержания текущего веса. Реальные потребности могут отличаться от расчёта.'
  };
}

const MENU_RECIPE_IDS = Object.freeze({
  regular: Object.freeze(['oatmeal-banana', 'chicken-buckwheat', 'salmon-potato', 'cottage-berries']),
  vegetarian: Object.freeze(['oatmeal-banana', 'lentil-buckwheat', 'tofu-potato', 'cottage-berries'])
});

/**
 * An example day assembled from the shared recipe catalogue. It never writes
 * consumption entries. All four recipes share a scale (to 0.01 serving), so
 * the recipe opened from the menu uses the exact same ingredient quantities.
 * Nutrition always comes from the actual ingredients; no totals are invented
 * to equal the requested energy. Unknown nutrients propagate as null.
 */
export function buildExampleMenu(calorieGoal, vegetarian = false) {
  if (!finite(calorieGoal) || calorieGoal <= PLANNER_LIMITS.menuMinExclusive || calorieGoal > PLANNER_LIMITS.menuMax) {
    throw new RangeError('Пример меню доступен для расчёта выше 1 200 и до 4 500 ккал.');
  }
  if (typeof vegetarian !== 'boolean') throw new TypeError('Укажи вариант меню.');
  const ids = vegetarian ? MENU_RECIPE_IDS.vegetarian : MENU_RECIPE_IDS.regular;
  const recipes = ids.map(id => {
    const recipe = recipeFor(id);
    if (!recipe) throw new RangeError(`В каталоге отсутствует рецепт: ${id}`);
    return recipe;
  });
  const baseEntries = recipes.flatMap(recipe => recipeIngredients(recipe).map(item => {
    const food = FOOD_BY_ID.get(item.foodId);
    if (!food || !finite(item.grams) || item.grams <= 0) throw new RangeError('Некорректный состав рецепта.');
    return { nutrients: nutrientsFor(food, item.grams) };
  }));
  const baseKcal = sumNutrition(baseEntries).kcal;
  if (!(baseKcal > 0)) throw new RangeError('Не найдена пищевая ценность меню.');
  const servings = Math.round(calorieGoal / baseKcal * 100) / 100;
  const meals = recipes.map((recipe, index) => {
    const meal = MEALS[index];
    const items = recipeIngredients(recipe, servings).map(item => {
      const food = FOOD_BY_ID.get(item.foodId);
      return { foodId: food.id, name: food.name, emoji: food.emoji, grams: item.grams, fdcId: food.fdcId, nutrients: nutrientsFor(food, item.grams) };
    });
    return {
      id: meal.id, name: meal.name, icon: meal.icon, recipeId: recipe.id,
      title: recipe.title, minutes: recipe.minutes, servings, items,
      nutrients: sumNutrition(items), allergens: [...(recipe.allergens || [])]
    };
  });
  const total = sumNutrition(meals);
  // Rounding servings must never silently cross the low-energy boundary.
  if (total.kcal <= PLANNER_LIMITS.menuMinExclusive) throw new RangeError('После округления порций меню слишком мало для этого расчёта.');
  return {
    calorieGoal, vegetarian, servings, meals, total,
    differenceKcal: total.kcal - calorieGoal,
    allergens: [...new Set(meals.flatMap(meal => meal.allergens))],
    note: 'Пример сочетаний на один день. Крупы, мясо, рыба и овощи с пометкой «варёный» или «запечённый» взвешиваются после приготовления. Масло уже учтено; дополнительную соль, соусы и напитки учитывай отдельно.'
  };
}

/** Persist only known profile fields; do not retain confirmation on reload. */
export function sanitizeSavedProfile(value) {
  if (!record(value)) return null;
  const profile = {};
  for (const key of ['age', 'heightCm', 'currentKg', 'targetKg', 'deficitPercent']) {
    profile[key] = finite(value[key]) ? value[key] : null;
  }
  profile.sex = ['female', 'male'].includes(value.sex) ? value.sex : '';
  profile.activity = ACTIVITY_LEVELS.some(item => item.id === value.activity) ? value.activity : '';
  profile.mode = ['maintain', 'lose'].includes(value.mode) ? value.mode : '';
  profile.vegetarian = value.vegetarian === true;
  profile.pregnancyBreastfeeding = value.pregnancyBreastfeeding === true;
  profile.confirmed = false;
  return profile;
}
