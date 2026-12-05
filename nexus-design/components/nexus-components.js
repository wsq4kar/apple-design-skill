// Nexus Design — minimal behaviour for components/nexus-components.css.
// Native elements carry the semantics (radio groups, checkbox role="switch", input range);
// this file only drives the visual thumb of segmented controls and the slider fill.

export function enhanceSegmented(root = document) {
  root.querySelectorAll('.nx-segmented').forEach((seg) => {
    let thumb = seg.querySelector('.nx-segmented__thumb');
    if (!thumb) { thumb = document.createElement('span'); thumb.className = 'nx-segmented__thumb'; thumb.setAttribute('aria-hidden', 'true'); seg.prepend(thumb); }
    const place = () => {
      const checked = seg.querySelector('input:checked + label');
      if (!checked) return;
      const s = seg.getBoundingClientRect();
      const r = checked.getBoundingClientRect();
      thumb.style.width = `${r.width}px`;
      thumb.style.transform = `translateX(${r.left - s.left - 2}px)`;
    };
    seg.addEventListener('change', place);
    new ResizeObserver(place).observe(seg);
    place();
  });
}

export function enhanceSliders(root = document) {
  root.querySelectorAll('input.nx-slider').forEach((el) => {
    const set = () => {
      const p = ((el.value - el.min) / (el.max - el.min)) * 100;
      el.style.setProperty('--_p', `${p}%`);
    };
    el.addEventListener('input', set);
    set();
  });
}

export function enhanceAll(root = document) { enhanceSegmented(root); enhanceSliders(root); }
