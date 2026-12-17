-- HSE equipment lending: stock, loans, partial returns and signatures.
BEGIN;

CREATE TABLE IF NOT EXISTS public.hse_loan_equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (btrim(name) <> ''),
  total_quantity integer NOT NULL DEFAULT 0 CHECK (total_quantity >= 0),
  defective_quantity integer NOT NULL DEFAULT 0 CHECK (defective_quantity >= 0 AND defective_quantity <= total_quantity),
  is_consumable boolean NOT NULL DEFAULT false,
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id)
);

CREATE TABLE IF NOT EXISTS public.hse_equipment_loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  recipient_type text NOT NULL CHECK (recipient_type IN ('employee','contractor')),
  recipient_full_name text NOT NULL CHECK (btrim(recipient_full_name) <> ''),
  recipient_national_id text NOT NULL CHECK (recipient_national_id ~ '^[0-9]{10}$'),
  recipient_mobile text NOT NULL CHECK (recipient_mobile ~ '^[0-9]{10,15}$'),
  department_name text NOT NULL DEFAULT '',
  contractor_company text NOT NULL DEFAULT '',
  work_location text NOT NULL DEFAULT '',
  expected_return_at timestamptz,
  issued_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','partially_returned','returned','cancelled')),
  issue_signature text NOT NULL DEFAULT '',
  issue_notes text NOT NULL DEFAULT '',
  issued_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  issued_by_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id)
);

CREATE TABLE IF NOT EXISTS public.hse_equipment_loan_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  loan_id uuid NOT NULL,
  equipment_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  returned_quantity integer NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0 AND returned_quantity <= quantity),
  condition_at_issue text NOT NULL DEFAULT 'سالم',
  condition_at_return text NOT NULL DEFAULT '',
  return_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hse_loan_items_loan_tenant_fk FOREIGN KEY (loan_id, organization_id)
    REFERENCES public.hse_equipment_loans(id, organization_id) ON DELETE CASCADE,
  CONSTRAINT hse_loan_items_equipment_tenant_fk FOREIGN KEY (equipment_id, organization_id)
    REFERENCES public.hse_loan_equipment(id, organization_id) ON DELETE RESTRICT,
  UNIQUE (id, organization_id)
);

CREATE TABLE IF NOT EXISTS public.hse_equipment_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  loan_id uuid NOT NULL,
  returned_at timestamptz NOT NULL DEFAULT now(),
  returner_name text NOT NULL DEFAULT '',
  return_signature text NOT NULL DEFAULT '',
  received_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  received_by_name text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  CONSTRAINT hse_equipment_returns_loan_tenant_fk FOREIGN KEY (loan_id, organization_id)
    REFERENCES public.hse_equipment_loans(id, organization_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.hse_equipment_return_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  return_id uuid NOT NULL REFERENCES public.hse_equipment_returns(id) ON DELETE CASCADE,
  loan_item_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  condition text NOT NULL DEFAULT 'سالم',
  notes text NOT NULL DEFAULT '',
  CONSTRAINT hse_return_items_return_tenant_fk FOREIGN KEY (return_id, organization_id)
    REFERENCES public.hse_equipment_returns(id, organization_id) ON DELETE CASCADE,
  CONSTRAINT hse_return_items_loan_item_tenant_fk FOREIGN KEY (loan_item_id, organization_id)
    REFERENCES public.hse_equipment_loan_items(id, organization_id) ON DELETE RESTRICT
);

ALTER TABLE public.hse_loan_equipment DROP CONSTRAINT IF EXISTS hse_loan_equipment_created_by_fkey;
ALTER TABLE public.hse_loan_equipment ADD CONSTRAINT hse_loan_equipment_created_by_tenant_fk
  FOREIGN KEY (created_by, organization_id) REFERENCES public.profiles(id, organization_id) ON DELETE SET NULL (created_by);
ALTER TABLE public.hse_equipment_loans DROP CONSTRAINT IF EXISTS hse_equipment_loans_issued_by_fkey;
ALTER TABLE public.hse_equipment_loans ADD CONSTRAINT hse_equipment_loans_issued_by_tenant_fk
  FOREIGN KEY (issued_by, organization_id) REFERENCES public.profiles(id, organization_id) ON DELETE SET NULL (issued_by);
ALTER TABLE public.hse_equipment_returns DROP CONSTRAINT IF EXISTS hse_equipment_returns_received_by_fkey;
ALTER TABLE public.hse_equipment_returns ADD CONSTRAINT hse_equipment_returns_received_by_tenant_fk
  FOREIGN KEY (received_by, organization_id) REFERENCES public.profiles(id, organization_id) ON DELETE SET NULL (received_by);

CREATE OR REPLACE FUNCTION public.guard_hse_loan_equipment_stock()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE v_outstanding integer;
BEGIN
  SELECT coalesce(sum(li.quantity - li.returned_quantity),0)::integer INTO v_outstanding
  FROM public.hse_equipment_loan_items li
  JOIN public.hse_equipment_loans l ON l.id = li.loan_id AND l.organization_id = li.organization_id
  WHERE li.equipment_id = NEW.id AND li.organization_id = NEW.organization_id
    AND l.status IN ('open','partially_returned');
  IF NEW.total_quantity - NEW.defective_quantity < v_outstanding THEN
    RAISE EXCEPTION 'موجودی کل و معیوب نمی‌تواند از تعداد تجهیزات امانی نزد افراد کمتر باشد.';
  END IF;
  IF NEW.is_consumable AND v_outstanding > 0 THEN
    RAISE EXCEPTION 'تجهیز دارای تحویل امانی فعال را نمی‌توان به مصرفی تغییر داد.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS hse_loan_equipment_stock_guard ON public.hse_loan_equipment;
CREATE TRIGGER hse_loan_equipment_stock_guard
BEFORE UPDATE OF total_quantity, defective_quantity, is_consumable
ON public.hse_loan_equipment
FOR EACH ROW EXECUTE FUNCTION public.guard_hse_loan_equipment_stock();

CREATE INDEX IF NOT EXISTS hse_loan_equipment_org_name_idx ON public.hse_loan_equipment(organization_id, name);
CREATE INDEX IF NOT EXISTS hse_equipment_loans_org_status_idx ON public.hse_equipment_loans(organization_id, status, issued_at DESC);
CREATE INDEX IF NOT EXISTS hse_equipment_loans_national_id_idx ON public.hse_equipment_loans(organization_id, recipient_national_id);
CREATE INDEX IF NOT EXISTS hse_equipment_loan_items_loan_idx ON public.hse_equipment_loan_items(organization_id, loan_id);
CREATE INDEX IF NOT EXISTS hse_equipment_returns_loan_idx ON public.hse_equipment_returns(organization_id, loan_id, returned_at DESC);

ALTER TABLE public.hse_loan_equipment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hse_equipment_loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hse_equipment_loan_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hse_equipment_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hse_equipment_return_items ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['hse_loan_equipment','hse_equipment_loans','hse_equipment_loan_items','hse_equipment_returns','hse_equipment_return_items'] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
  END LOOP;
END $$;
GRANT INSERT, UPDATE ON public.hse_loan_equipment TO authenticated;
GRANT INSERT ON public.hse_equipment_loans, public.hse_equipment_loan_items, public.hse_equipment_returns, public.hse_equipment_return_items TO authenticated;

CREATE POLICY hse_loan_equipment_read ON public.hse_loan_equipment FOR SELECT TO authenticated
USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin','hse_manager','hse_officer'));
CREATE POLICY hse_loan_equipment_write ON public.hse_loan_equipment FOR ALL TO authenticated
USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin','hse_manager','hse_officer'))
WITH CHECK (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin','hse_manager','hse_officer'));

CREATE POLICY hse_equipment_loans_read ON public.hse_equipment_loans FOR SELECT TO authenticated
USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin','hse_manager','hse_officer'));
CREATE POLICY hse_equipment_loan_items_read ON public.hse_equipment_loan_items FOR SELECT TO authenticated
USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin','hse_manager','hse_officer'));
CREATE POLICY hse_equipment_returns_read ON public.hse_equipment_returns FOR SELECT TO authenticated
USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin','hse_manager','hse_officer'));
CREATE POLICY hse_equipment_return_items_read ON public.hse_equipment_return_items FOR SELECT TO authenticated
USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin','hse_manager','hse_officer'));

CREATE OR REPLACE FUNCTION public.create_hse_equipment_loan(
  p_recipient jsonb,
  p_items jsonb,
  p_expected_return_at timestamptz DEFAULT NULL,
  p_issue_signature text DEFAULT '',
  p_issue_notes text DEFAULT ''
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_loan_id uuid := gen_random_uuid();
  v_item jsonb;
  v_equipment public.hse_loan_equipment%ROWTYPE;
  v_qty integer;
  v_outstanding integer;
BEGIN
  SELECT * INTO v_profile FROM public.profiles
  WHERE auth_user_id = auth.uid() AND status = 'active';
  IF auth.uid() IS NULL OR v_profile.id IS NULL OR v_profile.role NOT IN ('super_admin','hse_manager','hse_officer') THEN
    RAISE EXCEPTION 'اجازه ثبت تحویل تجهیزات را ندارید.' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'حداقل یک قلم تجهیزات باید انتخاب شود.';
  END IF;
  IF coalesce(p_issue_signature,'') = '' OR length(p_issue_signature) > 1000000 THEN
    RAISE EXCEPTION 'امضای دریافت‌کننده الزامی یا بیش از حد مجاز است.';
  END IF;
  IF coalesce(p_recipient->>'full_name','') = '' OR coalesce(p_recipient->>'national_id','') !~ '^[0-9]{10}$'
     OR coalesce(p_recipient->>'mobile','') !~ '^[0-9]{10,15}$'
     OR coalesce(p_recipient->>'recipient_type','') NOT IN ('employee','contractor') THEN
    RAISE EXCEPTION 'اطلاعات دریافت‌کننده معتبر نیست.';
  END IF;

  INSERT INTO public.hse_equipment_loans (
    id, organization_id, recipient_type, recipient_full_name, recipient_national_id,
    recipient_mobile, department_name, contractor_company, work_location,
    expected_return_at, issue_signature, issue_notes, issued_by, issued_by_name
  ) VALUES (
    v_loan_id, v_profile.organization_id, p_recipient->>'recipient_type',
    btrim(p_recipient->>'full_name'), p_recipient->>'national_id', p_recipient->>'mobile',
    coalesce(p_recipient->>'department_name',''), coalesce(p_recipient->>'contractor_company',''),
    coalesce(p_recipient->>'work_location',''), p_expected_return_at,
    coalesce(p_issue_signature,''), coalesce(p_issue_notes,''), v_profile.id, v_profile.full_name
  );

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) ORDER BY value->>'equipment_id' LOOP
    v_qty := (v_item->>'quantity')::integer;
    IF v_qty <= 0 THEN RAISE EXCEPTION 'تعداد تحویل باید بیشتر از صفر باشد.'; END IF;
    SELECT * INTO v_equipment FROM public.hse_loan_equipment
      WHERE id = (v_item->>'equipment_id')::uuid AND organization_id = v_profile.organization_id
      FOR UPDATE;
    IF v_equipment.id IS NULL THEN RAISE EXCEPTION 'تجهیز انتخاب‌شده یافت نشد.'; END IF;
    IF v_equipment.is_consumable THEN RAISE EXCEPTION 'تجهیز مصرفی را نمی‌توان به‌صورت امانی تحویل داد.'; END IF;
    SELECT coalesce(sum(quantity - returned_quantity),0)::integer INTO v_outstanding
      FROM public.hse_equipment_loan_items li
      JOIN public.hse_equipment_loans l ON l.id = li.loan_id AND l.organization_id = li.organization_id
      WHERE li.equipment_id = v_equipment.id AND li.organization_id = v_profile.organization_id
        AND l.status IN ('open','partially_returned');
    IF v_equipment.total_quantity - v_equipment.defective_quantity - v_outstanding < v_qty THEN
      RAISE EXCEPTION 'موجودی قابل تحویل برای «%» کافی نیست.', v_equipment.name;
    END IF;
    INSERT INTO public.hse_equipment_loan_items
      (organization_id, loan_id, equipment_id, quantity, condition_at_issue)
    VALUES (v_profile.organization_id, v_loan_id, v_equipment.id, v_qty, coalesce(v_item->>'condition','سالم'));
  END LOOP;
  RETURN v_loan_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.return_hse_equipment_loan(
  p_loan_id uuid,
  p_returner_name text,
  p_items jsonb,
  p_return_signature text DEFAULT '',
  p_notes text DEFAULT ''
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_loan public.hse_equipment_loans%ROWTYPE;
  v_return_id uuid := gen_random_uuid();
  v_item jsonb;
  v_loan_item public.hse_equipment_loan_items%ROWTYPE;
  v_qty integer;
BEGIN
  SELECT * INTO v_profile FROM public.profiles
  WHERE auth_user_id = auth.uid() AND status = 'active';
  IF auth.uid() IS NULL OR v_profile.id IS NULL OR v_profile.role NOT IN ('super_admin','hse_manager','hse_officer') THEN
    RAISE EXCEPTION 'اجازه ثبت عودت تجهیزات را ندارید.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_loan FROM public.hse_equipment_loans
    WHERE id = p_loan_id AND organization_id = v_profile.organization_id FOR UPDATE;
  IF v_loan.id IS NULL OR v_loan.status NOT IN ('open','partially_returned') THEN
    RAISE EXCEPTION 'پرونده تحویل فعال پیدا نشد.';
  END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'حداقل یک قلم برای عودت باید ثبت شود.';
  END IF;
  IF coalesce(p_return_signature,'') = '' OR length(p_return_signature) > 1000000 THEN
    RAISE EXCEPTION 'امضای عودت‌دهنده الزامی یا بیش از حد مجاز است.';
  END IF;
  INSERT INTO public.hse_equipment_returns
    (id, organization_id, loan_id, returner_name, return_signature, received_by, received_by_name, notes)
  VALUES (v_return_id, v_profile.organization_id, p_loan_id, coalesce(p_returner_name,''), coalesce(p_return_signature,''),
          v_profile.id, v_profile.full_name, coalesce(p_notes,''));

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::integer;
    SELECT * INTO v_loan_item FROM public.hse_equipment_loan_items
      WHERE id = (v_item->>'loan_item_id')::uuid AND loan_id = p_loan_id
        AND organization_id = v_profile.organization_id FOR UPDATE;
    IF v_loan_item.id IS NULL OR v_qty <= 0 OR v_qty > v_loan_item.quantity - v_loan_item.returned_quantity THEN
      RAISE EXCEPTION 'تعداد عودت از مانده تحویل بیشتر است یا قلم معتبر نیست.';
    END IF;
    UPDATE public.hse_equipment_loan_items
      SET returned_quantity = returned_quantity + v_qty,
          condition_at_return = coalesce(v_item->>'condition','سالم'),
          return_notes = coalesce(v_item->>'notes',''), updated_at = now()
      WHERE id = v_loan_item.id;
    INSERT INTO public.hse_equipment_return_items
      (organization_id, return_id, loan_item_id, quantity, condition, notes)
    VALUES (v_profile.organization_id, v_return_id, v_loan_item.id, v_qty,
            coalesce(v_item->>'condition','سالم'), coalesce(v_item->>'notes',''));
  END LOOP;

  UPDATE public.hse_equipment_loans l
  SET status = CASE WHEN NOT EXISTS (
      SELECT 1 FROM public.hse_equipment_loan_items li
      WHERE li.loan_id = l.id AND li.organization_id = l.organization_id
        AND li.returned_quantity < li.quantity
    ) THEN 'returned' ELSE 'partially_returned' END,
    updated_at = now()
  WHERE l.id = p_loan_id AND l.organization_id = v_profile.organization_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_hse_equipment_loan(jsonb,jsonb,timestamptz,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.return_hse_equipment_loan(uuid,text,jsonb,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_hse_equipment_loan(jsonb,jsonb,timestamptz,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.return_hse_equipment_loan(uuid,text,jsonb,text,text) TO authenticated;

COMMIT;
