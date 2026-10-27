REVOKE ALL ON TABLE public.service_credentials FROM anon, authenticated;
GRANT ALL ON TABLE public.service_credentials TO service_role;
COMMENT ON FUNCTION public.verify_service_pin(text) IS 'Requires authenticated technician role; credential hashes cannot be selected through the Data API.';