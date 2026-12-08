import { GlassScene } from '../nexus-design/components/liquid-glass/nexus-glass.js';
import { GLASS } from '../nexus-design/components/liquid-glass/glass-material.js';

const hero = document.querySelector('#hero');
const canvas = document.querySelector('#hero-glass');
const lens = document.querySelector('#hero-lens');
const source = document.createElement('canvas');
const grid = new Image();
grid.src = new URL('blueprint-grid.svg', import.meta.url).href;
const gridToggle = document.querySelector('#grid-toggle');
const targetImage = document.querySelector('#optics-target');
const compact = matchMedia('(max-width: 720px), (pointer: coarse)');
const maxDpr = () => compact.matches ? 1 : 1.5;

canvas.hidden = false;
const scene = new GlassScene(canvas, { source, material: GLASS, overlay: true, maxDpr: maxDpr() });
if (scene.supported) {
  scene.setAppearance('light');
  scene.add(lens, { lens: true, lift: 1, interactive: true, stretch: false });
} else {
  canvas.hidden = true;
  scene.destroy();
}

function draw() {
  if (!scene.supported) return;
  const rect = canvas.getBoundingClientRect();
  const dpr = scene.dpr;
  source.width = Math.max(1, Math.round(rect.width * dpr));
  source.height = Math.max(1, Math.round(rect.height * dpr));
  const ctx = source.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = getComputedStyle(document.body).backgroundColor;
  ctx.fillRect(0, 0, rect.width, rect.height);
  if (grid.naturalWidth && gridToggle.getAttribute('aria-pressed') === 'true') {
    // Match the tile origin to the body, even when the lens scrolls or its container changes width.
    const body = document.body.getBoundingClientRect();
    const pattern = ctx.createPattern(grid, 'repeat');
    pattern.setTransform(new DOMMatrix().translate(body.left - rect.left, body.top - rect.top));
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, rect.width, rect.height);
  }
  if (targetImage.complete && targetImage.naturalWidth) {
    const scale = Math.min(rect.width / targetImage.naturalWidth, rect.height / targetImage.naturalHeight);
    const width = targetImage.naturalWidth * scale;
    const height = targetImage.naturalHeight * scale;
    ctx.drawImage(targetImage, (rect.width - width) / 2, (rect.height - height) / 2, width, height);
  }
  hero.dataset.glass = 'true';
  scene.invalidate();
}

if (scene.supported) {
  const size = new ResizeObserver(draw);
  size.observe(hero);
  size.observe(document.querySelector('.home-intro'));
  grid.addEventListener('load', draw);
  targetImage.addEventListener('load', draw);
  draw();
  compact.addEventListener('change', () => { scene.setMaxDpr(maxDpr()); draw(); });
}

gridToggle.addEventListener('click', () => {
  const visible = gridToggle.getAttribute('aria-pressed') !== 'true';
  document.body.dataset.grid = visible ? 'on' : 'off';
  gridToggle.setAttribute('aria-pressed', visible);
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
