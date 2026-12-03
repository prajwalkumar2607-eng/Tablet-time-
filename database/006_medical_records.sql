CREATE TABLE IF NOT EXISTS public.medical_records (
  id uuid PRIMARY KEY,
  patient_user_id uuid NOT NULL REFERENCES public.patient_profiles (user_id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES neon_auth."user" (id),
  record_type text NOT NULL CHECK (record_type IN ('prescription', 'lab_result', 'visit_summary', 'other')),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  original_filename text NOT NULL CHECK (char_length(original_filename) BETWEEN 1 AND 180),
  storage_key text NOT NULL UNIQUE,
  content_type text NOT NULL CHECK (content_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  file_size integer NOT NULL CHECK (file_size BETWEEN 1 AND 10485760),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS medical_records_patient_created_idx
  ON public.medical_records (patient_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.medical_record_access_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_user_id uuid NOT NULL REFERENCES public.patient_profiles (user_id) ON DELETE CASCADE,
  record_id uuid NOT NULL,
  actor_user_id uuid REFERENCES neon_auth."user" (id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('uploaded', 'download_link_created', 'deleted')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS medical_record_access_patient_created_idx
  ON public.medical_record_access_log (patient_user_id, created_at DESC);

COMMENT ON TABLE public.medical_records IS 'Private medical document metadata, with file bytes stored in the private Neon Object Storage bucket.';
COMMENT ON TABLE public.medical_record_access_log IS 'Audit trail for medical record uploads, download link creation, and deletion.';
