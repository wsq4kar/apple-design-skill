import { GlassScene } from '../nexus-design/components/liquid-glass/nexus-glass.js';

const hero = document.querySelector('#hero');
const svg = document.querySelector('#blueprint');
const grid = svg.querySelector('rect[fill="url(#grid)"]');
const canvas = document.querySelector('#hero-glass');
const lens = document.querySelector('#hero-lens');
const source = document.createElement('canvas');
canvas.hidden = false;
const scene = new GlassScene(canvas, { source, maxDpr: 1.5 });
if (scene.supported) {
  hero.dataset.glass = 'true';
  scene.setAppearance('light');
  scene.add(lens, { variant: 'clear', radius: 'auto', lift: .35 });
} else {
  canvas.hidden = true;
  scene.destroy();
}
let renderId = 0;
async function draw() {
  if (!scene.supported) return;
  const id = ++renderId;
  const rect = hero.getBoundingClientRect();
  const copy = svg.cloneNode(true);
  copy.setAttribute('width', rect.width);
  copy.setAttribute('height', rect.height);
  const objectUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    if (id !== renderId) return;
    source.width = Math.max(1, Math.round(rect.width * scene.dpr));
    source.height = Math.max(1, Math.round(rect.height * scene.dpr));
    source.getContext('2d').drawImage(image, 0, 0, source.width, source.height);
    scene.invalidate();
  } finally { URL.revokeObjectURL(objectUrl); }
}
if (scene.supported) new ResizeObserver(draw).observe(hero);
document.querySelector('#grid-toggle').addEventListener('click', (event) => {
  const button = event.currentTarget;
  const visible = button.getAttribute('aria-pressed') !== 'true';
  grid.setAttribute('visibility', visible ? 'visible' : 'hidden');
  button.setAttribute('aria-pressed', visible);
  draw();
});
let at = .54, drag = null, moved = false, frame = 0, speed = 0;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
function place(value) {
  at = Math.max(.03, Math.min(1 - lens.offsetWidth / hero.clientWidth - .03, value));
  lens.style.left = `${at * 100}%`;
  scene.requestFrame();
}
function animateTo(target) {
  cancelAnimationFrame(frame);
  if (reduceMotion.matches) { speed = 0; place(target); return; }
  let previous = performance.now();
  function tick(now) {
    const dt = Math.max(0, Math.min(.035, (now - previous) / 1000));
    previous = now;
    const steps = Math.max(1, Math.ceil(dt * 240));
    for (let i = 0; i < steps; i++) {
      speed += (200 * (target - at) - 25 * speed) * dt / steps;
      place(at + speed * dt / steps);
    }
    if (Math.abs(target - at) < .001 && Math.abs(speed) < .02) { speed = 0; place(target); }
    else frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
}
lens.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !event.isPrimary) return;
  cancelAnimationFrame(frame); speed = 0;
  drag = { start: event.clientX, at }; moved = false;
  lens.setPointerCapture(event.pointerId);
});
lens.addEventListener('pointermove', (event) => {
  if (!drag) return;
  const delta = event.clientX - drag.start;
  moved ||= Math.abs(delta) > 3;
  if (moved) place(drag.at + delta / hero.clientWidth);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) lens.addEventListener(type, () => { drag = null; });
lens.addEventListener('click', (event) => {
  if (moved && event.detail) return;
  animateTo(at > .4 ? .19 : .62);
});
