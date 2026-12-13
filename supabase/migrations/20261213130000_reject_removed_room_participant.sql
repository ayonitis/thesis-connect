-- Review-only correction. Revoke acceptance, retain history, notify the participant.
BEGIN;
SET LOCAL lock_timeout = '2s';

-- Extend the existing event allowlist only. Existing rows, uniqueness, RLS,
-- recipient-only grants and Realtime publication are unchanged.
ALTER TABLE public.room_notifications
  DROP CONSTRAINT room_notifications_event_check;
ALTER TABLE public.room_notifications
  ADD CONSTRAINT room_notifications_event_check
  CHECK (event IN ('pending', 'accepted', 'rejected', 'removed'));

CREATE OR REPLACE FUNCTION public.remove_own_room_member(p_room_id uuid, p_membership_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_application_id uuid;
  v_applicant_user_id uuid;
BEGIN
  IF v_user IS NULL OR public.current_user_is_brac_eligible() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'verified BRAC University email required' USING ERRCODE = '42501';
  END IF;

  -- Discover the relationship without locking a membership before its application.
  SELECT membership.application_id, membership.user_id
  INTO v_application_id, v_applicant_user_id
  FROM public.room_memberships AS membership
  WHERE membership.id = p_membership_id
    AND membership.room_id = p_room_id
    AND membership.membership_role = 'member'
    AND membership.user_id <> v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'room member is unavailable' USING ERRCODE = 'P0002';
  END IF;

  -- Match decide_room_application: application first, then room.
  -- Revalidate the discovered relationship under the exact application lock.
  PERFORM 1
  FROM public.room_join_applications AS application
  JOIN public.room_memberships AS membership
    ON membership.application_id = application.id
  WHERE application.id = v_application_id
    AND application.room_id = p_room_id
    AND application.applicant_user_id = v_applicant_user_id
    AND application.status = 'accepted'
    AND membership.id = p_membership_id
    AND membership.room_id = application.room_id
    AND membership.user_id = application.applicant_user_id
    AND membership.user_id <> v_user
    AND membership.membership_role = 'member'
  FOR UPDATE OF application;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'accepted room application is unavailable' USING ERRCODE = 'P0002';
  END IF;

  PERFORM 1 FROM public.partner_rooms
  WHERE id = p_room_id AND host_user_id = v_user
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.room_memberships AS membership
  USING public.room_join_applications AS application
  WHERE membership.id = p_membership_id
    AND membership.room_id = p_room_id
    AND membership.membership_role = 'member'
    AND membership.user_id <> v_user
    AND membership.application_id = v_application_id
    AND membership.user_id = v_applicant_user_id
    AND application.id = membership.application_id
    AND application.room_id = membership.room_id
    AND application.applicant_user_id = membership.user_id
    AND application.status = 'accepted'
  RETURNING membership.application_id, membership.user_id
  INTO v_application_id, v_applicant_user_id;

  -- A retry, missing membership or mismatched room cannot remove another record.
  IF NOT FOUND THEN
    RAISE EXCEPTION 'room member is unavailable' USING ERRCODE = 'P0002';
  END IF;
  -- Retain the exact application and its dependent contact/notification history.
  UPDATE public.room_join_applications AS application
  SET status = 'rejected',
      decided_by = v_user,
      decided_at = now()
  WHERE application.id = v_application_id
    AND application.room_id = p_room_id
    AND application.applicant_user_id = v_applicant_user_id
    AND application.status = 'accepted';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'accepted room application is unavailable' USING ERRCODE = 'P0002';
  END IF;

  -- The existing application trigger handles pending decisions only; this distinct
  -- event explains revoked acceptance without changing ordinary rejection notices.
  INSERT INTO public.room_notifications (recipient_id, application_id, room_id, event)
  VALUES (v_applicant_user_id, v_application_id, p_room_id, 'removed');
  -- Notification failure must abort the call too; never suppress required errors.
  -- Fullness is derived from memberships; preserve deliberately closed rooms.
END;
$$;

ALTER FUNCTION public.remove_own_room_member(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.remove_own_room_member(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.remove_own_room_member(uuid, uuid) TO authenticated;

COMMIT;
