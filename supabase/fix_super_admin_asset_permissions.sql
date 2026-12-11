-- Apply this once in Supabase SQL Editor on an existing project.
-- Super admins are authorized HSE system administrators and must be able to manage assets and asset inspections.
CREATE OR REPLACE FUNCTION public.is_hse_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('super_admin', 'hse_manager', 'hse_officer'), FALSE);
$$;
