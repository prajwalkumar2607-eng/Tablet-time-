CREATE TABLE IF NOT EXISTS public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_user_id uuid NOT NULL REFERENCES public.patient_profiles (user_id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  provider_name text NOT NULL DEFAULT '' CHECK (char_length(provider_name) <= 120),
  location text NOT NULL DEFAULT '' CHECK (char_length(location) <= 180),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 600),
  appointment_date date NOT NULL,
  appointment_time time NOT NULL,
  patient_time_zone text NOT NULL DEFAULT 'Asia/Kolkata',
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  created_by uuid NOT NULL REFERENCES neon_auth."user" (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS appointments_patient_date_idx
  ON public.appointments (patient_user_id, appointment_date, appointment_time)
  WHERE status <> 'cancelled';

COMMENT ON TABLE public.appointments IS 'Patient-local appointments with consent-based caregiver visibility.';
