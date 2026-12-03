-- A single sign-in can hold multiple patient profiles. Existing accounts are
-- migrated into a default profile, preserving their care data.
CREATE TABLE IF NOT EXISTS public.household_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  name varchar(80) NOT NULL,
  preferred_name varchar(40) NOT NULL DEFAULT '',
  relationship varchar(40) NOT NULL DEFAULT 'Self',
  time_zone varchar(80) NOT NULL DEFAULT 'Asia/Kolkata',
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT household_profiles_nonblank CHECK (length(trim(name)) > 0)
);
CREATE INDEX IF NOT EXISTS household_profiles_household_idx
  ON public.household_profiles(household_user_id, is_primary DESC, created_at, id);
CREATE UNIQUE INDEX IF NOT EXISTS household_profiles_one_primary_idx
  ON public.household_profiles(household_user_id) WHERE is_primary;

INSERT INTO public.household_profiles(household_user_id, name, preferred_name, relationship, time_zone, is_primary)
SELECT p.user_id, p.name, p.preferred_name, p.relationship, p.time_zone, true
FROM public.patient_profiles p
WHERE NOT EXISTS (SELECT 1 FROM public.household_profiles h WHERE h.household_user_id = p.user_id);

ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS household_profile_id uuid;
ALTER TABLE public.medicine_schedules ADD COLUMN IF NOT EXISTS household_profile_id uuid;
ALTER TABLE public.dose_events ADD COLUMN IF NOT EXISTS household_profile_id uuid;
ALTER TABLE public.stock_transactions ADD COLUMN IF NOT EXISTS household_profile_id uuid;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS household_profile_id uuid;
ALTER TABLE public.medication_reminder_preferences ADD COLUMN IF NOT EXISTS household_profile_id uuid;
ALTER TABLE public.medical_records ADD COLUMN IF NOT EXISTS household_profile_id uuid;
ALTER TABLE public.medical_record_access_log ADD COLUMN IF NOT EXISTS household_profile_id uuid;
ALTER TABLE public.emergency_contacts ADD COLUMN IF NOT EXISTS household_profile_id uuid;
ALTER TABLE public.care_activity_events ADD COLUMN IF NOT EXISTS household_profile_id uuid;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS household_profile_id uuid;
ALTER TABLE public.push_reminder_deliveries ADD COLUMN IF NOT EXISTS household_profile_id uuid;

UPDATE public.medicines m SET household_profile_id = h.id FROM public.household_profiles h WHERE m.user_id = h.household_user_id AND h.is_primary AND m.household_profile_id IS NULL;
UPDATE public.medicine_schedules s SET household_profile_id = m.household_profile_id FROM public.medicines m WHERE s.medicine_id = m.id AND s.user_id = m.user_id AND s.household_profile_id IS NULL;
UPDATE public.dose_events d SET household_profile_id = m.household_profile_id FROM public.medicines m WHERE d.medicine_id = m.id AND d.user_id = m.user_id AND d.household_profile_id IS NULL;
UPDATE public.stock_transactions t SET household_profile_id = m.household_profile_id FROM public.medicines m WHERE t.medicine_id = m.id AND t.user_id = m.user_id AND t.household_profile_id IS NULL;
UPDATE public.appointments a SET household_profile_id = h.id FROM public.household_profiles h WHERE a.patient_user_id = h.household_user_id AND h.is_primary AND a.household_profile_id IS NULL;
UPDATE public.medication_reminder_preferences r SET household_profile_id = h.id FROM public.household_profiles h WHERE r.patient_user_id = h.household_user_id AND h.is_primary AND r.household_profile_id IS NULL;
UPDATE public.medical_records r SET household_profile_id = h.id FROM public.household_profiles h WHERE r.patient_user_id = h.household_user_id AND h.is_primary AND r.household_profile_id IS NULL;
UPDATE public.medical_record_access_log l SET household_profile_id = h.id FROM public.household_profiles h WHERE l.patient_user_id = h.household_user_id AND h.is_primary AND l.household_profile_id IS NULL;
UPDATE public.emergency_contacts c SET household_profile_id = h.id FROM public.household_profiles h WHERE c.patient_user_id = h.household_user_id AND h.is_primary AND c.household_profile_id IS NULL;
UPDATE public.care_activity_events e SET household_profile_id = h.id FROM public.household_profiles h WHERE e.patient_user_id = h.household_user_id AND h.is_primary AND e.household_profile_id IS NULL;
UPDATE public.push_subscriptions s SET household_profile_id = h.id FROM public.household_profiles h WHERE s.patient_user_id = h.household_user_id AND h.is_primary AND s.household_profile_id IS NULL;
UPDATE public.push_reminder_deliveries d SET household_profile_id = s.household_profile_id FROM public.push_subscriptions s WHERE d.subscription_id = s.id AND d.household_profile_id IS NULL;

DO $$ DECLARE tbl text; BEGIN
  FOREACH tbl IN ARRAY ARRAY['medicines','medicine_schedules','dose_events','stock_transactions','appointments','medication_reminder_preferences','medical_records','medical_record_access_log','emergency_contacts','care_activity_events','push_subscriptions','push_reminder_deliveries'] LOOP
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN household_profile_id SET NOT NULL', tbl);
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (household_profile_id) REFERENCES public.household_profiles(id) ON DELETE CASCADE', tbl, tbl || '_household_profile_fk');
  END LOOP;
END $$;

ALTER TABLE public.medication_reminder_preferences DROP CONSTRAINT IF EXISTS medication_reminder_preferences_pkey;
ALTER TABLE public.medication_reminder_preferences ADD CONSTRAINT medication_reminder_preferences_pkey PRIMARY KEY (patient_user_id, household_profile_id);
ALTER TABLE public.push_subscriptions DROP CONSTRAINT IF EXISTS push_subscriptions_endpoint_key;
CREATE UNIQUE INDEX IF NOT EXISTS push_subscriptions_endpoint_profile_idx ON public.push_subscriptions(endpoint, household_profile_id);

-- Keep database activity triggers attached to the selected patient profile.
CREATE OR REPLACE FUNCTION public.log_medicine_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor_id uuid; profile_id uuid; event_name text; medicine_label text;
BEGIN
  IF TG_OP = 'DELETE' THEN actor_id:=OLD.user_id; profile_id:=OLD.household_profile_id; event_name:='medicine_removed'; medicine_label:=OLD.name;
  ELSIF TG_OP = 'INSERT' THEN actor_id:=NEW.user_id; profile_id:=NEW.household_profile_id; event_name:='medicine_added'; medicine_label:=NEW.name;
  ELSE
    IF ROW(OLD.name,OLD.prescribed_dose,OLD.instructions,OLD.start_date,OLD.end_date,OLD.active) IS NOT DISTINCT FROM ROW(NEW.name,NEW.prescribed_dose,NEW.instructions,NEW.start_date,NEW.end_date,NEW.active) THEN RETURN NEW; END IF;
    actor_id:=NEW.user_id; profile_id:=NEW.household_profile_id; event_name:='medicine_updated'; medicine_label:=NEW.name;
  END IF;
  INSERT INTO public.care_activity_events(patient_user_id,household_profile_id,actor_user_id,event_type,scope,metadata)
    VALUES(actor_id,profile_id,actor_id,event_name,'schedule',jsonb_build_object('medicine_name',medicine_label));
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.deduct_medicine_stock_after_taken_report()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE previous_qty integer; next_qty integer; dose_units integer;
BEGIN
  IF OLD.status IS DISTINCT FROM 'reported_taken' AND NEW.status='reported_taken' THEN
    SELECT stock_quantity,units_per_dose INTO previous_qty,dose_units FROM public.medicines
      WHERE id=NEW.medicine_id AND user_id=NEW.user_id AND household_profile_id=NEW.household_profile_id FOR UPDATE;
    IF FOUND THEN
      next_qty:=GREATEST(previous_qty-dose_units,0);
      UPDATE public.medicines SET stock_quantity=next_qty,updated_at=now() WHERE id=NEW.medicine_id AND user_id=NEW.user_id AND household_profile_id=NEW.household_profile_id;
      INSERT INTO public.stock_transactions(user_id,medicine_id,household_profile_id,dose_event_id,previous_quantity,next_quantity,delta,transaction_type,reason)
        VALUES(NEW.user_id,NEW.medicine_id,NEW.household_profile_id,NEW.id,previous_qty,next_qty,next_qty-previous_qty,'Dose report','Patient-reported taken dose')
        ON CONFLICT(dose_event_id) DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.log_dose_report_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE medicine_label text; report_status text;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status OR NEW.status='pending' THEN RETURN NEW; END IF;
  SELECT name INTO medicine_label FROM public.medicines WHERE id=NEW.medicine_id AND user_id=NEW.user_id;
  report_status:=CASE WHEN NEW.status='reported_taken' THEN 'dose_reported_taken' ELSE 'dose_reported_not_taken' END;
  INSERT INTO public.care_activity_events(patient_user_id,household_profile_id,actor_user_id,event_type,scope,metadata)
    VALUES(NEW.user_id,NEW.household_profile_id,NEW.reported_by,report_status,'confirmations',jsonb_build_object('medicine_name',COALESCE(medicine_label,'Scheduled dose'),'scheduled_date',NEW.scheduled_date,'scheduled_time',NEW.scheduled_time));
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.log_stock_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE medicine_label text; actor_id uuid;
BEGIN
  SELECT name INTO medicine_label FROM public.medicines WHERE id=NEW.medicine_id AND user_id=NEW.user_id;
  IF NEW.dose_event_id IS NOT NULL THEN SELECT reported_by INTO actor_id FROM public.dose_events WHERE id=NEW.dose_event_id; END IF;
  INSERT INTO public.care_activity_events(patient_user_id,household_profile_id,actor_user_id,event_type,scope,metadata)
    VALUES(NEW.user_id,NEW.household_profile_id,actor_id,'stock_adjusted','stock',jsonb_build_object('medicine_name',COALESCE(medicine_label,'Medicine'),'delta',NEW.delta,'next_quantity',NEW.next_quantity));
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.log_appointment_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE activity_type text;
BEGIN
  IF TG_OP='INSERT' THEN activity_type:='appointment_created';
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN activity_type:=CASE NEW.status WHEN 'completed' THEN 'appointment_completed' WHEN 'cancelled' THEN 'appointment_cancelled' ELSE 'appointment_updated' END;
  ELSE RETURN NEW; END IF;
  INSERT INTO public.care_activity_events(patient_user_id,household_profile_id,actor_user_id,event_type,scope,metadata)
    VALUES(NEW.patient_user_id,NEW.household_profile_id,NEW.created_by,activity_type,'appointments',jsonb_build_object('appointment_title',NEW.title,'appointment_date',NEW.appointment_date,'appointment_time',NEW.appointment_time));
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.log_record_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE activity_type text;
BEGIN
  activity_type:=CASE NEW.action WHEN 'uploaded' THEN 'record_uploaded' WHEN 'deleted' THEN 'record_deleted' ELSE 'record_downloaded' END;
  INSERT INTO public.care_activity_events(patient_user_id,household_profile_id,actor_user_id,event_type,scope,metadata)
    VALUES(NEW.patient_user_id,NEW.household_profile_id,NEW.actor_user_id,activity_type,'records',jsonb_build_object('record_id',NEW.record_id));
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.log_care_circle_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id uuid; profile_id uuid; activity_type text;
BEGIN
  SELECT owner_user_id INTO owner_id FROM public.care_groups WHERE id=NEW.group_id;
  SELECT id INTO profile_id FROM public.household_profiles WHERE household_user_id=owner_id AND is_primary=true LIMIT 1;
  IF TG_TABLE_NAME='care_group_members' THEN
    activity_type:=CASE WHEN TG_OP='INSERT' THEN 'caregiver_invited' WHEN OLD.status IS DISTINCT FROM NEW.status AND NEW.status='active' THEN 'caregiver_joined' WHEN OLD.status IS DISTINCT FROM NEW.status AND NEW.status='revoked' THEN 'caregiver_revoked' ELSE NULL END;
    IF activity_type IS NULL THEN RETURN NEW; END IF;
    INSERT INTO public.care_activity_events(patient_user_id,household_profile_id,actor_user_id,event_type,scope,metadata)
      VALUES(owner_id,profile_id,CASE WHEN activity_type='caregiver_joined' THEN NEW.member_user_id ELSE owner_id END,activity_type,'owner',jsonb_build_object('role',NEW.role));
  ELSE
    IF TG_OP='UPDATE' AND OLD.allowed IS NOT DISTINCT FROM NEW.allowed THEN RETURN NEW; END IF;
    INSERT INTO public.care_activity_events(patient_user_id,household_profile_id,actor_user_id,event_type,scope,metadata)
      VALUES(owner_id,profile_id,NEW.updated_by,'sharing_changed','owner',jsonb_build_object('sharing_scope',NEW.scope,'allowed',NEW.allowed));
  END IF;
  RETURN NEW;
END; $$;

CREATE INDEX IF NOT EXISTS medicines_household_profile_idx ON public.medicines(household_profile_id, active, name);
CREATE INDEX IF NOT EXISTS dose_events_profile_date_idx ON public.dose_events(household_profile_id, scheduled_date, scheduled_time);
CREATE INDEX IF NOT EXISTS appointments_profile_date_idx ON public.appointments(household_profile_id, appointment_date, appointment_time);
CREATE INDEX IF NOT EXISTS records_profile_created_idx ON public.medical_records(household_profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS activity_profile_created_idx ON public.care_activity_events(household_profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS push_profile_idx ON public.push_subscriptions(household_profile_id);

COMMENT ON TABLE public.household_profiles IS 'Separate patient care contexts under one household sign-in. The selected profile scopes all health data.';
