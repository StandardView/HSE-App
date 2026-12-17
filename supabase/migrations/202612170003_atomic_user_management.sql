-- Atomic profile lifecycle and serialized Super Admin protection.
-- The Edge Function remains responsible for Supabase Auth invitations/bans.
-- Profile mutations and their audit records are atomic inside PostgreSQL.

BEGIN;

CREATE OR REPLACE FUNCTION public.create_managed_profile(
  p_actor_id uuid,
  p_auth_user_id uuid,
  p_full_name text,
  p_email text,
  p_role text,
  p_department_id uuid DEFAULT NULL
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_actor FROM public.profiles
  WHERE id = p_actor_id AND status = 'active' AND role = 'super_admin';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active Super Admin actor required.' USING ERRCODE = '42501';
  END IF;

  -- Lock ordering is organization first, then profile, for every user-management RPC.
  PERFORM 1 FROM public.organizations
  WHERE id = v_actor.organization_id
  FOR UPDATE;
  SELECT * INTO v_actor FROM public.profiles
  WHERE id = p_actor_id AND organization_id = v_actor.organization_id
    AND status = 'active' AND role = 'super_admin'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active Super Admin actor required.' USING ERRCODE = '42501';
  END IF;

  IF p_auth_user_id IS NULL
     OR NULLIF(btrim(p_full_name), '') IS NULL
     OR length(p_full_name) > 160
     OR p_email IS NULL
     OR p_email <> lower(btrim(p_email))
     OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     OR p_role NOT IN ('super_admin','hse_manager','hse_officer','department_manager','employee') THEN
    RAISE EXCEPTION 'Invalid managed profile fields.' USING ERRCODE = '22023';
  END IF;

  IF p_department_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.departments
    WHERE id = p_department_id AND organization_id = v_actor.organization_id
  ) THEN
    RAISE EXCEPTION 'Department is outside the actor organization.' USING ERRCODE = '23503';
  END IF;

  INSERT INTO public.profiles
    (auth_user_id, organization_id, full_name, email, role, department_id, status)
  VALUES
    (p_auth_user_id, v_actor.organization_id, btrim(p_full_name), p_email,
     p_role, p_department_id, 'active')
  RETURNING * INTO v_profile;

  INSERT INTO public.audit_events
    (organization_id, actor_id, actor_name, actor_role, action, entity_type, entity_id, details)
  VALUES
    (v_actor.organization_id, v_actor.id, v_actor.full_name, v_actor.role,
     'ایجاد کاربر جدید', 'profile', v_profile.id,
     jsonb_build_object('email', v_profile.email, 'role', v_profile.role));

  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_managed_profile(
  p_actor_id uuid,
  p_target_id uuid,
  p_role text,
  p_status text
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_target public.profiles%ROWTYPE;
  v_updated public.profiles%ROWTYPE;
  v_active_admins bigint;
BEGIN
  SELECT * INTO v_actor FROM public.profiles
  WHERE id = p_actor_id AND status = 'active' AND role = 'super_admin';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active Super Admin actor required.' USING ERRCODE = '42501';
  END IF;
  IF p_target_id = p_actor_id THEN
    RAISE EXCEPTION 'A Super Admin cannot change their own role or status.' USING ERRCODE = '42501';
  END IF;
  IF p_role NOT IN ('super_admin','hse_manager','hse_officer','department_manager','employee')
     OR p_status NOT IN ('active','inactive','suspended') THEN
    RAISE EXCEPTION 'Invalid role or status.' USING ERRCODE = '22023';
  END IF;

  -- The organization row is the serialization mutex for all admin-count changes.
  PERFORM 1 FROM public.organizations
  WHERE id = v_actor.organization_id
  FOR UPDATE;
  SELECT * INTO v_actor FROM public.profiles
  WHERE id = p_actor_id AND organization_id = v_actor.organization_id
    AND status = 'active' AND role = 'super_admin'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active Super Admin actor required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_target FROM public.profiles
  WHERE id = p_target_id AND organization_id = v_actor.organization_id
  FOR UPDATE;
  IF NOT FOUND OR v_target.auth_user_id IS NULL THEN
    RAISE EXCEPTION 'Target profile not found or not linked to Auth.' USING ERRCODE = 'P0002';
  END IF;

  IF v_target.role = 'super_admin' AND v_target.status = 'active'
     AND (p_role <> 'super_admin' OR p_status <> 'active') THEN
    SELECT count(*) INTO v_active_admins
    FROM public.profiles
    WHERE organization_id = v_actor.organization_id
      AND role = 'super_admin' AND status = 'active';
    IF v_active_admins <= 1 THEN
      RAISE EXCEPTION 'The last active Super Admin cannot be demoted or deactivated.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  UPDATE public.profiles
  SET role = p_role, status = p_status, updated_at = now()
  WHERE id = v_target.id
  RETURNING * INTO v_updated;

  INSERT INTO public.audit_events
    (organization_id, actor_id, actor_name, actor_role, action, entity_type, entity_id, details)
  VALUES
    (v_actor.organization_id, v_actor.id, v_actor.full_name, v_actor.role,
     'تغییر نقش/وضعیت کاربر', 'profile', v_target.id,
     jsonb_build_object(
       'from_role', v_target.role, 'to_role', p_role,
       'from_status', v_target.status, 'to_status', p_status
     ));

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.create_managed_profile(uuid, uuid, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_managed_profile(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_managed_profile(uuid, uuid, text, text, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_managed_profile(uuid, uuid, text, text) TO service_role;

COMMIT;
