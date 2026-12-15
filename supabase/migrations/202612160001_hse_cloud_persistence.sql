-- Phase 2 cloud persistence: atomic inspection and checklist-template writes.
-- SECURITY INVOKER preserves the caller's authenticated role and all table RLS policies.
CREATE OR REPLACE FUNCTION public.create_inspection_bundle(
  p_inspection jsonb,
  p_responses jsonb DEFAULT '[]'::jsonb,
  p_findings jsonb DEFAULT '[]'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row jsonb;
BEGIN
  IF jsonb_typeof(p_responses) <> 'array' OR jsonb_typeof(p_findings) <> 'array' THEN
    RAISE EXCEPTION 'Responses and findings must be JSON arrays';
  END IF;

  INSERT INTO public.inspections
  SELECT (jsonb_populate_record(NULL::public.inspections, p_inspection)).*;

  FOR v_row IN SELECT value FROM jsonb_array_elements(p_findings)
  LOOP
    INSERT INTO public.findings
    SELECT (jsonb_populate_record(NULL::public.findings, v_row)).*;
  END LOOP;

  FOR v_row IN SELECT value FROM jsonb_array_elements(p_responses)
  LOOP
    INSERT INTO public.inspection_responses
    SELECT (jsonb_populate_record(NULL::public.inspection_responses, v_row)).*;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_inspection_template_bundle(
  p_template jsonb,
  p_items jsonb DEFAULT '[]'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row jsonb;
BEGIN
  IF jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'Inspection items must be a JSON array';
  END IF;

  INSERT INTO public.inspection_templates
  SELECT (jsonb_populate_record(NULL::public.inspection_templates, p_template)).*;

  FOR v_row IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    INSERT INTO public.inspection_items
    SELECT (jsonb_populate_record(NULL::public.inspection_items, v_row)).*;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.create_inspection_bundle(jsonb, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_inspection_template_bundle(jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_inspection_bundle(jsonb, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_inspection_template_bundle(jsonb, jsonb) TO authenticated;
