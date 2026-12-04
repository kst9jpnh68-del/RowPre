import { FOODS, MEALS, normalizeFoodQuery } from './nutrition.js?v=20261204-catalog1';
import { RECIPES, recipeFor, recipeIngredients, recipeNutrition, recipeWeight } from './recipes.js?v=20261204-catalog1';

const fmt = (value, digits = 1) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: digits }).format(value);
const el = (tag, className = '', text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
const button = (text, className, action) => { const node = el('button', className, text); node.type = 'button'; if (action) node.addEventListener('click', action); return node; };
const meals = new Map(MEALS.map(meal => [meal.id, meal.name]));
const foods = new Map(FOODS.map(food => [food.id, food]));
let openedRecipe = null, servings = 1, filter = 'all';

const page = el('section', 'page');
page.id = 'page-recipes'; page.hidden = true; page.setAttribute('aria-labelledby', 'recipes-title');
page.innerHTML = `
  <div class="page-heading"><h1 id="recipes-title">Рецепты</h1><button class="button secondary" data-page="plan">Мой план питания</button></div>
  <label class="search-field recipe-search-field">
    <svg class="icon" aria-hidden="true"><use href="#i-search"/></svg>
    <input id="recipe-search" type="search" placeholder="Название блюда или ингредиент" aria-label="Найти рецепт по названию или ингредиенту" autocomplete="off">
  </label>
  <div class="recipe-filter-row" role="group" aria-label="Фильтры рецептов"></div>
  <p class="sr-only" id="recipe-count" role="status"></p>
  <div class="recipe-grid" id="recipe-grid"></div>
  <p class="fine-print recipe-catalog-note">КБЖУ рассчитаны по ингредиентам из справочника USDA. Это ориентир: конкретный продукт, его состав и приготовление могут изменить значения.</p>`;
document.getElementById('main').append(page);
const recipeSearch = page.querySelector('#recipe-search');
const recipeSearchText = new Map(RECIPES.map(item => {
  const ingredients = item.ingredients.map(({foodId}) => {
    const food = foods.get(foodId);
    return `${food.name} ${food.aliases || ''}`;
  });
  return [item.id, normalizeFoodQuery([item.title, ...ingredients].join(' '))];
}));
recipeSearch.addEventListener('input', renderList);

const filters = [['all','Все рецепты'],['breakfast','Завтраки'],['lunch','Обеды'],['dinner','Ужины'],['snack','Перекусы'],['vegetarian','Без мяса и рыбы']];
for (const [id,label] of filters) {
  const control = button(label, `chip ${id === filter ? 'active' : ''}`, () => { filter = id; renderList(); });
  control.dataset.recipeFilter = id; control.setAttribute('aria-pressed', String(id === filter)); page.querySelector('.recipe-filter-row').append(control);
}

function card(item) {
  const nutrition = recipeNutrition(item);
  const control = button('', 'recipe-card', () => openRecipe(item.id));
  control.setAttribute('aria-label', `${item.title}. ${Math.round(nutrition.kcal)} ккал на порцию. Открыть рецепт.`);
  const art = el('div', `recipe-art tone-${item.tone}`);
  if (item.id === 'salmon-quinoa') { const image = el('img'); image.src = './assets/food-hero.png'; image.alt = ''; image.loading = 'lazy'; art.append(image); }
  else { const emoji = el('span','recipe-art-emoji',item.emoji); emoji.setAttribute('aria-hidden','true'); art.append(emoji); }
  art.append(el('span','recipe-time',`≈ ${item.minutes} мин`));
  const body = el('div','recipe-card-content'); body.append(el('span','recipe-eyebrow',item.tag), el('h3','',item.title), el('p','recipe-card-description',item.description));
  const line = el('div','recipe-macro-line'); line.append(el('strong','',`${fmt(nutrition.kcal,0)} ккал`),el('span','',`Б ${fmt(nutrition.protein,0)} · Ж ${fmt(nutrition.fat,0)} · У ${fmt(nutrition.carbs,0)}`));
  body.append(line,el('div','recipe-card-footer',`${meals.get(item.meal)} · на 1 порцию`)); control.append(art,body); return control;
}
function renderList() {
  page.querySelectorAll('[data-recipe-filter]').forEach(control => { const active = control.dataset.recipeFilter === filter; control.classList.toggle('active',active); control.setAttribute('aria-pressed',String(active)); });
  const terms = normalizeFoodQuery(recipeSearch.value).split(' ').filter(Boolean);
  const visible = RECIPES.filter(item => {
    const inGroup = filter === 'all' || (filter === 'vegetarian' ? item.vegetarian : item.meal === filter);
    return inGroup && terms.every(term => recipeSearchText.get(item.id).includes(term));
  });
  const grid = document.getElementById('recipe-grid');
  document.getElementById('recipe-count').textContent = `Найдено рецептов: ${visible.length}`;
  grid.replaceChildren(...visible.map(card));
  if (!visible.length) {
    const empty = el('div', 'empty-state compact');
    empty.append(el('h3', '', 'Подходящих рецептов пока нет'), button('Показать все рецепты', 'button secondary', () => {
      recipeSearch.value = '';
      filter = 'all';
      renderList();
      recipeSearch.focus();
    }));
    grid.append(empty);
  }
}

const homeSection = el('section','home-recipes');
homeSection.setAttribute('aria-labelledby','home-recipes-title');
homeSection.innerHTML = `<div class="section-heading"><div><p class="eyebrow">ГОТОВИМ ДОМА</p><h2 id="home-recipes-title">Что-нибудь вкусное?</h2></div><button class="text-button" data-page="recipes">Все рецепты</button></div><div class="recipe-grid home-recipe-grid"></div>`;
homeSection.querySelector('.recipe-grid').append(...['salmon-quinoa','oatmeal-banana','chicken-buckwheat'].map(id => card(recipeFor(id))));
const home = document.getElementById('page-home'); home.insertBefore(homeSection, home.querySelector('.additional-nutrients'));
const recipesShortcut = button('Выбрать готовый рецепт','button secondary full'); recipesShortcut.dataset.page = 'recipes';
document.getElementById('method-products').append(recipesShortcut);

const dialog = el('dialog','sheet recipe-dialog'); dialog.id = 'recipe-dialog'; dialog.setAttribute('aria-labelledby','recipe-detail-title');
dialog.innerHTML = `<div class="sheet-handle"></div><button type="button" class="icon-button dialog-close recipe-close" aria-label="Закрыть рецепт"><svg class="icon" aria-hidden="true"><use href="#i-close"/></svg></button><div class="recipe-detail-top"><span id="recipe-detail-emoji" class="recipe-detail-emoji" aria-hidden="true"></span><p class="eyebrow" id="recipe-detail-tag"></p><h2 id="recipe-detail-title"></h2><p id="recipe-detail-description"></p><div class="recipe-detail-meta" id="recipe-detail-meta"></div></div><div class="recipe-servings"><div><strong>Количество порций</strong><small id="recipe-servings-weight"></small></div><div class="recipe-servings-control"><button type="button" class="icon-button" id="recipe-less" aria-label="Уменьшить количество порций">−</button><output id="recipe-servings-value" aria-live="polite">1</output><button type="button" class="icon-button" id="recipe-more" aria-label="Увеличить количество порций">+</button></div></div><p class="recipe-nutrition-label" id="recipe-nutrition-label"></p><div class="recipe-detail-macros" id="recipe-detail-macros"></div><div class="recipe-detail-layout"><section class="recipe-ingredients"><h3>Ингредиенты</h3><p class="fine-print">Вес готовых или съедобных продуктов — как указано в названии.</p><ul id="recipe-ingredients-list"></ul></section><section class="recipe-steps"><h3>Как приготовить</h3><ol id="recipe-steps-list"></ol></section></div><p class="recipe-note" id="recipe-detail-note"></p><p class="recipe-allergens" id="recipe-detail-allergens"></p><details class="recipe-extra"><summary>Подробнее о пищевой ценности</summary><div id="recipe-extra-nutrients" class="extra-nutrients"></div><p class="fine-print">Прочерк — нет данных по одному из ингредиентов. Сахара входят в углеводы. Натрий указан в миллиграммах; добавленная соль не учтена.</p><p class="fine-print">Справочник: <a href="https://fdc.nal.usda.gov/" target="_blank" rel="noopener noreferrer">USDA FoodData Central</a>. <a href="https://www.foodsafety.gov/food-safety-charts/safe-minimum-internal-temperatures" target="_blank" rel="noopener noreferrer">Температура приготовления</a>.</p></details><div class="recipe-actions"><button class="button primary full" id="recipe-add-draft"><svg class="icon" aria-hidden="true"><use href="#i-plus"/></svg> Добавить в моё блюдо</button><p class="fine-print">Состав можно изменить перед сохранением в дневник.</p></div>`;
document.body.append(dialog);
dialog.querySelector('.recipe-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => { if (event.target !== dialog) return; const rect = dialog.getBoundingClientRect(); if(event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close(); });
const $ = id => document.getElementById(id);

function renderRecipe() {
  if (!openedRecipe) return;
  const item = openedRecipe, nutrition = recipeNutrition(item, servings);
  $('recipe-detail-emoji').textContent = item.emoji; $('recipe-detail-tag').textContent = item.tag;
  $('recipe-detail-title').textContent = item.title; $('recipe-detail-description').textContent = item.description;
  $('recipe-detail-meta').textContent = `≈ ${item.minutes} мин · ${meals.get(item.meal)}${item.vegetarian ? ' · без мяса и рыбы' : ''}`;
  $('recipe-servings-value').textContent = fmt(servings,2); $('recipe-less').disabled = servings <= 0.1; $('recipe-more').disabled = servings >= 8;
  $('recipe-servings-weight').textContent = `Ингредиенты: ${fmt(recipeWeight(item,servings),0)} г`;
  $('recipe-nutrition-label').textContent = servings === 1 ? 'Пищевая ценность на 1 порцию' : `Всего на выбранное количество · ${fmt(servings,2)} порц.`;
  $('recipe-detail-macros').replaceChildren(...[['kcal','Калории','ккал'],['protein','Белки','г'],['fat','Жиры','г'],['carbs','Углеводы','г']].map(([key,label,unit]) => { const node = el('div','recipe-nutrient'); node.append(el('span','',label),el('strong','',fmt(nutrition[key],key==='kcal'?0:1)),el('small','',unit));return node; }));
  $('recipe-ingredients-list').replaceChildren(...recipeIngredients(item,servings).map(ingredient => { const row = el('li'); row.append(el('span','',foods.get(ingredient.foodId).name),el('strong','',`${fmt(ingredient.grams,1)} г`));return row; }));
  $('recipe-steps-list').replaceChildren(...item.steps.map(step => el('li','',step)));
  $('recipe-detail-note').textContent = item.note;
  $('recipe-detail-allergens').textContent = item.allergens.length ? `Содержит: ${item.allergens.join(', ').toLocaleLowerCase('ru-RU')}. Проверь состав своих продуктов.` : 'При пищевой аллергии проверь состав и маркировку каждого продукта.';
  $('recipe-extra-nutrients').replaceChildren(...[['fiber','Клетчатка','г'],['sugar','Сахара','г'],['sodium','Натрий','мг']].map(([key,label,unit]) => { const node=el('div','extra-nutrient'); node.append(el('span','',label),el('strong','',nutrition[key] == null ? '—' : `${fmt(nutrition[key],key==='sodium'?0:1)} ${unit}`));return node; }));
}
function openRecipe(recipeId, count = 1) {
  const item = recipeFor(recipeId); if (!item) return;
  openedRecipe = item; servings = typeof count === 'number' && Number.isFinite(count) && count >= 0.1 && count <= 8 ? count : 1;
  renderRecipe(); if (!dialog.open) dialog.showModal(); dialog.scrollTop = 0;
}
$('recipe-less').addEventListener('click', () => { servings = Math.max(0.1,Math.round((servings - 0.25)*100)/100); renderRecipe(); });
$('recipe-more').addEventListener('click', () => { servings = Math.min(8,Math.round((servings + 0.25)*100)/100); renderRecipe(); });
$('recipe-add-draft').addEventListener('click', () => {
  if (!openedRecipe) return;
  const name = `${openedRecipe.title}${servings === 1 ? '' : ` · ${fmt(servings,2)} порц.`}`;
  window.dispatchEvent(new CustomEvent('caloria:add-recipe',{detail:{name,meal:openedRecipe.meal,ingredients:recipeIngredients(openedRecipe,servings)}}));
  // The app owns replacement confirmation and persistence; this only prepares a draft.
  // caloria:recipe-prepared closes this dialog only after a successful handoff.
});
window.addEventListener('caloria:recipe-prepared', () => { if (dialog.open) dialog.close(); });
window.addEventListener('caloria:open-recipe', event => { if (event.detail && typeof event.detail.recipeId === 'string') openRecipe(event.detail.recipeId,event.detail.servings); });
document.addEventListener('click', event => { const control = event.target.closest('[data-recipe-open]'); if(control) openRecipe(control.dataset.recipeOpen,Number(control.dataset.recipeServings) || 1); });
renderList();
if (location.hash === '#recipes') window.dispatchEvent(new CustomEvent('caloria:navigate',{detail:{page:'recipes'}}));
