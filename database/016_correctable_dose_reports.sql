-- Allow an authorized patient or confirmation-scoped caregiver to correct a
-- dose report while preserving an audit record and reconciling stock.
CREATE TABLE IF NOT EXISTS public.dose_report_corrections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dose_event_id uuid NOT NULL REFERENCES public.dose_events(id) ON DELETE CASCADE,
  patient_user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  household_profile_id uuid NOT NULL REFERENCES public.household_profiles(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  previous_status text NOT NULL CHECK (previous_status IN ('reported_taken','reported_not_taken')),
  corrected_status text NOT NULL CHECK (corrected_status IN ('reported_taken','reported_not_taken')),
  previous_reporter_user_id uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  previous_reporter_label varchar(80),
  previous_reported_at timestamptz,
  reporter_label varchar(80) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dose_report_corrections_event_idx
  ON public.dose_report_corrections(dose_event_id, created_at DESC);

-- A dose can now have multiple stock ledger entries because each correction
-- must remain visible as a separate adjustment.
ALTER TABLE public.stock_transactions
  DROP CONSTRAINT IF EXISTS stock_transactions_dose_event_id_key;
CREATE INDEX IF NOT EXISTS stock_transactions_dose_event_idx
  ON public.stock_transactions(dose_event_id, created_at DESC) WHERE dose_event_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.deduct_medicine_stock_after_taken_report()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE previous_qty integer; next_qty integer; dose_units integer;
BEGIN
  IF current_setting('tablet_time.correcting_dose', true) = 'on' THEN RETURN NEW; END IF;
  IF OLD.status IS DISTINCT FROM 'reported_taken' AND NEW.status = 'reported_taken' THEN
    SELECT stock_quantity, units_per_dose INTO previous_qty, dose_units
      FROM public.medicines WHERE id = NEW.medicine_id AND user_id = NEW.user_id FOR UPDATE;
    IF FOUND THEN
      next_qty := GREATEST(previous_qty - dose_units, 0);
      UPDATE public.medicines SET stock_quantity = next_qty, updated_at = now()
        WHERE id = NEW.medicine_id AND user_id = NEW.user_id;
      INSERT INTO public.stock_transactions
        (user_id, medicine_id, household_profile_id, dose_event_id, previous_quantity, next_quantity, delta, transaction_type, reason)
      VALUES (NEW.user_id, NEW.medicine_id, NEW.household_profile_id, NEW.id, previous_qty, next_qty,
        next_qty - previous_qty, 'Dose report', 'Patient-reported taken dose');
    END IF;
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.log_dose_report_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE medicine_label text; report_status text;
BEGIN
  IF current_setting('tablet_time.correcting_dose', true) = 'on'
    OR OLD.status IS NOT DISTINCT FROM NEW.status OR NEW.status = 'pending' THEN RETURN NEW; END IF;
  SELECT name INTO medicine_label FROM public.medicines WHERE id=NEW.medicine_id AND user_id=NEW.user_id;
  report_status := CASE WHEN NEW.status='reported_taken' THEN 'dose_reported_taken' ELSE 'dose_reported_not_taken' END;
  INSERT INTO public.care_activity_events(patient_user_id,household_profile_id,actor_user_id,event_type,scope,metadata)
    VALUES(NEW.user_id,NEW.household_profile_id,NEW.reported_by,report_status,'confirmations',
      jsonb_build_object('medicine_name',COALESCE(medicine_label,'Scheduled dose')));
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.correct_dose_report(
  p_dose_event_id uuid,
  p_profile_id uuid,
  p_patient_user_id uuid,
  p_actor_user_id uuid,
  p_corrected_status text,
  p_reporter_label text
) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE event_row public.dose_events%ROWTYPE;
  medicine_row public.medicines%ROWTYPE;
  previous_qty integer;
  next_qty integer;
  adjustment integer := 0;
  original_delta integer;
BEGIN
  IF p_corrected_status NOT IN ('reported_taken','reported_not_taken')
    OR p_reporter_label NOT IN ('Patient','Family helper')
       AND p_reporter_label NOT LIKE 'Family helper: %'
       AND p_reporter_label NOT LIKE 'Caregiver: %'
    OR length(p_reporter_label) > 80 THEN RETURN false; END IF;

  SELECT * INTO event_row FROM public.dose_events
    WHERE id=p_dose_event_id AND household_profile_id=p_profile_id
      AND user_id=p_patient_user_id AND status <> 'pending' FOR UPDATE;
  IF NOT FOUND OR event_row.status = p_corrected_status THEN RETURN false; END IF;

  SELECT * INTO medicine_row FROM public.medicines
    WHERE id=event_row.medicine_id AND user_id=p_patient_user_id
      AND household_profile_id=p_profile_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  PERFORM set_config('tablet_time.correcting_dose','on',true);

  UPDATE public.dose_events SET status=p_corrected_status, reported_by=p_actor_user_id,
    reported_by_label=p_reporter_label, reported_at=now()
    WHERE id=p_dose_event_id;

  IF event_row.status = 'reported_taken' THEN
    SELECT delta INTO original_delta FROM public.stock_transactions
      WHERE dose_event_id=p_dose_event_id ORDER BY created_at DESC,id DESC LIMIT 1;
    adjustment := CASE WHEN FOUND AND original_delta < 0 THEN -original_delta ELSE 0 END;
    previous_qty := medicine_row.stock_quantity;
    next_qty := LEAST(previous_qty + adjustment, 2147483647);
    UPDATE public.medicines SET stock_quantity=next_qty, updated_at=now() WHERE id=medicine_row.id;
    INSERT INTO public.stock_transactions
      (user_id,medicine_id,household_profile_id,dose_event_id,previous_quantity,next_quantity,delta,transaction_type,reason)
      VALUES(p_patient_user_id,medicine_row.id,p_profile_id,p_dose_event_id,previous_qty,next_qty,next_qty-previous_qty,
        'Dose correction','Restored stock after correcting a taken report');
  ELSE
    previous_qty := medicine_row.stock_quantity;
    next_qty := GREATEST(previous_qty - medicine_row.units_per_dose,0);
    UPDATE public.medicines SET stock_quantity=next_qty, updated_at=now() WHERE id=medicine_row.id;
    INSERT INTO public.stock_transactions
      (user_id,medicine_id,household_profile_id,dose_event_id,previous_quantity,next_quantity,delta,transaction_type,reason)
      VALUES(p_patient_user_id,medicine_row.id,p_profile_id,p_dose_event_id,previous_qty,next_qty,next_qty-previous_qty,
        'Dose correction','Adjusted stock after correcting a not-taken report');
  END IF;

  INSERT INTO public.dose_report_corrections
    (dose_event_id,patient_user_id,household_profile_id,actor_user_id,previous_status,corrected_status,
     previous_reporter_user_id,previous_reporter_label,previous_reported_at,reporter_label)
    VALUES(p_dose_event_id,p_patient_user_id,p_profile_id,p_actor_user_id,event_row.status,p_corrected_status,
     event_row.reported_by,event_row.reported_by_label,event_row.reported_at,p_reporter_label);

  INSERT INTO public.care_activity_events
    (patient_user_id,household_profile_id,actor_user_id,event_type,scope,metadata)
    VALUES(p_patient_user_id,p_profile_id,p_actor_user_id,'dose_report_corrected','confirmations',
      jsonb_build_object('medicine_name',medicine_row.name,'previous_status',event_row.status,'corrected_status',p_corrected_status));

  RETURN true;
END; $$;

COMMENT ON TABLE public.dose_report_corrections IS
  'Append-only history of corrected dose reports; corrections reconcile the stock estimate.';
