// Minimal static server for the production build used by the e2e suite.
// Serves dist/my-warehouse/browser with an SPA fallback to index.html.
// The API is never served here: every /api request is intercepted by the tests.
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../dist/my-warehouse/browser');
const port = Number(process.env.E2E_PORT ?? 4300);
const healthPort = Number(process.env.E2E_HEALTH_PORT ?? port + 1);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

if (!existsSync(join(root, 'index.html'))) {
  console.error(`Build not found at ${root}. Run "npm run build" first.`);
  process.exit(1);
}

const serveApp = (request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    response.writeHead(502, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ detail: 'API not mocked' }));
    return;
  }
  const candidate = normalize(join(root, decodeURIComponent(url.pathname)));
  const insideRoot = candidate.startsWith(root);
  const file = insideRoot && existsSync(candidate) && statSync(candidate).isFile() ? candidate : join(root, 'index.html');
  response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  createReadStream(file).pipe(response);
};

const certificateDirectory = mkdtempSync(join(tmpdir(), 'my-warehouse-e2e-'));
const keyPath = join(certificateDirectory, 'key.pem');
const certificatePath = join(certificateDirectory, 'certificate.pem');
execFileSync('openssl', [
  'req', '-x509', '-newkey', 'rsa:2048', '-sha256', '-nodes',
  '-keyout', keyPath, '-out', certificatePath, '-days', '1',
  '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1',
], { stdio: 'ignore' });
process.on('exit', () => rmSync(certificateDirectory, { recursive: true, force: true }));

createHttpsServer({ key: readFileSync(keyPath), cert: readFileSync(certificatePath) }, serveApp).listen(port, '127.0.0.1', () => {
  console.log(`e2e HTTPS app on https://127.0.0.1:${port}`);
});

createHttpServer((_request, response) => {
  response.writeHead(200, { 'content-type': 'text/plain' });
  response.end('ready');
}).listen(healthPort, '127.0.0.1', () => {
  console.log(`e2e health check on http://127.0.0.1:${healthPort}`);
});
