CREATE TABLE public.service_credentials (
 user_id uuid PRIMARY KEY,
 pin_hash text NOT NULL DEFAULT extensions.crypt('1234', extensions.gen_salt('bf', 10)),
 changed_at timestamptz
);
GRANT ALL ON public.service_credentials TO service_role;
ALTER TABLE public.service_credentials ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.verify_service_pin(_pin text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE saved text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'technician') THEN
  RAISE EXCEPTION 'Technician authorization required.';
 END IF;
 IF _pin IS NULL OR _pin !~ '^[0-9]{4,12}$' THEN RETURN false; END IF;
 INSERT INTO public.service_credentials(user_id) VALUES (auth.uid()) ON CONFLICT DO NOTHING;
 SELECT pin_hash INTO saved FROM public.service_credentials WHERE user_id = auth.uid();
 RETURN saved = extensions.crypt(_pin, saved);
END;
$$;
REVOKE ALL ON FUNCTION public.verify_service_pin(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_service_pin(text) TO authenticated;
CREATE OR REPLACE FUNCTION public.change_service_pin(_current_pin text, _new_pin text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
 IF NOT public.verify_service_pin(_current_pin) THEN RAISE EXCEPTION 'Current service PIN is incorrect.'; END IF;
 IF _new_pin IS NULL OR _new_pin !~ '^[0-9]{4,12}$' THEN RAISE EXCEPTION 'Use 4 to 12 digits for the new PIN.'; END IF;
 UPDATE public.service_credentials SET pin_hash = extensions.crypt(_new_pin, extensions.gen_salt('bf', 10)), changed_at = now() WHERE user_id = auth.uid();
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.change_service_pin(text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_service_pin(text,text) TO authenticated;
COMMENT ON TABLE public.service_credentials IS 'Private per-technician service PIN hashes. Default applies only when credentials are first created; no fallback after change.';