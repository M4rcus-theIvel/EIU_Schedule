import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const {
  validateAndRewriteProxyPath,
  sanitizeProxyRequestHeaders,
} = require('../scripts/proxyRules.js') as {
  validateAndRewriteProxyPath: (rawUrl: string) => string | null;
  sanitizeProxyRequestHeaders: (headers: Record<string, string | string[] | undefined>) => Record<string, string>;
};

test('validateAndRewriteProxyPath preserves exact query strings and strips prefix', () => {
  assert.equal(
    validateAndRewriteProxyPath('/eiu-proxy/api/srm/w-locdsdiemsinhvien?hien_thi_mon_theo_hkdk=false'),
    '/api/srm/w-locdsdiemsinhvien?hien_thi_mon_theo_hkdk=false',
  );
  assert.equal(
    validateAndRewriteProxyPath('/eiu-proxy/api/auth/login'),
    '/api/auth/login',
  );
});

test('validateAndRewriteProxyPath blocks traversal, encoded bypasses, non-api paths, and bad encodings', () => {
  assert.equal(validateAndRewriteProxyPath('/eiu-proxy/other/foo'), null);
  assert.equal(validateAndRewriteProxyPath('/eiu-proxy/api/../auth/login'), null);
  assert.equal(validateAndRewriteProxyPath('/eiu-proxy/api/%2e%2e/secret'), null);
  assert.equal(validateAndRewriteProxyPath('/eiu-proxy/api/%5csecret'), null);
  assert.equal(validateAndRewriteProxyPath('/eiu-proxy/api//double'), null);
  assert.equal(validateAndRewriteProxyPath('/eiu-proxy/api/%ZZbad'), null);
  assert.equal(validateAndRewriteProxyPath('/eiu-proxy/api/foo\r\nbar'), null);
});

test('sanitizeProxyRequestHeaders rewrites Host and strips Origin, Referer, Cookie', () => {
  const out = sanitizeProxyRequestHeaders({
    host: 'localhost:8081',
    origin: 'http://localhost:8081',
    referer: 'http://localhost:8081/',
    cookie: 'session=secret',
    authorization: 'Bearer tok',
    ua: 'xor-header',
    idpc: '0',
    'content-type': 'text/plain',
  });
  assert.equal(out.host, 'aao.eiu.edu.vn');
  assert.equal(out.authorization, 'Bearer tok');
  assert.equal(out.ua, 'xor-header');
  assert.equal(out.idpc, '0');
  assert.equal(out['content-type'], 'text/plain');
  assert.equal('origin' in out, false);
  assert.equal('referer' in out, false);
  assert.equal('cookie' in out, false);
});
