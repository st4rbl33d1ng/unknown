const encoder = new TextEncoder();
export const TOKEN_LIFETIME_SECONDS = 24 * 60 * 60;

export interface AccessTokenPayload {
  version: 1;
  keys: string[];
  issuedAt: number;
  expiresAt: number;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlToBytes(value: string): Uint8Array | null {
  try {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}

function decodeHex(value: string): Uint8Array | null {
  if (!/^(?:[a-f\d]{2})+$/i.test(value)) return null;
  return Uint8Array.from(value.match(/.{2}/g) ?? [], (byte) =>
    Number.parseInt(byte, 16),
  );
}

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer as ArrayBuffer;
}

function getHmacKey(secret: string, usages: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages,
  );
}

export function normalizeAnswer(answer: string): string {
  return answer
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export async function hashAnswer(
  answer: string,
  saltHex: string,
  iterations: number,
): Promise<Uint8Array> {
  const salt = decodeHex(saltHex);
  if (
    !salt ||
    salt.length < 16 ||
    !Number.isSafeInteger(iterations) ||
    iterations < 100_000 ||
    iterations > 100_000
  ) {
    throw new Error('Invalid password hash parameters');
  }
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(normalizeAnswer(answer)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const result = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: asArrayBuffer(salt), iterations },
    material,
    256,
  );
  return new Uint8Array(result);
}

export function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1)
    difference |= left[index]! ^ right[index]!;
  return difference === 0;
}

export async function hashVisitorKey(
  secret: string,
  ip: string,
  keyId: string,
): Promise<string> {
  const key = await getHmacKey(secret, ['sign']);
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`unlock:${ip}:${keyId}`),
  );
  return bytesToBase64Url(new Uint8Array(signature));
}

export async function hashDailyVisit(
  secret: string,
  visitDay: string,
  ip: string,
  userAgent: string,
): Promise<string> {
  const key = await getHmacKey(secret, ['sign']);
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`view:${visitDay}:${ip}:${userAgent}`),
  );
  return bytesToBase64Url(new Uint8Array(signature));
}

export async function signAccessToken(
  keyIds: string[],
  secret: string,
  now = Math.floor(Date.now() / 1000),
): Promise<string> {
  const payload: AccessTokenPayload = {
    version: 1,
    keys: [...new Set(keyIds)],
    issuedAt: now,
    expiresAt: now + TOKEN_LIFETIME_SECONDS,
  };
  const encodedPayload = bytesToBase64Url(
    encoder.encode(JSON.stringify(payload)),
  );
  const key = await getHmacKey(secret, ['sign']);
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(encodedPayload),
  );
  return `${encodedPayload}.${bytesToBase64Url(new Uint8Array(signature))}`;
}

export async function verifyAccessToken(
  token: string,
  secret: string,
  now = Math.floor(Date.now() / 1000),
): Promise<AccessTokenPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const signature = base64UrlToBytes(parts[1]!);
  const encodedPayload = base64UrlToBytes(parts[0]!);
  if (!signature || !encodedPayload) return null;
  const key = await getHmacKey(secret, ['verify']);
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    asArrayBuffer(signature),
    encoder.encode(parts[0]!),
  );
  if (!valid) return null;
  try {
    const payload = JSON.parse(
      new TextDecoder().decode(encodedPayload),
    ) as Partial<AccessTokenPayload>;
    if (
      payload.version !== 1 ||
      !Array.isArray(payload.keys) ||
      payload.keys.length === 0 ||
      payload.keys.length > 100 ||
      payload.keys.some((id) => typeof id !== 'string' || id.length > 100) ||
      typeof payload.issuedAt !== 'number' ||
      typeof payload.expiresAt !== 'number' ||
      payload.issuedAt > now + 60 ||
      payload.expiresAt <= now ||
      payload.expiresAt <= payload.issuedAt ||
      payload.expiresAt - payload.issuedAt > TOKEN_LIFETIME_SECONDS
    ) {
      return null;
    }
    return payload as AccessTokenPayload;
  } catch {
    return null;
  }
}
