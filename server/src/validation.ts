export function validExternalUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string' || raw.length > 500) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || !['leetcode.com','www.leetcode.com','codechef.com','www.codechef.com'].includes(url.hostname)) return null;
    return url;
  } catch { return null; }
}

export function validMeetingUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string' || raw.length > 300) return null;
  try {
    const url = new URL(raw);
    const path = url.pathname.replace(/\/$/, '');
    if (url.protocol !== 'https:' || url.username || url.password || url.hostname !== 'meet.google.com' || !/^\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(path)) return null;
    return url;
  } catch { return null; }
}

export function validDifficulty(value: unknown): value is 'Easy' | 'Medium' | 'Hard' | '' {
  return value === '' || value === 'Easy' || value === 'Medium' || value === 'Hard';
}

export function validInviteCode(value: unknown): value is string {
  return typeof value === 'string' && /^[A-F0-9]{10}$/i.test(value);
}

export function validUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
