-- Review-only draft: remove a room membership without rewriting application history.
BEGIN;

CREATE FUNCTION public.remove_own_room_member(p_room_id uuid, p_membership_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL OR public.current_user_is_brac_eligible() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'verified BRAC University email required' USING ERRCODE = '42501';
  END IF;

  -- Serialize against acceptance and owner capacity changes. Do not lock applications:
  -- acceptance already locks application -> room, and history is never changed here.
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
    AND application.id = membership.application_id
    AND application.room_id = membership.room_id
    AND application.applicant_user_id = membership.user_id
    AND application.status = 'accepted';

  -- A retry, missing membership or mismatched room cannot remove another record.
  IF NOT FOUND THEN
    RAISE EXCEPTION 'room member is unavailable' USING ERRCODE = 'P0002';
  END IF;
  -- Fullness is derived from memberships; preserve deliberately closed rooms.
END;
$$;

ALTER FUNCTION public.remove_own_room_member(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.remove_own_room_member(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.remove_own_room_member(uuid, uuid) TO authenticated;

COMMIT;
