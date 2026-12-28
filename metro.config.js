'use strict';

const fs = require('node:fs');
const https = require('node:https');
const path = require('node:path');
const tls = require('node:tls');
const { getDefaultConfig } = require('expo/metro-config');
const {
  PROXY_PREFIX,
  EIU_HOST,
  validateAndRewriteProxyPath,
  sanitizeProxyRequestHeaders,
} = require('./scripts/proxyRules.js');

const CERT_PATH = path.resolve(__dirname, 'certs/globalsign_root_r46.pem');
const R46_PEM = fs.readFileSync(CERT_PATH, 'utf8');
const UPSTREAM_AGENT = new https.Agent({
  keepAlive: true,
  ca: [...tls.rootCertificates, R46_PEM],
});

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

  const upstreamHeaders = sanitizeProxyRequestHeaders(req.headers);
  const proxyReq = https.request(
    {
      protocol: 'https:',
      hostname: EIU_HOST,
      port: 443,
      method: req.method || 'GET',
      path: upstreamPath,
      headers: upstreamHeaders,
      agent: UPSTREAM_AGENT,
      timeout: 20000,
    },
    (proxyRes) => {
      const responseHeaders = {
        'Cache-Control': 'no-store',
      };
      if (proxyRes.headers['content-type']) {
        responseHeaders['Content-Type'] = proxyRes.headers['content-type'];
      }
      if (proxyRes.headers['content-length']) {
        responseHeaders['Content-Length'] = proxyRes.headers['content-length'];
      }
      res.writeHead(proxyRes.statusCode || 502, responseHeaders);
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

  req.on('error', () => {
    proxyReq.destroy();
  });

  req.on('aborted', () => {
    proxyReq.destroy();
  });

  req.pipe(proxyReq);
}

const config = getDefaultConfig(__dirname);

config.server = {
  ...config.server,
  enhanceMiddleware: (metroMiddleware) => {
    return (req, res, next) => {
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
      return metroMiddleware(req, res, next);
    };
  },
};

module.exports = config;
