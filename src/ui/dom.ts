export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  return e
}

/** A button with its label for screen readers; `html` is trusted markup of our own. */
export function button(cls: string, html: string, onClick: () => void, label?: string): HTMLButtonElement {
  const b = el('button', `btn ${cls}`, html)
  b.type = 'button'
  if (label) b.setAttribute('aria-label', label)
  b.addEventListener('click', onClick)
  return b
}
