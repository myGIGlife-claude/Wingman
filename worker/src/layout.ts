// Where a page layout sent by the app is stored, or null when it isn't one.
export function layoutKey(text: string): string | null {
  if (text.length > 3_000_000) return null;
  let l: any;
  try { l = JSON.parse(text); } catch { return null; }
  if (!/^[A-Za-z_-]{1,80}$/.test(l?.page) || !['phone', 'fold', 'wide'].includes(l?.width) || !l.tree || typeof l.tree !== 'object') return null;
  return `layouts/${l.page}-${l.width}.json`;
}

// Where a developer mode screenshot is stored (per player, so it goes away with the account), or null when the request isn't one.
export function shotKey(uid: string, q: URLSearchParams, pic: Uint8Array, now: number): string | null {
  const page = q.get('page') ?? '', width = q.get('width') ?? '';
  if (!/^[A-Za-z-]{1,80}$/.test(page) || !/^\d{2,4}$/.test(width)) return null;
  if (pic.length > 8_000_000 || pic[0] !== 0xff || pic[1] !== 0xd8) return null; // JPEG only
  return `shots/${uid}/${now}-${page}-${width}.jpg`;
}
