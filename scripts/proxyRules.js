'use strict';

const PROXY_PREFIX = '/eiu-proxy';
const EIU_HOST = 'aao.eiu.edu.vn';
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'content-type',
  'authorization',
  'idpc',
  'ua',
  'content-length',
];

/**
 * Validates an incoming proxy request URL and returns the sanitized upstream
 * path+query starting with `/api/`, or `null` if rejected.
 */
function validateAndRewriteProxyPath(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return null;
  if (CONTROL_CHAR_RE.test(rawUrl)) return null;

  const qIndex = rawUrl.indexOf('?');
  const rawPathname = qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl;
  const rawQuery = qIndex >= 0 ? rawUrl.slice(qIndex) : '';

  if (rawPathname !== `${PROXY_PREFIX}` && !rawPathname.startsWith(`${PROXY_PREFIX}/api/`)) {
    return null;
  }
  if (!rawPathname.startsWith(`${PROXY_PREFIX}/api/`)) {
    return null;
  }

  const upstreamRawPath = rawPathname.slice(PROXY_PREFIX.length);
  if (
    !upstreamRawPath.startsWith('/api/') ||
    upstreamRawPath.includes('..') ||
    upstreamRawPath.includes('\\') ||
    upstreamRawPath.includes('//')
  ) {
    return null;
  }

  let decodedPathname;
  try {
    decodedPathname = decodeURIComponent(upstreamRawPath);
  } catch {
    return null;
  }

  if (
    CONTROL_CHAR_RE.test(decodedPathname) ||
    !decodedPathname.startsWith('/api/') ||
    decodedPathname.includes('..') ||
    decodedPathname.includes('\\') ||
    decodedPathname.includes('//')
  ) {
    return null;
  }

  return `${upstreamRawPath}${rawQuery}`;
}

/**
 * Builds sanitized upstream headers for `aao.eiu.edu.vn`, stripping browser
 * `Origin`, `Referer`, and `Cookie` headers so ASP.NET never rejects localhost.
 */
function sanitizeProxyRequestHeaders(incomingHeaders) {
  const out = {
    host: EIU_HOST,
  };
  if (!incomingHeaders || typeof incomingHeaders !== 'object') {
    return out;
  }
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const val = incomingHeaders[name];
    if (typeof val === 'string' && val.length > 0 && !CONTROL_CHAR_RE.test(val)) {
      out[name] = val;
    } else if (Array.isArray(val) && val.length > 0) {
      const joined = val.join(', ');
      if (!CONTROL_CHAR_RE.test(joined)) {
        out[name] = joined;
      }
    }
  }
  return out;
}

module.exports = {
  PROXY_PREFIX,
  EIU_HOST,
  validateAndRewriteProxyPath,
  sanitizeProxyRequestHeaders,
};
