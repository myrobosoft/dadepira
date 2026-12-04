// A Dir that talks to scripts/collab-server.mjs (or anything with the same three calls). The server only ever sees encrypted, signed files.
import type { Dir } from './secure';

export function httpDir(base: string, token = ''): Dir {
  const root = base.replace(/\/+$/, '');
  const h = (): Record<string, string> => (token ? { authorization: 'Bearer ' + token } : {});
  const q = (p: string) => encodeURIComponent(p.replace(/^\/+|\/+$/g, ''));
  async function ok(r: Response) { if (r.status === 401) throw new Error('The server refused the token.'); if (!r.ok && r.status !== 404 && r.status !== 409) throw new Error(`Server error ${r.status}`); return r; }
  const put = async (p: string, d: Uint8Array, mode: 'new' | 'replace') => ok(await fetch(`${root}/file?path=${q(p)}&mode=${mode}`, { method: 'PUT', headers: h(), body: d as unknown as BodyInit }));
  return {
    async list(p) { const r = await ok(await fetch(`${root}/list?path=${q(p)}`, { headers: h() })); return r.ok ? ((await r.json()) as string[]) : []; },
    async read(p) { const r = await ok(await fetch(`${root}/file?path=${q(p)}`, { headers: h() })); return r.status === 404 ? null : new Uint8Array(await r.arrayBuffer()); },
    async writeNew(p, d) { const r = await put(p, d, 'new'); if (r.status === 409) throw new Error('exists: ' + p); },
    async replace(p, d) { await put(p, d, 'replace'); },
  };
}

/** Quick check used by the Share dialog: can we reach the server with this token? */
export async function pingServer(base: string, token = ''): Promise<void> {
  const r = await fetch(`${base.replace(/\/+$/, '')}/list?path=`, { headers: token ? { authorization: 'Bearer ' + token } : {} });
  if (r.status === 401) throw new Error('The server refused the token.');
  if (!r.ok) throw new Error(`Server error ${r.status}`);
}
