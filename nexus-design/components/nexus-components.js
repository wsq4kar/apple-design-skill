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

// ---------------------------------------------------------------- iOS 27 behaviour (nexus-ios27.css)
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** Modal sheet on a <dialog class="nx-sheet-dialog">: medium/large detents, grabber drag, Escape, focus return. */
export function openSheet(dialog, { detent = 'medium' } = {}) {
  const opener = document.activeElement;
  dialog.dataset.detent = detent;
  dialog.showModal();                                  // native modal: inert background, focus inside, Escape
  const sheet = dialog.querySelector('.nx-sheet');
  const grab = dialog.querySelector('.nx-sheet__grabber');
  if (grab && !grab.dataset.bound) {
    grab.dataset.bound = '1';
    grab.setAttribute('role', 'button'); grab.setAttribute('tabindex', '0');
    grab.setAttribute('aria-label', 'Resize sheet');
    let y0 = 0, h0 = 0;
    const move = (e) => { sheet.style.transition = 'none'; sheet.style.height = `${Math.max(120, h0 - (e.clientY - y0))}px`; };
    const up = (e) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      sheet.style.transition = ''; sheet.style.height = '';
      const h = h0 - (e.clientY - y0), vh = innerHeight;
      // snap: below 30 % of the screen closes, above 72 % goes large, otherwise medium
      if (h < vh * 0.3) dialog.close(); else dialog.dataset.detent = h > vh * 0.72 ? 'large' : 'medium';
    };
    grab.addEventListener('pointerdown', (e) => { y0 = e.clientY; h0 = sheet.getBoundingClientRect().height; addEventListener('pointermove', move); addEventListener('pointerup', up); });
    grab.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp') { dialog.dataset.detent = 'large'; e.preventDefault(); }
      if (e.key === 'ArrowDown') { if (dialog.dataset.detent === 'large') dialog.dataset.detent = 'medium'; else dialog.close(); e.preventDefault(); }
    });
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });   // tap on the dimmed backdrop
  }
  dialog.addEventListener('close', () => opener?.focus?.(), { once: true });
  return dialog;
}

/** Alert on a <dialog class="nx-alert-dialog">. Resolves with the value of the pressed button ('cancel' on Escape). */
export function openAlert(dialog) {
  const opener = document.activeElement;
  dialog.setAttribute('role', 'alertdialog');
  dialog.showModal();
  (dialog.querySelector('[autofocus]') || dialog.querySelector('.nx-btn--prominent') || dialog.querySelector(FOCUSABLE))?.focus();
  return new Promise((resolve) => {
    const done = (v) => { dialog.close(); opener?.focus?.(); resolve(v); };
    dialog.querySelectorAll('[data-value]').forEach((b) => { b.onclick = () => done(b.dataset.value); });
    dialog.oncancel = (e) => { e.preventDefault(); done('cancel'); };
  });
}

/** Pull-down / context menus: <button aria-haspopup="menu" aria-controls="id"> + <div popover role="menu">. */
export function enhanceMenus(root = document) {
  root.querySelectorAll('[aria-haspopup="menu"][aria-controls]').forEach((btn) => {
    const menu = document.getElementById(btn.getAttribute('aria-controls'));
    if (!menu || btn.dataset.menuBound) return;
    btn.dataset.menuBound = '1';
    const items = () => [...menu.querySelectorAll('[role^="menuitem"]:not([aria-disabled="true"])')];
    const place = () => {
      const r = btn.getBoundingClientRect(), m = { width: menu.offsetWidth, height: menu.offsetHeight };   // layout size: ignores the opening scale
      // iOS 26: the menu grows out of its button and covers it (top/trailing edges aligned with the button)
      const left = Math.min(Math.max(8, r.right - m.width), innerWidth - m.width - 8);
      const top = r.top + m.height < innerHeight - 8 ? Math.max(8, r.top) : Math.max(8, r.bottom - m.height);
      menu.style.transformOrigin = `${r.right - left - r.width / 2}px ${r.top - top + r.height / 2}px`;
      menu.style.left = `${left}px`; menu.style.top = `${top}px`;
    };
    // keyboard opens show the focused item; pointer opens focus it without the highlight (as iOS shows none)
    const open = (focusLast = false, viaKeyboard = true) => { menu.showPopover(); place(); btn.setAttribute('aria-expanded', 'true'); const it = items(); (focusLast ? it.at(-1) : it[0])?.focus({ focusVisible: viaKeyboard }); menu.dataset.via = viaKeyboard ? 'key' : 'pointer'; };
    const close = () => { if (menu.matches(':popover-open')) menu.hidePopover(); btn.setAttribute('aria-expanded', 'false'); btn.focus(); };
    btn.setAttribute('aria-expanded', 'false');
    btn.addEventListener('click', (e) => (menu.matches(':popover-open') ? close() : open(false, e.detail === 0)));
    btn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(e.key === 'ArrowUp'); } });
    menu.addEventListener('toggle', (e) => { if (e.newState === 'closed') btn.setAttribute('aria-expanded', 'false'); });
    items().forEach((it) => it.setAttribute('tabindex', '-1'));
    menu.addEventListener('keydown', (e) => {
      menu.dataset.via = 'key';
      const it = items(), i = it.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') it[(i + 1) % it.length].focus();
      else if (e.key === 'ArrowUp') it[(i - 1 + it.length) % it.length].focus();
      else if (e.key === 'Home') it[0].focus();
      else if (e.key === 'End') it.at(-1).focus();
      else if (e.key === 'Escape') close();
      else if (e.key === 'Tab') close();
      else if (e.key === 'Enter' || e.key === ' ') document.activeElement.click();
      else return;
      e.preventDefault();
    });
    menu.addEventListener('click', (e) => {
      const it = e.target.closest('[role^="menuitem"]');
      if (!it || it.getAttribute('aria-disabled') === 'true') return;
      if (it.getAttribute('role') === 'menuitemradio') menu.querySelectorAll('[role="menuitemradio"]').forEach((x) => x.setAttribute('aria-checked', String(x === it)));
      menu.dispatchEvent(new CustomEvent('nx-select', { detail: it.dataset.value ?? it.textContent.trim(), bubbles: true }));
      close();
    });
  });
}

/** Transient banner at the top; announced politely to assistive technology. */
export function toast(message, { icon = '', duration = 2600 } = {}) {
  let host = document.querySelector('.nx-toast-host');
  if (!host) { host = document.createElement('div'); host.className = 'nx-toast-host'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite'); document.body.append(host); }
  const t = document.createElement('div');
  t.className = 'nx-toast nx-glass'; t.dataset.state = 'enter';
  t.innerHTML = `${icon}<span></span>`; t.querySelector('span').textContent = message;
  host.append(t);
  requestAnimationFrame(() => requestAnimationFrame(() => { t.dataset.state = 'shown'; }));
  const out = () => { t.dataset.state = 'exit'; setTimeout(() => t.remove(), reduceMotion() ? 0 : 420); };
  setTimeout(out, duration);
  return t;
}

/** Steppers: <div class="nx-stepper" data-min data-max data-step data-value aria-label> with two buttons. */
export function enhanceSteppers(root = document) {
  root.querySelectorAll('.nx-stepper').forEach((s) => {
    if (s.dataset.bound) return; s.dataset.bound = '1';
    const [dec, inc] = s.querySelectorAll('button');
    const min = +(s.dataset.min ?? -Infinity), max = +(s.dataset.max ?? Infinity), step = +(s.dataset.step ?? 1);
    s.setAttribute('role', 'group');
    const out = document.getElementById(s.dataset.output);
    const set = (v) => {
      v = Math.min(max, Math.max(min, v)); s.dataset.value = v;
      dec.disabled = v <= min; inc.disabled = v >= max;
      if (out) out.textContent = v;
      s.dispatchEvent(new CustomEvent('nx-change', { detail: v, bubbles: true }));
    };
    dec.onclick = () => set(+s.dataset.value - step);
    inc.onclick = () => set(+s.dataset.value + step);
    set(+(s.dataset.value ?? 0));
  });
}

/** Large title collapses into the navigation bar once it scrolls under it. */
export function enhanceNavBars(root = document) {
  root.querySelectorAll('.nx-navbar[data-title-for]').forEach((bar) => {
    const big = document.getElementById(bar.dataset.titleFor);
    if (!big) return;
    new IntersectionObserver(([e]) => { bar.dataset.collapsed = String(!e.isIntersecting); }, { rootMargin: '-44px 0px 0px 0px' }).observe(big);
  });
}

/** Page control: arrow keys move, aria-current marks the page; fires nx-page. */
export function enhancePageControls(root = document) {
  root.querySelectorAll('.nx-page-control').forEach((pc) => {
    if (pc.dataset.bound) return; pc.dataset.bound = '1';
    const dots = [...pc.querySelectorAll('button')];
    const go = (i) => { dots.forEach((d, j) => { d.setAttribute('aria-current', String(i === j)); d.tabIndex = i === j ? 0 : -1; }); dots[i].focus({ preventScroll: true }); pc.dispatchEvent(new CustomEvent('nx-page', { detail: i, bubbles: true })); };
    dots.forEach((d, i) => { d.setAttribute('aria-label', `Page ${i + 1} of ${dots.length}`); d.onclick = () => go(i); d.tabIndex = d.getAttribute('aria-current') === 'true' ? 0 : -1; });
    pc.addEventListener('keydown', (e) => {
      const i = dots.findIndex((d) => d.getAttribute('aria-current') === 'true');
      if (e.key === 'ArrowRight') go(Math.min(dots.length - 1, i + 1)); else if (e.key === 'ArrowLeft') go(Math.max(0, i - 1)); else return;
      e.preventDefault();
    });
  });
}

/** Clear buttons in text fields. */
export function enhanceFields(root = document) {
  root.querySelectorAll('.nx-field__clear').forEach((b) => {
    if (b.dataset.bound) return; b.dataset.bound = '1';
    b.setAttribute('aria-label', b.getAttribute('aria-label') || 'Clear text');
    b.onclick = () => { const i = b.parentElement.querySelector('input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); };
  });
}

export function enhanceIOS27(root = document) { enhanceMenus(root); enhanceSteppers(root); enhanceNavBars(root); enhancePageControls(root); enhanceFields(root); }
