'use strict';
const find = selector => document.querySelector(selector);
const onFile = location.protocol === 'file:';
const names = ['Белые розы и хризантемы', 'Лилии и эвкалипт', 'Бордовые гвоздики',
  'Розы и кремовые хризантемы', 'Классический светлый', 'Бордовый с кремовым'];
const home = document.body.classList.contains('home');
if (home && location.hash === '#catalog') location.replace('catalog.html');
const prefix = home ? '' : 'index.html';
find('#header').innerHTML = `
  <div class="wrap bar">
    <a class="brand" href="index.html">Венки Памяти</a>
    <nav id="navigation" aria-label="Основная навигация">
      <a href="index.html">Главная</a>
      <a href="catalog.html">Каталог</a>
      <a href="${prefix}#delivery">Как выбрать</a>
      <a href="${prefix}#questions">Вопросы</a>
      <button class="link" data-contact>Контакты</button>
    </nav>
    <select id="city" aria-label="Город доставки"></select>
    <button id="basket" class="btn">Корзина <span id="amount" aria-live="polite">0</span></button>
    <button class="outline" id="menu" aria-controls="navigation" aria-expanded="false">Меню</button>
  </div>`;
find('#footer').innerHTML = `
  <div class="wrap">
    <a class="brand" href="index.html">Венки Памяти</a>
    <a href="catalog.html">Каталог</a>
    <button class="link" data-contact>Контакты</button>
    <a href="privacy.html">Обработка данных</a>
    <button class="link" id="settings">Настройки cookie</button>
    <a href="#header">Наверх ↑</a>
  </div>`;
document.body.insertAdjacentHTML('beforeend', `
  <dialog id="contacts" aria-labelledby="contactTitle">
    <div class="dialog-top"><h2 id="contactTitle">Контакты</h2><button class="outline" data-close aria-label="Закрыть">×</button></div>
    <p>Венки Памяти</p>
    <dl><dt>Телефон</dt><dd>+7 (___) ___-__-__</dd>
    <dt>Почта</dt><dd>[почта магазина]</dd>
    <dt>Адрес</dt><dd>[город, улица, дом]</dd>
    <dt>Часы работы</dt><dd>[дни и время]</dd></dl>
    <p class="notice">Шаблон контактов магазина</p>
  </dialog>
  <dialog id="cart" aria-labelledby="cartTitle">
    <div class="dialog-top"><h2 id="cartTitle">Корзина</h2><button class="outline" data-close aria-label="Закрыть">×</button></div>
    <div id="rows"></div>
    <p id="total"></p>
    <p id="feedback" role="status"></p>
    <div class="actions" id="cartActions">
      <a href="catalog.html" class="outline">В каталог</a>
      <button id="checkout" class="btn">Оформить заказ</button>
    </div>
    <form id="orderForm" method="post" hidden>
      <fieldset>
        <legend>Оформление заказа</legend>
        <label>ФИО<input name="name" autocomplete="name" required maxlength="120" placeholder="Фамилия, имя, отчество"></label>
        <label>Номер телефона<input name="phone" type="tel" autocomplete="tel" required maxlength="32" placeholder="+7 (___) ___-__-__"></label>
        <label>Почта (необязательно)<input name="email" type="email" autocomplete="email" maxlength="254"></label>
        <label>Город доставки<select name="city" id="orderCity" required></select></label>
        <label>Адрес доставки<input name="address" required minlength="3" maxlength="300" autocomplete="street-address" placeholder="Улица, дом, зал"></label>
        <label>Желаемая дата (необязательно)<input type="date" name="date"></label>
        <label>Текст на ленте (необязательно)<textarea rows="2" name="ribbon" maxlength="180"></textarea></label>
        <label class="agree"><input type="checkbox" name="consent" required>
          <span>Даю <a href="privacy.html#consent" target="_blank" rel="noopener">согласие на обработку персональных данных</a> для оформления заказа.</span>
        </label>
        <p class="notice" id="mode">Стоимость и возможность доставки требуют согласования.</p>
        <button class="btn" type="submit">Отправить заказ</button>
      </fieldset>
      <p role="status" id="response"></p>
    </form>
  </dialog>
  <aside id="cookies" aria-label="Настройки cookie" hidden>
    <p>Корзина и город сохраняются на время сеанса. Разрешить запоминать их между посещениями? Выбор хранится в cookie. <a href="privacy.html#cookies-info">Подробнее</a></p>
    <div class="actions"><button class="outline" id="essential">Только необходимые</button><button class="btn" id="remember">Разрешить</button></div>
  </aside>`);

const nav = find('#navigation');
const menu = find('#menu');
function toggleMenu(open) {
  nav.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', String(open));
}
menu.onclick = () => toggleMenu(!nav.classList.contains('open'));
nav.onclick = () => toggleMenu(false);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && nav.classList.contains('open')) {
    toggleMenu(false);
    menu.focus();
  }
});
for (const link of nav.querySelectorAll('a')) {
  if (!link.hash && (link.pathname === location.pathname || (home && link.pathname.endsWith('/index.html')))) {
    link.setAttribute('aria-current','page');
  }
}
for (const button of document.querySelectorAll('[data-contact]')) button.onclick = () => find('#contacts').showModal();
for (const button of document.querySelectorAll('[data-close]')) button.onclick = () => button.closest('dialog').close();

const form = find('#orderForm');
const city = find('#city');
const orderCity = find('#orderCity');
for (const select of [city, orderCity]) {
  select.add(new Option('Выбрать город', ''));
  for (const value of cities) select.add(new Option(value, value));
}
const key = 'venki-cart-v1';
function readState() {
  try {
    const preference = document.cookie.match(/(?:^|; )venkiChoice=(yes|no)(?:;|$)/)?.[1] || sessionStorage.getItem('venkiChoice');
    const storage = preference === 'yes' ? localStorage : sessionStorage;
    return { preference, value: JSON.parse(storage.getItem(key)) || {} };
  } catch { return {value:{}}; }
}
const state = readState();
let persistent = state.preference === 'yes';
const quantities = names.map((_, i) => {
  const count = state.value.quantities?.[i];
  return Number.isInteger(count) && count >= 0 && count <= 99 ? count : 0;
});
city.value = orderCity.value = cities.includes(state.value.city) ? state.value.city : '';
let requestId = /^[a-f0-9-]{36}$/i.test(state.value.id) ? state.value.id : null;
function saveCart() {
  if (persistent && !onFile && !document.cookie.split('; ').includes('venkiChoice=yes')) {
    persistent = false;
  }
  updateControls();
  try {
    const storage = persistent ? localStorage : sessionStorage;
    storage.setItem(key, JSON.stringify({city:city.value, quantities, id:requestId}));
  } catch { find('#feedback').textContent = 'Хранение в браузере отключено. Корзина доступна на этой странице.'; }
}
function chooseCookies(value) {
  persistent = value === 'yes';
  try {
    document.cookie = 'venkiChoice=' + value + '; Path=/; Max-Age=15552000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
    sessionStorage.setItem('venkiChoice', value);
    (persistent ? sessionStorage : localStorage).removeItem(key);
  } catch { persistent = false; }
  saveCart();
  find('#cookies').hidden = true;
}
window.addEventListener('storage', event => {
  if (event.key !== key || !persistent) return;
  if (!event.newValue) {
    persistent = false;
    sessionStorage.setItem('venkiChoice', 'no');
    return;
  }
  if (!sending) {
    const next = readState().value;
    quantities.forEach((value,i) => {
      const count = next.quantities?.[i];
      if (Number.isInteger(count) && count >= 0 && count <= 99) quantities[i] = count;
    });
    requestId = next.id || null;
    city.value = orderCity.value = cities.includes(next.city) ? next.city : '';
    updateControls();
    if (cart.open) drawCart();
  }
});
find('#cookies').hidden = Boolean(state.preference);
find('#essential').onclick = () => chooseCookies('no');
find('#remember').onclick = () => chooseCookies('yes');
find('#settings').onclick = () => {
  find('#cookies').hidden = false;
  find('#essential').focus();
};
city.onchange = orderCity.onchange = e => {
  city.value = orderCity.value = e.target.value;
  saveCart();
};
const cardControls = [...document.querySelectorAll('[data-add]')].map(add => {
  const index = Number(add.dataset.add) - 1;
  const stepper = document.createElement('div');
  stepper.className = 'stepper';
  stepper.setAttribute('role', 'group');
  stepper.setAttribute('aria-label', names[index]);
  stepper.innerHTML = '<button type="button">−</button><output></output><button type="button">+</button>';
  const minus = stepper.firstElementChild;
  const plus = stepper.lastElementChild;
  const output = stepper.querySelector('output');
  minus.setAttribute('aria-label', 'Уменьшить количество — ' + names[index]);
  plus.setAttribute('aria-label', 'Увеличить количество — ' + names[index]);
  add.after(stepper);
  add.onclick = () => {
    changeQuantity(index, 1);
    plus.focus({preventScroll:true});
  };
  minus.onclick = () => {
    changeQuantity(index, quantities[index] - 1);
    if (!quantities[index]) add.focus({preventScroll:true});
  };
  plus.onclick = () => {
    changeQuantity(index, quantities[index] + 1);
    if (plus.disabled) minus.focus({preventScroll:true});
  };
  return () => {
    const count = quantities[index];
    add.hidden = count > 0;
    stepper.hidden = count === 0;
    output.value = String(count);
    plus.disabled = count >= 99;
  };
});

function updateControls() {
  find('#amount').textContent = quantities.reduce((sum, count) => sum + count, 0);
  for (const refresh of cardControls) refresh();
}
saveCart();

const cart = find('#cart');
const feedback = find('#feedback');
const responseText = find('#response');
let sending = false;
function changeQuantity(index, count) {
  if (count < 0 || count > 99) return;
  quantities[index] = count;
  requestId = null;
  responseText.textContent = '';
  saveCart();
}
function drawCart() {
  const rows = find('#rows');
  rows.replaceChildren();
  quantities.forEach((count,index) => {
    if (!count) return;
    const row = document.createElement('div');
    row.className = 'cart-row';
    const name = document.createElement('strong');
    name.textContent = names[index];
    const photo = document.createElement('div');
    photo.className = 'card-media';
    photo.style.backgroundPosition = (index%3)*50 + '% ' + Math.floor(index/3)*100 + '%';
    const controls = document.createElement('div');
    controls.className = 'actions';
    function control(label, title, next) {
      const button = document.createElement('button');
      button.className = 'outline';
      button.textContent = label;
      button.setAttribute('aria-label', title + ' — ' + names[index]);
      button.disabled = next < 0 || next > 99 || (next === 0 && label === '−');
      button.onclick = () => {
        if (sending) return;
        changeQuantity(index,next);
        drawCart();
        const active = [...rows.querySelectorAll('button')].find(item => item.ariaLabel === button.ariaLabel && !item.disabled);
        (active || rows.querySelector('button:enabled') || find('#cartActions a')).focus({preventScroll:true});
      };
      controls.append(button);
    }
    control('−','Уменьшить',count-1);
    controls.append(String(count));
    control('+','Увеличить',count+1);
    control('Удалить','Удалить',0);
    row.append(photo,name,controls);
    rows.append(row);
  });
  const sum = quantities.reduce((a,b) => a+b, 0);
  find('#total').textContent = sum ? 'Всего венков — ' + sum + ' шт. Стоимость уточняется.' : 'Корзина пока пуста';
  if (!sum) form.hidden = true;
  find('#checkout').hidden = !sum || !form.hidden;
}
find('#basket').onclick = () => {
  form.hidden = true;
  feedback.textContent = '';
  drawCart();
  cart.showModal();
};
let preview = true;
async function checkServer() {
  if (onFile) return;
  try {
    const response = await fetch('/api/status', {signal:AbortSignal.timeout(4000)});
    if (response.ok && (await response.json()).ready === true) preview = false;
  } catch { preview = true; }
}
const ready = checkServer();
find('#checkout').onclick = async () => {
  find('#checkout').disabled = true;
  await ready;
  find('#checkout').disabled = false;
  if (!cart.open || !quantities.some(Boolean)) return;
  form.hidden = false;
  find('#checkout').hidden = true;
  if (preview) {
    find('#mode').textContent = 'Предпросмотр без сервера. Заказ не будет отправлен.';
    find('#orderForm button').textContent = 'Посмотреть сводку';
  }
  form.elements.namedItem('name').focus();
};
cart.addEventListener('cancel', e => { if (sending) e.preventDefault(); });
form.oninput = e => {
  e.target.setCustomValidity('');
  responseText.textContent = '';
};
form.onsubmit = async e => {
  e.preventDefault();
  if (sending || !quantities.some(Boolean) || !form.reportValidity()) return;
  const data = Object.fromEntries(new FormData(form));
  for (const key of Object.keys(data)) data[key] = data[key].trim();
  data.consent = form.elements.consent.checked;
  if (!data.consent) return;
  const invalid = (field,message) => {
    const input = form.elements.namedItem(field);
    input.setCustomValidity(message);
    input.reportValidity();
  };
  if (!data.name) return invalid('name','Укажите ФИО');
  if (!/^[+0-9() -]+$/.test(data.phone) || !/^\d{10,15}$/.test(data.phone.replace(/\D/g,''))) return invalid('phone','Введите номер с кодом города или страны');
  if (data.address.length < 3) return invalid('address','Укажите адрес доставки');
  data.items = quantities.map((quantity,i) => ({id:String(i+1),quantity})).filter(item => item.quantity);
  if (preview) {
    responseText.textContent = 'Предпросмотр · ' + data.city + ', ' + data.address + '. Заказ не отправлен. Для сохранения откройте сайт через сервер магазина.';
    responseText.scrollIntoView({block:'nearest'});
    return;
  }
  requestId ||= crypto.randomUUID();
  data.id = requestId;
  saveCart();
  sending = true;
  find('#cart [data-close]').disabled = true;
  find('#cartActions').hidden = true;
  find('#rows').inert = true;
  find('#orderForm fieldset').disabled = true;
  responseText.textContent = 'Сохраняем заказ…';
  try {
    const response = await fetch('/api/orders', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify(data), signal:AbortSignal.timeout(15000)
    });
    const answer = await response.json();
    if (!response.ok || !answer.ok) {
      responseText.textContent = answer.error || 'Заказ не принят. Проверьте поля.';
      if (response.status === 409) requestId = null;
      return;
    }
    form.reset();
    orderCity.value = city.value;
    feedback.textContent = 'Заказ № ' + data.id.slice(0,8) + ' сохранён. Стоимость и доставка ожидают подтверждения.';
    responseText.textContent = '';
    quantities.fill(0);
    requestId = null;
    saveCart();
    drawCart();
    cart.scrollTop = 0;
  } catch {
    responseText.textContent = 'Нет подтверждения от сервера. Проверьте соединение и повторите отправку.';
  } finally {
    sending = false;
    find('#cart [data-close]').disabled = false;
    find('#cartActions').hidden = false;
    find('#rows').inert = false;
    find('#orderForm fieldset').disabled = false;
  }
};
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});
