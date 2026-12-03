CREATE TABLE IF NOT EXISTS public.medicines (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES neon_auth."user" (id) ON DELETE CASCADE,
  name varchar(100) NOT NULL,
  prescribed_dose varchar(80) NOT NULL,
  instructions varchar(300) NOT NULL DEFAULT '',
  start_date date NOT NULL,
  end_date date,
  stock_quantity integer NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  refill_threshold integer NOT NULL DEFAULT 7 CHECK (refill_threshold >= 0),
  units_per_dose integer NOT NULL DEFAULT 1 CHECK (units_per_dose > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT medicines_date_range_valid CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT medicines_name_not_blank CHECK (length(trim(name)) > 0)
);

CREATE TABLE IF NOT EXISTS public.medicine_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES neon_auth."user" (id) ON DELETE CASCADE,
  medicine_id uuid NOT NULL REFERENCES public.medicines (id) ON DELETE CASCADE,
  scheduled_time time NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT medicine_schedules_unique_time UNIQUE (medicine_id, scheduled_time)
);

CREATE TABLE IF NOT EXISTS public.dose_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES neon_auth."user" (id) ON DELETE CASCADE,
  medicine_id uuid NOT NULL REFERENCES public.medicines (id) ON DELETE CASCADE,
  scheduled_date date NOT NULL,
  scheduled_time time NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reported_taken', 'reported_not_taken')),
  reported_by uuid REFERENCES neon_auth."user" (id) ON DELETE SET NULL,
  reported_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dose_events_one_per_schedule UNIQUE (medicine_id, scheduled_date, scheduled_time)
);

CREATE INDEX IF NOT EXISTS dose_events_user_date_idx ON public.dose_events (user_id, scheduled_date, scheduled_time);
CREATE INDEX IF NOT EXISTS medicines_user_active_idx ON public.medicines (user_id, active, name);

CREATE TABLE IF NOT EXISTS public.stock_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES neon_auth."user" (id) ON DELETE CASCADE,
  medicine_id uuid NOT NULL REFERENCES public.medicines (id) ON DELETE CASCADE,
  dose_event_id uuid UNIQUE REFERENCES public.dose_events (id) ON DELETE SET NULL,
  previous_quantity integer NOT NULL,
  next_quantity integer NOT NULL,
  delta integer NOT NULL,
  transaction_type varchar(40) NOT NULL,
  reason varchar(160) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.deduct_medicine_stock_after_taken_report()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  previous_qty integer;
  next_qty integer;
  dose_units integer;
BEGIN
  IF OLD.status IS DISTINCT FROM 'reported_taken' AND NEW.status = 'reported_taken' THEN
    SELECT stock_quantity, units_per_dose
      INTO previous_qty, dose_units
      FROM public.medicines
      WHERE id = NEW.medicine_id AND user_id = NEW.user_id
      FOR UPDATE;

    IF FOUND THEN
      next_qty := GREATEST(previous_qty - dose_units, 0);
      UPDATE public.medicines
        SET stock_quantity = next_qty, updated_at = now()
        WHERE id = NEW.medicine_id AND user_id = NEW.user_id;

      INSERT INTO public.stock_transactions
        (user_id, medicine_id, dose_event_id, previous_quantity, next_quantity, delta, transaction_type, reason)
      VALUES
        (NEW.user_id, NEW.medicine_id, NEW.id, previous_qty, next_qty, next_qty - previous_qty, 'Dose report', 'Patient-reported taken dose')
      ON CONFLICT (dose_event_id) DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER dose_taken_deducts_stock
AFTER UPDATE OF status ON public.dose_events
FOR EACH ROW
EXECUTE FUNCTION public.deduct_medicine_stock_after_taken_report();

COMMENT ON TABLE public.medicines IS 'Prescriber-entered medicine details owned by one authenticated Tablet Time account.';
COMMENT ON TABLE public.dose_events IS 'One user-reported event per medicine schedule and patient-local calendar date; a report does not verify ingestion.';
