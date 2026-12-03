CREATE TABLE IF NOT EXISTS public.care_activity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_user_id uuid NOT NULL REFERENCES public.patient_profiles(user_id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  scope text NOT NULL CHECK (scope IN ('schedule', 'confirmations', 'stock', 'appointments', 'records', 'owner')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS care_activity_patient_created_idx
  ON public.care_activity_events(patient_user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.log_medicine_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor_id uuid; event_name text; medicine_label text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    actor_id := OLD.user_id; event_name := 'medicine_removed'; medicine_label := OLD.name;
  ELSIF TG_OP = 'INSERT' THEN
    actor_id := NEW.user_id; event_name := 'medicine_added'; medicine_label := NEW.name;
  ELSE
    IF ROW(OLD.name, OLD.prescribed_dose, OLD.instructions, OLD.start_date, OLD.end_date, OLD.active)
       IS NOT DISTINCT FROM ROW(NEW.name, NEW.prescribed_dose, NEW.instructions, NEW.start_date, NEW.end_date, NEW.active) THEN
      RETURN NEW;
    END IF;
    actor_id := NEW.user_id; event_name := 'medicine_updated'; medicine_label := NEW.name;
  END IF;
  INSERT INTO public.care_activity_events(patient_user_id, actor_user_id, event_type, scope, metadata)
    VALUES (actor_id, actor_id, event_name, 'schedule', jsonb_build_object('medicine_name', medicine_label));
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END; $$;

DROP TRIGGER IF EXISTS medicine_activity_log ON public.medicines;
CREATE TRIGGER medicine_activity_log AFTER INSERT OR UPDATE OR DELETE ON public.medicines
FOR EACH ROW EXECUTE FUNCTION public.log_medicine_activity();

CREATE OR REPLACE FUNCTION public.log_dose_report_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE medicine_label text; report_status text;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status OR NEW.status = 'pending' THEN RETURN NEW; END IF;
  SELECT name INTO medicine_label FROM public.medicines WHERE id = NEW.medicine_id AND user_id = NEW.user_id;
  report_status := CASE WHEN NEW.status = 'reported_taken' THEN 'dose_reported_taken' ELSE 'dose_reported_not_taken' END;
  INSERT INTO public.care_activity_events(patient_user_id, actor_user_id, event_type, scope, metadata)
    VALUES (NEW.user_id, NEW.reported_by, report_status, 'confirmations', jsonb_build_object('medicine_name', COALESCE(medicine_label, 'Scheduled dose'), 'scheduled_date', NEW.scheduled_date, 'scheduled_time', NEW.scheduled_time));
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS dose_report_activity_log ON public.dose_events;
CREATE TRIGGER dose_report_activity_log AFTER UPDATE OF status ON public.dose_events
FOR EACH ROW EXECUTE FUNCTION public.log_dose_report_activity();

CREATE OR REPLACE FUNCTION public.log_stock_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE medicine_label text; actor_id uuid;
BEGIN
  SELECT name INTO medicine_label FROM public.medicines WHERE id = NEW.medicine_id AND user_id = NEW.user_id;
  IF NEW.dose_event_id IS NOT NULL THEN SELECT reported_by INTO actor_id FROM public.dose_events WHERE id = NEW.dose_event_id; END IF;
  INSERT INTO public.care_activity_events(patient_user_id, actor_user_id, event_type, scope, metadata)
    VALUES (NEW.user_id, actor_id, 'stock_adjusted', 'stock', jsonb_build_object('medicine_name', COALESCE(medicine_label, 'Medicine'), 'delta', NEW.delta, 'next_quantity', NEW.next_quantity));
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS stock_activity_log ON public.stock_transactions;
CREATE TRIGGER stock_activity_log AFTER INSERT ON public.stock_transactions
FOR EACH ROW EXECUTE FUNCTION public.log_stock_activity();

CREATE OR REPLACE FUNCTION public.log_appointment_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE activity_type text;
BEGIN
  IF TG_OP = 'INSERT' THEN activity_type := 'appointment_created';
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    activity_type := CASE NEW.status WHEN 'completed' THEN 'appointment_completed' WHEN 'cancelled' THEN 'appointment_cancelled' ELSE 'appointment_updated' END;
  ELSE
    RETURN NEW;
  END IF;
  INSERT INTO public.care_activity_events(patient_user_id, actor_user_id, event_type, scope, metadata)
    VALUES (NEW.patient_user_id, NEW.created_by, activity_type, 'appointments', jsonb_build_object('appointment_title', NEW.title, 'appointment_date', NEW.appointment_date, 'appointment_time', NEW.appointment_time));
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS appointment_activity_log ON public.appointments;
CREATE TRIGGER appointment_activity_log AFTER INSERT OR UPDATE ON public.appointments
FOR EACH ROW EXECUTE FUNCTION public.log_appointment_activity();

CREATE OR REPLACE FUNCTION public.log_record_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE activity_type text;
BEGIN
  activity_type := CASE NEW.action WHEN 'uploaded' THEN 'record_uploaded' WHEN 'deleted' THEN 'record_deleted' ELSE 'record_downloaded' END;
  INSERT INTO public.care_activity_events(patient_user_id, actor_user_id, event_type, scope, metadata)
    VALUES (NEW.patient_user_id, NEW.actor_user_id, activity_type, 'records', jsonb_build_object('record_id', NEW.record_id));
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS record_activity_log ON public.medical_record_access_log;
CREATE TRIGGER record_activity_log AFTER INSERT ON public.medical_record_access_log
FOR EACH ROW EXECUTE FUNCTION public.log_record_activity();

CREATE OR REPLACE FUNCTION public.log_care_circle_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id uuid; activity_type text;
BEGIN
  SELECT owner_user_id INTO owner_id FROM public.care_groups WHERE id = NEW.group_id;
  IF TG_TABLE_NAME = 'care_group_members' THEN
    activity_type := CASE WHEN TG_OP = 'INSERT' THEN 'caregiver_invited' WHEN OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'active' THEN 'caregiver_joined' WHEN OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'revoked' THEN 'caregiver_revoked' ELSE NULL END;
    IF activity_type IS NULL THEN RETURN NEW; END IF;
    INSERT INTO public.care_activity_events(patient_user_id, actor_user_id, event_type, scope, metadata)
      VALUES (owner_id, CASE WHEN activity_type = 'caregiver_joined' THEN NEW.member_user_id ELSE owner_id END, activity_type, 'owner', jsonb_build_object('role', NEW.role));
  ELSE
    IF TG_OP = 'UPDATE' AND OLD.allowed IS NOT DISTINCT FROM NEW.allowed THEN RETURN NEW; END IF;
    INSERT INTO public.care_activity_events(patient_user_id, actor_user_id, event_type, scope, metadata)
      VALUES (owner_id, NEW.updated_by, 'sharing_changed', 'owner', jsonb_build_object('sharing_scope', NEW.scope, 'allowed', NEW.allowed));
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS care_member_activity_log ON public.care_group_members;
CREATE TRIGGER care_member_activity_log AFTER INSERT OR UPDATE ON public.care_group_members
FOR EACH ROW EXECUTE FUNCTION public.log_care_circle_activity();

DROP TRIGGER IF EXISTS care_consent_activity_log ON public.care_group_consents;
CREATE TRIGGER care_consent_activity_log AFTER INSERT OR UPDATE ON public.care_group_consents
FOR EACH ROW EXECUTE FUNCTION public.log_care_circle_activity();

-- Seed the timeline with activity already present before this feature is enabled.
INSERT INTO public.care_activity_events(patient_user_id, actor_user_id, event_type, scope, metadata, created_at)
  SELECT m.user_id, m.user_id, 'medicine_added', 'schedule', jsonb_build_object('medicine_name', m.name), m.created_at FROM public.medicines m;
INSERT INTO public.care_activity_events(patient_user_id, actor_user_id, event_type, scope, metadata, created_at)
  SELECT d.user_id, d.reported_by, CASE WHEN d.status = 'reported_taken' THEN 'dose_reported_taken' ELSE 'dose_reported_not_taken' END,
    'confirmations', jsonb_build_object('medicine_name', m.name, 'scheduled_date', d.scheduled_date, 'scheduled_time', d.scheduled_time), COALESCE(d.reported_at, d.created_at)
  FROM public.dose_events d JOIN public.medicines m ON m.id = d.medicine_id AND m.user_id = d.user_id WHERE d.status <> 'pending';
INSERT INTO public.care_activity_events(patient_user_id, actor_user_id, event_type, scope, metadata, created_at)
  SELECT s.user_id, NULL, 'stock_adjusted', 'stock', jsonb_build_object('medicine_name', m.name, 'delta', s.delta, 'next_quantity', s.next_quantity), s.created_at
  FROM public.stock_transactions s JOIN public.medicines m ON m.id = s.medicine_id AND m.user_id = s.user_id;
INSERT INTO public.care_activity_events(patient_user_id, actor_user_id, event_type, scope, metadata, created_at)
  SELECT a.patient_user_id, a.created_by, 'appointment_created', 'appointments', jsonb_build_object('appointment_title', a.title, 'appointment_date', a.appointment_date, 'appointment_time', a.appointment_time), a.created_at
  FROM public.appointments a;
INSERT INTO public.care_activity_events(patient_user_id, actor_user_id, event_type, scope, metadata, created_at)
  SELECT a.patient_user_id, a.created_by, CASE a.status WHEN 'completed' THEN 'appointment_completed' ELSE 'appointment_cancelled' END,
    'appointments', jsonb_build_object('appointment_title', a.title, 'appointment_date', a.appointment_date, 'appointment_time', a.appointment_time), a.updated_at
  FROM public.appointments a WHERE a.status IN ('completed', 'cancelled') AND a.updated_at > a.created_at;
INSERT INTO public.care_activity_events(patient_user_id, actor_user_id, event_type, scope, metadata, created_at)
  SELECT l.patient_user_id, l.actor_user_id, CASE l.action WHEN 'uploaded' THEN 'record_uploaded' WHEN 'deleted' THEN 'record_deleted' ELSE 'record_downloaded' END,
    'records', jsonb_build_object('record_id', l.record_id), l.created_at FROM public.medical_record_access_log l;

COMMENT ON TABLE public.care_activity_events IS 'Append-only patient care timeline. Caregiver visibility is filtered by each event scope and current consent.';
