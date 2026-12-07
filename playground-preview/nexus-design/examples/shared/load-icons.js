// Loads Lucide SVGs from assets/icons/lucide and registers them as <symbol id="i-NAME"> in a sprite.
// Keeps icons as real vector artwork from a licensed set (no hand-drawn SVG, no emoji).
const ICONS = new URL('../../assets/icons/', import.meta.url);

// set: 'lucide' (outline) or 'phosphor-fill' (filled glyphs for settings badges)
export async function loadIcons(sprite, names, { set = 'lucide', prefix = 'i-' } = {}) {
  const ns = 'http://www.w3.org/2000/svg';
  await Promise.all(names.map(async (name) => {
    const res = await fetch(new URL(`${set}/${name}.svg`, ICONS));
    if (!res.ok) throw new Error(`icon ${name} not found in assets/icons/${set}`);
    const doc = new DOMParser().parseFromString(await res.text(), 'image/svg+xml');
    const svg = doc.querySelector('svg');
    const sym = document.createElementNS(ns, 'symbol');
    sym.id = `${prefix}${name}`;
    sym.setAttribute('viewBox', svg.getAttribute('viewBox'));
    sym.innerHTML = svg.innerHTML;
    sprite.appendChild(sym);
  }));
}
