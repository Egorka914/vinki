{
  const form = document.getElementById('filters');
  const search = document.getElementById('search');
  const material = document.getElementById('material');
  const height = document.getElementById('height');
  const color = document.getElementById('color');
  const count = document.getElementById('count');
  const cards = [...document.querySelectorAll('#products .card')];

  function normalize(value) {
    return value.toLocaleLowerCase('ru').replaceAll('ё', 'е');
  }

  function updateResults() {
    const terms = normalize(search.value.trim()).split(/\s+/);
    let visible = 0;
    for (const card of cards) {
      const text = normalize(card.querySelector('h2').textContent + ' ' + card.querySelector('p').textContent);
      const matches = terms.every((term) => text.includes(term))
        && (!material.value || card.dataset.category === material.value)
        && (!height.value || card.querySelector('.height').textContent === height.value)
        && (!color.value || card.dataset.color.split(' ').includes(color.value));
      card.hidden = !matches;
      if (matches) visible++;
    }
    count.textContent = visible
      ? 'Показано ' + visible + ' из ' + cards.length
      : 'Ничего не найдено. Измените запрос или сбросьте фильтры.';
  }

  const initialMaterial = new URLSearchParams(location.search).get('material');
  if (initialMaterial === 'fresh' || initialMaterial === 'artificial') {
    material.value = initialMaterial;
  }
  form.addEventListener('input', updateResults);
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('reset', () => setTimeout(updateResults, 0));
  form.hidden = false;
  updateResults();
}
