// Builds page elements. Text is always added as text, never as HTML, so nothing a
// visitor types (or a link contains) can run as code.

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((child) => child !== '' && child !== null && child !== undefined && child !== false));
  return node;
}
