export function createCache<T>(
  ttlMs: number,
): (key: string, load: () => Promise<T>) => Promise<T> {
  const entries = new Map<string, { expiresAt: number; value: Promise<T> }>();

  return (key, load) => {
    const now = Date.now();
    const hit = entries.get(key);
    if (hit && hit.expiresAt > now) return hit.value;

    for (const [k, entry] of entries)
      if (entry.expiresAt <= now) entries.delete(k);

    const value = load();
    entries.set(key, { expiresAt: now + ttlMs, value });
    value.catch(() => {
      if (entries.get(key)?.value === value) entries.delete(key);
    });
    return value;
  };
}
