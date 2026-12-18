// Node >= 26 defines a global `localStorage` getter from internal/webstorage
// that returns undefined (and emits a warning) unless --localstorage-file is
// provided. Vitest 0.34 skips exposing jsdom's localStorage when the property
// already exists on globalThis, leaving tests with `undefined`. Replace only
// that Node stub with an in-memory Storage fallback; on Node 20 the getter is
// jsdom's and is left untouched.
const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const isNodeWebStorageStub = typeof descriptor?.get === 'function'
  && String(descriptor.get).includes('internal/webstorage');

if (!descriptor || isNodeWebStorageStub) {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value));
    },
  };

  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
}
