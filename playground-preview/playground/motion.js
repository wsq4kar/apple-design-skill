const stage = document.querySelector('#motion-stage');
const object = document.querySelector('#motion-object');
const status = document.querySelector('#motion-status');
const media = matchMedia('(prefers-reduced-motion: reduce)');
const reduce = document.querySelector('#reduce');
reduce.checked = media.matches;
const fields = Object.fromEntries(['stiffness', 'damping', 'mass', 'speed'].map((name) => [name, document.getElementById(name)]));
let mode = 'spring', demo = 'spring', position = 0, velocity = 0, target = 0, raf = 0;
let elapsed = 0, start = 0, previous = 0, drag = null, dragged = false;
const easing = (t) => 1 - (1 - Math.min(1, t)) ** 3;
const springStep = (x, v, goal, dt) => {
  const acceleration = (+fields.stiffness.value * (goal - x) - +fields.damping.value * v) / +fields.mass.value;
  const speed = v + acceleration * dt;
  return [x + speed * dt, speed];
};
const reduced = () => media.matches || reduce.checked;
function paint() {
  const screen = demo === 'shared' || demo === 'nav';
  const x = demo === 'toggle' ? 39 + 22 * position : demo === 'shared' ? 22 + 50 * position : 20 + 60 * position;
  object.style.top = `${demo === 'shared' ? 66 - 23 * position : 50}%`;
  object.style.width = `${demo === 'morph' ? 78 + 54 * position : demo === 'shared' ? 65 + 40 * position : demo === 'toggle' ? 48 : 78}px`;
  const half = object.offsetWidth / 2 + 5;
  object.style.left = `${Math.max(half, Math.min(stage.clientWidth - half, stage.clientWidth * x / 100))}px`;
  object.style.height = `${demo === 'shared' ? 58 + 48 * position : demo === 'toggle' ? 48 : 78}px`;
  object.style.borderRadius = `${demo === 'morph' ? 26 + 25 * position : demo === 'toggle' ? 40 : 22}px`;
  stage.dataset.demo = demo;
  stage.dataset.side = String(target);
  stage.style.setProperty('--motion-progress', Math.max(0, Math.min(1, position)));
  if (demo === 'toggle') object.setAttribute('aria-pressed', !!target);
  else object.removeAttribute('aria-pressed');
  const message = screen ? (target ? 'Detail screen' : 'Library screen') :
    demo === 'toggle' ? (target ? 'Switch on' : 'Switch off') : (target ? 'Destination' : 'Origin');
  if (status.textContent !== message) status.textContent = message;
}
function animate(now) {
  const dt = Math.min(.035, (now - (previous || now)) / 1000) * +fields.speed.value;
  previous = now;
  if (mode === 'spring') {
    const count = Math.max(1, Math.ceil(dt * 240));
    for (let i = 0; i < count; i++) [position, velocity] = springStep(position, velocity, target, dt / count);
  } else {
    elapsed += dt;
    position = start + (target - start) * easing(elapsed / .65);
  }
  paint();
  if (reduced() || (Math.abs(position - target) < .001 && Math.abs(velocity) < .015 && (mode === 'spring' || elapsed >= .65))) {
    position = target; velocity = 0; raf = 0; paint();
  } else raf = requestAnimationFrame(animate);
}
function move(goal) {
  cancelAnimationFrame(raf);
  target = goal; start = position; elapsed = 0; previous = 0;
  if (mode === 'easing') velocity = 0;
  if (reduced()) { position = target; velocity = 0; raf = 0; paint(); }
  else raf = requestAnimationFrame(animate);
}
function reset() {
  cancelAnimationFrame(raf);
  position = velocity = target = raf = 0;
  paint();
}
function plot() {
  let x = 0, v = 0;
  const samples = [], comparisons = [];
  for (let n = 0; n <= 120; n++) {
    samples.push(x); comparisons.push(easing(n / 54));
    for (let i = 0; i < 3; i++) [x, v] = springStep(x, v, 1, .004);
  }
  const ceiling = Math.max(1.13, ...samples);
  const y = (value) => 92 - 76 * value / ceiling;
  const targetLine = document.querySelector('#plot-target');
  targetLine.setAttribute('y1', y(1)); targetLine.setAttribute('y2', y(1));
  const points = (values) => values.map((value, i) => `${i * 3},${y(value)}`).join(' ');
  document.querySelector('#spring-line').setAttribute('points', points(samples));
  document.querySelector('#ease-line').setAttribute('points', points(comparisons));
}
for (const field of Object.values(fields)) field.addEventListener('input', () => {
  field.closest('label').querySelector('output').value = field.value; plot();
});
for (const button of document.querySelectorAll('button[data-demo]')) button.addEventListener('click', () => {
  demo = button.dataset.demo;
  for (const peer of document.querySelectorAll('button[data-demo]')) peer.setAttribute('aria-pressed', peer === button);
  reset();
});
for (const button of document.querySelectorAll('button[data-curve]')) button.addEventListener('click', () => {
  mode = button.dataset.curve;
  for (const peer of document.querySelectorAll('button[data-curve]')) peer.setAttribute('aria-pressed', peer === button);
  if (raf) move(target);
});
document.querySelector('#play-motion').addEventListener('click', () => move(1 - target));
document.querySelector('#replay').addEventListener('click', () => { reset(); move(1); });
document.querySelector('#reset-motion').addEventListener('click', reset);
reduce.addEventListener('change', () => move(target));
media.addEventListener('change', () => { reduce.checked = media.matches; move(target); });
object.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  cancelAnimationFrame(raf); raf = 0;
  drag = { start: event.clientX, last: event.clientX, time: event.timeStamp, position };
  dragged = false; object.setPointerCapture(event.pointerId);
});
object.addEventListener('pointermove', (event) => {
  if (!drag) return;
  const scale = stage.clientWidth * .6;
  dragged ||= Math.abs(event.clientX - drag.start) > 3;
  if (!dragged) return;
  position = Math.max(-.12, Math.min(1.12, drag.position + (event.clientX - drag.start) / scale));
  velocity = Math.max(-4, Math.min(4, (event.clientX - drag.last) * 1000 / scale / Math.max(1, event.timeStamp - drag.time)));
  drag.last = event.clientX; drag.time = event.timeStamp; paint();
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) object.addEventListener(type, () => {
  if (!drag) return;
  drag = null;
  if (dragged) move(position > .5 ? 1 : 0);
});
object.addEventListener('click', (event) => { if (!dragged || !event.detail) move(1 - target); });
new ResizeObserver(paint).observe(stage);
plot(); paint();
