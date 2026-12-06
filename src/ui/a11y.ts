let region: HTMLElement | null = null;

/** Polite live-region announcement shared by all screens. */
export function announce(message: string): void {
  region ??= document.getElementById('announcer');
  if (!region) return;
  region.textContent = '';
  // Re-set on the next frame so repeated messages are announced again.
  requestAnimationFrame(() => {
    if (region) region.textContent = message;
  });
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { className?: string } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node, props);
  for (const c of children) node.append(c);
  return node;
}

/** Arrow-key navigation between focusable buttons in a container. */
export function arrowNavigation(container: HTMLElement): void {
  container.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...container.querySelectorAll<HTMLElement>('button:not(:disabled), input, select')].filter((e) => !e.closest('[hidden]'));
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (i < 0 || items.length === 0) return;
    e.preventDefault();
    const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  });
}
