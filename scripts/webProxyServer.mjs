import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { createRequire } from 'node:module';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const {
  PROXY_PREFIX,
  EIU_HOST,
  validateAndRewriteProxyPath,
  sanitizeProxyRequestHeaders,
} = require('./proxyRules.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const CERT_PATH = path.resolve(__dirname, '../certs/globalsign_root_r46.pem');
const PORT = Number.parseInt(process.env.PORT || '8088', 10) || 8088;

const R46_PEM = fs.readFileSync(CERT_PATH, 'utf8');
const UPSTREAM_AGENT = new https.Agent({
  keepAlive: true,
  ca: [...tls.rootCertificates, R46_PEM],
});

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function sendJsonError(res, statusCode, message) {
  if (res.headersSent || res.writableEnded) return;
  const payload = JSON.stringify({ result: false, code: statusCode, message });
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function proxyEiuRequest(req, res) {
  const upstreamPath = validateAndRewriteProxyPath(req.url || '');
  if (!upstreamPath) {
    sendJsonError(res, 400, 'Invalid proxy API path.');
    return;
  }

  const proxyReq = https.request(
    {
      protocol: 'https:',
      hostname: EIU_HOST,
      port: 443,
      method: req.method || 'GET',
      path: upstreamPath,
      headers: sanitizeProxyRequestHeaders(req.headers),
      agent: UPSTREAM_AGENT,
      timeout: 20000,
    },
    (proxyRes) => {
      const headers = { 'Cache-Control': 'no-store' };
      if (proxyRes.headers['content-type']) headers['Content-Type'] = proxyRes.headers['content-type'];
      if (proxyRes.headers['content-length']) headers['Content-Length'] = proxyRes.headers['content-length'];
      res.writeHead(proxyRes.statusCode || 502, headers);
      proxyRes.on('error', () => {
        sendJsonError(res, 502, 'Error reading response from aao.eiu.edu.vn.');
      });
      proxyRes.pipe(res);
    },
  );

  proxyReq.on('timeout', () => {
    proxyReq.destroy(new Error('Upstream timeout'));
    sendJsonError(res, 504, 'Kết nối tới aao.eiu.edu.vn quá thời gian chờ.');
  });
  proxyReq.on('error', () => {
    sendJsonError(res, 502, 'Không thể kết nối tới máy chủ aao.eiu.edu.vn.');
  });
  req.on('error', () => proxyReq.destroy());
  req.on('aborted', () => proxyReq.destroy());
  req.pipe(proxyReq);
}

function serveStaticFile(req, res) {
  const rawPath = (req.url || '/').split('?')[0];
  let safeRelative = '/';
  try {
    safeRelative = decodeURIComponent(rawPath);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }
  if (safeRelative.includes('\0') || safeRelative.includes('\\')) {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  const normalized = path.normalize(safeRelative).replace(/^(\.\.(\/|\\|$))+/, '');
  let targetPath = path.resolve(DIST_DIR, `.${path.sep}${normalized}`);
  if (!targetPath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
    targetPath = path.join(DIST_DIR, 'index.html');
  }
  if (!fs.existsSync(targetPath)) {
    res.writeHead(404);
    res.end('Not Found — run `npm run web:build` first.');
    return;
  }

  const ext = path.extname(targetPath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(targetPath).pipe(res);
}

const server = http.createServer((req, res) => {
  const url = req.url || '';
  if (url === PROXY_PREFIX || url.startsWith(`${PROXY_PREFIX}/`)) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    proxyEiuRequest(req, res);
    return;
  }
  serveStaticFile(req, res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`EIU TKB Web Server listening at http://127.0.0.1:${PORT}`);
});
