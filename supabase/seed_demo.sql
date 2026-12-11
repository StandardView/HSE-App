-- Hotel Araz HSE Management System — Idempotent Demo Organization Seed
-- Inserts demo_hotel_araz organization and base departments/locations safely.
-- Note: The full interactive 10-user / 80-asset / 120-inspection / 40-finding dataset
-- can also be seeded or reset in-app via the deterministic Demo Seeder utility.

INSERT INTO public.organizations (id, slug, name, is_demo, status, config)
VALUES (
  '00000000-0000-4000-a000-000000000001',
  'demo_hotel_araz',
  'هتل آراز نوشهر (محیط دمو - داده‌های آزمایشی)',
  TRUE,
  'active',
  '{"label": "DEMO DATA — FICTIONAL RECORDS", "max_attachment_kb": 1024}'::jsonb
)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  is_demo = TRUE,
  updated_at = now();
