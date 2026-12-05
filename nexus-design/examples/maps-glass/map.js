// Procedural vector city map used as the content layer for the Liquid Glass demo.
// Deterministic (seeded) so screenshots are reproducible. Pure 2D canvas, no external data.

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const PALETTE = {
  // Label colors are checked against their halo by tests/test_scripts.py (>= 4.5:1, canvas text is
  // invisible to DOM audits). Pin fills reuse the label colors so pins also clear 3:1 against land.
  light: { land: '#F3F1EC', block: '#ECE9E2', building: '#E4E0D8', park: '#CFE6C3', parkLabel: '#3F6B31', water: '#9FCDEE', waterLabel: '#2F6A9C',
    minor: '#FFFFFF', minorCase: '#E2DED5', major: '#FFFFFF', majorCase: '#D8D3C8', hwy: '#F8D777', hwyCase: '#DDB54A', label: '#3B3B3F', district: '#6E6B65', halo: 'rgba(255,255,255,0.92)',
    poiCafe: '#A85000', poiFood: '#C0261A', poiTransit: '#0369A1', poiMuseum: '#7E3AA0' },
  dark: { land: '#1D1F22', block: '#222428', building: '#2A2D31', park: '#22362A', parkLabel: '#79B784', water: '#17324A', waterLabel: '#6FA8D6',
    minor: '#34373C', minorCase: '#2A2C30', major: '#43474D', majorCase: '#2E3135', hwy: '#8A6E2C', hwyCase: '#5C4920', label: '#E6E6E8', district: '#8C8E93', halo: 'rgba(20,21,23,0.9)',
    poiCafe: '#FF9F0A', poiFood: '#FF6961', poiTransit: '#64D2FF', poiMuseum: '#BF5AF2' },
};

// avoid: screen-space rects {x, y, w, h} (CSS px) occupied by floating UI. Labels and pins that
// would sit under them are not drawn — the same collision rule map apps apply to their chrome.
export function drawMap(ctx, w, h, { dark = false, dpr = 1, offsetX = 0, offsetY = 0, font = 'Inter Variable, sans-serif', avoid = [] } = {}) {
  const P = dark ? PALETTE.dark : PALETTE.light;
  const R = rng(20261204);
  ctx.save();
  ctx.scale(dpr, dpr);
  const W = w / dpr, H = h / dpr;
  ctx.fillStyle = P.land; ctx.fillRect(0, 0, W, H);
  ctx.translate(offsetX, offsetY);
  const ox = -offsetX, oy = -offsetY;

  // world is 2400 x 2400, rotated grid
  const angle = -0.32;
  const cx = W / 2, cy = H / 2;

  // water (bay) is painted once, after the street grid, along one shared shoreline

  // --- blocks + buildings on rotated grid, clipped away from water
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(angle); ctx.translate(-cx, -cy);
  const step = 92;
  const parks = [];
  for (let gx = -14; gx < 22; gx++) {
    for (let gy = -14; gy < 22; gy++) {
      const x = gx * step + 8, y = gy * step + 8, s = step - 16;
      const r = R();
      if (r < 0.06) { parks.push([x, y, s]); continue; }
      ctx.fillStyle = P.block; ctx.fillRect(x, y, s, s);
      ctx.fillStyle = P.building;
      const n = 2 + Math.floor(R() * 3);
      for (let i = 0; i < n; i++) {
        const bw = 14 + R() * 22, bh = 12 + R() * 20;
        ctx.fillRect(x + 4 + R() * (s - bw - 8), y + 4 + R() * (s - bh - 8), bw, bh);
      }
    }
  }
  // parks (merged larger areas)
  ctx.fillStyle = P.park;
  for (const [x, y, s] of parks) roundRect(ctx, x - 4, y - 4, s + 8, s + 8, 10), ctx.fill();
  roundRect(ctx, 3 * step - 4, 1 * step - 4, step * 3 - 8, step * 2 - 8, 18); ctx.fill();

  // minor streets
  ctx.lineCap = 'butt';
  for (const [width, color] of [[11, P.minorCase], [8, P.minor]]) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
    for (let g = -14; g < 22; g++) {
      ctx.moveTo(g * step, -1400); ctx.lineTo(g * step, 2400);
      ctx.moveTo(-1400, g * step); ctx.lineTo(2400, g * step);
    }
    ctx.stroke();
  }
  // major avenues
  const majors = [[3, 'v'], [7, 'v'], [2, 'h'], [6, 'h'], [9, 'h']];
  for (const [width, color] of [[17, P.majorCase], [13, P.major]]) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
    for (const [g, dir] of majors) {
      if (dir === 'v') { ctx.moveTo(g * step, -1400); ctx.lineTo(g * step, 2400); }
      else { ctx.moveTo(-1400, g * step); ctx.lineTo(2400, g * step); }
    }
    ctx.stroke();
  }
  ctx.restore();

  // river over the street grid; two avenues cross it as bridges
  ctx.lineWidth = 46; ctx.strokeStyle = P.water; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(W * 0.6, H * 0.98); ctx.bezierCurveTo(W * 0.7, H * 0.45, W * 0.52, H * 0.3, W * 0.78, -400); ctx.stroke();
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(angle); ctx.translate(-cx, -cy);
  for (const [width, color] of [[17, P.majorCase], [13, P.major]]) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'butt'; ctx.beginPath();
    for (const g of [2, 6]) { ctx.moveTo(-1400, g * step); ctx.lineTo(2400, g * step); }
    ctx.stroke();
  }
  ctx.restore();

  // highway (screen space curve) — drawn over grid, under labels
  for (const [width, color] of [[20, P.hwyCase], [15, P.hwy]]) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-300, H * 0.18); ctx.bezierCurveTo(W * 0.3, H * 0.1, W * 0.5, H * 0.42, W + 300, H * 0.3); ctx.stroke();
  }
  // bay: one shoreline path, drawn over land/streets so nothing pokes through
  ctx.fillStyle = P.water;
  ctx.beginPath();
  ctx.moveTo(-600, H * 0.62); ctx.bezierCurveTo(W * 0.15, H * 0.55, W * 0.28, H * 0.78, W * 0.55, H * 0.74);
  ctx.bezierCurveTo(W * 0.8, H * 0.7, W * 1.05, H * 0.86, W + 600, H * 0.82);
  ctx.lineTo(W + 600, H + 900); ctx.lineTo(-600, H + 900); ctx.closePath(); ctx.fill();

  // --- labels
  const hits = (cx, cy, hw, hh) => avoid.some((r) => cx + offsetX + hw > r.x && cx + offsetX - hw < r.x + r.w && cy + offsetY + hh > r.y && cy + offsetY - hh < r.y + r.h);
  const label = (text, x, y, { size = 12, weight = 600, color = P.label, rot = 0, tracking = 0, italic = false } = {}) => {
    ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${font}`;
    const half = (ctx.measureText(text).width + text.length * tracking) / 2 + 4;
    const ext = Math.abs(Math.cos(rot)) * half + Math.abs(Math.sin(rot)) * size;
    const exty = Math.abs(Math.sin(rot)) * half + Math.abs(Math.cos(rot)) * size;
    if (hits(x, y, ext, exty)) return false;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${font}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${tracking}px`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = P.halo; ctx.lineJoin = 'round'; ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color; ctx.fillText(text, 0, 0); ctx.restore();
    return true;
  };
  label('MARINA DISTRICT', W * 0.3, H * 0.4, { size: 11, weight: 600, color: P.district, tracking: 1.6 });
  label('NORTH HILL', W * 0.72, H * 0.14, { size: 11, weight: 600, color: P.district, tracking: 1.6 });
  label('OLD TOWN', W * 0.2, H * 0.08, { size: 11, weight: 600, color: P.district, tracking: 1.6 });
  label('Harbor Bay', W * 0.42, H * 0.9, { size: 15, weight: 500, color: P.waterLabel, italic: true, tracking: 0.4 });
  label('Linden River', W * 0.66, H * 0.52, { size: 12, weight: 500, color: P.waterLabel, italic: true, rot: -1.2 });
  label('Coast Hwy', W * 0.22, H * 0.15, { size: 11, weight: 600, rot: -0.12 });
  label('Mercer Ave', W * 0.47, H * 0.58, { size: 11, weight: 500, rot: angle });
  label('Fulton St', W * 0.16, H * 0.5, { size: 11, weight: 500, rot: angle });
  label('Rowan Park', W * 0.55, H * 0.2, { size: 12, weight: 600, color: P.parkLabel });

  // --- POI pins (category color + white glyph circle)
  const pin = (x, y, color, text) => {
    if (hits(x, y + 10, 60, 26)) return;  // pin + its label would sit under floating UI
    ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = dark ? '#1D1F22' : '#FFFFFF'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fillStyle = '#FFFFFF'; ctx.fill();
    label(text, x, y + 22, { size: 12, weight: 600, color });
  };
  pin(W * 0.36, H * 0.28, P.poiCafe, 'Blue Door Café');
  pin(W * 0.74, H * 0.37, P.poiFood, 'Harbor Kitchen');
  pin(W * 0.18, H * 0.66, P.poiTransit, 'Ferry Terminal');
  pin(W * 0.83, H * 0.6, P.poiMuseum, 'City Museum');

  // current location
  const lx = W * 0.5, ly = H * 0.46;
  if (hits(lx, ly, 26, 26)) { ctx.restore(); return; }
  ctx.beginPath(); ctx.arc(lx, ly, 26, 0, Math.PI * 2); ctx.fillStyle = dark ? 'rgba(10,132,255,0.22)' : 'rgba(0,122,255,0.16)'; ctx.fill();
  ctx.beginPath(); ctx.arc(lx, ly, 9, 0, Math.PI * 2); ctx.fillStyle = '#FFFFFF'; ctx.fill();
  ctx.beginPath(); ctx.arc(lx, ly, 6.5, 0, Math.PI * 2); ctx.fillStyle = dark ? '#0A84FF' : '#007AFF'; ctx.fill();
  void ox; void oy;
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
