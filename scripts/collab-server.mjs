#!/usr/bin/env node
// A tiny file server for DadePira shared projects on a local network.
//   node scripts/collab-server.mjs --dir ./shared --port 8787 [--token SECRET] [--host 0.0.0.0]
// It stores opaque, already-encrypted and signed files and holds NO keys: whoever controls the server can delete or hide files
// but cannot read or forge anything. Use --token to keep strangers from filling the disk; use HTTPS (a reverse proxy) outside a trusted LAN.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const root = path.resolve(arg('dir', './shared'));
const port = +arg('port', '8787');
const host = arg('host', '0.0.0.0');
const token = arg('token', process.env.DADEPIRA_TOKEN ?? '');
const MAX = 32 * 1024 * 1024;

const SAFE = /^[A-Za-z0-9._\-/]+$/;
function resolve(p) {
  if (!p || !SAFE.test(p)) return null;
  const parts = p.split('/').filter(Boolean);
  if (parts.some((x) => x.startsWith('.'))) return null; // no '..', no hidden files
  return path.join(root, ...parts);
}

export function createServer() {
  return http.createServer(async (req, res) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,PUT,OPTIONS', 'access-control-max-age': '600' };
    const send = (code, body = '', type = 'text/plain') => { res.writeHead(code, { ...cors, 'content-type': type }); res.end(body); };
    try {
      if (req.method === 'OPTIONS') return send(204);
      if (token && req.headers.authorization !== 'Bearer ' + token) return send(401, 'token');
      const u = new URL(req.url, 'http://x');
      const p = u.searchParams.get('path') ?? '';
      const full = p === '' && u.pathname === '/list' ? root : resolve(p);
      if (!full) return send(400, 'bad path');
      if (u.pathname === '/list' && req.method === 'GET') {
        try { return send(200, JSON.stringify((await fs.readdir(full)).filter((n) => !n.endsWith('.tmp'))), 'application/json'); }
        catch (e) { return e.code === 'ENOENT' || e.code === 'ENOTDIR' ? send(200, '[]', 'application/json') : send(500, String(e.message)); }
      }
      if (u.pathname === '/file' && req.method === 'GET') {
        try { return send(200, await fs.readFile(full), 'application/octet-stream'); }
        catch (e) { return e.code === 'ENOENT' || e.code === 'EISDIR' ? send(404, 'none') : send(500, String(e.message)); }
      }
      if (u.pathname === '/file' && req.method === 'PUT') {
        const chunks = []; let n = 0;
        for await (const c of req) { n += c.length; if (n > MAX) return send(413, 'too big'); chunks.push(c); }
        const data = Buffer.concat(chunks);
        await fs.mkdir(path.dirname(full), { recursive: true });
        const mode = u.searchParams.get('mode');
        const tmp = full + '.' + randomBytes(4).toString('hex') + '.tmp';
        await fs.writeFile(tmp, data);
        try {
          if (mode === 'new') { await fs.link(tmp, full); await fs.unlink(tmp); return send(201, 'created'); } // link fails if it exists: never overwrites
          await fs.rename(tmp, full);
          return send(200, 'replaced');
        } catch (e) { await fs.unlink(tmp).catch(() => undefined); return e.code === 'EEXIST' ? send(409, 'exists') : send(500, String(e.message)); }
      }
      return send(404, 'unknown');
    } catch (e) { return send(500, String(e?.message ?? e)); }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await fs.mkdir(root, { recursive: true });
  createServer().listen(port, host, () => console.log(`DadePira shared-project server: ${root} on http://${host}:${port}${token ? ' (token required)' : ' (NO token)'}`));
}
