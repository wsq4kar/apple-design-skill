// Detects whether SF Pro actually renders (Apple device, or SF Pro installed locally by the user under
// Apple's font license). Sets <html data-sf="true|false">; nexus.css then applies the HIG SF tracking
// table only when SF is real. Never loads or bundles SF files.
export function detectSF() {
  const ctx = document.createElement('canvas').getContext('2d');
  const probe = 'Hamburgefontsiv 0123456789';
  const width = (f) => { ctx.font = `400 40px ${f}`; return ctx.measureText(probe).width; };
  const has = (name) => width(`"${name}", monospace`) !== width('monospace') && width(`"${name}", serif`) !== width('serif');
  const apple = /Mac|iPhone|iPad/.test(navigator.platform || '') && has('-apple-system');
  const sf = apple || has('SF Pro') || has('SF Pro Text') || has('SF Pro Display');
  document.documentElement.dataset.sf = String(sf);
  return sf;
}
