import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const cloudService = readFileSync('src/services/hseCloud.ts', 'utf8');

// Keep the client-side guard aligned with the hse-evidence Storage bucket's 5 MiB limit.
assert.match(
  cloudService,
  /bytes\.byteLength > 5 \* 1024 \* 1024/,
  'Evidence uploads must accept files up to 5 MiB'
);
assert.match(
  cloudService,
  /حجم تصویر بیش از محدودیت ۵ مگابایتی/,
  'Oversized-image validation must report the 5 MiB limit'
);

console.log('Evidence upload 5 MiB limit verification passed.');
