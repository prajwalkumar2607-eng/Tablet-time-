CREATE TABLE IF NOT EXISTS public.patient_profiles (
  user_id uuid PRIMARY KEY REFERENCES neon_auth."user" (id) ON DELETE CASCADE,
  name varchar(80) NOT NULL,
  preferred_name varchar(40) NOT NULL DEFAULT '',
  relationship varchar(40) NOT NULL DEFAULT 'Self',
  time_zone varchar(80) NOT NULL DEFAULT 'Asia/Kolkata',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT patient_profiles_name_not_blank CHECK (length(trim(name)) > 0)
);

COMMENT ON TABLE public.patient_profiles IS 'Private patient profile, scoped to the authenticated Neon Auth user. Access through authenticated server actions only.';
