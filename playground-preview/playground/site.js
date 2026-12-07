const routes = [
  ['index.html', 'Playground'], ['precision.html', 'Precision'], ['motion.html', 'Motion'],
  ['glass.html', 'Liquid Glass'], ['components.html', 'Components'], ['showcase.html', 'Showcase'],
];
const current = location.pathname.split('/').pop() || 'index.html';
const glyph = '<svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="26" height="26" rx="8"/><circle cx="16" cy="16" r="7"/><path d="M16 3v26M3 16h26"/></svg>';
document.querySelector('[data-mast]').innerHTML = `<a class="skip" href="#content">Skip to content</a><div class="wrap nav"><a class="brand" href="index.html">${glyph}Nexus Design</a><nav class="nav-links" aria-label="Playground">${routes.map(([path, label]) => `<a href="${path}"${current === path ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav></div>`;
document.querySelector('[data-foot]').innerHTML = '<div class="wrap"><span>Nexus Design Playground</span><a href="https://github.com/wsq4kar/apple-design-skill">Source on GitHub</a></div>';
