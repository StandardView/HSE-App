import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const compressor = readFileSync('src/utils/imageCompress.ts', 'utf8');
const findings = readFileSync('src/modules/FindingsModule.tsx', 'utf8');
const inspections = readFileSync('src/modules/InspectionsModule.tsx', 'utf8');
const seed = readFileSync('src/services/demoSeed.ts', 'utf8');

assert.match(compressor, /maxSizeKb = 2048/);
assert.match(compressor, /maxDimension = 1920/);
assert.match(compressor, /let quality = 0\.88/);
assert.match(compressor, /quality > 0\.75/);
assert.match(compressor, /Math\.max\(0\.75, quality - 0\.05\)/);
assert.match(compressor, /originalSizeKb: Math\.round\(file\.size \/ 1024\)/);
assert.match(findings, /Math\.max\(snapshot\.organization\.max_attachment_kb, 2048\)/);
assert.match(inspections, /Math\.max\(snapshot\.organization\.max_attachment_kb, 2048\)/);
assert.match(seed, /max_attachment_kb: 2048/g);

console.log('HSE image compression policy verification passed.');
