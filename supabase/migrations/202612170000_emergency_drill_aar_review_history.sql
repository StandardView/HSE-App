-- Source-controlled reconstruction of the AAR review-history lockdown migration.
-- The live Supabase project has this trigger/function, but its original migration file
-- was missing from the repository. This migration is idempotent and safe to replay.

BEGIN;

CREATE OR REPLACE FUNCTION public.record_emergency_drill_aar_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW.report_status IS DISTINCT FROM OLD.report_status THEN
    INSERT INTO public.emergency_drill_aar_reviews
      (organization_id, drill_id, from_status, to_status, comment, actor_id)
    VALUES
      (NEW.organization_id, NEW.id, OLD.report_status, NEW.report_status,
       COALESCE(NEW.aar_review_comment, ''), (public.current_profile()).id);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.record_emergency_drill_aar_review() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_emergency_drill_aar_review() TO service_role;

DROP TRIGGER IF EXISTS emergency_drill_aar_review_history ON public.emergency_drills;
CREATE TRIGGER emergency_drill_aar_review_history
AFTER UPDATE ON public.emergency_drills
FOR EACH ROW
EXECUTE FUNCTION public.record_emergency_drill_aar_review();

COMMIT;
