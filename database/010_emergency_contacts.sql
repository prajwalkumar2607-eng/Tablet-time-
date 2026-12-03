CREATE TABLE IF NOT EXISTS public.emergency_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_user_id uuid NOT NULL REFERENCES public.patient_profiles(user_id) ON DELETE CASCADE,
  name varchar(80) NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 80),
  relationship varchar(60) NOT NULL DEFAULT '' CHECK (char_length(relationship) <= 60),
  phone_number varchar(16) NOT NULL CHECK (phone_number ~ '^\+[1-9][0-9]{6,14}$'),
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT emergency_contact_unique_patient_phone UNIQUE (patient_user_id, phone_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS emergency_contacts_one_primary_per_patient_uidx
  ON public.emergency_contacts(patient_user_id) WHERE is_primary = true;
CREATE INDEX IF NOT EXISTS emergency_contacts_patient_order_idx
  ON public.emergency_contacts(patient_user_id, is_primary DESC, created_at ASC);

COMMENT ON TABLE public.emergency_contacts IS 'Patient-owned emergency contact details. These details are not shared with caregivers.';
