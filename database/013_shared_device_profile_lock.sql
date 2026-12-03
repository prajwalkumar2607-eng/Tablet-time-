-- Optional per-profile PIN and brute-force cooldown for shared devices.
ALTER TABLE public.household_profiles
  ADD COLUMN IF NOT EXISTS lock_pin_hash text,
  ADD COLUMN IF NOT EXISTS lock_pin_salt text,
  ADD COLUMN IF NOT EXISTS lock_failed_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lock_locked_until timestamptz;

ALTER TABLE public.household_profiles
  DROP CONSTRAINT IF EXISTS household_profiles_pin_pair_check;
ALTER TABLE public.household_profiles
  ADD CONSTRAINT household_profiles_pin_pair_check
  CHECK ((lock_pin_hash IS NULL) = (lock_pin_salt IS NULL));
