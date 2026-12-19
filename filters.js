(() => {
  'use strict';

  const form = document.getElementById('filters');
  const search = document.getElementById('search');
  const material = document.getElementById('material');
  const category = document.getElementById('category');
  const height = document.getElementById('height');
  const color = document.getElementById('color');
  const count = document.getElementById('count');
  const grid = document.getElementById('products');

  if (!form || !grid) return;

  let cards = [...grid.querySelectorAll('.card')];
  let debounceTimer = null;

  const normalize = (value) =>
    String(value).toLocaleLowerCase('ru').replaceAll('ё', 'е').trim();

  function readFromUrl() {
    const params = new URLSearchParams(location.search);
    const q = params.get('q');
    if (q && search) search.value = q;
    const m = params.get('material');
    if (m && material && [...material.options].some((o) => o.value === m)) material.value = m;
    const cat = params.get('category');
    if (cat && category && [...category.options].some((o) => o.value === cat)) category.value = cat;
    const h = params.get('height');
    if (h && height && [...height.options].some((o) => o.value === h)) height.value = h;
    const c = params.get('color');
    if (c && color && [...color.options].some((o) => o.value === c)) color.value = c;
  }

  function writeToUrl() {
    const next = new URLSearchParams();
    const q = search?.value.trim();
    if (q) next.set('q', q);
    if (material?.value) next.set('material', material.value);
    if (category?.value) next.set('category', category.value);
    if (height?.value) next.set('height', height.value);
    if (color?.value) next.set('color', color.value);
    const qs = next.toString();
    const url = location.pathname + (qs ? '?' + qs : '') + location.hash;
    try {
      if (url !== location.pathname + location.search + location.hash) {
        history.replaceState(null, '', url);
      }
    } catch { /* file:// */ }
  }

  function updateResults() {
    cards = [...grid.querySelectorAll('.card')];
    const terms = normalize(search?.value ?? '').split(/\s+/).filter(Boolean);
    let visible = 0;

    for (const card of cards) {
      const title = card.querySelector('h2')?.textContent ?? '';
      const desc = card.querySelector('p')?.textContent ?? '';
      const text = normalize(title + ' ' + desc);
      const heightEl = card.querySelector('.height');

      const matches =
        terms.every((term) => text.includes(term)) &&
        (!material?.value || card.dataset.category === material.value) &&
        (!category?.value || card.dataset.level === category.value) &&
        (!height?.value || heightEl?.textContent.trim() === height.value) &&
        (!color?.value || (card.dataset.color ?? '').split(/\s+/).includes(color.value));

      card.hidden = !matches;
      if (matches) visible++;
    }

    if (count) {
      count.textContent = visible
        ? `Показано ${visible} из ${cards.length}`
        : 'Ничего не найдено. Измените запрос или сбросьте фильтры.';
    }
    grid.setAttribute('aria-busy', 'false');
    grid.dataset.visible = String(visible);
  }

  form.addEventListener('input', () => {
    grid.setAttribute('aria-busy', 'true');
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      updateResults();
      writeToUrl();
    }, 120);
  });

  form.addEventListener('submit', (event) => event.preventDefault());

  form.addEventListener('reset', () => {
    setTimeout(() => {
      updateResults();
      writeToUrl();
      search?.focus();
    }, 0);
  });

  document.addEventListener('products:updated', updateResults);

  readFromUrl();
  form.hidden = false;
  updateResults();
})();