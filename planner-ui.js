import { getAppSnapshot } from './app.js?v=20261204-catalog1';
import { ACTIVITY_LEVELS, PLANNER_SOURCES, PLANNER_STORAGE_KEY, estimatePlan, buildExampleMenu, sanitizeSavedProfile } from './planner.js?v=20261204-catalog1';

const $ = id => document.getElementById(id);
const number = (value, digits = 0) => Number.isFinite(value)
  ? new Intl.NumberFormat('ru-RU', { maximumFractionDigits: digits }).format(value)
  : '—';
const make = (tag, className = '', text = '') => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};
const readNumber = id => {
  const input = $(id);
  return input.value.trim() ? Number(input.value.replace(',', '.')) : null;
};
const FIELD_IDS = {
  age: 'plan-age', heightCm: 'plan-height', currentKg: 'plan-current',
  targetKg: 'plan-target', sex: 'plan-sex', activity: 'plan-activity',
  mode: 'plan-mode', pregnancyBreastfeeding: 'plan-pregnancy'
};

function initPlanner() {
  const main = $('main');
  if (!main || $('page-plan')) return;
  const page = make('section', 'page');
  page.id = 'page-plan';
  page.hidden = true;
  page.setAttribute('aria-labelledby', 'plan-title');
  // Only static markup is used here. User input and recipe text are inserted
  // through textContent / DOM nodes below, never interpolated into HTML.
  page.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">ТВОЙ РИТМ. ТВОИ ПОРЦИИ.</p><h1 id="plan-title">План питания</h1><p class="page-description">Ориентир по энергии и идеи на день — с понятным составом и рецептами.</p></div></div>
    <div class="planner-grid">
      <section class="card planner-form-card" aria-labelledby="plan-profile-title">
        <h2 id="plan-profile-title">Начнём с параметров</h2>
        <p class="fine-print">Расчёт для взрослых. Он приблизительный и не заменяет индивидуальный подбор питания.</p>
        <form id="planner-form" novalidate>
          <label>Что хочется рассчитать?<select id="plan-mode"><option value="">Выбери вариант</option><option value="maintain">Поддержание веса</option><option value="lose">Сценарий снижения веса</option></select></label>
          <div class="form-row"><label>Возраст, лет<input id="plan-age" type="number" min="1" max="120" step="1" inputmode="numeric" autocomplete="off" placeholder="Укажи возраст"></label><label>Рост, см<input id="plan-height" type="number" min="50" max="260" step="0.1" inputmode="decimal" autocomplete="off" placeholder="Укажи рост"></label></div>
          <div class="form-row"><label>Текущий вес, кг<input id="plan-current" type="number" min="10" max="500" step="0.1" inputmode="decimal" autocomplete="off" placeholder="Укажи вес"></label><label id="plan-target-label" hidden>Желаемый вес, кг<input id="plan-target" type="number" min="10" max="500" step="0.1" inputmode="decimal" autocomplete="off" placeholder="Укажи цель"></label></div>
          <label>Пол для формулы<select id="plan-sex"><option value="">Выбери вариант</option><option value="female">Женский</option><option value="male">Мужской</option></select></label>
          <label>Обычная активность<select id="plan-activity"><option value="">Выбери уровень</option></select></label>
          <p id="plan-activity-detail" class="fine-print">Учитывай обычный день, а не только отдельную тренировку.</p>
          <div class="planner-options"><label class="planner-check"><input id="plan-vegetarian" type="checkbox"><span>Меню без мяса и рыбы</span></label><label class="planner-check"><input id="plan-pregnancy" type="checkbox"><span>Беременность или грудное вскармливание</span></label><label class="planner-check"><input id="plan-confirm" type="checkbox"><span>Данные верны. Понимаю, что результат приблизительный.</span></label></div>
          <button type="submit" class="button primary full">Рассчитать и посмотреть меню</button>
          <p id="planner-form-status" class="planner-form-status form-status" role="status" aria-live="polite"></p>
          <button id="plan-clear" type="button" class="button ghost full">Сбросить параметры</button>
        </form>
      </section>
      <div id="planner-result-wrap"><section class="card planner-result-card"><p class="eyebrow">БЕЗ ГОТОВОЙ НОРМЫ ДЛЯ ВСЕХ</p><h2>План начинается с тебя</h2><p>Заполни параметры, выбери цель и подтверди данные. Здесь появятся примерные калории, порции и четыре блюда на день.</p><p class="fine-print">Расчёт не меняет цель в дневнике. Выбрать её можно отдельной кнопкой после просмотра.</p></section></div>
    </div>
    <section id="planner-menu-section" class="planner-menu-section" aria-labelledby="planner-menu-title" hidden></section>
    <details class="card planner-method"><summary>Как устроен расчёт и откуда данные?</summary><p>Формула Миффлина — Сан Жеора оценивает расход энергии в покое по возрасту, росту, весу и полу. Его умножают на выбранный коэффициент активности PAL, чтобы получить приблизительное поддержание. Расход в покое не является минимальной нормой питания.</p><p>В исходном исследовании участвовали люди 19–78 лет. В Caloria есть дополнительные технические границы: рост 120–230 см, вес 35–250 кг, ИМТ 18,5–50 и меню до 4 500 ккал. Они ограничивают возможности калькулятора, а не определяют здоровье человека. ИМТ не различает мышцы и жировую ткань.</p><p>Для PAL взят диапазон NIDDK: 1,4–2,5. Значения 1,4 и 1,6 описаны этим источником; варианты 1,8 и 2,0 здесь служат упрощённой самооценкой активности. Это не динамическая модель NIDDK и не прогноз веса.</p><p>Сценарий снижения включается только по твоему выбору после подтверждения данных. Уменьшение на 5–15% — пример для сравнения, а не универсальная рекомендация. Срок достижения веса не рассчитывается: потребности со временем меняются.</p><p>Рационы 1 200 ккал и ниже здесь не создаются: NICE относит низкоэнергетические подходы к программам с профессиональным сопровождением. Более высокая калорийность сама по себе не подтверждает, что рацион полноценен и подходит человеку.</p><p>Меню собрано из справочника USDA. Продукты, марки и приготовление различаются. Сахара — все сахара продукта; натрий — не масса поваренной соли. «—» означает отсутствие данных, а не нулевое содержание.</p><div id="planner-sources" class="planner-source-list"></div></details>`;
  main.append(page);

  // Explicit label associations keep select names stable for accessibility
  // tools; their option text must not become part of the accessible label.
  for (const [id, label] of [
    ['plan-mode', 'Что хочется рассчитать?'], ['plan-age', 'Возраст, лет'],
    ['plan-height', 'Рост, см'], ['plan-current', 'Текущий вес, кг'],
    ['plan-target', 'Желаемый вес, кг'], ['plan-sex', 'Пол для формулы'],
    ['plan-activity', 'Обычная активность'],
    ['plan-vegetarian', 'Меню без мяса и рыбы'],
    ['plan-pregnancy', 'Беременность или грудное вскармливание'],
    ['plan-confirm', 'Данные верны. Понимаю, что результат приблизительный.']
  ]) {
    $(id).setAttribute('aria-label', label);
    $(id).closest('label')?.setAttribute('for', id);
  }

  for (const activity of ACTIVITY_LEVELS) {
    const option = make('option', '', activity.name);
    option.value = activity.id;
    $('plan-activity').append(option);
  }
  for (const source of PLANNER_SOURCES) {
    const link = make('a', '', source.title);
    link.href = source.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    $('planner-sources').append(link);
  }

  // Ordinary data-page buttons use the app's single delegated router.
  const home = $('page-home');
  if (home) {
    const card = make('section', 'card planner-cta');
    const content = make('div');
    content.append(make('p', 'eyebrow', 'ЧТО ПРИГОТОВИТЬ СЕГОДНЯ?'), make('h2', '', 'План, который учитывает тебя'), make('p', '', 'Примерные калории, понятные порции и рецепты на день.'));
    const button = make('button', 'button secondary', 'Составить план');
    button.type = 'button'; button.dataset.page = 'plan';
    card.append(content, button);
    home.insertBefore(card, home.querySelector('.home-recipes') || home.querySelector('.additional-nutrients') || null);
  }
  const profileGrid = document.querySelector('#page-profile .profile-grid');
  if (profileGrid) {
    const card = make('section', 'card planner-cta');
    const content = make('div'); content.append(make('h2', '', 'Подобрать ориентир'), make('p', '', 'Введи параметры и посмотри пример меню. Текущая цель изменится только после твоего выбора.'));
    const button = make('button', 'button secondary', 'Открыть план питания');
    button.type = 'button'; button.dataset.page = 'plan'; card.append(content, button); profileGrid.append(card);
  }

  let activePlan = null;
  let restoredDeficit = null;
  const form = $('planner-form');
  const resultWrap = $('planner-result-wrap');
  const menuSection = $('planner-menu-section');
  const status = $('planner-form-status');

  function readProfile() {
    return {
      age: readNumber('plan-age'), heightCm: readNumber('plan-height'), currentKg: readNumber('plan-current'), targetKg: readNumber('plan-target'),
      sex: $('plan-sex').value, activity: $('plan-activity').value, mode: $('plan-mode').value,
      vegetarian: $('plan-vegetarian').checked, pregnancyBreastfeeding: $('plan-pregnancy').checked, confirmed: $('plan-confirm').checked,
      deficitPercent: $('plan-mode').value === 'lose' ? restoredDeficit : null
    };
  }
  function updateConditionalFields() {
    const lose = $('plan-mode').value === 'lose';
    $('plan-target-label').hidden = !lose;
    $('plan-target').disabled = !lose;
    $('plan-activity-detail').textContent = ACTIVITY_LEVELS.find(item => item.id === $('plan-activity').value)?.detail || 'Учитывай обычный день, а не только отдельную тренировку.';
  }
  function showMessage(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('error', isError);
  }
  function resetResult(message = 'Подтверди параметры, чтобы увидеть новый расчёт.') {
    activePlan = null;
    menuSection.hidden = true;
    menuSection.replaceChildren();
    const card = make('section', 'card planner-result-card');
    card.append(make('p', 'eyebrow', 'ТВОЙ ОРИЕНТИР'), make('h2', '', 'Данные меняются — план тоже'), make('p', '', message));
    resultWrap.replaceChildren(card);
  }
  function markErrors(result) {
    for (const id of Object.values(FIELD_IDS)) $(id)?.removeAttribute('aria-invalid');
    for (const error of result.errors) $(FIELD_IDS[error.field])?.setAttribute('aria-invalid', 'true');
    if (result.errors.length) $(FIELD_IDS[result.errors[0].field])?.focus();
  }
  function renderBlocked(result) {
    activePlan = null; menuSection.hidden = true; menuSection.replaceChildren();
    const card = make('section', 'card planner-result-card');
    const title = result.code === 'invalid' || result.code === 'unconfirmed' ? 'Нужно немного уточнить' : 'Здесь нужен другой ориентир';
    card.append(make('h2', '', title), make('p', 'notice', result.message));
    if (result.errors.length) {
      const list = make('ul'); result.errors.forEach(error => list.append(make('li', '', error.message))); card.append(list);
    }
    const button = make('button', 'button secondary', 'Продолжить в дневнике');
    button.type = 'button'; button.dataset.page = 'diary'; card.append(button);
    if (!['invalid', 'unconfirmed', 'under-18', 'pregnancy-breastfeeding', 'underweight', 'low-energy'].includes(result.code)) {
      const settings = make('button', 'button ghost', 'Указать цель специалиста');
      settings.type = 'button'; settings.dataset.page = 'profile'; card.append(settings);
    }
    resultWrap.replaceChildren(card);
    showMessage(result.errors[0]?.message || result.message, true);
  }
  function addMetric(parent, label, value, note = '') {
    const item = make('div', 'planner-metric');
    item.append(make('span', '', label), make('strong', '', value));
    if (note) item.append(make('small', '', note)); parent.append(item);
  }
  function nutritionSummary(nutrients, className = 'planner-summary') {
    const list = make('dl', className);
    for (const [key, title, unit] of [['kcal', 'Калории', 'ккал'], ['protein', 'Белки', 'г'], ['fat', 'Жиры', 'г'], ['carbs', 'Углеводы', 'г'], ['fiber', 'Клетчатка', 'г'], ['sugar', 'Сахара', 'г'], ['sodium', 'Натрий', 'мг']]) {
      const item = make('div');
      item.append(make('dt', '', title), make('dd', '', nutrients[key] == null ? '—' : `${number(nutrients[key], key === 'kcal' || key === 'sodium' ? 0 : 1)} ${unit}`));
      list.append(item);
    }
    return list;
  }
  function savePlan() {
    if (!activePlan) return;
    try {
      localStorage.setItem(PLANNER_STORAGE_KEY, JSON.stringify({
        version: 1, profile: sanitizeSavedProfile(activePlan.profile),
        savedAt: new Date().toISOString()
      }));
      showMessage('Параметры плана сохранены в этом браузере. В дневник еда не добавлялась.');
      $('plan-save-status').textContent = 'План сохранён на устройстве.';
    } catch {
      showMessage('Не удалось сохранить план на устройстве. Параметры и меню остались на экране; проверь доступное место и настройки браузера.', true);
      $('plan-save-status').textContent = 'План пока не сохранён. Параметры остались на экране.';
    }
  }
  function updateApplyButton() {
    const button = $('plan-apply-goal');
    if (!button || !activePlan) return;
    const already = getAppSnapshot()?.settings?.calorieGoal === activePlan.result.calorieGoal;
    button.disabled = already;
    button.textContent = already ? 'Эта цель уже выбрана' : 'Использовать эту цель';
  }
  function applyGoal() {
    if (!activePlan?.result.canApply) return;
    const goal = activePlan.result.calorieGoal;
    window.dispatchEvent(new CustomEvent('caloria:set-calorie-goal', { detail: { calorieGoal: goal } }));
    if (getAppSnapshot()?.settings?.calorieGoal === goal) {
      $('plan-save-status').textContent = `Цель дневника: ${number(goal)} ккал. Еда не добавлялась.`;
      updateApplyButton();
    } else {
      $('plan-save-status').textContent = 'Цель не сохранилась. Проверь доступное место и настройки браузера, затем повтори.';
    }
  }
  function renderMenu(menu) {
    const heading = make('div', 'section-heading');
    const title = make('h2', '', 'Что можно приготовить'); title.id = 'planner-menu-title';
    heading.append(title, make('span', 'fine-print', 'Пример на один день'));
    const cards = make('div', 'planner-menu');
    for (const meal of menu.meals) {
      const card = make('article', 'card planner-meal');
      const top = make('div', 'section-heading');
      top.append(make('span', 'eyebrow', meal.name), make('span', '', `≈ ${number(meal.nutrients.kcal)} ккал`));
      card.append(top, make('h3', '', meal.title));
      const list = make('ul', 'planner-foods');
      for (const item of meal.items) {
        const row = make('li', 'planner-food-row');
        row.append(make('span', '', `${item.emoji} ${item.name}`), make('span', 'planner-food-amount', `${number(item.grams, 1)} г`)); list.append(row);
      }
      const macros = make('p', 'fine-print', `Б ${number(meal.nutrients.protein, 1)} г · Ж ${number(meal.nutrients.fat, 1)} г · У ${number(meal.nutrients.carbs, 1)} г`);
      const recipeButton = make('button', 'button secondary full', 'Открыть рецепт');
      recipeButton.type = 'button';
      recipeButton.addEventListener('click', () => window.dispatchEvent(new CustomEvent('caloria:open-recipe', { detail: { recipeId: meal.recipeId, servings: meal.servings } })));
      card.append(list, macros, recipeButton); cards.append(card);
    }
    const total = make('section', 'card planner-total');
    total.append(make('h3', '', 'Итого в этом меню'), nutritionSummary(menu.total), make('p', 'fine-print', `Расчёт по фактическим ингредиентам и порциям. Ориентир: ${number(menu.calorieGoal)} ккал; пример: ${number(menu.total.kcal)} ккал.`));
    if (menu.allergens.length) total.append(make('p', 'fine-print', `В составе есть: ${menu.allergens.join(', ')}. При аллергии проверь все ингредиенты и марки продуктов; это не лечебное меню.`));
    total.append(make('p', 'fine-print', menu.note));
    if (menu.total.sugar == null || menu.total.fiber == null || menu.total.sodium == null) total.append(make('p', 'fine-print', '«—»: для одного или нескольких ингредиентов данных нет, поэтому общий показатель не выводится как ноль.'));
    menuSection.replaceChildren(heading, cards, total); menuSection.hidden = false;
  }
  function renderPlan(profile, result, menu) {
    activePlan = { profile: { ...profile, deficitPercent: result.mode === 'lose' ? result.deficitPercent : null }, result, menu };
    restoredDeficit = activePlan.profile.deficitPercent;
    const card = make('section', 'card planner-result-card');
    card.append(make('p', 'eyebrow', result.mode === 'lose' ? 'СЦЕНАРИЙ ДЛЯ СРАВНЕНИЯ' : 'ПРИБЛИЗИТЕЛЬНЫЙ ОРИЕНТИР'));
    card.append(make('h2', '', result.mode === 'lose' ? 'Твой пример на день' : 'Энергия на обычный день'));
    const hero = make('div', 'planner-number'); hero.append(make('strong', '', `≈ ${number(result.calorieGoal)}`), make('span', '', 'ккал в день')); card.append(hero);
    const metrics = make('div', 'planner-metrics');
    addMetric(metrics, 'Поддержание сейчас', `≈ ${number(result.maintenanceKcal)}`, 'ккал в день');
    addMetric(metrics, result.mode === 'lose' ? 'В этом примере' : 'Режим', result.mode === 'lose' ? `−${number(result.deficitPercent)}%` : 'Поддержание', result.mode === 'lose' ? 'от расчётной энергии' : 'без уменьшения');
    if (result.mode === 'lose') addMetric(metrics, 'Желаемый вес', `${number(result.targetKg, 1)} кг`, 'без обещания срока');
    card.append(metrics, make('p', 'fine-print', result.note));
    if (result.mode === 'lose') {
      const label = make('label', '', 'Сравнить другой пример');
      const select = make('select'); select.id = 'plan-deficit';
      for (const value of [5, 10, 15]) { const option = make('option', '', `На ${value}% ниже расчётного поддержания`); option.value = String(value); option.selected = value === result.deficitPercent; select.append(option); }
      label.append(select); card.append(label);
      const compare = make('button', 'button secondary full', 'Обновить пример'); compare.type = 'button';
      compare.addEventListener('click', () => calculate({ ...activePlan.profile, deficitPercent: Number(select.value), confirmed: true })); card.append(compare);
    }
    const apply = make('button', 'button primary full', 'Использовать эту цель'); apply.type = 'button'; apply.id = 'plan-apply-goal'; apply.addEventListener('click', applyGoal);
    const save = make('button', 'button secondary full', 'Сохранить план на устройстве'); save.type = 'button'; save.addEventListener('click', savePlan);
    const saveStatus = make('p', 'form-status'); saveStatus.id = 'plan-save-status'; saveStatus.setAttribute('role', 'status');
    card.append(apply, save, saveStatus, make('p', 'fine-print', 'Кнопка цели меняет только ориентир дневника. Меню не записывается как съеденное.'));
    resultWrap.replaceChildren(card); renderMenu(menu); updateApplyButton();
  }
  function calculate(profile) {
    const result = estimatePlan(profile); markErrors(result);
    if (!result.ok) { renderBlocked(result); return; }
    try {
      const menu = buildExampleMenu(result.calorieGoal, profile.vegetarian);
      renderPlan(profile, result, menu);
      showMessage('Расчёт готов. Посмотри порции и рецепты; цель дневника пока не изменена.');
    } catch {
      resetResult('Не удалось собрать пример меню. Параметры остались в форме; попробуй обновить страницу.');
      showMessage('Меню не загрузилось. Цель дневника не менялась.', true);
    }
  }

  form.addEventListener('submit', event => { event.preventDefault(); calculate(readProfile()); });
  function onProfileEdit(event) {
    if (event.target.id !== 'plan-confirm') { $('plan-confirm').checked = false; restoredDeficit = null; }
    if (activePlan) resetResult();
    showMessage(''); updateConditionalFields();
  }
  form.addEventListener('input', onProfileEdit);
  form.addEventListener('change', onProfileEdit);
  $('plan-clear').addEventListener('click', () => {
    form.reset(); restoredDeficit = null; updateConditionalFields(); resetResult();
    for (const id of Object.values(FIELD_IDS)) $(id)?.removeAttribute('aria-invalid');
    try { localStorage.removeItem(PLANNER_STORAGE_KEY); showMessage('Параметры плана сброшены. Цель и записи дневника сохранены.'); }
    catch { showMessage('Форма сброшена. Удалить сохранённые параметры из браузера не удалось.', true); }
  });
  window.addEventListener('caloria:statechange', updateApplyButton);

  try {
    const raw = localStorage.getItem(PLANNER_STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved?.version !== 1) throw new TypeError('Unknown planner version');
      const profile = sanitizeSavedProfile(saved.profile);
      if (!profile) throw new TypeError('Invalid planner profile');
      for (const [key, id] of Object.entries(FIELD_IDS)) {
        if (key === 'pregnancyBreastfeeding') $(id).checked = profile[key];
        else $(id).value = profile[key] ?? '';
      }
      $('plan-vegetarian').checked = profile.vegetarian;
      restoredDeficit = profile.deficitPercent;
      $('plan-confirm').checked = false;
      showMessage('Сохранённые параметры загружены. Проверь их и подтверди для нового расчёта.');
    }
  } catch { showMessage('Сохранённые параметры недоступны. Можно заполнить форму заново; дневник не изменён.', true); }
  updateConditionalFields();
  if (location.hash === '#plan') window.dispatchEvent(new CustomEvent('caloria:navigate', { detail: { page: 'plan' } }));
}

if (typeof document !== 'undefined') initPlanner();
