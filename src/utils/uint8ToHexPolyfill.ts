// Polyfills for ES2025/ES2026 APIs used by pdfjs-dist v6 on Chromium/WebView2 < 140 (e.g. OpenKneeboard).
if (typeof Uint8Array !== 'undefined' && typeof (Uint8Array.prototype as any).toHex !== 'function') {
  Object.defineProperty(Uint8Array.prototype, 'toHex', {
    configurable: true,
    writable: true,
    value: function toHex(this: Uint8Array): string {
      let out = '';
      for (let i = 0; i < this.length; i++) {
        out += this[i].toString(16).padStart(2, '0');
      }
      return out;
    },
  });
}

if (typeof Map !== 'undefined' && typeof (Map.prototype as any).getOrInsert !== 'function') {
  Object.defineProperty(Map.prototype, 'getOrInsert', {
    configurable: true,
    writable: true,
    value: function getOrInsert<K, V>(this: Map<K, V>, key: K, defaultValue: V): V {
      if (this.has(key)) {
        return this.get(key) as V;
      }
      this.set(key, defaultValue);
      return defaultValue;
    },
  });
}

if (typeof Map !== 'undefined' && typeof (Map.prototype as any).getOrInsertComputed !== 'function') {
  Object.defineProperty(Map.prototype, 'getOrInsertComputed', {
    configurable: true,
    writable: true,
    value: function getOrInsertComputed<K, V>(this: Map<K, V>, key: K, callback: (key: K) => V): V {
      if (this.has(key)) {
        return this.get(key) as V;
      }
      const value = callback(key);
      this.set(key, value);
      return value;
    },
  });
}

if (typeof WeakMap !== 'undefined' && typeof (WeakMap.prototype as any).getOrInsertComputed !== 'function') {
  Object.defineProperty(WeakMap.prototype, 'getOrInsertComputed', {
    configurable: true,
    writable: true,
    value: function getOrInsertComputed<K extends WeakKey, V>(
      this: WeakMap<K, V>,
      key: K,
      callback: (key: K) => V
    ): V {
      if (this.has(key)) {
        return this.get(key) as V;
      }
      const value = callback(key);
      this.set(key, value);
      return value;
    },
  });
}
