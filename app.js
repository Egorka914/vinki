'use strict';

/* =========================================================
   Венки Памяти — клиентская логика
   ========================================================= */

const find = (selector) => document.querySelector(selector);
const onFile = location.protocol === 'file:';
const home = document.body.classList.contains('home');

/* ---- Каталог: встроенный fallback ---- */
const PRODUCTS = [
  {
    id: '1', name: 'Белые розы и лилии',
    category: 'fresh', categoryLabel: 'Живые цветы',
    level: 'classic', levelLabel: 'Классические',
    height: '120 см', color: 'white', colorLabel: 'Белый',
    price: 11900,
    desc: 'Белые розы, лилии, хвоя и папоротник.',
    composition: ['Белые розы — 9 шт.', 'Белые лилии — 5 шт.', 'Хвоя и папоротник', 'Основа — овальный каркас, высота 120 см'],
    imagePosition: '0% 0%',
  },
  {
    id: '2', name: 'Лилии и эвкалипт',
    category: 'fresh', categoryLabel: 'Живые цветы',
    level: 'solemn', levelLabel: 'Торжественные',
    height: '140 см', color: 'white', colorLabel: 'Белый',
    price: 16900,
    desc: 'Крупные белые лилии, эвкалипт и хвойные ветви.',
    composition: ['Крупные белые лилии — 7 шт.', 'Ветви эвкалипта', 'Хвоя и зелень', 'Основа — овальный каркас, высота 140 см'],
    imagePosition: '50% 0%',
  },
  {
    id: '3', name: 'Красные розы и зелень',
    category: 'fresh', categoryLabel: 'Живые цветы',
    level: 'classic', levelLabel: 'Классические',
    height: '120 см', color: 'burgundy', colorLabel: 'Бордовый',
    price: 10900,
    desc: 'Красные розы, хвоя, папоротник, эвкалипт.',
    composition: ['Красные розы — 11 шт.', 'Хвоя и папоротник', 'Ветви эвкалипта', 'Основа — овальный каркас, высота 120 см'],
    imagePosition: '100% 0%',
  },
  {
    id: '4', name: 'Кремовые розы и лилии',
    category: 'fresh', categoryLabel: 'Живые цветы',
    level: 'basic', levelLabel: 'Базовые',
    height: '90 см', color: 'cream', colorLabel: 'Кремовый',
    price: 6900,
    desc: 'Кремовые розы, лилии, мягкая зелень.',
    composition: ['Кремовые розы — 7 шт.', 'Белые лилии — 3 шт.', 'Мягкая зелень', 'Основа — компактный каркас, высота 90 см'],
    imagePosition: '0% 100%',
  },
  {
    id: '5', name: 'Классический светлый',
    category: 'artificial', categoryLabel: 'Искусственные цветы',
    level: 'basic', levelLabel: 'Базовые',
    height: '120 см', color: 'white', colorLabel: 'Белый',
    price: 4900,
    desc: 'Белые цветы на тёмно-зелёной основе.',
    composition: ['Белые искусственные розы и лилии', 'Тёмно-зелёная основа', 'Хвоя и декоративная зелень', 'Основа — овальный каркас, высота 120 см'],
    imagePosition: '50% 100%',
  },
  {
    id: '6', name: 'Бордовый с кремовым',
    category: 'artificial', categoryLabel: 'Искусственные цветы',
    level: 'classic', levelLabel: 'Классические',
    height: '140 см', color: 'burgundy cream', colorLabel: 'Бордовый и кремовый',
    price: 7900,
    desc: 'Контрастная овальная композиция.',
    composition: ['Бордовые и кремовые искусственные розы', 'Хвоя и зелень', 'Контрастная овальная композиция', 'Основа — каркас, высота 140 см'],
    imagePosition: '100% 100%',
  },
];

/* ---- Форматирование цены и пересчёт по высоте ---- */
const formatPrice = (value) =>
  new Intl.NumberFormat('ru-RU').format(Math.round(Number(value) || 0)) + ' ₽';

function linePrice(productId, size) {
  const product = PRODUCTS.find((p) => p.id === productId);
  if (!product || !product.price) return 0;
  const base = parseInt(product.height, 10) || 120;
  return Math.round((product.price * size) / base / 100) * 100;
}

function cartTotal() {
  return cartItems().reduce(
    (sum, item) => sum + linePrice(item.id, item.size) * item.quantity, 0
  );
}

/* ---- Важно: объявления до использования (без TDZ) ---- */
let productModal = null;
let currentModalIndex = -1;
let cart = null;
let feedback = null;
let responseText = null;
let cardControls = [];

let requestId = null;
let persistent = false;
let sending = false;
let preview = true;
let apiOrdersUrl = '/api/orders.php';
let apiProductsUrl = '/api/products.php';
let apiStatusUrl = '/api/status.php';

if (home && location.hash === '#catalog') location.replace('catalog.html');

const prefix = home ? '' : 'index.html';

/* ---------- Шапка ---------- */
const header = find('#header');
if (header) {
  header.innerHTML = `
    <div class="wrap bar">
      <a class="brand" href="index.html">Венки Памяти</a>
      <nav id="navigation" aria-label="Основная навигация">
        <a href="index.html">Главная</a>
        <a href="catalog.html">Каталог</a>
        <a href="${prefix}#delivery">Как выбрать</a>
        <button class="link" type="button" data-contact>Контакты</button>
      </nav>
      <select id="city" aria-label="Город доставки"></select>
      <button id="basket" class="btn" type="button">
        Корзина <span id="amount" aria-live="polite">0</span>
      </button>
      <button class="outline" id="menu" type="button"
              aria-controls="navigation" aria-expanded="false">Меню</button>
    </div>`;
}

/* ---------- Подвал ---------- */
const footer = find('#footer');
if (footer) {
  footer.innerHTML = `
    <div class="wrap shop-footer">
      <div><a class="brand" href="index.html">Венки Памяти</a><p>© 2026 Венки Памяти</p></div>
      <div><strong>Покупателям</strong><a href="catalog.html">Каталог</a><a href="index.html#delivery">Как выбрать</a><a href="index.html#questions">Оплата и доставка</a></div>
      <div><strong>Магазин</strong><button class="link" data-contact>Контакты и реквизиты</button><a href="privacy.html">Персональные данные</a><a href="terms.html">Условия использования</a><button class="link" id="settings">Настройки cookie</button></div>
      <a href="#header">Наверх ↑</a>
    </div>`;
}

/* ---------- Диалоги ---------- */
document.body.insertAdjacentHTML('beforeend', `
  <dialog id="contacts" aria-labelledby="contactTitle">
    <div class="dialog-top">
      <h2 id="contactTitle">Контакты и реквизиты</h2>
      <button class="outline" type="button" data-close aria-label="Закрыть">×</button>
    </div>
    <div class="contacts-card">
      <div class="contacts-brand">
        <div class="contacts-logo" aria-hidden="true">ВП</div>
        <div>
          <strong class="contacts-name">Венки Памяти</strong>
          <p class="contacts-sub">Ритуальные композиции · согласование и доставка</p>

        </div>
      </div>
      <dl class="contacts-list">
        <div><dt>Почта</dt><dd><a id="sellerMail" href="mailto:samoilin.e@mail.ru">samoilin.e@mail.ru</a></dd></div>
        <div><dt>Телефон</dt><dd>+7 (___) ___-__-__</dd></div>
        <div><dt>Мессенджеры</dt><dd>[ссылки продавца]</dd></div>
        <div><dt>Продавец</dt><dd>[наименование, ИНН, ОГРН, адрес]</dd></div>
      </dl>
      <a class="btn" id="askStock" href="mailto:samoilin.e@mail.ru">Уточнить наличие по почте</a>
    </div>
  </dialog>

  <dialog id="productModal" aria-labelledby="productTitle">
    <div class="dialog-top">
      <div class="product-badges" id="productBadges"></div>
      <button class="outline" type="button" data-close aria-label="Закрыть">×</button>
    </div>
    <div class="product-modal-grid">
      <div class="product-modal-media" id="productMedia" role="img"></div>
      <div class="product-modal-info">
        <h2 id="productTitle"></h2>
        <p class="product-modal-desc" id="productDesc"></p>
        <p class="product-modal-price" id="productPrice"></p>
        <div class="product-modal-meta" id="productMeta"></div>
        <div class="product-composition">
          <h3>Состав и оформление</h3>
          <ul id="productComposition"></ul>
        </div>
        <p class="notice" id="productNote">
          Стоимость указана ориентировочно для выбранной высоты и подтверждается менеджером.
          Оплата — после согласования, в личном сообщении.
        </p>
        <div class="product-modal-actions" id="productModalActions"></div>
      </div>
    </div>
  </dialog>

  <dialog id="cart" aria-labelledby="cartTitle">
    <div class="dialog-top">
      <h2 id="cartTitle">Корзина</h2>
      <button class="outline" type="button" data-close aria-label="Закрыть">×</button>
    </div>
    <div id="rows"></div>
    <p id="total"></p>
    <div id="paymentNote"><p class="notice">Перед оплатой согласуйте наличие, стоимость и время доставки.</p>
      <button type="button" class="outline" data-contact>Связаться с продавцом</button></div>
    <p id="feedback" role="status"></p>
    <div class="actions" id="cartActions">
      <a href="catalog.html" class="outline">В каталог</a>
      <button id="checkout" class="btn" type="button">Оформить заявку</button>
    </div>
    <form id="orderForm" method="post" hidden>
      <fieldset>
        <legend>Оформление заявки</legend>
        <p class="notice" id="orderSummary" hidden></p>
        <label>ФИО
          <input name="name" autocomplete="name" required maxlength="120" placeholder="Фамилия, имя, отчество">
        </label>
        <label>Номер телефона
          <input name="phone" type="tel" autocomplete="tel" required maxlength="32" placeholder="+7 (___) ___-__-__">
        </label>
        <label>Почта (необязательно)<input name="email" type="email" autocomplete="email" maxlength="254"></label>
        <label>Город доставки
          <select name="city" id="orderCity" required></select>
        </label>
        <label>Адрес доставки<input name="address" required minlength="3" maxlength="300" autocomplete="street-address" placeholder="Улица, дом, зал"></label>
        <label>Надпись на траурной ленте (необязательно)
          <textarea rows="2" name="ribbon" maxlength="180" placeholder="Например: «Светлая память» от семьи"></textarea>
        </label>
        <label>Пожелания и детали (необязательно)
          <textarea rows="3" name="note" maxlength="500" placeholder="Время церемонии, зал, ориентиры, особые просьбы"></textarea>
        </label>
        <label class="agree">
          <input type="checkbox" name="consent" required>
          <span>Даю <a href="privacy.html#consent" target="_blank" rel="noopener">согласие на обработку персональных данных</a> для обработки заявки.</span>
        </label>
        <div id="contactStep" hidden>
          <label>Как с вами связаться?
            <select name="contactMethod" required disabled>
              <option value="">Выберите способ связи</option>
              <option>Звонок</option><option>СМС</option><option>Telegram</option><option>WhatsApp</option>
              <option>MAX</option><option>VK Мессенджер</option><option>Viber</option><option>Signal</option>
              <option>WeChat</option><option>Discord</option><option>Другой мессенджер</option>
            </select>
          </label>
          <label hidden>Название или ник в мессенджере<input name="messenger" maxlength="100" placeholder="Ник, ссылка или номер"></label>
          <button type="button" class="link" id="backToDetails">← Изменить данные</button>
        </div>
        <p class="notice" id="mode">Продавец подтвердит наличие, цену и доставку до оплаты.</p>
        <button class="btn" type="submit">Выбрать способ связи →</button>
      </fieldset>
      <p role="status" id="response"></p>
    </form>
  </dialog>

  <aside id="cookies" aria-label="Настройки cookie" hidden>
    <p>Корзина и город сохраняются на время сеанса. Разрешить запоминать их между посещениями?
       Выбор хранится в cookie.
       <a href="privacy.html#cookies-info">Подробнее</a>
    </p>
    <div class="actions">
      <button class="outline" type="button" id="essential">Только необходимые</button>
      <button class="btn" type="button" id="remember">Разрешить</button>
    </div>
  </aside>`);

/* ---------- Ссылки на элементы ---------- */
productModal = find('#productModal');
cart = find('#cart');
feedback = find('#feedback');
responseText = find('#response');

/* ---------- Навигация ---------- */
const nav = find('#navigation');
const menu = find('#menu');

function toggleMenu(open) {
  if (!nav || !menu) return;
  nav.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', String(open));
}

if (menu && nav) {
  menu.onclick = () => toggleMenu(!nav.classList.contains('open'));
  nav.onclick = (event) => {
    if (event.target.closest('a, button')) toggleMenu(false);
  };
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && nav.classList.contains('open')) {
      toggleMenu(false);
      menu.focus();
    }
  });
  for (const link of nav.querySelectorAll('a')) {
    if (link.hash) continue;
    const samePath = link.pathname === location.pathname;
    const homeAlias = home && link.pathname.endsWith('/index.html');
    if (samePath || homeAlias) link.setAttribute('aria-current', 'page');
  }
}

/* ---------- Контакты / закрытие ---------- */
for (const button of document.querySelectorAll('[data-contact]')) {
  button.onclick = () => {
    const list = cartItems().map(item => PRODUCTS[Number(item.id)-1].name + ', ' + item.size + ' см × ' + item.quantity);
    const totalLine = list.length ? 'Итого по каталогу: ' + formatPrice(cartTotal()) : '';
    const message = ['Здравствуйте! Подскажите, пожалуйста, наличие и стоимость.', ...list, totalLine, city?.value || ''].filter(Boolean).join('\n');
    find('#askStock').href = 'mailto:samoilin.e@mail.ru?subject=' + encodeURIComponent('Наличие венков') + '&body=' + encodeURIComponent(message);
    find('#contacts').showModal();
  };
}
for (const button of document.querySelectorAll('[data-close]')) {
  button.onclick = () => button.closest('dialog')?.close();
}

/* ---------- Города ---------- */
const city = find('#city');
const orderCity = find('#orderCity');

function fillCities(select) {
  if (!select) return;
  select.add(new Option('Выбрать город', ''));
  for (const value of cities) select.add(new Option(value, value));
}
fillCities(city);
fillCities(orderCity);

/* ---------- Корзина: состояние ---------- */
const KEY = 'venki-cart-v1';

function readState() {
  try {
    const preference =
      document.cookie.match(/(?:^|; )venkiChoice=(yes|no)(?:;|$)/)?.[1] ||
      sessionStorage.getItem('venkiChoice');
    const storage = preference === 'yes' ? localStorage : sessionStorage;
    const raw = JSON.parse(storage.getItem(KEY));
    return { preference, value: raw && typeof raw === 'object' ? raw : {} };
  } catch {
    return { preference: null, value: {} };
  }
}

const state = readState();
persistent = state.preference === 'yes';

const heights = Array.from({length:10}, (_, i) => 90 + i * 10);
const selections = PRODUCTS.map(product => parseInt(product.height, 10));
const lines = new Map();

function restoreLines(saved) {
  lines.clear();
  PRODUCTS.forEach((product, index) => {
    const size = saved.selections?.[index];
    selections[index] = heights.includes(size) ? size : parseInt(product.height, 10);
    const oldCount = saved.quantities?.[index];
    if (!Array.isArray(saved.items) && Number.isInteger(oldCount) && oldCount > 0 && oldCount <= 99) {
      lines.set(product.id + '/' + selections[index], oldCount);
    }
  });
  if (!Array.isArray(saved.items)) return;
  for (const item of saved.items) {
    if (!PRODUCTS.some(p => p.id === item?.id) || !heights.includes(item.size)) continue;
    if (Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 99) {
      lines.set(item.id + '/' + item.size, item.quantity);
    }
  }
}

function cartItems() {
  return Array.from(lines, ([key, quantity]) => {
    const [id, height] = key.split('/');
    return {id, size:Number(height), quantity};
  });
}

function selectedCount(index) {
  return lines.get(PRODUCTS[index].id + '/' + selections[index]) || 0;
}

function totalCount() {
  return Array.from(lines.values()).reduce((sum, count) => sum + count, 0);
}

function sizeChoice(index) {
  const select = document.createElement('select');
  select.className = 'size-choice';
  select.setAttribute('aria-label', 'Желаемая высота — ' + PRODUCTS[index].name);
  for (const size of heights) select.add(new Option('Высота ' + size + ' см', String(size)));
  select.value = String(selections[index]);
  select.onchange = () => {
    selections[index] = Number(select.value);
    saveCart();
    if (productModal.open) {
      renderProductModalActions(currentModalIndex);
      find('#productModalActions select')?.focus({preventScroll:true});
    }
  };
  return select;
}
restoreLines(state.value);

const savedCity = cities.includes(state.value.city) ? state.value.city : '';
if (city) city.value = savedCity;
if (orderCity) orderCity.value = savedCity;

requestId = /^[a-f0-9-]{36}$/i.test(state.value.id) ? state.value.id : null;

function saveCart() {
  if (persistent && !onFile && !document.cookie.split('; ').includes('venkiChoice=yes')) {
    persistent = false;
  }
  updateControls();
  try {
    const storage = persistent ? localStorage : sessionStorage;
    storage.setItem(KEY, JSON.stringify({
      city: city?.value ?? '',
      selections, items: cartItems(),
      id: requestId,
    }));
  } catch {
    if (feedback) feedback.textContent = 'Хранение в браузере отключено. Корзина доступна на этой странице.';
  }
}

function chooseCookies(value) {
  persistent = value === 'yes';
  try {
    document.cookie =
      'venkiChoice=' + value + '; Path=/; Max-Age=15552000; SameSite=Lax' +
      (location.protocol === 'https:' ? '; Secure' : '');
    sessionStorage.setItem('venkiChoice', value);
    (persistent ? sessionStorage : localStorage).removeItem(KEY);
  } catch { persistent = false; }
  saveCart();
  const banner = find('#cookies');
  if (banner) banner.hidden = true;
}

window.addEventListener('storage', (event) => {
  if (event.key !== KEY || !persistent) return;
  if (!event.newValue) {
    persistent = false;
    sessionStorage.setItem('venkiChoice', 'no');
    return;
  }
  if (sending) return;
  const next = readState().value;
  restoreLines(next);
  requestId = next.id || null;
  const nextCity = cities.includes(next.city) ? next.city : '';
  if (city) city.value = nextCity;
  if (orderCity) orderCity.value = nextCity;
  updateControls();
  if (cart?.open) drawCart();
});

const cookiesBanner = find('#cookies');
if (cookiesBanner) cookiesBanner.hidden = Boolean(state.preference);
find('#essential')?.addEventListener('click', () => chooseCookies('no'));
find('#remember')?.addEventListener('click', () => chooseCookies('yes'));
find('#settings')?.addEventListener('click', () => {
  const banner = find('#cookies');
  if (!banner) return;
  banner.hidden = false;
  find('#essential')?.focus();
});

function syncCity(event) {
  const value = event.target.value;
  if (city) city.value = value;
  if (orderCity) orderCity.value = value;
  saveCart();
}
city?.addEventListener('change', syncCity);
orderCity?.addEventListener('change', syncCity);

/* ---------- Рендер карточек ---------- */
function buildCard(product) {
  const card = document.createElement('article');
  card.className = 'card';
  card.dataset.color = product.color;
  card.dataset.category = product.category;
  card.dataset.level = product.level;

  const media = document.createElement('div');
  media.className = 'card-media';
  media.setAttribute('role', 'img');
  media.setAttribute('aria-label', 'Траурный венок «' + product.name + '»');
  media.style.backgroundPosition = product.imagePosition;

  const body = document.createElement('div');
  body.className = 'card-body';

  const h2 = document.createElement('h2');
  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.className = 'card-open';
  openBtn.dataset.details = product.id;
  openBtn.textContent = product.name;
  h2.append(openBtn);

  const meta = document.createElement('div');
  meta.className = 'card-meta';
  const heightSpan = document.createElement('span');
  heightSpan.className = 'height';
  heightSpan.textContent = product.height;
  const matSpan = document.createElement('span');
  matSpan.textContent = product.categoryLabel;
  meta.append(heightSpan, matSpan);

  const price = document.createElement('div');
  price.className = 'card-price';
  price.textContent = formatPrice(product.price);

  const p = document.createElement('p');
  p.textContent = product.desc;

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'btn';
  addBtn.dataset.add = product.id;
  addBtn.textContent = 'В корзину';

  body.append(h2, meta, price, p, addBtn);
  card.append(media, body);
  return card;
}

function renderCatalog() {
  const grid = document.getElementById('products');
  if (!grid || !PRODUCTS.length) return;
  grid.replaceChildren(...PRODUCTS.map(buildCard));
  document.dispatchEvent(new CustomEvent('products:updated'));
}

function renderFeatured() {
  const grid = document.querySelector('.featured-grid');
  if (!grid) return;
  const ids = ['1', '6'];
  const items = ids.map((id) => PRODUCTS.find((p) => p.id === id)).filter(Boolean);
  if (!items.length) return;
  grid.replaceChildren(...items.map(buildCard));
  document.dispatchEvent(new CustomEvent('products:updated'));
}

/* ---------- Степперы для карточек ---------- */
function buildCardControls() {
  cardControls = [...document.querySelectorAll('[data-add]')].map((add) => {
    const index = Number(add.dataset.add) - 1;
    if (index < 0 || index >= PRODUCTS.length) return () => {};

    const stepper = document.createElement('div');
    stepper.className = 'stepper';
    stepper.setAttribute('role', 'group');
    stepper.setAttribute('aria-label', PRODUCTS[index].name);
    stepper.innerHTML = '<button type="button">−</button><output></output><button type="button">+</button>';

    const minus = stepper.firstElementChild;
    const plus = stepper.lastElementChild;
    const output = stepper.querySelector('output');
    minus.setAttribute('aria-label', 'Уменьшить количество — ' + PRODUCTS[index].name);
    plus.setAttribute('aria-label', 'Увеличить количество — ' + PRODUCTS[index].name);
    const choice = sizeChoice(index);
    add.before(choice);
    const contact = document.createElement('button');
    contact.type = 'button';
    contact.className = 'link ask-seller';
    contact.textContent = 'Связаться с продавцом';
    contact.onclick = () => find('#paymentNote [data-contact]').click();
    add.after(stepper, contact);

    add.onclick = (event) => {
      event.stopPropagation();
      changeQuantity(index, 1);
      plus.focus({ preventScroll: true });
    };
    minus.onclick = (event) => {
      event.stopPropagation();
      changeQuantity(index, selectedCount(index) - 1);
      if (!selectedCount(index)) add.focus({ preventScroll: true });
    };
    plus.onclick = (event) => {
      event.stopPropagation();
      changeQuantity(index, selectedCount(index) + 1);
      if (plus.disabled) minus.focus({ preventScroll: true });
    };

    return () => {
      const count = selectedCount(index);
      choice.value = String(selections[index]);
      contact.hidden = !count;
      add.hidden = count > 0;
      stepper.hidden = count === 0;
      output.value = String(count);
      plus.disabled = count >= 99;
      minus.disabled = count <= 0;
    };
  });
}

/* ---------- Клик по карточке ---------- */
function bindCardHandlers() {
  document.querySelectorAll('.card').forEach((card) => {
    if (card.dataset.bound === '1') return;
    card.dataset.bound = '1';

    const add = card.querySelector('[data-add]');
    const details = card.querySelector('[data-details]');
    const rawId = add?.dataset.add || details?.dataset.details;
    const index = Number(rawId) - 1;
    if (index < 0 || index >= PRODUCTS.length) return;

    card.style.cursor = 'pointer';
    card.addEventListener('click', (event) => {
      if (event.target.closest('button, a, input, select, textarea, .stepper, output')) return;
      openProductModal(index);
    });

    details?.addEventListener('click', (event) => {
      event.stopPropagation();
      openProductModal(index);
    });

    if (!details) {
      card.tabIndex = 0;
      card.setAttribute('aria-label', 'Открыть подробности: ' + PRODUCTS[index].name);
      card.addEventListener('keydown', (event) => {
        if (event.target !== card) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openProductModal(index);
        }
      });
    }
  });
}

/* ---------- Модальное окно товара ---------- */
function renderProductModalActions(index) {
  const product = PRODUCTS[index];
  const priceEl = find('#productPrice');
  if (priceEl && product) {
    const price = linePrice(product.id, selections[index]);
    priceEl.textContent = formatPrice(price) + ' · высота ' + selections[index] + ' см';
  }
  const actions = find('#productModalActions');
  if (!actions) return;
  actions.replaceChildren(sizeChoice(index));
  const count = selectedCount(index);

  if (count === 0) {
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn';
    addBtn.textContent = 'Добавить в корзину';
    addBtn.onclick = () => {
      changeQuantity(index, 1);
      renderProductModalActions(index);
    };
    actions.append(addBtn);
    return;
  }

  const stepper = document.createElement('div');
  stepper.className = 'stepper';
  stepper.setAttribute('role', 'group');
  stepper.setAttribute('aria-label', PRODUCTS[index].name);
  stepper.innerHTML = '<button type="button">−</button><output></output><button type="button">+</button>';

  const minus = stepper.firstElementChild;
  const plus = stepper.lastElementChild;
  const output = stepper.querySelector('output');
  output.value = String(count);
  minus.disabled = count <= 0;
  plus.disabled = count >= 99;

  minus.onclick = () => { changeQuantity(index, count - 1); renderProductModalActions(index); };
  plus.onclick = () => { changeQuantity(index, count + 1); renderProductModalActions(index); };

  const goBtn = document.createElement('button');
  goBtn.type = 'button';
  goBtn.className = 'outline';
  goBtn.textContent = 'Перейти в корзину';
  goBtn.onclick = () => { productModal?.close(); openCart(); };

  const seller = document.createElement('button');
  seller.className = 'link ask-seller';
  seller.textContent = 'Связаться с продавцом';
  seller.onclick = () => find('#paymentNote [data-contact]').click();
  actions.append(stepper, goBtn, seller);
}

function openProductModal(index) {
  if (!productModal || index < 0 || index >= PRODUCTS.length) return;
  const product = PRODUCTS[index];
  currentModalIndex = index;

  const media = find('#productMedia');
  if (media) {
    media.style.backgroundPosition = product.imagePosition;
    media.setAttribute('aria-label', 'Траурный венок «' + product.name + '»');
  }
  const title = find('#productTitle');
  if (title) title.textContent = product.name;
  const desc = find('#productDesc');
  if (desc) desc.textContent = product.desc;

  const badges = find('#productBadges');
  if (badges) {
    badges.replaceChildren();
    for (const label of [product.levelLabel, product.categoryLabel, product.height]) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = label;
      badges.append(badge);
    }
  }

  const meta = find('#productMeta');
  if (meta) {
    meta.replaceChildren();
    for (const text of [product.height, product.categoryLabel, 'Оттенок: ' + product.colorLabel]) {
      const span = document.createElement('span');
      span.textContent = text;
      meta.append(span);
    }
  }

  const list = find('#productComposition');
  if (list) {
    list.replaceChildren();
    for (const item of product.composition) {
      const li = document.createElement('li');
      li.textContent = item;
      list.append(li);
    }
  }

  renderProductModalActions(index);
  if (!productModal.open) productModal.showModal();
}

/* ---------- Корзина ---------- */
function changeQuantity(index, count, size = selections[index]) {
  if (count < 0 || count > 99 || sending) return;
  const key = PRODUCTS[index].id + '/' + size;
  if (count) lines.set(key, count);
  else lines.delete(key);
  requestId = null;
  if (responseText) responseText.textContent = '';
  saveCart();
}

function drawCart() {
  const rows = find('#rows');
  if (!rows || !cart) return;
  rows.replaceChildren();

  cartItems().forEach(({id, size, quantity:count}) => {
    const index = Number(id) - 1;
    if (!count) return;
    const row = document.createElement('div');
    row.className = 'cart-row';

    const name = document.createElement('strong');
    name.textContent = PRODUCTS[index].name + ' · ' + size + ' см';

    const photo = document.createElement('div');
    photo.className = 'card-media';
    photo.setAttribute('role', 'img');
    photo.setAttribute('aria-label', 'Траурный венок «' + PRODUCTS[index].name + '»');
    photo.style.backgroundPosition = PRODUCTS[index].imagePosition;

    const priceEl = document.createElement('div');
    priceEl.className = 'cart-price';
    const unitPrice = linePrice(id, size);
    priceEl.textContent =
      formatPrice(unitPrice) + ' × ' + count + ' = ' + formatPrice(unitPrice * count);

    const controls = document.createElement('div');
    controls.className = 'actions';

    function control(label, title, next) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'outline';
      button.textContent = label;
      button.setAttribute('aria-label', title + ' — ' + name.textContent);
      button.disabled = next < 0 || next > 99 || (next === 0 && label === '−');
      button.onclick = () => {
        if (sending) return;
        changeQuantity(index, next, size);
        drawCart();
        const active = [...rows.querySelectorAll('button')].find(
          (item) => item.ariaLabel === button.ariaLabel && !item.disabled
        );
        (active || rows.querySelector('button:enabled') || find('#cartActions a'))?.focus({ preventScroll: true });
      };
      controls.append(button);
    }

    control('−', 'Уменьшить', count - 1);
    controls.append(String(count));
    control('+', 'Увеличить', count + 1);
    control('Удалить', 'Удалить', 0);

    row.append(photo, name, priceEl, controls);
    rows.append(row);
  });

  const sum = totalCount();
  const total = find('#total');
  if (total) total.hidden = !sum && Boolean(feedback.textContent);
  if (total) {
    total.textContent = sum
      ? 'Всего: ' + formatPrice(cartTotal()) + ' · ' + sum + ' шт. ' +
        'Цены ориентировочные — продавец подтвердит стоимость при согласовании.'
      : 'Корзина пока пуста';
  }
  const form = find('#orderForm');
  if (!sum && form) form.hidden = true;
  const checkout = find('#checkout');
  if (checkout) checkout.hidden = !sum || !form?.hidden;
  const paymentNote = find('#paymentNote');
  if (paymentNote) paymentNote.hidden = !sum;
}

function updateOrderSummary() {
  const el = find('#orderSummary');
  if (!el) return;
  const items = cartItems();
  if (!items.length) { el.hidden = true; el.textContent = ''; return; }
  el.hidden = false;
  const lines = items.map(({ id, size, quantity }) => {
    const product = PRODUCTS.find((p) => p.id === id);
    const price = linePrice(id, size);
    return '• ' + (product?.name || id) + ', ' + size + ' см × ' + quantity +
      ' — ' + formatPrice(price * quantity);
  });
  el.textContent = lines.join('\n') + '\nИтого по каталогу: ' + formatPrice(cartTotal());
}

function openCart() {
  const form = find('#orderForm');
  if (form) form.hidden = true;
  if (feedback) feedback.textContent = '';
  drawCart();
  if (cart && !cart.open) cart.showModal();
}

find('#basket')?.addEventListener('click', openCart);

/* ---------- Обновление контролов ---------- */
function updateControls() {
  const amount = find('#amount');
  if (amount) amount.textContent = totalCount();
  for (const refresh of cardControls) refresh();
  if (productModal?.open && currentModalIndex >= 0) {
    renderProductModalActions(currentModalIndex);
  }
}

/* ---------- Загрузка каталога из JSON/PHP ---------- */
async function loadProducts() {
  if (onFile) return;
  try {
    const r = await fetch(apiProductsUrl, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return;
    const data = await r.json();
    if (Array.isArray(data.products) && data.products.length) {
      PRODUCTS.length = 0;
      PRODUCTS.push(...data.products.sort((a, b) => Number(a.id) - Number(b.id)));
      renderCatalog();
      renderFeatured();
      buildCardControls();
      bindCardHandlers();
      updateControls();
    }
  } catch { /* fallback */ }
}

/* ---------- Сервер ---------- */
async function checkServer() {
  if (onFile) return;
  try {
    const r = await fetch(apiStatusUrl, { signal: AbortSignal.timeout(4000) });
    if (r.ok && (await r.json()).ready === true) {
      preview = false;
      apiOrdersUrl = '/api/orders.php';
      return;
    }
  } catch { /* пробуем node */ }
  try {
    const r = await fetch('/api/status', { signal: AbortSignal.timeout(4000) });
    if (r.ok && (await r.json()).ready === true) {
      preview = false;
      apiOrdersUrl = '/api/orders';
      apiProductsUrl = '/data/products.json';
    }
  } catch { preview = true; }
}

/* ---------- Первичная инициализация ---------- */
renderCatalog();
renderFeatured();
buildCardControls();
bindCardHandlers();
updateControls();
saveCart();

const ready = (async () => {
  await checkServer();
  await loadProducts();
})();

/* ---------- Оформление заявки ---------- */
find('#checkout')?.addEventListener('click', async () => {
  const checkout = find('#checkout');
  if (!checkout) return;
  checkout.disabled = true;
  await ready;
  checkout.disabled = false;

  if (!cart?.open || !lines.size) return;
  const form = find('#orderForm');
  if (form) form.hidden = false;
  checkout.hidden = true;

  updateOrderSummary();
  setStep(false);
});

cart?.addEventListener('cancel', (event) => { if (sending) event.preventDefault(); });

const orderForm = find('#orderForm');
const method = orderForm.elements.contactMethod;
const handle = orderForm.elements.messenger;
const contactStep = find('#contactStep');
function showMessenger() {
  const visible = !contactStep.hidden && method.value && !['Звонок','СМС'].includes(method.value);
  handle.closest('label').hidden = !visible;
  handle.disabled = !visible;
  handle.required = ['Другой мессенджер','Discord','VK Мессенджер','WeChat'].includes(method.value);
}
function setStep(last) {
  contactStep.hidden = !last;
  for (const label of orderForm.querySelectorAll('fieldset > label:not(.agree)')) label.hidden = last;
  method.disabled = !last;
  showMessenger();
  find('#mode').textContent = preview ? 'Предпросмотр. Заказ не будет отправлен.' : 'Продавец подтвердит наличие, цену и доставку до оплаты.';
  orderForm.querySelector('[type=submit]').textContent = last ? (preview ? 'Посмотреть сводку' : 'Отправить заявку') : 'Выбрать способ связи →';
  (last ? method : orderForm.elements.namedItem('name')).focus();
}
method.onchange = showMessenger;
find('#backToDetails').onclick = () => setStep(false);
orderForm?.addEventListener('input', (event) => {
  event.target.setCustomValidity?.('');
  if (responseText) responseText.textContent = '';
});

orderForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (sending || !lines.size || !orderForm.reportValidity()) return;

  const data = Object.fromEntries(new FormData(orderForm));
  for (const key of Object.keys(data)) {
    if (typeof data[key] === 'string') data[key] = data[key].trim();
  }
  data.consent = orderForm.elements.consent.checked;
  if (!data.consent) return;

  const invalid = (field, message) => {
    const input = orderForm.elements.namedItem(field);
    if (!input) return;
    input.setCustomValidity(message);
    input.reportValidity();
  };

  if (!data.name) return invalid('name', 'Укажите имя');
  if (!/^[+0-9() -]+$/.test(data.phone) || !/^\d{10,15}$/.test(data.phone.replace(/\D/g, ''))) {
    return invalid('phone', 'Введите номер с кодом города или страны');
  }
  if (!data.city) return invalid('city', 'Выберите город');

  if (contactStep.hidden) {
    setStep(true);
    return;
  }
  if (handle.required && !data.messenger) return invalid('messenger', 'Укажите контакт для связи');
  data.messenger ||= '';
  data.items = cartItems();
  data.total = cartTotal();

  if (preview) {
    if (responseText) {
      responseText.textContent =
        'Предпросмотр · ' + data.city + ' · Сумма по каталогу: ' + formatPrice(cartTotal()) +
        '. Заявка не отправлена. Оплата — только после согласования с менеджером.';
      responseText.scrollIntoView({ block: 'nearest' });
    }
    return;
  }

  requestId ||= crypto.randomUUID();
  data.id = requestId;
  saveCart();

  sending = true;
  const closeButton = find('#cart [data-close]');
  const cartActions = find('#cartActions');
  const rows = find('#rows');
  const fieldset = orderForm.querySelector('fieldset');
  if (closeButton) closeButton.disabled = true;
  if (cartActions) cartActions.hidden = true;
  if (rows) rows.inert = true;
  if (fieldset) fieldset.disabled = true;
  if (responseText) responseText.textContent = 'Сохраняем заявку…';

  try {
    const response = await fetch(apiOrdersUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(15000),
    });
    const answer = await response.json();
    if (!response.ok || !answer.ok) {
      if (responseText) responseText.textContent = answer.error || 'Заявка не принята. Проверьте поля.';
      if (response.status === 409) requestId = null;
      return;
    }
    orderForm.reset();
    if (orderCity && city) orderCity.value = city.value;
    if (feedback) {
      feedback.textContent =
        'Заявка № ' + data.id.slice(0, 8) +
        (answer.mailed ? ' отправлена продавцу. Способ связи — ' + data.contactMethod + '.' :
          ' сохранена. Доставка письма не подтверждена. Свяжитесь с продавцом и назовите номер заявки.');
    }
       if (!answer.mailed && feedback) {
      const followup = document.createElement('a');
      followup.textContent = 'Написать продавцу';
      followup.href = 'mailto:samoilin.e@mail.ru?subject=' + encodeURIComponent('Заявка № ' + data.id.slice(0,8));
      feedback.append(' ', followup);
    }
    if (responseText) responseText.textContent = '';
    lines.clear();
    requestId = null;
    saveCart();
    drawCart();
    if (cart) cart.scrollTop = 0;
  } catch {
    if (responseText) {
      responseText.textContent =
        'Нет подтверждения от сервера. Проверьте соединение и повторите отправку.';
    }
  } finally {
    sending = false;
    if (closeButton) closeButton.disabled = false;
    if (cartActions) cartActions.hidden = false;
    if (rows) rows.inert = false;
    if (fieldset) fieldset.disabled = false;
  }
});

window.addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });