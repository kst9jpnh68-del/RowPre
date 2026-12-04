import { FOODS, nutrientsFor, sumNutrition } from './nutrition.js?v=20261204-photo2';

/** Original Caloria recipes. Reference nutrition always comes from the same
 * weighed, edible ingredients used in the diary and example meal planner.
 * Cooked ingredients are weighed after cooking: there is no guessed raw/cooked
 * conversion. Preparation times are approximate and do not replace temperature.
 * Food safety source: https://www.foodsafety.gov/food-safety-charts/safe-minimum-internal-temperatures
 */
const ingredient = (foodId, grams) => Object.freeze({ foodId, grams });
const recipe = value => Object.freeze({ ...value, ingredients: Object.freeze(value.ingredients.map(([id, grams]) => ingredient(id, grams))), steps: Object.freeze(value.steps), allergens: Object.freeze(value.allergens || []) });

export const RECIPES = Object.freeze([
  recipe({
    id: 'oatmeal-banana', title: 'Овсянка с бананом и йогуртом', meal: 'breakfast', minutes: 15, tag: 'Мягкое утро', emoji: '🥣', tone: 'gold', vegetarian: true,
    description: 'Тёплая овсянка, прохладный йогурт и хрустящий миндаль.',
    ingredients: [['oatmeal',250],['yogurt',150],['banana',100],['almonds',15]],
    steps: ['Свари овсяные хлопья на воде по инструкции на упаковке, без масла и сахара. Взвесь готовую кашу — нужное количество указано в ингредиентах.', 'Очисти банан и нарежь мякоть кружочками. Крупно поруби миндаль.', 'Дай каше немного остыть. Выложи сверху натуральный йогурт, банан и миндаль.'],
    note: 'Для расчёта используется готовая овсяная каша на воде и йогурт 2%. Молоко, мёд и другие добавки нужно внести отдельно.', allergens: ['Молоко','Миндаль','Овёс: возможен глютен']
  }),
  recipe({
    id: 'chicken-buckwheat', title: 'Курица с гречкой и салатом', meal: 'lunch', minutes: 35, tag: 'На каждый день', emoji: '🍽️', tone: 'sage', vegetarian: false,
    description: 'Сочная грудка, рассыпчатая гречка и свежие овощи.',
    ingredients: [['chicken',150],['buckwheat',180],['tomato',150],['cucumber',100],['olive-oil',10]],
    steps: ['Разогрей духовку до 190 °C. Запеки куриную грудку без кожи на пергаменте, без дополнительного масла. Проверь пищевым термометром: в самой толстой части должно быть не менее 74 °C.', 'Пока готовится курица, отвари гречку на воде по инструкции на упаковке. Отмерь указанные количества уже готовых гречки и грудки.', 'Вымой огурец и помидор, нарежь и заправь отмеренным оливковым маслом. Выложи на тарелку рядом с тёплой гречкой и курицей.'],
    note: 'Вес курицы и гречки указан после приготовления. Всё масло из списка включено в расчёт; дополнительный соус или заправку добавь отдельно.', allergens: []
  }),
  recipe({
    id: 'salmon-potato', title: 'Лосось с картофелем и брокколи', meal: 'dinner', minutes: 30, tag: 'Спокойный вечер', emoji: '🐟', tone: 'peach', vegetarian: false,
    description: 'Запечённая рыба и простые гарниры с оливковым маслом.',
    ingredients: [['salmon',140],['potato',220],['broccoli',180],['olive-oil',8]],
    steps: ['Очисти картофель и отвари до мягкости. Брокколи раздели на соцветия, вымой и отвари в отдельной воде до желаемой мягкости.', 'Запеки лосось на пергаменте при 190 °C, без дополнительного масла. Проверь внутреннюю температуру: не менее 63 °C в самой толстой части.', 'Отмерь нужный вес готовой рыбы, картофеля и брокколи. Выложи на тарелку и добавь отмеренное оливковое масло.'],
    note: 'Рыба, картофель и брокколи взвешиваются после приготовления. Если используешь другую рыбу, замени продукт в составе блюда.', allergens: ['Рыба']
  }),
  recipe({
    id: 'cottage-berries', title: 'Творог с ягодами и тостом', meal: 'snack', minutes: 5, tag: 'Пять минут для себя', emoji: '🫐', tone: 'berry', vegetarian: true,
    description: 'Зернёный творог, свежая голубика и цельнозерновой тост.',
    ingredients: [['cottage',150],['blueberry',100],['bread',40]],
    steps: ['Вымой голубику и обсуши. Отмерь зернёный творог и выложи в миску.', 'Подрумянь цельнозерновой хлеб в тостере или на сухой сковороде.', 'Добавь ягоды к творогу. Подавай с тостом; его можно есть отдельно или выложить часть творога сверху.'],
    note: 'Здесь используется зернёный творог 2%, а не обычный плотный творог. Для своей марки точнее внести данные с упаковки. Хлеб взвешивается до подсушивания.', allergens: ['Молоко','Пшеница / глютен']
  }),
  recipe({
    id: 'lentil-buckwheat', title: 'Гречка с чечевицей и салатом', meal: 'lunch', minutes: 30, tag: 'Растительный обед', emoji: '🌿', tone: 'sage', vegetarian: true,
    description: 'Два простых гарнира, свежий салат и оливковая заправка.',
    ingredients: [['lentils',200],['buckwheat',180],['tomato',150],['cucumber',100],['olive-oil',10]],
    steps: ['Промой чечевицу и гречку. Отвари их отдельно по инструкциям на упаковках, без масла. При необходимости слей оставшуюся воду.', 'Вымой помидор и огурец. Нарежь салат и заправь отмеренным оливковым маслом.', 'Взвесь готовые чечевицу и гречку по списку ингредиентов. Перемешай их в миске или подай рядом, дополни свежим салатом.'],
    note: 'Вес крупы и чечевицы указан в готовом виде. У консервированной чечевицы может отличаться содержание натрия: проверь этикетку.', allergens: []
  }),
  recipe({
    id: 'tofu-potato', title: 'Тофу с картофелем и брокколи', meal: 'dinner', minutes: 30, tag: 'Растительный ужин', emoji: '🥦', tone: 'sage', vegetarian: true,
    description: 'Нежный картофель, брокколи и золотистый тофу.',
    ingredients: [['tofu',180],['potato',220],['broccoli',180],['olive-oil',8]],
    steps: ['Очисти и отвари картофель. Брокколи вымой и отвари отдельно до желаемой мягкости. Взвесь готовые овощи по списку.', 'Слей жидкость с тофу, взвесь нужную порцию и нарежь кубиками. Разогрей антипригарную сковороду с отмеренным маслом.', 'Прогрей тофу на среднем огне, аккуратно переворачивая, до лёгкой золотистой корочки. Подай с картофелем и брокколи, сохранив всё отмеренное масло в порции.'],
    note: 'Тофу взвешивается перед обжариванием, овощи — после варки. Для тофу в справочнике нет значения сахаров, поэтому показатель отмечен прочерком.', allergens: ['Соя']
  }),
  recipe({
    id: 'salmon-quinoa', title: 'Боул с лососем и киноа', meal: 'lunch', minutes: 30, tag: 'Вдохновение Caloria', emoji: '🥑', tone: 'peach', vegetarian: false,
    description: 'Тёплая киноа, лосось, спелое авокадо и хрустящие овощи.',
    ingredients: [['salmon',130],['quinoa',150],['avocado',50],['cucumber',100],['tomato',80]],
    steps: ['Промой киноа и отвари на воде по инструкции на упаковке. Взвесь готовую порцию.', 'Запеки лосось на пергаменте при 190 °C без масла. Доведи внутреннюю температуру минимум до 63 °C и отмерь готовую рыбу.', 'Вымой овощи, нарежь огурец и помидор. Взвесь мякоть авокадо без кожицы и косточки.', 'Выложи киноа на дно миски, рядом разложи овощи, авокадо и рыбу. Дополнительную заправку учти отдельно, если решишь её добавить.'],
    note: 'В базовом рецепте нет масла или соуса. Киноа и рыба указаны в готовом виде; авокадо — только съедобная мякоть.', allergens: ['Рыба']
  }),
  recipe({
    id: 'avocado-toast', title: 'Тосты с авокадо и яйцом', meal: 'breakfast', minutes: 15, tag: 'Несладкий завтрак', emoji: '🥑', tone: 'gold', vegetarian: true,
    description: 'Цельнозерновые тосты с кремовым авокадо и варёным яйцом.',
    ingredients: [['bread',70],['egg',100],['avocado',50],['tomato',100]],
    steps: ['Отвари яйца до полной готовности, чтобы белок и желток стали плотными. Остуди, очисти и взвесь без скорлупы.', 'Отмерь хлеб и подрумянь его в тостере. Мякоть авокадо разомни вилкой.', 'Вымой и нарежь помидор. Распредели авокадо по тостам, добавь нарезанное яйцо и подай с помидорами.'],
    note: 'Вес яйца указан без скорлупы, авокадо — без кожицы и косточки. Масло для обжаривания в расчёт не включено: тосты готовятся без него.', allergens: ['Яйца','Пшеница / глютен']
  }),
  recipe({
    id: 'tuna-chickpea', title: 'Салат с тунцом и нутом', meal: 'lunch', minutes: 10, tag: 'Собрать и наслаждаться', emoji: '🥗', tone: 'sage', vegetarian: false,
    description: 'Нут, тунец в собственном соку и много свежих овощей.',
    ingredients: [['tuna',120],['chickpeas',140],['cucumber',100],['tomato',100],['olive-oil',7]],
    steps: ['Возьми заранее сваренный нут. Слей жидкость с тунца в воде, затем взвесь рыбу и готовый нут по списку.', 'Вымой огурец и помидор, нарежь небольшими кусочками.', 'Соедини нут, овощи и тунец. Добавь отмеренное оливковое масло и аккуратно перемешай.'],
    note: 'Время указано для уже готового нута. Для консервированного нута и тунца конкретной марки уточни значения по этикетке; тунец в масле требует другого расчёта.', allergens: ['Рыба']
  }),
  recipe({
    id: 'tofu-rice', title: 'Рисовый боул с тофу', meal: 'dinner', minutes: 25, tag: 'Растительное разнообразие', emoji: '🥡', tone: 'gold', vegetarian: true,
    description: 'Рис, тёплая брокколи, хрустящая морковь и тофу.',
    ingredients: [['tofu',150],['rice',150],['broccoli',120],['carrot',60],['olive-oil',5]],
    steps: ['Отвари рис на воде без масла. Брокколи вымой и отвари отдельно. Взвесь готовые рис и брокколи.', 'Вымой и очисти морковь, натри её крупной соломкой. Слей жидкость с тофу и взвесь его перед обжариванием.', 'Нарежь тофу и прогрей на антипригарной сковороде с отмеренным оливковым маслом до лёгкой корочки.', 'Собери боул: рис, брокколи, сырая морковь и тофу. Если добавляешь соус, внеси его отдельным ингредиентом.'],
    note: 'Рис и брокколи взвешиваются после варки, морковь и тофу — до приготовления. Соевый соус не входит в базовый рецепт.', allergens: ['Соя']
  })
]);

const foodsById = new Map(FOODS.map(food => [food.id, food]));
export function recipeFor(id) { return RECIPES.find(item => item.id === id) || null; }
function resolve(value) {
  const found = typeof value === 'string' ? recipeFor(value) : RECIPES.find(item => item === value || item.id === value?.id);
  if (!found) throw new RangeError('Рецепт не найден.');
  return found;
}
export function recipeIngredients(value, servings = 1) {
  if (typeof servings !== 'number' || !Number.isFinite(servings) || servings < 0.1 || servings > 8) throw new RangeError('Выбери от 0,1 до 8 порций.');
  return resolve(value).ingredients.map(item => ({ foodId: item.foodId, grams: item.grams * servings }));
}
export function recipeNutrition(value, servings = 1) {
  return sumNutrition(recipeIngredients(value, servings).map(item => ({ nutrients: nutrientsFor(foodsById.get(item.foodId), item.grams) })));
}
export function recipeWeight(value, servings = 1) {
  return recipeIngredients(value, servings).reduce((total, item) => total + item.grams, 0);
}
