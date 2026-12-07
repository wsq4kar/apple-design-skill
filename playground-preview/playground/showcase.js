const product = document.querySelector('#product');
const selected = new URLSearchParams(location.search).get('app');
const app = ['music', 'finance', 'settings', 'workspace'].includes(selected) ? selected : 'music';
for (const link of document.querySelectorAll('[data-app-link]')) {
  if (link.dataset.appLink === app) link.setAttribute('aria-current', 'page');
}

const records = [
  { title: 'After the rain', artist: 'North Shore', time: 24, notes: [261.63, 329.63, 392, 523.25] },
  { title: 'Soft signals', artist: 'North Shore', time: 20, notes: [220, 277.18, 329.63, 440] },
  { title: 'Open water', artist: 'Low Current', time: 28, notes: [196, 246.94, 293.66, 392] },
];
const formatTime = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

function music() {
  product.innerHTML = `<section class="product music" aria-labelledby="product-name">
    <header class="product-head"><span>Listening room</span><span>3 recordings</span></header>
    <div class="music-layout"><div class="cover" aria-hidden="true">
      <svg viewBox="0 0 480 390" preserveAspectRatio="xMidYMid slice"><rect width="480" height="390" fill="#22294e"/>
      <circle cx="238" cy="197" r="117" fill="#edb57e"/><g fill="none" stroke="#fff1d2" stroke-width="2">
      <path d="M-20 240Q108 126 237 245T500 232M-20 256Q108 145 237 261T500 248M-20 272Q108 163 237 277T500 264M-20 288Q108 182 237 294T500 280M-20 304Q108 200 237 310T500 296"/>
      </g></svg>
    </div><div class="music-copy"><p class="product-caption">Now playing</p><h2 id="product-name"></h2><p id="artist" class="product-caption"></p>
      <label class="control"><span>Playback position <output id="music-time">0:00</output></span><input id="seek" type="range" min="0" value="0" step=".1"></label>
      <div class="toolbar"><button class="action" id="prev-track" aria-label="Previous track">Previous</button><button class="action primary" id="play-track">Play</button><button class="action" id="next-track" aria-label="Next track">Next</button></div>
    </div></div>
    <ol class="track-list">${records.map((record, i) => `<li><button data-track="${i}"><strong>${record.title}</strong><span>${record.artist}</span><time>${formatTime(record.time)}</time></button></li>`).join('')}</ol>
  </section>`;
  let index = 0, position = 0, startTime = 0, playing = false, interval = 0, audio;
  const play = product.querySelector('#play-track');
  const seek = product.querySelector('#seek');
  function note() {
    if (!playing || !audio) return;
    if (position >= records[index].time) { change(index + 1); return; }
    const oscillator = audio.createOscillator(), envelope = audio.createGain();
    oscillator.type = 'sine'; oscillator.frequency.value = records[index].notes[Math.floor(position * 3) % 4];
    oscillator.connect(envelope); envelope.connect(audio.destination);
    envelope.gain.setValueAtTime(0, audio.currentTime);
    envelope.gain.linearRampToValueAtTime(.055, audio.currentTime + .025);
    envelope.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + .3);
    oscillator.start(); oscillator.stop(audio.currentTime + .31);
  }
  function update() {
    const record = records[index];
    product.querySelector('#product-name').textContent = record.title;
    product.querySelector('#artist').textContent = record.artist;
    product.querySelector('#music-time').value = `${formatTime(position)} / ${formatTime(record.time)}`;
    seek.max = record.time; seek.value = position;
    play.textContent = playing ? 'Pause' : 'Play';
    for (const button of product.querySelectorAll('[data-track]')) button.setAttribute('aria-pressed', Number(button.dataset.track) === index);
  }
  function change(track) {
    index = (track + records.length) % records.length;
    position = 0; startTime = performance.now(); update();
  }
  async function toggle() {
    if (playing) { playing = false; clearInterval(interval); update(); return; }
    audio ??= new AudioContext();
    await audio.resume();
    playing = true; startTime = performance.now() - position * 1000;
    note();
    interval = setInterval(() => { position = (performance.now() - startTime) / 1000; note(); update(); }, 330);
    update();
  }
  seek.addEventListener('input', () => { position = Number(seek.value); startTime = performance.now() - position * 1000; update(); });
  play.addEventListener('click', toggle);
  product.querySelector('#prev-track').addEventListener('click', () => change(index - 1));
  product.querySelector('#next-track').addEventListener('click', () => change(index + 1));
  for (const button of product.querySelectorAll('[data-track]')) button.addEventListener('click', () => change(Number(button.dataset.track)));
  update();
}

const movements = [
  { label: 'Equipment deposit', date: '11 Dec', amount: -21900, detail: 'Confirmed outgoing payment · Equipment supplier' },
  { label: 'Wholesale invoice', date: '14 Dec', amount: 14600, detail: 'Expected incoming payment · Wholesale account' },
  { label: 'Studio rent', date: '16 Dec', amount: -3200, detail: 'Confirmed outgoing payment · Studio lease' },
  { label: 'Workshop receipts', date: '20 Dec', amount: 7600, detail: 'Expected incoming payment · Weekend workshop' },
];
const money = (amount) => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(amount);

function finance() {
  product.innerHTML = `<section class="product finance" aria-labelledby="product-name">
    <header class="product-head"><span>Fieldwork</span><span>Operating account · EUR</span></header>
    <h2 id="product-name">Cash outlook</h2>
    <p class="product-caption">December 2026</p>
    <div class="finance-summary"><div><p class="product-caption">Available today</p><strong>€18,420</strong></div><div><p class="product-caption">11 December · Equipment deposit</p><strong class="risk">€3,480 short</strong></div></div>
    <div class="toolbar frame-tools"><h3>Balance forecast</h3><div class="toolbar" role="group" aria-label="Forecast period"><button class="chip" data-period="2" aria-pressed="false">7 days</button><button class="chip" data-period="4" aria-pressed="true">14 days</button></div></div>
    <figure class="finance-chart" id="finance-chart" aria-label="Projected balance"></figure>
    <h3>Scheduled movements</h3><div id="finance-list"></div>
  </section>`;
  function update(period) {
    let balance = 18420;
    const items = movements.slice(0, period);
    product.querySelector('#finance-chart').innerHTML = items.map((item) => {
      balance += item.amount;
      return `<div><div class="bar-plot"><i class="${balance < 0 ? 'negative' : ''}" style="--height:${Math.abs(balance) / 250}%"></i></div><span>${item.date}</span><strong>${money(balance)}</strong></div>`;
    }).join('');
    product.querySelector('#finance-list').innerHTML = items.map((item) =>
      `<details class="finance-item"><summary><span>${item.label}<small>${item.date}</small></span><strong>${money(item.amount)}</strong></summary><p>${item.detail}</p></details>`).join('');
    for (const button of product.querySelectorAll('[data-period]')) button.setAttribute('aria-pressed', Number(button.dataset.period) === period);
  }
  for (const button of product.querySelectorAll('[data-period]')) button.addEventListener('click', () => update(Number(button.dataset.period)));
  update(4);
}

const preferences = [
  { group: 'Workspace', title: 'Compact rows', detail: 'Show more items in the same space.', id: 'compact' },
  { group: 'Workspace', title: 'Keyboard hints', detail: 'Show shortcuts next to commands.', id: 'keys' },
  { group: 'Notifications', title: 'Task updates', detail: 'Notify when a colleague changes an assigned task.', id: 'updates' },
  { group: 'Notifications', title: 'Daily digest', detail: 'Combine non-urgent updates into one summary.', id: 'digest' },
];
function settings() {
  product.innerHTML = `<section class="product settings" aria-labelledby="product-name"><header class="product-head"><span>Silta</span><span>Account preferences</span></header>
    <div class="settings-grid"><aside><h2 id="product-name">Settings</h2><label class="control"><span>Find a setting</span><input id="find-setting" type="search" placeholder="Search settings"></label></aside><div id="preferences"></div></div></section>`;
  let stored;
  try { stored = JSON.parse(localStorage.getItem('nexus-showcase-settings')) || {}; } catch { stored = {}; }
  const input = product.querySelector('#find-setting');
  function render() {
    const match = input.value.toLowerCase();
    const groups = [...new Set(preferences.map((item) => item.group))];
    product.querySelector('#preferences').innerHTML = groups.map((group) => {
      const shown = preferences.filter((item) => item.group === group && `${item.title} ${item.detail} ${group}`.toLowerCase().includes(match));
      return shown.length ? `<section class="preference-group"><h3>${group}</h3>${shown.map((item) =>
        `<label class="preference"><span><strong>${item.title}</strong><small>${item.detail}</small></span><input type="checkbox" role="switch" id="${item.id}" ${stored[item.id] ? 'checked' : ''}></label>`).join('')}</section>` : '';
    }).join('') || '<p>No matching settings.</p>';
  }
  input.addEventListener('input', render);
  product.addEventListener('change', (event) => {
    if (event.target.type !== 'checkbox') return;
    stored[event.target.id] = event.target.checked;
    try { localStorage.setItem('nexus-showcase-settings', JSON.stringify(stored)); } catch {}
  });
  render();
}

const shipments = [
  { id: 'AL-214', name: 'Paper stock', route: 'Rotterdam → Antwerp', due: '09 Dec', status: 'Late', owner: 'Rowan' },
  { id: 'AL-215', name: 'Cabinet fittings', route: 'Ghent → Bruges', due: '11 Dec', status: 'On track', owner: 'Mila' },
  { id: 'AL-216', name: 'Studio lighting', route: 'Paris → Lille', due: '12 Dec', status: 'Review', owner: 'Rowan' },
  { id: 'AL-217', name: 'Packing material', route: 'Bremen → Hamburg', due: '13 Dec', status: 'On track', owner: 'Inez' },
  { id: 'AL-218', name: 'Sample set', route: 'Utrecht → Delft', due: '14 Dec', status: 'Late', owner: 'Inez' },
];
function workspace() {
  product.innerHTML = `<section class="product workspace" aria-labelledby="product-name"><header class="product-head"><span>Atlas Dispatch</span><span>Operations desk</span></header>
    <h2 id="product-name">Shipments</h2>
    <div class="workspace-grid"><div><div class="toolbar"><label class="control"><span>Find a shipment</span><input id="shipment-search" type="search" placeholder="Search ID, name or route"></label><label class="control"><span>Status</span><select id="shipment-filter"><option>All</option><option>Late</option><option>On track</option><option>Review</option></select></label></div>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Shipments table"><table><thead><tr><th>Shipment</th><th>Due</th><th>Status</th></tr></thead><tbody id="shipments"></tbody></table></div></div>
    <aside class="inspector" id="shipment-details" aria-label="Shipment details"></aside></div>
  </section>`;
  let active = shipments[0];
  const search = product.querySelector('#shipment-search');
  const filter = product.querySelector('#shipment-filter');
  const rows = product.querySelector('#shipments');
  const details = product.querySelector('#shipment-details');
  function renderRows() {
    const q = search.value.toLowerCase();
    rows.innerHTML = shipments.filter((item) => (filter.value === 'All' || item.status === filter.value) && `${item.id} ${item.name} ${item.route}`.toLowerCase().includes(q))
      .map((item) => `<tr><td><button class="table-link" data-shipment="${item.id}" aria-pressed="${item === active}">${item.name}</button><small>${item.id}</small></td><td>${item.due}</td><td><span class="shipment-state" data-state="${item.status}">${item.status}</span></td></tr>`).join('') || '<tr><td colspan="3">No matching shipments.</td></tr>';
  }
  function renderDetails() {
    details.innerHTML = `<p class="product-caption">${active.id} · ${active.status}</p><h3>${active.name}</h3><p>${active.route}</p>
      <label class="control"><span>Assigned to</span><select id="shipment-owner">${['Rowan', 'Mila', 'Inez'].map((owner) => `<option ${owner === active.owner ? 'selected' : ''}>${owner}</option>`).join('')}</select></label><p class="note" role="status" id="shipment-message"></p>`;
  }
  search.addEventListener('input', renderRows);
  filter.addEventListener('change', renderRows);
  rows.addEventListener('click', (event) => {
    const button = event.target.closest('[data-shipment]');
    if (!button) return;
    active = shipments.find((item) => item.id === button.dataset.shipment);
    for (const peer of rows.querySelectorAll('[data-shipment]')) peer.setAttribute('aria-pressed', peer === button);
    renderDetails();
  });
  details.addEventListener('change', (event) => {
    if (event.target.id !== 'shipment-owner') return;
    active.owner = event.target.value;
    details.querySelector('#shipment-message').textContent = `Assigned to ${active.owner}.`;
  });
  renderRows(); renderDetails();
}

({ music, finance, settings, workspace }[app])();
