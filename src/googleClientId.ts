const PLACEHOLDER_IOS_SCHEME = 'com.googleusercontent.apps.placeholder';
const CLIENT_PREFIX_RE = /^\d+-[a-z0-9_-]+$/i;

function stripQuotes(raw: string | null | undefined): string {
  return String(raw ?? '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim();
}

export function normalizeGoogleClientId(raw: string | null | undefined): string {
  const cleaned = stripQuotes(raw);
  if (!cleaned) return '';
  if (cleaned.toLowerCase().includes('placeholder')) return '';
  const m = /^(\d+-[a-z0-9_-]+)\.apps\.googleusercontent\.com$/i.exec(cleaned);
  return m ? `${m[1]}.apps.googleusercontent.com` : '';
}

export function normalizeGoogleIosClientId(raw: string | null | undefined): {
  clientId: string;
  iosUrlScheme: string;
} {
  const cleaned = stripQuotes(raw);
  if (!cleaned || cleaned.toLowerCase().includes('placeholder')) {
    return { clientId: '', iosUrlScheme: PLACEHOLDER_IOS_SCHEME };
  }

  let prefix = '';
  const stdMatch = /^(\d+-[a-z0-9_-]+)\.apps\.googleusercontent\.com$/i.exec(cleaned);
  if (stdMatch) {
    prefix = stdMatch[1];
  } else {
    const revMatch = /^com\.googleusercontent\.apps\.(\d+-[a-z0-9_-]+)$/i.exec(cleaned);
    if (revMatch) {
      prefix = revMatch[1];
    }
  }

  if (!prefix || !CLIENT_PREFIX_RE.test(prefix)) {
    return { clientId: '', iosUrlScheme: PLACEHOLDER_IOS_SCHEME };
  }

  return {
    clientId: `${prefix}.apps.googleusercontent.com`,
    iosUrlScheme: `com.googleusercontent.apps.${prefix}`,
  };
}
