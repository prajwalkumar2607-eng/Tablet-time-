-- Caregivers are invited to a specific patient's profile and sharing scope.
ALTER TABLE public.care_group_members ADD COLUMN IF NOT EXISTS household_profile_id uuid;
UPDATE public.care_group_members m SET household_profile_id=h.id
FROM public.care_groups g JOIN public.household_profiles h ON h.household_user_id=g.owner_user_id AND h.is_primary
WHERE m.group_id=g.id AND m.household_profile_id IS NULL;
ALTER TABLE public.care_group_members ALTER COLUMN household_profile_id SET NOT NULL;
ALTER TABLE public.care_group_members ADD CONSTRAINT care_group_members_profile_fk FOREIGN KEY(household_profile_id) REFERENCES public.household_profiles(id) ON DELETE CASCADE;

ALTER TABLE public.care_group_consents ADD COLUMN IF NOT EXISTS household_profile_id uuid;
UPDATE public.care_group_consents c SET household_profile_id=h.id
FROM public.care_groups g JOIN public.household_profiles h ON h.household_user_id=g.owner_user_id AND h.is_primary
WHERE c.group_id=g.id AND c.household_profile_id IS NULL;
ALTER TABLE public.care_group_consents ALTER COLUMN household_profile_id SET NOT NULL;
ALTER TABLE public.care_group_consents ADD CONSTRAINT care_group_consents_profile_fk FOREIGN KEY(household_profile_id) REFERENCES public.household_profiles(id) ON DELETE CASCADE;
ALTER TABLE public.care_group_consents DROP CONSTRAINT IF EXISTS care_group_consents_pkey;
ALTER TABLE public.care_group_consents ADD CONSTRAINT care_group_consents_pkey PRIMARY KEY(group_id,household_profile_id,scope);

CREATE INDEX IF NOT EXISTS care_group_member_profile_idx ON public.care_group_members(household_profile_id,status);
DROP INDEX IF EXISTS public.care_group_member_email_active_uidx;
CREATE UNIQUE INDEX care_group_member_email_active_uidx
  ON public.care_group_members(group_id,household_profile_id,lower(invitee_email)) WHERE status IN ('pending','active');

CREATE OR REPLACE FUNCTION public.log_care_circle_activity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id uuid; profile_id uuid; activity_type text;
BEGIN
  SELECT owner_user_id INTO owner_id FROM public.care_groups WHERE id=NEW.group_id;
  profile_id:=NEW.household_profile_id;
  IF TG_TABLE_NAME='care_group_members' THEN
    activity_type:=CASE WHEN TG_OP='INSERT' THEN 'caregiver_invited' WHEN OLD.status IS DISTINCT FROM NEW.status AND NEW.status='active' THEN 'caregiver_joined' WHEN OLD.status IS DISTINCT FROM NEW.status AND NEW.status='revoked' THEN 'caregiver_revoked' ELSE NULL END;
    IF activity_type IS NULL THEN RETURN NEW; END IF;
    INSERT INTO public.care_activity_events(patient_user_id,household_profile_id,actor_user_id,event_type,scope,metadata)
      VALUES(owner_id,profile_id,CASE WHEN activity_type='caregiver_joined' THEN NEW.member_user_id ELSE owner_id END,activity_type,'owner',jsonb_build_object('role',NEW.role));
  ELSE
    IF TG_OP='UPDATE' AND OLD.allowed IS NOT DISTINCT FROM NEW.allowed THEN RETURN NEW; END IF;
    INSERT INTO public.care_activity_events(patient_user_id,household_profile_id,actor_user_id,event_type,scope,metadata)
      VALUES(owner_id,profile_id,NEW.updated_by,'sharing_changed','owner',jsonb_build_object('sharing_scope',NEW.scope,'allowed',NEW.allowed));
  END IF;
  RETURN NEW;
END; $$;
