const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Generate an uppercase alphanumeric identifier using the Web Crypto CSPRNG. */
export function secureRandomCode(length = 8): string {
  if (!Number.isInteger(length) || length < 1 || length > 128) {
    throw new RangeError('طول کد تصادفی نامعتبر است.');
  }
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join('');
}
