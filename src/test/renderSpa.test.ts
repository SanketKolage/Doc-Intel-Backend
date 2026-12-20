import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { AddressInfo } from 'node:net';
import { createApp } from '../app';

describe('same-origin deployment', () => {
  it('serves SPA routes while preserving API JSON 404 and health checks', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'docintel-spa-'));
    const old = process.env.WEB_DIST_DIR;
    process.env.WEB_DIST_DIR = root;
    writeFileSync(path.join(root, 'index.html'), '<html>Doc Intel test</html>');
    const server = createApp().listen(0, '127.0.0.1');
    try {
      await new Promise<void>(resolve => server.once('listening', resolve));
      const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
      const home = await fetch(base + '/documents', { headers: { Accept: 'text/html' } });
      expect(home.status).toBe(200);
      expect(await home.text()).toContain('Doc Intel test');
      expect(home.headers.get('cache-control')).toBe('no-store');
      const api = await fetch(base + '/api/not-a-route', { headers: { Accept: 'text/html' } });
      expect(api.status).toBe(404);
      expect(api.headers.get('content-type')).toContain('application/json');
      expect((await fetch(base + '/api/health')).status).toBe(200);
      expect((await fetch(base + '/missing.js')).status).toBe(404);
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
      rmSync(root, { recursive: true, force: true });
      if (old === undefined) delete process.env.WEB_DIST_DIR;
      else process.env.WEB_DIST_DIR = old;
    }
  });
});
