// Carry report scope across pages without leaking page-specific search or tab state.
export function reportLink(path: string, search: string) {
  const [route, query] = path.split("?");
  const source = new URLSearchParams(search);
  const target = new URLSearchParams(query);
  for (const key of ["range", "from", "to", "cmp", "channel", "topic", "city", "ctype", "sentiment", "repeat"]) {
    const value = source.get(key);
    if (value && !target.has(key)) target.set(key, value);
  }
  return route + (target.size ? "?" + target : "");
}
