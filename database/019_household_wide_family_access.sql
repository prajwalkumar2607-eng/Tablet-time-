-- A household invitation gives every accepted household member access to every
-- patient profile in that care circle. Sign-in and verified-email matching are
-- still required; the household remains private to invited accounts.

ALTER TABLE public.care_group_members
  DROP CONSTRAINT IF EXISTS care_group_members_role_check;
ALTER TABLE public.care_group_members
  ADD CONSTRAINT care_group_members_role_check
  CHECK (role IN ('patient', 'family_member', 'secondary_caregiver'));

-- Track which signed-in person's device owns a reminder subscription.
ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS subscriber_user_id uuid REFERENCES neon_auth."user"(id) ON DELETE CASCADE;
UPDATE public.push_subscriptions s SET subscriber_user_id=h.household_user_id
FROM public.household_profiles h
WHERE s.household_profile_id=h.id AND s.subscriber_user_id IS NULL;
CREATE INDEX IF NOT EXISTS push_subscriptions_subscriber_idx
  ON public.push_subscriptions(subscriber_user_id, household_profile_id);

CREATE OR REPLACE FUNCTION public.log_care_circle_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id uuid; profile_id uuid; activity_type text;
BEGIN
  SELECT owner_user_id INTO owner_id FROM public.care_groups WHERE id=NEW.group_id;
  profile_id:=NEW.household_profile_id;
  IF TG_TABLE_NAME='care_group_members' THEN
    activity_type:=CASE WHEN TG_OP='INSERT' THEN CASE WHEN NEW.status='active' THEN 'caregiver_joined' ELSE 'caregiver_invited' END
      WHEN OLD.status IS DISTINCT FROM NEW.status AND NEW.status='active' THEN 'caregiver_joined'
      WHEN OLD.status IS DISTINCT FROM NEW.status AND NEW.status='revoked' THEN 'caregiver_revoked' ELSE NULL END;
    IF activity_type IS NULL THEN RETURN NEW; END IF;
    INSERT INTO public.care_activity_events(patient_user_id,household_profile_id,actor_user_id,event_type,scope,metadata)
      VALUES(owner_id,profile_id,CASE WHEN activity_type='caregiver_joined' THEN NEW.member_user_id ELSE owner_id END,activity_type,'owner',jsonb_build_object('role',NEW.role));
  ELSE
    IF TG_OP='UPDATE' AND OLD.allowed IS NOT DISTINCT FROM NEW.allowed THEN RETURN NEW; END IF;
    INSERT INTO public.care_activity_events(patient_user_id,household_profile_id,actor_user_id,event_type,scope,metadata)
      VALUES(owner_id,profile_id,NEW.updated_by,'sharing_changed','owner',jsonb_build_object('sharing_scope',NEW.scope,'allowed',NEW.allowed));
  END IF;
  RETURN NEW;
END;
$$;

-- Make sure each existing household has a care group before backfilling access.
INSERT INTO public.care_groups(owner_user_id)
SELECT DISTINCT household_user_id FROM public.household_profiles
ON CONFLICT (owner_user_id) DO NOTHING;

-- Expand active legacy invitations to all profiles in that household.
INSERT INTO public.care_group_members(
  group_id, household_profile_id, invitee_email, invited_by, member_user_id,
  role, status, token_hash, expires_at, accepted_at
)
SELECT DISTINCT ON (g.id, h.id, lower(m.invitee_email))
  g.id, h.id, m.invitee_email, m.invited_by, m.member_user_id,
  m.role, 'active', NULL, m.expires_at, m.accepted_at
FROM public.care_group_members m
JOIN public.care_groups g ON g.id=m.group_id
JOIN public.household_profiles h ON h.household_user_id=g.owner_user_id
WHERE m.status='active' AND m.member_user_id IS NOT NULL
ORDER BY g.id, h.id, lower(m.invitee_email), m.created_at
ON CONFLICT (group_id, household_profile_id, lower(invitee_email)) WHERE status IN ('pending','active')
DO UPDATE SET member_user_id=EXCLUDED.member_user_id, role=EXCLUDED.role,
  status='active', token_hash=NULL, accepted_at=COALESCE(EXCLUDED.accepted_at, now());

-- Active household members can view the complete care record for each profile.
INSERT INTO public.care_group_consents(group_id, household_profile_id, scope, allowed, updated_by)
SELECT DISTINCT g.id, h.id, s.scope, true, m.invited_by
FROM public.care_groups g
JOIN public.household_profiles h ON h.household_user_id=g.owner_user_id
JOIN public.care_group_members m ON m.group_id=g.id AND m.status='active'
CROSS JOIN (VALUES ('schedule'),('confirmations'),('stock'),('appointments'),('records')) AS s(scope)
ON CONFLICT (group_id, household_profile_id, scope)
DO UPDATE SET allowed=true, updated_by=EXCLUDED.updated_by, updated_at=now();

-- New patient profiles automatically join the same household access circle.
CREATE OR REPLACE FUNCTION public.add_household_profile_to_care_circle()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.care_groups(owner_user_id)
  VALUES (NEW.household_user_id)
  ON CONFLICT (owner_user_id) DO NOTHING;

  INSERT INTO public.care_group_members(
    group_id, household_profile_id, invitee_email, invited_by, member_user_id,
    role, status, token_hash, expires_at, accepted_at
  )
  SELECT DISTINCT ON (g.id, lower(m.invitee_email)) g.id, NEW.id, m.invitee_email, m.invited_by, m.member_user_id,
    m.role, 'active', NULL, m.expires_at, m.accepted_at
  FROM public.care_groups g
  JOIN public.care_group_members m ON m.group_id=g.id AND m.status='active'
  WHERE g.owner_user_id=NEW.household_user_id
  ORDER BY g.id, lower(m.invitee_email), m.created_at
  ON CONFLICT (group_id, household_profile_id, lower(invitee_email)) WHERE status IN ('pending','active')
  DO UPDATE SET member_user_id=EXCLUDED.member_user_id, role=EXCLUDED.role,
    status='active', token_hash=NULL, accepted_at=EXCLUDED.accepted_at;

  INSERT INTO public.care_group_consents(group_id, household_profile_id, scope, allowed, updated_by)
  SELECT DISTINCT g.id, NEW.id, s.scope, true, m.invited_by
  FROM public.care_groups g
  JOIN public.care_group_members m ON m.group_id=g.id AND m.status='active'
  CROSS JOIN (VALUES ('schedule'),('confirmations'),('stock'),('appointments'),('records')) AS s(scope)
  WHERE g.owner_user_id=NEW.household_user_id
  ON CONFLICT (group_id, household_profile_id, scope)
  DO UPDATE SET allowed=true, updated_by=EXCLUDED.updated_by, updated_at=now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS household_profile_care_circle_access ON public.household_profiles;
CREATE TRIGGER household_profile_care_circle_access
AFTER INSERT ON public.household_profiles
FOR EACH ROW EXECUTE FUNCTION public.add_household_profile_to_care_circle();
