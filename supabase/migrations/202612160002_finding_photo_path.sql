-- Persist uploaded evidence paths for findings.
-- This column is consumed by both standalone finding creation and inspection-generated findings.
ALTER TABLE public.findings
  ADD COLUMN IF NOT EXISTS photo_path text;

COMMENT ON COLUMN public.findings.photo_path IS
  'Private hse-evidence object path for the finding photo; never store a signed URL here.';
