-- Emergency contacts belong to a patient profile, not only to the family account.
ALTER TABLE public.emergency_contacts
  DROP CONSTRAINT IF EXISTS emergency_contact_unique_patient_phone;

DROP INDEX IF EXISTS public.emergency_contacts_one_primary_per_patient_uidx;

CREATE UNIQUE INDEX IF NOT EXISTS emergency_contacts_profile_phone_uidx
  ON public.emergency_contacts(patient_user_id, household_profile_id, phone_number);

CREATE UNIQUE INDEX IF NOT EXISTS emergency_contacts_one_primary_per_profile_uidx
  ON public.emergency_contacts(patient_user_id, household_profile_id)
  WHERE is_primary = true;
