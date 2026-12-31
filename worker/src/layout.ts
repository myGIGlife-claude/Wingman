// Where a page layout sent by the app is stored, or null when it isn't one.
export function layoutKey(text: string): string | null {
  if (text.length > 3_000_000) return null;
  let l: any;
  try { l = JSON.parse(text); } catch { return null; }
  if (!/^[A-Za-z_-]{1,80}$/.test(l?.page) || !['phone', 'fold', 'wide'].includes(l?.width) || !l.tree || typeof l.tree !== 'object') return null;
  return `layouts/${l.page}-${l.width}.json`;
}
