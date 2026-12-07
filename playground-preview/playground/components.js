const entries = [{ name: 'Morning tide', saved: true }, { name: 'Across the valley', saved: false }, { name: 'Harbour approach', saved: true }];
const list = document.querySelector('#component-list');
const search = document.querySelector('#component-search');
const progress = document.querySelector('#download');
const tabs = [...document.querySelectorAll('[data-record-tab]')];
let tab = 'all', callback = 0;
function render() {
  const matches = entries.filter((entry) => (tab === 'all' || entry.saved) && entry.name.toLowerCase().includes(search.value.toLowerCase()));
  list.replaceChildren(...(matches.length ? matches.map((entry) => entry.name) : ['No recordings found']).map((name) => {
    const row = document.createElement('li'); row.textContent = name; return row;
  }));
  for (const button of tabs) {
    const active = button.dataset.recordTab === tab;
    button.setAttribute('aria-selected', active);
    button.tabIndex = active ? 0 : -1;
    if (active) document.querySelector('#recordings-panel').setAttribute('aria-labelledby', button.id);
  }
}
search.addEventListener('input', render);
document.querySelector('#component-slider').addEventListener('input', (event) => {
  document.querySelector('#preview-level').value = `${event.target.value}%`;
});
for (const button of tabs) button.addEventListener('click', () => { tab = button.dataset.recordTab; render(); });
document.querySelector('.record-tabs').addEventListener('keydown', (event) => {
  const index = tabs.indexOf(event.target);
  const target = { ArrowLeft: tabs[(index - 1 + tabs.length) % tabs.length], ArrowRight: tabs[(index + 1) % tabs.length], Home: tabs[0], End: tabs.at(-1) }[event.key];
  if (!target) return;
  event.preventDefault(); target.focus(); target.click();
});
document.querySelector('#component-back').addEventListener('click', () => { tab = 'all'; search.value = ''; render(); });
document.querySelector('#component-progress').addEventListener('click', () => {
  cancelAnimationFrame(callback);
  const started = performance.now();
  function tick(now) {
    const percent = Math.min(100, Math.round((now - started) / 12));
    progress.value = percent;
    document.querySelector('#download-text').value = `${percent}%`;
    if (percent < 100) callback = requestAnimationFrame(tick);
  }
  callback = requestAnimationFrame(tick);
});
render();
