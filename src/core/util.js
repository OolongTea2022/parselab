// Small helpers shared by the core files. No browser APIs here, so the checker can run them in Node.
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
