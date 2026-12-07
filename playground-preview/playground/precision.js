const play = '<svg class="sample-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3.5v17L20 12z"/></svg>';
const pause = '<svg class="sample-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M9 5v14m6-14v14" stroke-width="var(--stroke, 2)" stroke-linecap="round"/></svg>';
const topics = {
  Composition: {
    ref: 'layout', reason: 'Put the recording in the first reading position. A narrow surface preserves the title and moves the duration to its own line.',
    fields: [['size', 'Title size', 16, 44, 1, 21, 32, 'px'], ['spacing', 'Column gap', 4, 36, 1, 8, 24, 'px']],
    sample: '<div class="mini-content"><div class="feature"><p class="sample-title">Morning tide</p><p>Field recording · Coast</p></div><p class="balance">2:48</p></div>',
  },
  Typography: {
    ref: 'typography', reason: 'Size and spacing establish the relationship between the recording and its description. Keep intentional letter pairs and a readable line height.',
    fields: [['size', 'Title size', 15, 44, 1, 19, 32, 'px'], ['leading', 'Line-height ratio', 1, 1.65, .05, 1, 1.2, ''], ['tracking', 'Tracking', -.06, .09, .005, .075, -.025, 'em']],
    sample: '<p class="sample-title">Across the valley</p><p>A field recording of wind through tall grass, with distant rain moving in from the west.</p>',
  },
  Geometry: {
    ref: 'https://developer.apple.com/documentation/swiftui/concentricrectangle', reason: 'For matched circular insets, the inner radius follows the outer radius minus the padding.',
    fields: [['radius', 'Outer radius', 10, 36, 1, 24, 24, 'px'], ['inner', 'Inner radius', 0, 36, 1, 24, 14, 'px']],
    sample: '<div class="tile"><span></span></div><p class="sample-title">Field notes</p>',
  },
  Spacing: {
    ref: 'layout', reason: 'A larger interval between groups makes the smaller interval within each group meaningful.',
    fields: [['spacing', 'Between groups', 2, 45, 1, 6, 24, 'px'], ['in-group', 'Within a group', 0, 24, 1, 14, 4, 'px']],
    sample: '<div style="display:grid;gap:var(--in-group)"><strong>Coast</strong><p>Shore breaks and tide pools</p></div><div style="display:grid;gap:var(--in-group)"><strong>Woodland</strong><p>Canopy and understory</p></div>',
  },
  Color: {
    ref: 'color', reason: 'Use a distinct foreground role for legible text on the selected surface. The ratio updates as the blue foreground changes.',
    fields: [['tone', 'Foreground lightness', 20, 70, 1, 62, 33, '%']],
    sample: '<div class="feature"><p class="sample-title">Coastal library</p><p>12 recordings</p></div>',
  },
  Iconography: {
    ref: 'sf-symbols', reason: 'Keep related controls in the same weight family and recognize each action by its glyph shape.',
    fields: [['stroke', 'Pause stroke width', 1, 5, .25, 4.5, 2, '']],
    sample: `<div class="icon-row">${play}<strong>Play recording</strong></div><div class="icon-row">${pause}<strong>Pause playback</strong></div>`,
  },
  'Optical Alignment': {
    ref: 'layout', reason: 'The visible weight of a triangle sits closer to its flat edge. Compensate within the icon frame and review against the label.',
    fields: [['offset', 'Glyph shift', -6, 6, .25, 0, 2, 'px']],
    sample: `<div class="icon-row"><span style="display:grid;place-items:center;width:44px;height:44px;border-radius:50%;background:#e2edff">${play}</span><strong>Play recording</strong></div>`,
  },
};
const topicButtons = document.querySelector('#topics');
const stage = document.querySelector('#example');
const parameters = document.querySelector('#parameters');
let topic = 'Composition', mode = 'precision';
const values = new Map();
for (const name of Object.keys(topics)) {
  const button = document.createElement('button');
  button.className = 'chip'; button.textContent = name;
  button.addEventListener('click', () => { topic = name; render(); });
  topicButtons.append(button);
}
const key = (name) => `${topic}/${mode}/${name}`;
function measure() {
  const sample = stage.querySelector('.sample');
  if (!sample) return;
  const size = Math.round(sample.getBoundingClientRect().width);
  const fields = topics[topic].fields.map(([name, label]) =>
    `${label}: ${sample.style.getPropertyValue(`--${name}`)}`);
  let extra = ` · ${fields.join(' · ')}`;
  if (topic === 'Geometry') {
    const tile = sample.querySelector('.tile');
    const outer = parseFloat(getComputedStyle(tile).borderTopLeftRadius);
    const padding = parseFloat(getComputedStyle(tile).paddingTop);
    extra += ` · target inner radius ${Math.max(0, outer - padding)} px`;
  }
  if (topic === 'Optical Alignment') {
    const frame = sample.querySelector('.sample-icon').parentElement.getBoundingClientRect();
    const glyph = sample.querySelector('.sample-icon').getBoundingClientRect();
    extra += ` · box offset ${(glyph.left + glyph.width / 2 - frame.left - frame.width / 2).toFixed(1)} px`;
  }
  if (topic === 'Color') {
    const color = getComputedStyle(sample.querySelector('.sample-title')).color.match(/[\d.]+/g).map(Number);
    const linear = color.map((v) => v / 255).map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    extra += ` · contrast ${(1.05 / (linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722 + .05)).toFixed(2)}:1`;
  }
  document.querySelector('#measurements').textContent = `${Math.round(stage.clientWidth)} px viewport · ${size} px content${extra}`;
}
function apply() {
  const sample = stage.querySelector('.sample');
  for (const [name, , , , , fallback, precision, unit] of topics[topic].fields) {
    const value = values.get(key(name)) ?? (mode === 'default' ? fallback : precision);
    sample.style.setProperty(`--${name}`, `${value}${unit}`);
    if (name === 'tone') sample.style.setProperty('--sample-ink', `hsl(224 79% ${value}%)`);
  }
  measure();
}
function render() {
  const setup = topics[topic];
  for (const button of topicButtons.children) button.setAttribute('aria-pressed', button.textContent === topic);
  for (const button of document.querySelectorAll('button[data-mode]')) button.setAttribute('aria-pressed', button.dataset.mode === mode);
  document.querySelector('#inspector-title').textContent = topic;
  document.querySelector('#reason').textContent = setup.reason;
  document.querySelector('#reference').href = setup.ref.startsWith('http') ? setup.ref : `https://developer.apple.com/design/human-interface-guidelines/${setup.ref}`;
  stage.innerHTML = `<div class="sample" data-topic="${topic.toLowerCase()}" data-mode="${mode}">${setup.sample}</div>`;
  parameters.innerHTML = setup.fields.map(([name, label, min, max, step, fallback, precision, unit]) => {
    const value = values.get(key(name)) ?? (mode === 'default' ? fallback : precision);
    return `<label class="control"><span>${label} <output>${value}${unit}</output></span><input aria-label="${label}" type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-name="${name}" data-unit="${unit}"></label>`;
  }).join('');
  apply();
}
parameters.addEventListener('input', (event) => {
  const input = event.target;
  values.set(key(input.dataset.name), Number(input.value));
  input.closest('label').querySelector('output').value = input.value + input.dataset.unit;
  apply();
});
for (const button of document.querySelectorAll('button[data-mode]')) button.addEventListener('click', () => { mode = button.dataset.mode; render(); });
for (const button of document.querySelectorAll('button[data-device]')) button.addEventListener('click', () => {
  stage.dataset.device = button.dataset.device;
  for (const peer of document.querySelectorAll('button[data-device]')) peer.setAttribute('aria-pressed', peer === button);
  measure();
});
document.querySelector('#guides').addEventListener('click', (event) => {
  stage.dataset.guides = String(stage.dataset.guides !== 'true');
  event.currentTarget.setAttribute('aria-pressed', stage.dataset.guides);
});
new ResizeObserver(measure).observe(stage);
render();
