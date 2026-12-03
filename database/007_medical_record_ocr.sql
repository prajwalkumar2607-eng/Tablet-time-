ALTER TABLE public.medical_records
  ADD COLUMN IF NOT EXISTS extracted_text text NOT NULL DEFAULT '';

ALTER TABLE public.medical_records
  DROP CONSTRAINT IF EXISTS medical_records_extracted_text_length;

ALTER TABLE public.medical_records
  ADD CONSTRAINT medical_records_extracted_text_length CHECK (char_length(extracted_text) <= 10000);
