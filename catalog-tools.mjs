// Optional discovery controls. Prices and stock remain owned by live inventory.
export function matchesProductFilters(product, { publisher = '', minimum = '', maximum = '' } = {}) {
  const price = Number(product.preco);
  return (!publisher || (product.editora || product.marca || '') === publisher)
    && (minimum === '' || (Number.isFinite(price) && price >= Number(minimum)))
    && (maximum === '' || (Number.isFinite(price) && price <= Number(maximum)));
}

export function compareProductPrices(first, second, order = '') {
  if (order !== 'price-asc' && order !== 'price-desc') return 0;
  const a = Number(first.preco), b = Number(second.preco);
  return order === 'price-asc' ? a - b : b - a;
}

if (typeof document !== 'undefined' && document.querySelector('#catalog-products')) {
  const form = document.createElement('form');
  form.className = 'catalog-discovery';
  form.setAttribute('aria-label', 'Refinar produtos');
  form.innerHTML = `
    <label>Ordenar por<select name="order"><option value="">Seleção da loja</option><option value="price-asc">Menor preço</option><option value="price-desc">Maior preço</option></select></label>
    <label>Editora ou marca<select name="publisher"><option value="">Todas</option></select></label>
    <label>Preço mínimo (R$)<input name="minimum" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0,00"></label>
    <label>Preço máximo (R$)<input name="maximum" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Sem limite"></label>
    <button type="reset">Limpar filtros</button>`;
  document.querySelector('#catalog-products').before(form);
  const values = () => Object.fromEntries(new FormData(form));
  window.ChiRhoCatalogTools = {
    matches: product => matchesProductFilters(product, values()),
    compare: (first, second) => compareProductPrices(first, second, form.elements.order.value)
  };
  const refresh = () => setCatalogFilter(document.querySelector('.catalog-filter.is-active')?.dataset.filter || requestedCategory, requestedQuery);
  const populate = () => {
    const select = form.elements.publisher;
    const selected = select.value;
    const names = [...new Set(catalogProducts.filter(isProductVisible).map(product => product.editora || product.marca).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
    select.replaceChildren(new Option('Todas', ''), ...names.map(name => new Option(name, name)));
    select.value = names.includes(selected) ? selected : '';
    select.closest('label').hidden = names.length === 0;
  };
  form.addEventListener('input', refresh);
  form.addEventListener('submit', event => { event.preventDefault(); refresh(); });
  form.addEventListener('reset', event => {
    event.preventDefault();
    for (const name of ['order', 'publisher', 'minimum', 'maximum']) form.elements[name].value = '';
    refresh();
  });
  window.addEventListener('chi-rho-inventory-updated', () => { populate(); refresh(); });
  populate();
  refresh();
}
