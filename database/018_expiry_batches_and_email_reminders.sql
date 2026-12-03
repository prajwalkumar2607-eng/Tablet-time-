-- Batch-level medicine expiry and opt-in email reminders.
CREATE TABLE IF NOT EXISTS public.medicine_stock_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  household_profile_id uuid NOT NULL REFERENCES public.household_profiles(id) ON DELETE CASCADE,
  medicine_id uuid NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
  quantity_remaining integer NOT NULL CHECK (quantity_remaining >= 0),
  expiry_date date,
  label varchar(100) NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS medicine_stock_batches_expiry_idx
  ON public.medicine_stock_batches(user_id, household_profile_id, expiry_date)
  WHERE quantity_remaining > 0;

ALTER TABLE public.stock_transactions ADD COLUMN IF NOT EXISTS stock_batch_id uuid REFERENCES public.medicine_stock_batches(id) ON DELETE SET NULL;
ALTER TABLE public.stock_transactions ADD COLUMN IF NOT EXISTS reverses_transaction_id uuid REFERENCES public.stock_transactions(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS stock_transactions_single_reversal_idx
  ON public.stock_transactions(reverses_transaction_id) WHERE reverses_transaction_id IS NOT NULL;

-- Existing aggregate stock stays usable and is represented as a batch with
-- unknown expiry until a family member checks the package.
INSERT INTO public.medicine_stock_batches(user_id, household_profile_id, medicine_id, quantity_remaining, expiry_date, label)
SELECT user_id, household_profile_id, id, stock_quantity, NULL, 'Expiry not entered'
FROM public.medicines WHERE stock_quantity > 0
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.reminder_email_preferences (
  patient_user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  household_profile_id uuid NOT NULL REFERENCES public.household_profiles(id) ON DELETE CASCADE,
  email_address text NOT NULL,
  dose_emails boolean NOT NULL DEFAULT false,
  expiry_emails boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(patient_user_id, household_profile_id),
  CHECK (length(email_address) <= 254)
);

CREATE TABLE IF NOT EXISTS public.reminder_email_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  household_profile_id uuid NOT NULL REFERENCES public.household_profiles(id) ON DELETE CASCADE,
  dose_event_id uuid REFERENCES public.dose_events(id) ON DELETE CASCADE,
  stock_batch_id uuid REFERENCES public.medicine_stock_batches(id) ON DELETE CASCADE,
  delivery_kind text NOT NULL CHECK (delivery_kind IN ('dose','expiry_30','expiry_7','expiry_today')),
  email_address text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((dose_event_id IS NOT NULL AND stock_batch_id IS NULL) OR (dose_event_id IS NULL AND stock_batch_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS reminder_email_dose_once_idx
  ON public.reminder_email_deliveries(dose_event_id,email_address) WHERE dose_event_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS reminder_email_expiry_once_idx
  ON public.reminder_email_deliveries(stock_batch_id,delivery_kind,email_address) WHERE stock_batch_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.expiry_push_deliveries (
  stock_batch_id uuid NOT NULL REFERENCES public.medicine_stock_batches(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES public.push_subscriptions(id) ON DELETE CASCADE,
  delivery_kind text NOT NULL CHECK (delivery_kind IN ('expiry_30','expiry_7','expiry_today')),
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(stock_batch_id,subscription_id,delivery_kind)
);

CREATE OR REPLACE FUNCTION public.change_stock_by_batch(
  p_medicine_id uuid, p_user_id uuid, p_profile_id uuid, p_delta integer,
  p_expiry_date date DEFAULT NULL, p_reason text DEFAULT 'Stock adjustment',
  p_dose_event_id uuid DEFAULT NULL, p_transaction_type text DEFAULT 'Manual adjustment'
) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE old_qty integer; new_qty integer; remaining integer; take_qty integer;
  batch_row public.medicine_stock_batches%ROWTYPE; running_qty integer; new_batch_id uuid;
BEGIN
  SELECT stock_quantity INTO old_qty FROM public.medicines
    WHERE id=p_medicine_id AND user_id=p_user_id AND household_profile_id=p_profile_id AND active=true FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Medicine unavailable'; END IF;
  IF p_delta > 0 THEN
    new_qty := old_qty + p_delta;
    IF new_qty > 2147483647 THEN RAISE EXCEPTION 'Stock limit exceeded'; END IF;
    INSERT INTO public.medicine_stock_batches(user_id,household_profile_id,medicine_id,quantity_remaining,expiry_date,label)
      VALUES(p_user_id,p_profile_id,p_medicine_id,p_delta,p_expiry_date,CASE WHEN p_expiry_date IS NULL THEN 'Expiry not entered' ELSE '' END)
      RETURNING id INTO new_batch_id;
    UPDATE public.medicines SET stock_quantity=new_qty,updated_at=now() WHERE id=p_medicine_id;
    INSERT INTO public.stock_transactions(user_id,medicine_id,household_profile_id,dose_event_id,stock_batch_id,previous_quantity,next_quantity,delta,transaction_type,reason)
      VALUES(p_user_id,p_medicine_id,p_profile_id,p_dose_event_id,new_batch_id,old_qty,new_qty,p_delta,p_transaction_type,left(p_reason,160));
    RETURN new_qty;
  END IF;
  IF p_delta = 0 THEN RETURN old_qty; END IF;
  IF -p_delta > old_qty THEN RAISE EXCEPTION 'Stock change exceeds current quantity'; END IF;
  remaining := -p_delta; running_qty := old_qty;
  FOR batch_row IN SELECT * FROM public.medicine_stock_batches
    WHERE medicine_id=p_medicine_id AND user_id=p_user_id AND household_profile_id=p_profile_id AND quantity_remaining > 0
    ORDER BY expiry_date ASC NULLS LAST, created_at, id FOR UPDATE
  LOOP
    EXIT WHEN remaining=0;
    take_qty := least(remaining,batch_row.quantity_remaining);
    UPDATE public.medicine_stock_batches SET quantity_remaining=quantity_remaining-take_qty,updated_at=now() WHERE id=batch_row.id;
    INSERT INTO public.stock_transactions(user_id,medicine_id,household_profile_id,dose_event_id,stock_batch_id,previous_quantity,next_quantity,delta,transaction_type,reason)
      VALUES(p_user_id,p_medicine_id,p_profile_id,p_dose_event_id,batch_row.id,running_qty,running_qty-take_qty,-take_qty,p_transaction_type,left(p_reason,160));
    running_qty := running_qty-take_qty; remaining := remaining-take_qty;
  END LOOP;
  IF remaining > 0 THEN RAISE EXCEPTION 'Stock batches do not match the displayed stock'; END IF;
  UPDATE public.medicines SET stock_quantity=running_qty,updated_at=now() WHERE id=p_medicine_id;
  RETURN running_qty;
END; $$;

CREATE OR REPLACE FUNCTION public.deduct_medicine_stock_after_taken_report()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE dose_units integer; current_qty integer; deduction integer;
BEGIN
  IF current_setting('tablet_time.correcting_dose',true)='on' THEN RETURN NEW; END IF;
  IF OLD.status IS DISTINCT FROM 'reported_taken' AND NEW.status='reported_taken' THEN
    SELECT units_per_dose,stock_quantity INTO dose_units,current_qty FROM public.medicines
      WHERE id=NEW.medicine_id AND user_id=NEW.user_id AND household_profile_id=NEW.household_profile_id;
    IF FOUND THEN
      deduction := least(dose_units,current_qty);
      IF deduction > 0 THEN PERFORM public.change_stock_by_batch(NEW.medicine_id,NEW.user_id,NEW.household_profile_id,-deduction,NULL,'Patient-reported taken dose',NEW.id,'Dose report'); END IF;
    END IF;
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.correct_dose_report(
  p_dose_event_id uuid,p_profile_id uuid,p_patient_user_id uuid,p_actor_user_id uuid,
  p_corrected_status text,p_reporter_label text
) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE event_row public.dose_events%ROWTYPE; medicine_row public.medicines%ROWTYPE;
  movement public.stock_transactions%ROWTYPE; restore_qty integer:=0; old_qty integer; new_qty integer;
  batch_id uuid; dose_units integer;
BEGIN
  IF p_corrected_status NOT IN ('reported_taken','reported_not_taken') OR
    (p_reporter_label NOT IN ('Patient','Family helper') AND p_reporter_label NOT LIKE 'Family helper: %' AND p_reporter_label NOT LIKE 'Caregiver: %') OR length(p_reporter_label)>80 THEN RETURN false; END IF;
  SELECT * INTO event_row FROM public.dose_events WHERE id=p_dose_event_id AND household_profile_id=p_profile_id AND user_id=p_patient_user_id AND status<>'pending' FOR UPDATE;
  IF NOT FOUND OR event_row.status=p_corrected_status THEN RETURN false; END IF;
  SELECT * INTO medicine_row FROM public.medicines WHERE id=event_row.medicine_id AND user_id=p_patient_user_id AND household_profile_id=p_profile_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM set_config('tablet_time.correcting_dose','on',true);
  UPDATE public.dose_events SET status=p_corrected_status,reported_by=p_actor_user_id,reported_by_label=p_reporter_label,reported_at=now() WHERE id=p_dose_event_id;
  IF event_row.status='reported_taken' THEN
    SELECT stock_quantity INTO old_qty FROM public.medicines WHERE id=medicine_row.id;
    FOR movement IN SELECT t.* FROM public.stock_transactions t WHERE t.dose_event_id=p_dose_event_id AND t.delta<0
      AND t.transaction_type IN ('Dose report','Dose correction') AND NOT EXISTS(SELECT 1 FROM public.stock_transactions r WHERE r.reverses_transaction_id=t.id)
      ORDER BY t.created_at DESC,t.id DESC FOR UPDATE
    LOOP
      restore_qty := restore_qty + -movement.delta;
      IF movement.stock_batch_id IS NULL THEN
        INSERT INTO public.medicine_stock_batches(user_id,household_profile_id,medicine_id,quantity_remaining,expiry_date,label)
          VALUES(p_patient_user_id,p_profile_id,medicine_row.id,-movement.delta,NULL,'Expiry unknown after report correction') RETURNING id INTO batch_id;
      ELSE
        batch_id := movement.stock_batch_id;
        UPDATE public.medicine_stock_batches SET quantity_remaining=quantity_remaining+(-movement.delta),updated_at=now() WHERE id=batch_id;
      END IF;
      INSERT INTO public.stock_transactions(user_id,medicine_id,household_profile_id,dose_event_id,stock_batch_id,reverses_transaction_id,previous_quantity,next_quantity,delta,transaction_type,reason)
        VALUES(p_patient_user_id,medicine_row.id,p_profile_id,p_dose_event_id,batch_id,movement.id,old_qty,old_qty+(-movement.delta),-movement.delta,'Dose correction','Restored stock after correcting a taken report');
      old_qty:=old_qty+(-movement.delta);
    END LOOP;
    new_qty:=least(old_qty,2147483647);
    UPDATE public.medicines SET stock_quantity=new_qty,updated_at=now() WHERE id=medicine_row.id;
  ELSE
    SELECT units_per_dose INTO dose_units FROM public.medicines WHERE id=medicine_row.id;
    SELECT stock_quantity INTO old_qty FROM public.medicines WHERE id=medicine_row.id;
    restore_qty:=least(dose_units,old_qty);
    IF restore_qty>0 THEN PERFORM public.change_stock_by_batch(medicine_row.id,p_patient_user_id,p_profile_id,-restore_qty,NULL,'Adjusted stock after correcting a not-taken report',p_dose_event_id,'Dose correction'); END IF;
  END IF;
  INSERT INTO public.dose_report_corrections(dose_event_id,patient_user_id,household_profile_id,actor_user_id,previous_status,corrected_status,previous_reporter_user_id,previous_reporter_label,previous_reported_at,reporter_label)
    VALUES(p_dose_event_id,p_patient_user_id,p_profile_id,p_actor_user_id,event_row.status,p_corrected_status,event_row.reported_by,event_row.reported_by_label,event_row.reported_at,p_reporter_label);
  INSERT INTO public.care_activity_events(patient_user_id,household_profile_id,actor_user_id,event_type,scope,metadata)
    VALUES(p_patient_user_id,p_profile_id,p_actor_user_id,'dose_report_corrected','confirmations',jsonb_build_object('medicine_name',medicine_row.name,'previous_status',event_row.status,'corrected_status',p_corrected_status));
  RETURN true;
END; $$;

COMMENT ON TABLE public.medicine_stock_batches IS 'Per-pack stock and expiry dates. Existing unverified inventory is recorded with unknown expiry.';
COMMENT ON COLUMN public.medicines.end_date IS 'Prescribed treatment end date; not the package expiry date.';
