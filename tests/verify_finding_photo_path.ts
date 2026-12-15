import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(
  'supabase/migrations/202612160002_finding_photo_path.sql',
  'utf8'
);
const context = readFileSync('src/context/HseContext.tsx', 'utf8');
const cloudService = readFileSync('src/services/hseCloud.ts', 'utf8');

// The schema change must be repeatable and target the existing findings table.
assert.match(
  migration,
  /ALTER TABLE public\.findings\s+ADD COLUMN IF NOT EXISTS photo_path text;/i,
  'Migration must idempotently add findings.photo_path'
);
assert.match(
  migration,
  /COMMENT ON COLUMN public\.findings\.photo_path/i,
  'The column must document that it stores a private Storage object path'
);

// At least the standalone and inspection-generated finding paths must persist the object path.
// Additional occurrences are valid (for example, mapping or update paths).
const photoPathWrites = context.match(/photo_path:\s*photoPath/g) || [];
assert.ok(
  photoPathWrites.length >= 2,
  'Standalone findings and inspection-generated findings must persist photo_path'
);

// Cloud hydration must read the persisted path and resolve a temporary signed URL.
assert.match(
  cloudService,
  /filter\(\(row\) => row\.photo_path\)/,
  'Cloud hydration must select findings with a stored photo path'
);
assert.match(
  cloudService,
  /signedEvidenceUrl\(sb, row\.photo_path\)/,
  'Cloud hydration must resolve the stored private path to a signed URL'
);

console.log('Finding photo-path persistence contract verification passed.');
