export class BoundedTtlCache<T> {
  private readonly store = new Map<string, { data: T; expiresAt: number }>();

  constructor(private readonly maxEntries: number) {}

  get(key: string): { hit: true; value: T } | { hit: false } {
    const entry = this.store.get(key);
    if (!entry) return { hit: false };
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return { hit: false };
    }
    return { hit: true, value: entry.data };
  }

  set(key: string, value: T, ttlMs: number): void {
    const now = Date.now();
    if (this.store.size >= this.maxEntries) {
      this.store.forEach((v, k) => {
        if (v.expiresAt <= now) {
          this.store.delete(k);
        }
      });
    }
    while (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }
    this.store.set(key, { data: value, expiresAt: now + ttlMs });
  }

  clear(): void {
    this.store.clear();
  }
}
