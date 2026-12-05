/**
 * Read-only state hook for browser tests. Compiled in only for `vite build --mode e2e`
 * (`__E2E__`) and active only with `?test=1`; production builds never expose it.
 */
export function installTestHook(getState: () => unknown, extras: Record<string, unknown> = {}): void {
  if (!__E2E__) return;
  if (new URLSearchParams(location.search).get('test') !== '1') return;
  Object.defineProperty(window, '__witchrider', {
    value: Object.freeze({ state: () => structuredClone(getState()), ...extras }),
    configurable: false,
    writable: false,
  });
}
