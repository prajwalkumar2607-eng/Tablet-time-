CREATE TABLE IF NOT EXISTS public.care_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL UNIQUE REFERENCES neon_auth."user" (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.care_group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.care_groups (id) ON DELETE CASCADE,
  invitee_email text NOT NULL,
  invited_by uuid NOT NULL REFERENCES neon_auth."user" (id),
  member_user_id uuid REFERENCES neon_auth."user" (id) ON DELETE SET NULL,
  role text NOT NULL CHECK (role IN ('family_member', 'secondary_caregiver')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'revoked')),
  token_hash char(64),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT care_group_member_not_owner CHECK (member_user_id IS NULL OR member_user_id <> invited_by)
);

CREATE UNIQUE INDEX IF NOT EXISTS care_group_member_email_active_uidx
  ON public.care_group_members (group_id, lower(invitee_email)) WHERE status IN ('pending', 'active');
CREATE UNIQUE INDEX IF NOT EXISTS care_group_invite_token_hash_uidx
  ON public.care_group_members (token_hash) WHERE token_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS care_group_member_user_idx
  ON public.care_group_members (member_user_id, status);

CREATE TABLE IF NOT EXISTS public.care_group_consents (
  group_id uuid NOT NULL REFERENCES public.care_groups (id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('schedule', 'confirmations', 'stock', 'appointments', 'records')),
  allowed boolean NOT NULL DEFAULT false,
  updated_by uuid NOT NULL REFERENCES neon_auth."user" (id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, scope)
);

COMMENT ON TABLE public.care_groups IS 'A patient-owned care circle. Access remains private until a member accepts an invitation and a scope is consented.';
COMMENT ON TABLE public.care_group_members IS 'Pending and accepted care-circle invitations, with invite tokens stored only as SHA-256 hashes.';
COMMENT ON TABLE public.care_group_consents IS 'Patient-controlled, revocable information scopes for each care group.';
