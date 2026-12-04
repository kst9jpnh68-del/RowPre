import { FOODS, MEALS, FOOD_SOURCE, localDate, nutrientsFor, sumNutrition, searchFoods, validateEntry } from './nutrition.js?v=20261204-catalog1';

const STORAGE_KEY = 'caloria-v2';
const CORE = ['kcal', 'protein', 'fat', 'carbs'];
const EXTRA = ['fiber', 'sugar', 'sodium'];
const ALL_NUTRIENTS = [...CORE, ...EXTRA];
const MAX_ENTRIES = 5000;
const MAX_BACKUP_BYTES = 8 * 1024 * 1024;
const MEAL_IDS = new Set(MEALS.map(meal => meal.id));
const SOURCE_IDS = new Set(['database', 'manual', 'photo']);
const record = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const finite = value => typeof value === 'number' && Number.isFinite(value);
const copy = value => JSON.parse(JSON.stringify(value));
const uid = () => globalThis.crypto?.randomUUID?.() || `entry-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const initialState = () => ({ version: 2, entries: [], settings: { name: '', calorieGoal: null }, water: {} });
let liveSnapshot = null;

export function getAppSnapshot() {
  return liveSnapshot ? copy(liveSnapshot) : null;
}

export function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

function cleanNutrients(value) {
  if (!record(value)) throw new TypeError('Не найдены данные о пищевой ценности.');
  const out = {};
  for (const key of CORE) {
    if (!finite(value[key]) || value[key] < 0 || value[key] > (key === 'kcal' ? 100000 : 10000)) throw new TypeError('Проверьте калории и БЖУ.');
    out[key] = value[key];
  }
  for (const key of EXTRA) {
    if (value[key] == null) out[key] = null;
    else if (finite(value[key]) && value[key] >= 0 && value[key] <= (key === 'sodium' ? 1000000 : 10000)) out[key] = value[key];
    else throw new TypeError('Проверьте дополнительные показатели.');
  }
  return out;
}

export function scaleNutrients(nutrients, ratio) {
  if (!finite(ratio) || ratio < 0) throw new RangeError('Некорректный вес порции.');
  const clean = cleanNutrients(nutrients);
  return cleanNutrients(Object.fromEntries(ALL_NUTRIENTS.map(key => [key, clean[key] == null ? null : clean[key] * ratio])));
}

function cleanPhoto(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || value.length > 200000 || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new TypeError('В копии есть некорректное фото.');
  return value;
}

function cleanIngredient(value, index = 0) {
  if (!record(value) || typeof value.name !== 'string' || !value.name.trim() || value.name.trim().length > 160 || !finite(value.grams) || value.grams <= 0 || value.grams > 10000) throw new TypeError('Некорректный ингредиент.');
  return {
    id: typeof value.id === 'string' && value.id.length < 201 ? value.id : `ingredient-${index}`,
    name: value.name.trim(), grams: value.grams, nutrients: cleanNutrients(value.nutrients),
    source: SOURCE_IDS.has(value.source) ? value.source : 'manual',
    ...(typeof value.foodId === 'string' && FOODS.some(food => food.id === value.foodId) ? { foodId: value.foodId } : {}),
    ...(typeof value.emoji === 'string' && value.emoji.length <= 8 ? { emoji: value.emoji } : {})
  };
}

function cleanEntry(value) {
  if (!validateEntry(value)) throw new TypeError('В копии есть некорректная запись.');
  const entry = {
    id: value.id.trim(), date: value.date, meal: value.meal, name: value.name.trim(), grams: value.grams,
    nutrients: cleanNutrients(value.nutrients), source: SOURCE_IDS.has(value.source) ? value.source : 'manual',
    createdAt: finite(value.createdAt) && value.createdAt >= 0 ? value.createdAt : 0,
    updatedAt: finite(value.updatedAt) && value.updatedAt >= 0 ? value.updatedAt : 0
  };
  const photo = cleanPhoto(value.photo);
  if (photo) entry.photo = photo;
  if (value.ingredients !== undefined) {
    if (!Array.isArray(value.ingredients) || value.ingredients.length > 50) throw new TypeError('Слишком много ингредиентов в записи.');
    entry.ingredients = value.ingredients.map(cleanIngredient);
  }
  if (record(value.estimate) && finite(value.estimate.low) && finite(value.estimate.high) && value.estimate.low >= 0 && value.estimate.high >= value.estimate.low && value.estimate.high <= 100000) {
    entry.estimate = { low: value.estimate.low, high: value.estimate.high, notes: String(value.estimate.notes || '').slice(0,2000), modified: Boolean(value.estimate.modified) };
  }
  return entry;
}

export function sanitizeState(value, { strict = false } = {}) {
  if (!record(value) || value.version !== 2 || !Array.isArray(value.entries) || value.entries.length > MAX_ENTRIES || !record(value.settings) || !record(value.water)) throw new TypeError('Это не резервная копия Caloria 2.0.');
  const result = initialState();
  const seen = new Set();
  for (const raw of value.entries) {
    try {
      const entry = cleanEntry(raw);
      if (seen.has(entry.id)) throw new TypeError('В копии повторяются идентификаторы записей.');
      seen.add(entry.id); result.entries.push(entry);
    } catch (error) { if (strict) throw error; }
  }
  if (typeof value.settings.name !== 'string' || value.settings.name.length > 40) {
    if (strict) throw new TypeError('Имя в копии заполнено некорректно.');
  } else result.settings.name = value.settings.name.trim();
  const goal = value.settings.calorieGoal;
  if (goal === null || goal === undefined || goal === '') result.settings.calorieGoal = null;
  else if (Number.isInteger(goal) && goal > 0 && goal <= 20000) result.settings.calorieGoal = goal;
  else if (strict) throw new TypeError('Цель в копии заполнена некорректно.');
  const waterEntries = Object.entries(value.water);
  if (waterEntries.length > 10000) throw new TypeError('В копии слишком много дат.');
  for (const [date, ml] of waterEntries) {
    if (isCalendarDate(date) && finite(ml) && ml >= 0 && ml <= 20000) result.water[date] = ml;
    else if (strict) throw new TypeError('В копии есть некорректная запись воды.');
  }
  return result;
}

export function recipeToDraft(value) {
  if (!record(value) || typeof value.name !== 'string' || !value.name.trim() || value.name.trim().length > 160 || !Array.isArray(value.ingredients) || value.ingredients.length < 1 || value.ingredients.length > 50) throw new TypeError('Не удалось прочитать состав рецепта.');
  if (value.meal !== undefined && !MEAL_IDS.has(value.meal)) throw new TypeError('Неизвестный приём пищи в рецепте.');
  const items = value.ingredients.map(item => {
    if (!record(item) || !finite(item.grams) || item.grams < 0.1 || item.grams > 10000) throw new TypeError('Проверь вес ингредиентов рецепта.');
    const food = FOODS.find(food => food.id === item.foodId);
    if (!food) throw new TypeError('В рецепте есть неизвестный продукт.');
    return {id:uid(),name:food.name,grams:item.grams,nutrients:nutrientsFor(food,item.grams),source:'database',foodId:food.id,emoji:food.emoji};
  });
  if (items.reduce((sum,item) => sum + item.grams,0) > 10000) throw new TypeError('Вес рецепта не должен превышать 10 000 г.');
  cleanNutrients(sumNutrition(items));
  return {name:value.name.trim(),items,photo:cleanPhoto(value.photo),...(value.meal!==undefined?{meal:value.meal}:{})};
}

/** Values returned by photo analysis are for each whole ingredient, never per 100 g. */
export function photoAnalysisToDraft(value) {
  if (!record(value) || !Array.isArray(value.items) || value.items.length > 20) throw new TypeError('Не удалось получить полный результат. Попробуй ещё раз.');
  if (value.food_detected === false || !value.items.length) throw new TypeError('На фото не удалось уверенно определить еду. Сними блюдо целиком при хорошем освещении.');
  if (typeof value.dish !== 'string' || !value.dish.trim() || value.dish.trim().length > 160) throw new TypeError('Не удалось определить название блюда. Попробуй другое фото.');
  const items = value.items.map((item,index) => {
    if (!record(item)) throw new TypeError('Не удалось прочитать результат распознавания.');
    return cleanIngredient({id:uid(),name:item.name,grams:item.grams,nutrients:{kcal:item.kcal,protein:item.protein,fat:item.fat,carbs:item.carbs,fiber:null,sugar:null,sodium:null},source:'photo',emoji:'🍽️'},index);
  });
  const total = sumNutrition(items), grams = items.reduce((sum,item) => sum + item.grams,0);
  if (grams > 10000 || !finite(value.kcal_low) || !finite(value.kcal_high) || value.kcal_low < 0 || value.kcal_low > total.kcal || value.kcal_high < total.kcal || value.kcal_high > 100000) throw new TypeError('Оценка получилась противоречивой. Попробуй снять блюдо ещё раз.');
  cleanNutrients(total);
  return {name:value.dish.trim(),items,estimate:{low:value.kcal_low,high:value.kcal_high,notes:[value.assumptions,value.clarification].filter(text => typeof text === 'string').join(' ').slice(0,2000),modified:false}};
}

export function photoServiceEndpoints(pageUrl, configuredBase = '') {
  const page = new URL(pageUrl);
  if (!configuredBase && page.hostname.endsWith('.github.io')) return null;
  const base = configuredBase ? new URL(configuredBase) : new URL('./',page);
  if (base.username || base.password || base.search || base.hash || (configuredBase && base.protocol !== 'https:')) throw new TypeError('Некорректный адрес сервиса распознавания.');
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  return {status:new URL('api/status',base).href,analyze:new URL('api/analyze',base).href};
}

function calendar(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(0); date.setFullYear(year, month - 1, day); date.setHours(12, 0, 0, 0);
  return date;
}
function shiftedDate(dateKey, days) { const date = calendar(dateKey); date.setDate(date.getDate() + days); return localDate(date); }
const fmt = (value, digits = 1) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: digits }).format(value);
const formNumber = value => value == null ? '' : String(Math.round(value * 10) / 10);
function plural(n, forms) { const a = Math.abs(n) % 100, b = a % 10; return forms[a > 10 && a < 20 ? 2 : b === 1 ? 0 : b > 1 && b < 5 ? 1 : 2]; }

function initApp() {
  const $ = id => document.getElementById(id);
  const element = (tag, className = '', value) => { const node = document.createElement(tag); if (className) node.className = className; if (value !== undefined) node.textContent = String(value); return node; };
  const icon = name => { const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class','icon'); svg.setAttribute('aria-hidden','true'); const use = document.createElementNS('http://www.w3.org/2000/svg','use'); use.setAttribute('href', `#i-${name}`); svg.append(use); return svg; };
  const makeButton = (label, className, onClick) => { const button = element('button',className,label); button.type = 'button'; if (onClick) button.addEventListener('click',onClick); return button; };
  let state = initialState();
  let recoveryRaw = null;
  let selectedDate = localDate();
  let currentPage = 'home';
  let currentMethod = 'photo';
  let selectedMeal = MEALS[new Date().getHours() < 11 ? 0 : new Date().getHours() < 16 ? 1 : 2].id;
  let selectedFood = null;
  let allFoodsShown = false;
  let draft = { items: [], photo: null, estimate: null };
  let editState = null;
  let pendingImport = null;
  let undoAction = null, toastTimer = null;
  let analysisAvailable = false, analysisController = null, photoVersion = 0;
  let analysisReadiness = 'checking', analysisStatusTask = null, photoPreparing = false;
  let photoApi = null;
  try { photoApi = photoServiceEndpoints(location.href,document.querySelector('meta[name="caloria-photo-api"]')?.content.trim() || ''); } catch { analysisReadiness = 'unavailable'; }
  let storageWarningMessage = '';

  function warning(message) {
    storageWarningMessage = message;
    const notice = $('storage-warning'); notice.textContent = message; notice.hidden = !message;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      let parsed;
      try { parsed = JSON.parse(raw); state = sanitizeState(parsed, { strict: true }); }
      catch {
        recoveryRaw = raw;
        try { state = sanitizeState(parsed); } catch { state = initialState(); }
        warning('Часть сохранённых данных не удалось прочитать. Исходная копия будет сохранена отдельно перед изменениями. При необходимости восстанови дневник из резервной копии.');
      }
    }
  } catch { warning('Браузер ограничил доступ к сохранению. Пока данные не удастся записать, приложение будет сообщать об этом.'); }

  function snapshotChanged() {
    liveSnapshot = { entries: copy(state.entries), settings: { ...state.settings }, selectedDate };
    window.dispatchEvent(new CustomEvent('caloria:statechange', { detail: getAppSnapshot() }));
  }
  function toast(message, undo = null) {
    clearTimeout(toastTimer); $('toast-message').textContent = message;
    undoAction = undo; $('toast-undo').hidden = !undo; $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; undoAction = null; }, undo ? 14000 : 6000);
  }
  function commit(next, message, undo = null) {
    try {
      const clean = sanitizeState(next, { strict: true });
      if (recoveryRaw !== null) localStorage.setItem(`${STORAGE_KEY}-recovery`, recoveryRaw);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
      state = clean; recoveryRaw = null;
      if (storageWarningMessage) warning('');
      renderData(); snapshotChanged();
      if (message) toast(message, undo);
      return true;
    } catch (error) {
      warning('Не удалось сохранить данные на устройстве. Твоя форма осталась заполненной. Сохрани резервную копию и освободи место в браузере, затем повтори.');
      toast(error instanceof TypeError ? error.message : 'Не сохранено: проверь доступное место и настройки браузера.');
      return false;
    }
  }
  $('toast-undo').addEventListener('click', () => { const action = undoAction; undoAction = null; $('toast-undo').hidden = true; if (action) action(); });

  function openDialog(id) { const dialog = $(id); if (dialog.open) return; if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open',''); }
  function closeDialog(id) { const dialog = $(id); if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open'); }
  document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => closeDialog(button.dataset.close)));
  document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('click', event => { if (event.target === dialog) { const box = dialog.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeDialog(dialog.id); } }));

  function dateLabel(date, long = false) {
    if (date === localDate()) return 'Сегодня';
    if (date === shiftedDate(localDate(), -1)) return 'Вчера';
    return new Intl.DateTimeFormat('ru-RU',{ day:'numeric', month:long ? 'long' : 'short', ...(calendar(date).getFullYear() !== new Date().getFullYear() ? {year:'numeric'} : {}) }).format(calendar(date));
  }
  function setDate(date) {
    if (!isCalendarDate(date)) return;
    selectedDate = date; renderData(); snapshotChanged();
  }
  document.querySelectorAll('[data-day-shift]').forEach(button => button.addEventListener('click', () => setDate(shiftedDate(selectedDate, Number(button.dataset.dayShift)))));
  ['home-date-input','add-date','diary-date'].forEach(id => $(id).addEventListener('change', event => { if (isCalendarDate(event.target.value)) setDate(event.target.value); else event.target.value = selectedDate; }));
  $('diary-today').addEventListener('click', () => setDate(localDate()));
  $('home-date-label').addEventListener('click', () => { try { $('home-date-input').showPicker(); } catch { $('home-date-input').focus(); $('home-date-input').click(); } });

  function navigate(page, options = {}) {
    if (options.meal && MEAL_IDS.has(options.meal)) selectedMeal = options.meal;
    const target = page === 'add-photo' ? 'add' : page;
    if (!$(`page-${target}`)) page = 'home';
    if (page === 'add-photo') setMethod('photo');
    if (location.hash === `#${page}`) route(); else location.hash = page;
  }
  function route() {
    const hash = location.hash.slice(1);
    const requested = hash === 'add-photo' ? 'add' : hash;
    currentPage = $(`page-${requested}`)?.classList.contains('page') ? requested : 'home';
    if (hash === 'add-photo') setMethod('photo');
    document.querySelectorAll('.page').forEach(page => { page.hidden = page.id !== `page-${currentPage}`; });
    document.querySelectorAll('[data-page]').forEach(button => { const target = button.dataset.page === 'add-photo' ? 'add' : button.dataset.page; const active = target === currentPage; button.classList.toggle('active',active); if (active) button.setAttribute('aria-current','page'); else button.removeAttribute('aria-current'); });
    renderData(); if (currentPage === 'profile') renderProfile(); if (currentPage === 'add') { renderDraft(); renderFoods(); }
    try { if (currentPage === 'home') window.Telegram?.WebApp?.BackButton?.hide(); else window.Telegram?.WebApp?.BackButton?.show(); } catch {}
    window.scrollTo({top:0,behavior:'auto'}); $('main').focus({preventScroll:true});
  }
  document.addEventListener('click', event => {
    const pageButton = event.target.closest('[data-page]');
    if (pageButton) { event.preventDefault(); navigate(pageButton.dataset.page); return; }
    const addButton = event.target.closest('[data-add]');
    if (addButton) { event.preventDefault(); navigate(draft.items.length ? 'add' : 'add-photo',{meal:addButton.dataset.add}); }
  });
  window.addEventListener('hashchange', route);
  window.addEventListener('caloria:navigate', event => { if (record(event.detail) && typeof event.detail.page === 'string') navigate(event.detail.page); });
  window.addEventListener('caloria:set-calorie-goal', event => {
    const goal = event.detail?.calorieGoal;
    if (goal !== null && (!Number.isInteger(goal) || goal <= 0 || goal > 20000)) return;
    const next = copy(state); next.settings.calorieGoal = goal;
    if (commit(next,'Цель сохранена.')) renderProfile();
  });
  window.addEventListener('caloria:add-recipe', async event => {
    try {
      const recipe=recipeToDraft(event.detail);
      let photo=null;
      if(recipe.photo){
        const [prefix,encoded]=recipe.photo.split(',');
        const bytes=Uint8Array.from(atob(encoded),char=>char.charCodeAt(0));
        photo=await preparePhoto(new File([bytes],'recipe.jpg',{type:prefix.slice(5,prefix.indexOf(';'))}));
      }
      if((draft.items.length||draft.photo)&&!window.confirm('Заменить текущий состав блюда?'))return;
      stopPhotoAnalysis();
      if(recipe.meal)selectedMeal=recipe.meal;
      draft={items:recipe.items,photo,estimate:null};$('dish-name').value=recipe.name;$('photo-context').value='';
      setMethod('products');renderDraft();navigate('add');
      toast('Рецепт добавлен в состав. Проверь порции и сохрани блюдо в дневник.');
      window.dispatchEvent(new CustomEvent('caloria:recipe-prepared',{detail:{success:true}}));
    }catch(error){toast(error.message||'Не удалось добавить рецепт.');}
  });
  function choosePhoto(camera = false) {
    navigate('add-photo');
    (camera ? $('meal-camera') : $('meal-photo'))?.click();
  }
  $('home-photo-button').addEventListener('click', () => choosePhoto(true));
  $('home-gallery-button')?.addEventListener('click', () => choosePhoto(false));
  $('take-photo')?.addEventListener('click', () => choosePhoto(true));

  function nutrientSummary(target, nutrients, empty = false) {
    target.replaceChildren();
    for (const [key,label] of [['protein','Белки'],['fat','Жиры'],['carbs','Углеводы']]) {
      const span = element('span'); span.append(document.createTextNode(`${label} `),element('b','',empty ? '—' : fmt(nutrients[key])),document.createTextNode(' г')); target.append(span);
    }
  }
  function renderHome() {
    const entries = state.entries.filter(entry => entry.date === selectedDate);
    const total = sumNutrition(entries);
    $('greeting').textContent = state.settings.name ? `${state.settings.name.toLocaleUpperCase('ru-RU')}, ТВОЙ ДЕНЬ В CALORIA` : 'ТВОЙ ДНЕВНИК ПИТАНИЯ';
    $('home-kcal').textContent = fmt(total.kcal,0);
    for (const key of ['protein','fat','carbs']) $(`home-${key}`).textContent = fmt(total[key]);
    const goal = state.settings.calorieGoal;
    $('home-goal').textContent = goal ? `из ${fmt(goal,0)} ккал` : 'Цель не задана';
    const circumference = 2 * Math.PI * 82;
    $('calorie-ring-value').style.strokeDasharray = `${circumference}`;
    $('calorie-ring-value').style.strokeDashoffset = `${circumference * (1 - (goal ? Math.min(total.kcal / goal,1) : 0))}`;
    const title = entries.length ? ['Твой день','в деталях.'] : ['Всё начинается','с первого блюда.'];
    $('balance-title').replaceChildren(document.createTextNode(title[0]), document.createElement('br'), document.createTextNode(title[1]));
    $('balance-description').textContent = entries.length ? `${entries.length} ${plural(entries.length,['запись','записи','записей'])} в дневнике. Добавляй блюда в удобном темпе — все расчёты уже здесь.` : 'Добавь завтрак, обед или перекус — посчитаем калории и БЖУ.';
    $('meal-count').textContent = `${entries.length} ${plural(entries.length,['запись','записи','записей'])}`;
    $('home-meals').replaceChildren();
    for (const meal of MEALS) {
      const list = entries.filter(entry => entry.meal === meal.id), kcal = sumNutrition(list).kcal;
      const card = makeButton('',`meal-card ${meal.id}`,() => navigate('add',{meal:meal.id}));
      card.setAttribute('aria-label',`${meal.name}. ${list.length ? `${fmt(kcal,0)} ккал.` : 'Пока нет записей.'} Добавить еду.`);
      const pict = element('span','meal-icon'); pict.append(icon(meal.icon));
      const body = element('span','meal-card-body'); body.append(element('strong','meal-name',meal.name),element('span','meal-subtitle',list.length ? `${list.length} ${plural(list.length,['запись','записи','записей'])}` : 'Добавить блюдо'));
      const energy = element('span','meal-card-total'); energy.append(element('strong','',list.length ? fmt(kcal,0) : '—'), element('small','','ккал'));
      card.append(pict,body,energy,icon('plus')); $('home-meals').append(card);
    }
    const waterMl = state.water[selectedDate] || 0;
    $('water-total').replaceChildren(document.createTextNode(`${fmt(waterMl,0)} `),element('small','','мл'));
    const removeWater = $('remove-water');
    if (removeWater) {
      const step = fmt(waterMl > 0 ? Math.min(waterMl, 250) : 250);
      removeWater.disabled = waterMl === 0;
      removeWater.textContent = `− ${step} мл`;
      removeWater.setAttribute('aria-label', `Убрать ${step} мл воды`);
    }
    $('home-extra-nutrients').replaceChildren();
    for (const [key,label,unit] of [['fiber','Клетчатка','г'],['sugar','Сахара','г'],['sodium','Натрий','мг']]) {
      const block = element('div','extra-nutrient'); block.append(element('span','',label),element('strong','',total[key] == null ? '—' : `${fmt(total[key],key === 'sodium' ? 0 : 1)} ${unit}`)); $('home-extra-nutrients').append(block);
    }
  }
  function changeWater(delta) {
    const date = selectedDate;
    const previous = state.water[date] || 0;
    const updated = Math.max(0, previous + delta);
    if (updated === previous) return;
    if (updated > 20000) {
      toast('За один день можно записать до 20 000 мл воды.');
      return;
    }
    const next = copy(state);
    next.water[date] = updated;
    const amount = fmt(Math.abs(updated - previous));
    const message = delta > 0 ? `Добавлено ${amount} мл воды.` : `Убрано ${amount} мл воды.`;
    commit(next, message, () => {
      const restored = copy(state);
      restored.water[date] = previous;
      commit(restored, 'Изменение объёма воды отменено.');
    });
  }
  $('add-water').addEventListener('click', () => changeWater(250));
  $('remove-water')?.addEventListener('click', () => changeWater(-250));

  function renderFoods() {
    const query = $('food-search').value.trim();
    const category = allFoodsShown ? $('food-category')?.value : '';
    let foods = searchFoods(query);
    if (category) foods = foods.filter(food => food.category === category);
    if (!query && !allFoodsShown) { const popular = ['oatmeal','egg','rice','chicken','yogurt','banana','avocado','coffee']; foods = popular.map(id => FOODS.find(food => food.id === id)).filter(Boolean); }
    $('search-caption').textContent = query || category ? `Найдено: ${foods.length}` : allFoodsShown ? 'Все продукты' : 'Популярные продукты';
    $('show-all-foods').setAttribute('aria-expanded', String(allFoodsShown));
    $('show-all-foods').textContent = allFoodsShown ? 'Свернуть каталог' : `Все продукты · ${FOODS.length}`;
    if ($('food-category')) $('food-category').hidden = !allFoodsShown;
    $('food-results').replaceChildren();
    for (const food of foods) {
      const row = makeButton('','food-row',() => openPortion(food));
      const info = element('span','food-info'); info.append(element('strong','',food.name),element('small','food-category',food.category));
      const energy = element('span','food-energy'); energy.append(element('strong','',fmt(food.kcal,0)),element('small','','ккал'));
      row.append(element('span','food-emoji',food.emoji), info, energy, icon('plus')); $('food-results').append(row);
    }
    if (!foods.length) {
      const empty = element('div', 'empty-state compact');
      empty.append(
        icon('search'),
        element('h3', '', 'Продукты не найдены'),
        makeButton('Показать все продукты', 'button secondary', () => {
          $('food-search').value = '';
          if (foodCategory) foodCategory.value = '';
          allFoodsShown = true;
          renderFoods();
          $('food-search').focus();
        }),
        makeButton('Добавить вручную', 'text-button', () => setMethod('manual'))
      );
      $('food-results').append(empty);
    }
  }
  const foodCategory = $('food-category');
  if (foodCategory) {
    const categories = [...new Set(FOODS.map(food => food.category))].sort((a, b) => a.localeCompare(b, 'ru'));
    for (const category of categories) {
      const option = element('option', '', category);
      option.value = category;
      foodCategory.append(option);
    }
    foodCategory.addEventListener('change', renderFoods);
  }
  $('food-search').addEventListener('input',renderFoods);
  $('show-all-foods').addEventListener('click', () => {
    allFoodsShown = !allFoodsShown;
    if (!allFoodsShown && foodCategory) foodCategory.value = '';
    renderFoods();
  });
  function setMethod(method) {
    if (!['products','manual','photo'].includes(method)) return;
    currentMethod = method;
    $('page-add').dataset.method = method;
    for (const item of ['products','manual','photo']) { $(`method-${item}`).hidden = item !== method; $(`tab-${item}`).classList.toggle('active',item === method); $(`tab-${item}`).setAttribute('aria-selected',String(item === method)); }
    if ($('photo-ingredients-details')) $('photo-ingredients-details').open = method !== 'photo';
    if (method === 'products') renderFoods();
    renderDraftTotals();
  }
  document.querySelectorAll('[data-method]').forEach(button => button.addEventListener('click',() => setMethod(button.dataset.method)));
  $('photo-add-products').addEventListener('click',() => setMethod('products'));
  function renderMealChips() {
    $('meal-chips').replaceChildren();
    for (const meal of MEALS) { const button = makeButton(meal.name,selectedMeal === meal.id ? 'meal-chip active' : 'meal-chip',() => { selectedMeal = meal.id; renderMealChips(); }); button.setAttribute('aria-pressed',String(selectedMeal === meal.id)); $('meal-chips').append(button); }
  }
  function openPortion(food) {
    selectedFood = food; $('portion-emoji').textContent = food.emoji; $('portion-name').textContent = food.name;
    $('portion-per100').textContent = `${fmt(food.kcal,0)} ккал на 100 г · ${FOOD_SOURCE.name}`;
    $('portion-grams').value = food.defaultGrams || 100; renderPortion(); openDialog('portion-dialog');
  }
  function renderPortion() {
    const grams = Number($('portion-grams').value);
    const valid = selectedFood && $('portion-grams').value !== '' && grams >= 1 && grams <= 10000 && Number.isFinite(grams);
    $('portion-submit').disabled = !valid;
    if (!valid) { $('portion-macros').textContent = 'Укажи вес от 1 до 10 000 г.'; return; }
    const nutrition = nutrientsFor(selectedFood, grams); nutrientSummary($('portion-macros'),nutrition);
    $('portion-submit').textContent = `Добавить · ${fmt(nutrition.kcal,0)} ккал`;
    document.querySelectorAll('[data-grams]').forEach(button => { button.classList.toggle('active',Number(button.dataset.grams) === grams); });
  }
  $('portion-grams').addEventListener('input',renderPortion);
  document.querySelectorAll('[data-grams]').forEach(button => button.addEventListener('click',() => { $('portion-grams').value = button.dataset.grams; renderPortion(); }));
  function markDraftModified() {
    if (analysisController || photoPreparing) { stopPhotoAnalysis(); photoStatus('Распознавание остановлено: ты изменил блюдо. Можно запустить его снова.'); renderPhoto(); }
    if (draft.estimate) draft.estimate.modified = true;
  }
  function addIngredient(item) {
    if (draft.items.length >= 50) { toast('В одном блюде можно сохранить до 50 ингредиентов.'); return false; }
    const totalGrams = draft.items.reduce((sum,value) => sum + value.grams,0) + item.grams;
    if (totalGrams > 10000) { toast('Вес блюда больше 10 000 г. Проверь порции.'); return false; }
    try { cleanNutrients(sumNutrition([...draft.items,item])); } catch (error) { toast(error.message); return false; }
    draft.items.push(item); markDraftModified(); renderDraft(); toast('Добавлено в состав блюда.'); return true;
  }
  $('portion-form').addEventListener('submit',event => {
    event.preventDefault(); if (!selectedFood || !$('portion-form').reportValidity()) return;
    const grams = Number($('portion-grams').value);
    if (addIngredient({id:uid(),name:selectedFood.name,grams,nutrients:nutrientsFor(selectedFood,grams),source:'database',foodId:selectedFood.id,emoji:selectedFood.emoji})) closeDialog('portion-dialog');
  });
  function readNutrition(prefix) {
    const nutrients = {};
    for (const key of CORE) { const value = $(`${prefix}-${key}`).value; if (value.trim() === '') throw new TypeError('Заполни калории и БЖУ.'); nutrients[key] = Number(value); }
    for (const key of EXTRA) { const value = $(`${prefix}-${key}`).value; nutrients[key] = value.trim() === '' ? null : Number(value); }
    return cleanNutrients(nutrients);
  }
  $('manual-form').addEventListener('submit',event => {
    event.preventDefault(); if (!$('manual-form').reportValidity()) return;
    try {
      const name = $('manual-name').value.trim(), grams = Number($('manual-grams').value);
      if (!name) throw new TypeError('Добавь название продукта или блюда.');
      let nutrition = readNutrition('manual');
      if ($('manual-basis').value === '100') nutrition = scaleNutrients(nutrition,grams / 100);
      cleanNutrients(nutrition);
      if (addIngredient({id:uid(),name,grams,nutrients:nutrition,source:'manual',emoji:'🍽️'})) { $('manual-form').reset(); $('manual-grams').value = 100; }
    } catch (error) { toast(error.message); }
  });

  function renderDraftTotals() {
    const present = draft.items.length > 0, total = sumNutrition(draft.items), grams = draft.items.reduce((sum,item) => sum + item.grams,0);
    $('draft-empty').hidden = present; $('draft-totals').hidden = !present; $('draft-count').textContent = draft.items.length;
    if ($('draft-empty-title')) $('draft-empty-title').textContent = currentMethod === 'photo' ? (analysisController ? 'Распознаём твоё блюдо' : 'Здесь появится результат') : 'Добавь продукты в блюдо';
    if ($('draft-empty-description')) $('draft-empty-description').textContent = currentMethod === 'photo' ? 'Название, калории, белки, жиры и углеводы — вместе на одном экране.' : 'Найди продукт или введи данные с упаковки. Укажи только съеденную порцию.';
    if ($('photo-ingredients-details')) $('photo-ingredients-details').hidden = !present;
    $('draft-grams').textContent = fmt(grams); $('draft-kcal').textContent = fmt(total.kcal,0);
    for (const key of ['protein','fat','carbs']) $(`draft-${key}`).textContent = fmt(total[key]);
    const estimate = draft.estimate; $('analysis-estimate').hidden = !estimate;
    if (estimate) $('analysis-estimate').textContent = estimate.modified ? 'Состав или порция изменены. Калории пересчитаны по указанным ингредиентам; исходная оценка фото приблизительна.' : `Приблизительно ${fmt(estimate.low,0)}–${fmt(estimate.high,0)} ккал. ${estimate.notes}`;
    if ($('photo-result-summary')) { $('photo-result-summary').hidden = !estimate; $('photo-result-summary').textContent = 'Блюдо определено по фото. Порция и БЖУ — приблизительная оценка. Если всё верно, просто сохрани.'; }
    if ($('photo-portion-wrap')) $('photo-portion-wrap').hidden = !estimate;
    if ($('photo-portion') && document.activeElement !== $('photo-portion')) $('photo-portion').value = formNumber(grams);
    let invalid = [...$('draft-items').querySelectorAll('input')].some(input => !input.validity.valid || input.value === '');
    if (estimate && $('photo-portion') && (!$('photo-portion').validity.valid || !$('photo-portion').value)) invalid = true;
    try { cleanNutrients(total); } catch { invalid = true; }
    $('save-meal').disabled = !present || invalid || grams > 10000 || Boolean(analysisController) || photoPreparing;
  }
  function renderDraft() {
    $('draft-items').replaceChildren();
    for (const item of draft.items) {
      const row = element('div','draft-item'); const info = element('div','draft-item-info');
      info.append(element('strong','',item.name),element('small','',`${fmt(item.nutrients.kcal,0)} ккал`));
      const controls = element('div','draft-item-controls'); const weight = element('label','ingredient-weight');
      const input = element('input'); input.type='number'; input.min='0.1'; input.max='10000'; input.step='any'; input.inputMode='decimal'; input.value=formNumber(item.grams); input.setAttribute('aria-label',`Вес ${item.name}, граммы`);
      input.addEventListener('input',() => {
        input.setCustomValidity('');
        const grams = Number(input.value);
        if (input.value !== '' && input.validity.valid && Number.isFinite(grams) && grams > 0) {
          const overall = draft.items.reduce((sum,x) => sum + (x.id === item.id ? grams : x.grams),0);
          if (overall <= 10000) {
            try { const nutrition=scaleNutrients(item.nutrients,grams/item.grams); cleanNutrients(sumNutrition(draft.items.map(value=>value.id===item.id?{...value,nutrients:nutrition}:value))); item.nutrients=nutrition; item.grams=grams; info.querySelector('small').textContent=`${fmt(nutrition.kcal,0)} ккал`; markDraftModified(); }
            catch { input.setCustomValidity('Проверь вес: значения слишком велики.'); }
          } else input.setCustomValidity('Вес блюда не должен превышать 10 000 г.');
        } else input.setCustomValidity('');
        renderDraftTotals();
      });
      input.addEventListener('change',() => input.reportValidity()); weight.append(input,element('span','','г'));
      const remove = makeButton('','icon-button draft-remove',() => { draft.items = draft.items.filter(x => x.id !== item.id); markDraftModified(); renderDraft(); }); remove.setAttribute('aria-label',`Убрать ${item.name}`); remove.append(icon('close'));
      controls.append(weight,remove); row.append(info,controls); $('draft-items').append(row);
    }
    renderDraftTotals(); renderPhoto();
  }
  function captureDraft() { return { items:copy(draft.items), photo:draft.photo, estimate:draft.estimate ? {...draft.estimate}:null, name:$('dish-name').value }; }
  function resetDraft() { stopPhotoAnalysis(); draft={items:[],photo:null,estimate:null}; $('dish-name').value=''; $('photo-context').value=''; $('photo-portion')?.setCustomValidity(''); photoStatus(''); renderDraft(); }
  $('clear-draft').addEventListener('click',() => { const previous=captureDraft(); resetDraft(); toast('Блюдо очищено.',() => { draft={items:previous.items,photo:previous.photo,estimate:previous.estimate}; $('dish-name').value=previous.name; renderDraft(); toast('Состав блюда восстановлен.'); }); });
  $('save-meal').addEventListener('click',() => {
    if (analysisController || photoPreparing) return;
    if (draft.estimate && $('photo-portion') && !$('photo-portion').reportValidity()) return;
    for (const input of $('draft-items').querySelectorAll('input')) if (!input.reportValidity() || input.value === '') return;
    if (!draft.items.length) return;
    if (state.entries.length >= MAX_ENTRIES) { toast('В дневнике уже 5 000 записей. Сохрани резервную копию перед удалением старых записей.'); return; }
    const total = sumNutrition(draft.items), grams = draft.items.reduce((sum,item) => sum + item.grams,0);
    const meal = MEALS.find(x => x.id === selectedMeal);
    const name = $('dish-name').value.trim() || (draft.items.length === 1 ? draft.items[0].name : `${meal.name}: ${draft.items.slice(0,2).map(item => item.name).join(' + ')}`.slice(0,160));
    const entry = {id:uid(),date:selectedDate,meal:selectedMeal,name,grams,nutrients:total,source:draft.items.some(item=>item.source==='photo')?'photo':draft.items.some(item=>item.source==='manual')?'manual':'database',createdAt:Date.now(),updatedAt:Date.now(),ingredients:copy(draft.items),...(draft.photo ? {photo:draft.photo.thumbnail}:{}),...(draft.estimate?{estimate:copy(draft.estimate)}:{})};
    if (!validateEntry(entry)) { toast('Проверь название, дату, вес и состав блюда.'); return; }
    const next=copy(state); next.entries.push(entry);
    if (commit(next,'Блюдо сохранено в дневник.',() => { const restored=copy(state); restored.entries=restored.entries.filter(item=>item.id!==entry.id); commit(restored,'Добавление блюда отменено.'); })) { resetDraft(); navigate('diary'); }
  });

  $('photo-portion')?.addEventListener('input',event => {
    const input=event.target; input.setCustomValidity('');
    const grams=Number(input.value), previous=draft.items.reduce((sum,item)=>sum+item.grams,0);
    if (!draft.estimate || !previous || !input.value || !input.validity.valid) { renderDraftTotals(); return; }
    try {
      const ratio=grams/previous;
      const items=draft.items.map(item=>({...item,grams:item.grams*ratio,nutrients:scaleNutrients(item.nutrients,ratio)}));
      if (items.some(item=>item.grams<0.1)) throw new TypeError('Для такой маленькой порции удобнее уточнить вес ингредиентов отдельно.');
      cleanNutrients(sumNutrition(items));
      markDraftModified(); draft.items=items; renderDraft();
    } catch (error) { input.setCustomValidity(error.message); renderDraftTotals(); }
  });
  $('photo-portion')?.addEventListener('change',event => event.target.reportValidity());

  async function preparePhoto(file) {
    if (!file || file.size === 0 || file.size > 12*1024*1024) throw new Error('Выбери фото размером до 12 МБ.');
    if (/heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) throw new Error('Это фото HEIC. Выбери JPEG, PNG или WebP, либо экспортируй фото как JPEG.');
    if (file.type && !['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Поддерживаются обычные фотографии JPG, PNG и WebP.');
    const header = new Uint8Array(await file.slice(0,12).arrayBuffer());
    const jpeg = header[0]===255 && header[1]===216 && header[2]===255;
    const png = [137,80,78,71,13,10,26,10].every((value,index)=>header[index]===value);
    const webp = [82,73,70,70].every((value,index)=>header[index]===value) && [87,69,66,80].every((value,index)=>header[index+8]===value);
    if (!jpeg && !png && !webp) throw new Error('Этот файл не похож на JPG, PNG или WebP. Выбери другое фото.');
    const objectUrl=URL.createObjectURL(file), image=new Image();
    let timer;
    try {
      await Promise.race([new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('Не удалось прочитать изображение. Попробуй другое фото.'));image.src=objectUrl;}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Фото слишком долго открывается. Выбери другое изображение.')),15000);})]);
      if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth*image.naturalHeight>40000000) throw new Error('Изображение слишком большое. Выбери фото до 40 мегапикселей.');
      const render=(size,quality)=>{const scale=Math.min(1,size/Math.max(image.naturalWidth,image.naturalHeight));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));const context=canvas.getContext('2d');if(!context)throw new Error('Браузер не смог подготовить фото.');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);return {canvas,url:canvas.toDataURL('image/jpeg',quality)};};
      const large=render(1200,.86), small=render(320,.78);
      const blob=await new Promise(resolve=>large.canvas.toBlob(resolve,'image/jpeg',.86));
      if (!blob || blob.size>6*1024*1024 || small.url.length>200000) throw new Error('Не удалось уменьшить фото. Выбери другое изображение.');
      return {blob,preview:large.url,thumbnail:small.url};
    } finally {clearTimeout(timer);URL.revokeObjectURL(objectUrl);}
  }
  function photoStatus(text,error=false) { $('photo-status').textContent=text; $('photo-status').classList.toggle('error',error); }
  function stopPhotoAnalysis() {
    photoVersion++;
    analysisController?.abort(); analysisController=null; photoPreparing=false;
    return photoVersion;
  }
  function renderPhoto() {
    const photo=draft.photo, busy=Boolean(analysisController)||photoPreparing;
    $('photo-drop').hidden=Boolean(photo); $('photo-preview-wrap').hidden=!photo;
    if(photo)$('meal-photo-preview').src=photo.preview;else $('meal-photo-preview').removeAttribute('src');
    $('analyze-photo').hidden=!photo||busy;
    $('analyze-photo').disabled=busy;
    $('analyze-photo').textContent=analysisAvailable ? (draft.estimate ? 'Пересчитать по фото' : 'Повторить распознавание') : 'Проверить подключение';
    const message=analysisReadiness==='checking' ? 'Проверяем доступность распознавания…' : analysisAvailable ? 'Caloria сама определит блюдо и рассчитает калории, белки, жиры и углеводы. Вес порции можно уточнить после результата.' : 'Автораспознавание ещё не подключено. Фото остаётся на устройстве; готового расчёта по нему пока не будет.';
    $('photo-analysis-info').querySelector('p').textContent=message;
    if($('home-photo-caption'))$('home-photo-caption').textContent=analysisAvailable?'Сфотографируй — Caloria сама определит блюдо и оценит калории и БЖУ. Фото отправится на распознавание автоматически.':'Распознавание блюда и БЖУ по фото. Сервис пока не подключён.';
    if($('photo-privacy-note'))$('photo-privacy-note').textContent=analysisAvailable ? 'Выбранное фото автоматически отправится сервису распознавания. Результат — оценка, которую можно поправить.' : 'Пока распознавание не подключено, фото никуда не отправляется.';
    if($('photo-analysis-progress')){
      $('photo-analysis-progress').hidden=!busy;
      $('photo-analysis-progress').setAttribute('aria-busy',String(busy));
      const progressText=photoPreparing ? (photo&&analysisReadiness==='checking'?'Подключаем распознавание…':'Подготавливаем фото…') : 'Определяем блюдо и считаем калории и БЖУ…';
      const progressTitle=$('photo-analysis-progress').querySelector('strong');
      if(progressTitle)progressTitle.textContent=progressText;else $('photo-analysis-progress').textContent=progressText;
    }
    $('photo-add-products').hidden=busy;
    if($('photo-context-details'))$('photo-context-details').hidden=!photo||!analysisAvailable||busy;
    if($('dish-summary'))$('dish-summary').setAttribute('aria-busy',String(busy));
    renderDraftTotals();
  }
  async function checkAnalysisStatus(force=false) {
    if(analysisStatusTask && (analysisReadiness==='checking'||!force))return analysisStatusTask;
    analysisReadiness='checking';renderPhoto();
    analysisStatusTask=(async()=>{
      analysisAvailable=false;
      if(!photoApi){analysisReadiness='unavailable';renderPhoto();return false;}
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);
      try{
        const response=await fetch(photoApi.status,{signal:controller.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
        if(response.ok&&response.headers.get('content-type')?.includes('application/json')){
          const data=await response.json();analysisAvailable=data?.analysisAvailable===true;
        }
      }catch{}finally{clearTimeout(timer);analysisReadiness=analysisAvailable?'ready':'unavailable';renderPhoto();}
      return analysisAvailable;
    })();
    return analysisStatusTask;
  }
  async function acceptPhoto(event) {
    const input=event.target,file=input.files?.[0];if(!file)return;
    if(draft.items.length&&!window.confirm('Заменить текущее блюдо новым фото?')){input.value='';return;}
    const version=stopPhotoAnalysis();photoPreparing=true;photoStatus('');renderPhoto();
    try{
      const photo=await preparePhoto(file);if(version!==photoVersion)return;
      draft={items:[],photo,estimate:null};$('dish-name').value='';$('photo-context').value='';
      $('photo-portion')?.setCustomValidity('');
      setMethod('photo');renderDraft();
      photoStatus('Проверяем распознавание…');
      const available=await checkAnalysisStatus();if(version!==photoVersion)return;
      photoPreparing=false;
      if(available)await analyzePhoto({automatic:true});
      else photoStatus('Фото открыто. Автораспознавание пока недоступно — калории и БЖУ ещё не рассчитаны.');
    }catch(error){if(version===photoVersion)photoStatus(error.message,true);}
    finally{input.value='';if(version===photoVersion){photoPreparing=false;renderPhoto();}}
  }
  $('meal-photo').addEventListener('change',acceptPhoto);
  $('meal-camera')?.addEventListener('change',acceptPhoto);
  $('remove-photo').addEventListener('click',()=>{
    stopPhotoAnalysis();draft.photo=null;renderPhoto();
    photoStatus(draft.items.length?'Фото удалено. Рассчитанное блюдо осталось в форме.':'Фото удалено. Можно сделать новый снимок.');
  });
  async function analyzePhoto({automatic=false}={}) {
    if(!analysisAvailable||!draft.photo||analysisController||photoPreparing)return;
    if(draft.items.length&&!automatic&&!window.confirm('Обновить расчёт блюда по этому фото?'))return;
    const version=photoVersion,controller=new AbortController();analysisController=controller;
    renderPhoto();photoStatus('');
    const timer=setTimeout(()=>controller.abort(),45000);
    try{
      const form=new FormData();form.append('photo',draft.photo.blob,'meal.jpg');
      const context=$('photo-context').value.trim().slice(0,500);if(context)form.append('context',context);
      const response=await fetch(photoApi.analyze,{method:'POST',headers:{'X-Telegram-Init-Data':window.Telegram?.WebApp?.initData||''},body:form,signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
      if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Сервис распознавания сейчас не отвечает. Фото сохранено в форме — попробуй ещё раз.');
      const data=await response.json();
      if(!response.ok)throw new Error(typeof data.error==='string'?data.error.slice(0,500):'Не удалось распознать блюдо. Попробуй ещё раз.');
      const result=photoAnalysisToDraft(data);if(version!==photoVersion)return;
      draft.items=result.items;draft.estimate=result.estimate;$('dish-name').value=result.name;
      $('photo-portion')?.setCustomValidity('');
      if($('photo-ingredients-details'))$('photo-ingredients-details').open=false;
      renderDraft();photoStatus('Готово. Название, калории и БЖУ определены. Можно сразу сохранить блюдо.');
      if(currentPage==='add'&&currentMethod==='photo'){
        $('dish-summary')?.focus({preventScroll:true});
        $('dish-summary')?.scrollIntoView?.({behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
      }
    }catch(error){
      if(version===photoVersion)photoStatus(error.name==='AbortError'?'Распознавание заняло слишком много времени. Фото осталось в форме — нажми «Повторить распознавание».':error.message,true);
    }finally{
      clearTimeout(timer);if(analysisController===controller)analysisController=null;renderPhoto();
    }
  }
  $('analyze-photo').addEventListener('click',async()=>{
    if(analysisController||photoPreparing)return;
    if(!analysisAvailable){
      photoStatus('Проверяем подключение…');
      const available=await checkAnalysisStatus(true);
      if(!available){photoStatus('Сервис распознавания ещё не подключён. Фото осталось в форме.');return;}
    }
    await analyzePhoto();
  });

  function entryCard(entry) {
    const card=element('article','entry-card'),main=element('div','entry-main');
    if(entry.photo){const img=element('img','entry-photo');img.src=entry.photo;img.alt=`Фото блюда «${entry.name}»`;img.loading='lazy';card.append(img);}
    const top=element('div','entry-meta-line');top.append(element('h3','',entry.name),element('strong','entry-energy',`${fmt(entry.nutrients.kcal,0)} ккал`));
    const line=element('div','entry-nutrition mini-macros');nutrientSummary(line,entry.nutrients);
    const source=entry.source==='photo'?'Приблизительная оценка фото':entry.source==='database'?'По справочнику продуктов':'Внесено вручную';
    main.append(top,element('p','entry-source',`${fmt(entry.grams)} г · ${source}`),line);
    if(entry.ingredients?.length>1)main.append(element('p','entry-extra',entry.ingredients.map(item=>item.name).join(' · ')));
    const actions=element('div','entry-actions');
    const edit=makeButton('','icon-button',()=>openEdit(entry.id));edit.setAttribute('aria-label',`Изменить ${entry.name}`);edit.append(icon('edit'));
    const remove=makeButton('','icon-button',()=>deleteEntry(entry.id));remove.setAttribute('aria-label',`Удалить ${entry.name}`);remove.append(icon('trash'));
    actions.append(edit,remove);card.append(main,actions);return card;
  }
  function renderDiary(){
    const list=state.entries.filter(entry=>entry.date===selectedDate),total=sumNutrition(list);
    $('diary-kcal').textContent=fmt(total.kcal,0);nutrientSummary($('diary-macros'),total);$('diary-entries').replaceChildren();
    if(!list.length){const empty=element('div','card empty-state');empty.append(icon('book'),element('h2','','Здесь будут твои блюда'),element('p','','Начни с одного продукта или сохрани целый приём пищи.'),makeButton('Добавить первое блюдо','button primary empty-action',()=>navigate('add')));$('diary-entries').append(empty);return;}
    for(const meal of MEALS){const entries=list.filter(entry=>entry.meal===meal.id).sort((a,b)=>a.createdAt-b.createdAt);if(!entries.length)continue;const group=element('section','diary-meal-group');const heading=element('div','diary-meal-heading section-heading');const name=element('h2');name.append(icon(meal.icon),document.createTextNode(meal.name));heading.append(name,element('span','muted',`${fmt(sumNutrition(entries).kcal,0)} ккал`),makeButton('Добавить','text-button',()=>navigate('add',{meal:meal.id})));group.append(heading);entries.forEach(entry=>group.append(entryCard(entry)));$('diary-entries').append(group);}
  }
  function deleteEntry(id){const entry=state.entries.find(item=>item.id===id);if(!entry)return;const next=copy(state);next.entries=next.entries.filter(item=>item.id!==id);commit(next,'Запись удалена.',()=>{if(state.entries.some(item=>item.id===id))return;const restored=copy(state);restored.entries.push(entry);commit(restored,'Запись восстановлена.');});}
  function openEdit(id){
    const entry=state.entries.find(item=>item.id===id);if(!entry)return;
    editState={id,original:copy(entry),working:copy(entry.nutrients),baseline:copy(entry.nutrients),grams:entry.grams,baselineGrams:entry.grams,manualChanged:false,display:{}};
    $('edit-id').value=id;$('edit-name').value=entry.name;$('edit-date').value=entry.date;$('edit-grams').value=formNumber(entry.grams);$('edit-grams').setCustomValidity('');$('edit-meal').value=entry.meal;fillEditNutrition();openDialog('edit-dialog');
  }
  function fillEditNutrition(){for(const key of ALL_NUTRIENTS){const value=key==='sodium'&&editState.working[key]!=null?String(Math.round(editState.working[key])):formNumber(editState.working[key]);$(`edit-${key}`).value=value;editState.display[key]=value;}}
  $('edit-grams').addEventListener('input',()=>{
    if(!editState)return;
    const input=$('edit-grams');input.setCustomValidity('');const grams=Number(input.value);
    if(!input.value||!input.validity.valid||!Number.isFinite(grams)||grams<1||grams>10000)return;
    try {editState.working=scaleNutrients(editState.baseline,grams/editState.baselineGrams);editState.grams=grams;fillEditNutrition();}
    catch {input.setCustomValidity('Проверь вес: значения пищевой ценности слишком велики.');}
  });
  for(const key of ALL_NUTRIENTS)$(`edit-${key}`).addEventListener('input',()=>{
    if(!editState)return;
    try{
      const current=readNutrition('edit');
      for(const nutrient of ALL_NUTRIENTS){if($(`edit-${nutrient}`).value===editState.display[nutrient])current[nutrient]=editState.working[nutrient];}
      editState.working=current;editState.baseline=copy(current);editState.baselineGrams=editState.grams;editState.manualChanged=true;editState.display[key]=$(`edit-${key}`).value;
    }catch{}
  });
  $('edit-form').addEventListener('submit',event=>{
    event.preventDefault();if(!editState||!$('edit-form').reportValidity())return;
    const existing=state.entries.find(entry=>entry.id===editState.id);if(!existing){toast('Эта запись уже удалена.');closeDialog('edit-dialog');return;}
    if(existing.updatedAt!==editState.original.updatedAt){toast('Запись уже изменилась в другом окне. Открой её заново.');return;}
    try{
      const entered=readNutrition('edit');for(const key of ALL_NUTRIENTS)if($(`edit-${key}`).value===editState.display[key])entered[key]=editState.working[key];
      const grams=editState.grams,ratio=grams/editState.original.grams;
      const edited={...existing,name:$('edit-name').value.trim(),date:$('edit-date').value,meal:$('edit-meal').value,grams,nutrients:cleanNutrients(entered),updatedAt:Date.now()};
      if(editState.manualChanged){edited.source='manual';delete edited.ingredients;delete edited.estimate;}
      else if(existing.ingredients)edited.ingredients=existing.ingredients.map(item=>({...item,grams:item.grams*ratio,nutrients:scaleNutrients(item.nutrients,ratio)}));
      if(edited.estimate&&ratio!==1)edited.estimate={...edited.estimate,modified:true};
      if(!validateEntry(edited))throw new Error('Проверь название, дату, вес и пищевую ценность.');
      const next=copy(state);next.entries=next.entries.map(entry=>entry.id===edited.id?edited:entry);
      if(commit(next,'Изменения сохранены.')){setDate(edited.date);closeDialog('edit-dialog');}
    }catch(error){toast(error.message);}
  });
  for(const meal of MEALS){const option=element('option','',meal.name);option.value=meal.id;$('edit-meal').append(option);}

  function renderStats(){
    const dates=Array.from({length:7},(_,index)=>shiftedDate(selectedDate,index-6));
    const days=dates.map(date=>{const entries=state.entries.filter(entry=>entry.date===date);return{date,entries,nutrients:sumNutrition(entries)};});
    const active=days.filter(day=>day.entries.length),entries=days.flatMap(day=>day.entries),total=sumNutrition(entries),max=Math.max(1,...days.map(day=>day.nutrients.kcal));
    $('week-range').textContent=`${dateLabel(dates[0],true)} — ${dateLabel(dates[6],true)}`;
    $('stats-average').textContent=active.length?fmt(total.kcal/active.length,0):'—';$('stats-meals').textContent=entries.length;
    $('stats-days').replaceChildren(document.createTextNode(`${active.length} `),element('em','','/ 7'));
    $('week-chart').replaceChildren();
    for(const day of days){const button=makeButton('',`week-bar${day.date===selectedDate?' selected':''}${day.entries.length?'':' empty'}`,()=>{setDate(day.date);navigate('diary');});button.setAttribute('aria-label',`${new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long'}).format(calendar(day.date))}: ${day.entries.length?`${fmt(day.nutrients.kcal,0)} ккал`:'нет записей'}. Открыть дневник.`);const track=element('span','week-bar-track'),fill=element('span','week-bar-fill');fill.style.height=day.entries.length?`${Math.max(day.nutrients.kcal/max*100,day.nutrients.kcal>0?3:0)}%`:'0%';track.append(fill);button.append(element('span','week-bar-value',day.entries.length?fmt(day.nutrients.kcal,0):'—'),track,element('span','week-bar-label',new Intl.DateTimeFormat('ru-RU',{weekday:'short'}).format(calendar(day.date))),element('small','',calendar(day.date).getDate()));$('week-chart').append(button);}
    $('stats-macros').replaceChildren();for(const[key,label]of[['protein','Белки'],['fat','Жиры'],['carbs','Углеводы']]){const block=element('div',`macro-summary ${key}`);block.append(element('span','macro-summary-label',label),element('strong','macro-summary-value',active.length?`${fmt(total[key]/active.length)} г`:'—'));$('stats-macros').append(block);}
  }
  function renderProfile(){$('profile-name').value=state.settings.name;$('calorie-goal').value=state.settings.calorieGoal??'';}
  $('profile-form').addEventListener('submit',event=>{event.preventDefault();if(!$('profile-form').reportValidity())return;const raw=$('calorie-goal').value,goal=raw===''?null:Number(raw);if(goal!==null&&(!Number.isInteger(goal)||goal<1||goal>20000)){toast('Укажи целое число или оставь цель пустой.');return;}const next=copy(state);next.settings={name:$('profile-name').value.trim().slice(0,40),calorieGoal:goal};commit(next,'Настройки сохранены.');});
  $('food-source-note').textContent=`${FOOD_SOURCE.note} Источник: ${FOOD_SOURCE.name}, ${FOOD_SOURCE.dataset}.`;
  $('food-source-link').href=FOOD_SOURCE.url;
  function downloadBackup(value,name){const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),anchor=element('a');anchor.href=url;anchor.download=name;document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
  $('export-data').addEventListener('click',()=>{try{downloadBackup(state,`caloria-${localDate()}.json`);$('data-status').textContent='Резервная копия подготовлена. Сохрани скачанный JSON-файл.';}catch{$('data-status').textContent='Не удалось создать файл. Попробуй открыть приложение в обычном браузере.';}});
  $('import-data').addEventListener('change',async event=>{const file=event.target.files?.[0];if(!file)return;try{if(file.size>MAX_BACKUP_BYTES)throw new Error('Резервная копия слишком большая. Максимум — 8 МБ.');const parsed=JSON.parse(await file.text());pendingImport=sanitizeState(parsed,{strict:true});$('import-description').textContent=`Будет восстановлено ${pendingImport.entries.length} ${plural(pendingImport.entries.length,['запись','записи','записей'])}, настройки и записи воды. Перед заменой текущая версия будет сохранена отдельно на устройстве.`;openDialog('import-dialog');}catch(error){pendingImport=null;$('data-status').textContent=error instanceof SyntaxError?'Не удалось прочитать JSON. Выбери резервную копию Caloria.':error.message;}finally{event.target.value='';}});
  $('confirm-import').addEventListener('click',()=>{if(!pendingImport)return;const previous=copy(state);try{localStorage.setItem(`${STORAGE_KEY}-before-import`,JSON.stringify(previous));}catch{$('data-status').textContent='Не удалось сохранить текущую копию перед заменой. Восстановление отменено: освободи место и повтори.';closeDialog('import-dialog');return;}const next=pendingImport;if(commit(next,'Дневник восстановлен.',()=>{if(commit(previous,'Предыдущий дневник восстановлен.'))renderProfile();})){pendingImport=null;closeDialog('import-dialog');renderProfile();$('data-status').textContent='Копия восстановлена. Предыдущая версия сохранена отдельно на устройстве.';}});
  window.addEventListener('storage',event=>{if(event.key!==STORAGE_KEY)return;try{state=event.newValue?sanitizeState(JSON.parse(event.newValue),{strict:true}):initialState();renderData();snapshotChanged();toast('Дневник обновлён из другого окна.');}catch{warning('В другом окне появились некорректные данные. Текущая открытая версия сохранена в памяти.');}});

  function renderData(){for(const id of ['home-date-input','add-date','diary-date'])$(id).value=selectedDate;$('home-date-label').textContent=dateLabel(selectedDate);$('diary-date-label').textContent=dateLabel(selectedDate,true);renderHome();renderDiary();renderStats();renderMealChips();}
  try{const tg=window.Telegram?.WebApp;tg?.ready();tg?.expand();if(tg?.isVersionAtLeast?.('6.1')){tg.setHeaderColor?.('#f3f6f2');tg.setBackgroundColor?.('#f3f6f2');}tg?.BackButton?.onClick(()=>{const dialog=document.querySelector('dialog[open]');if(dialog)closeDialog(dialog.id);else navigate('home');});}catch{}
  setMethod(currentMethod);route();renderDraft();renderProfile();snapshotChanged();checkAnalysisStatus();
}

if (typeof document !== 'undefined') initApp();
