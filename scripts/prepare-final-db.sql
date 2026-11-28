DO $$
DECLARE
  t text;
  n bigint;
  tables text[] := ARRAY[
    'booking_segments','booking_status_history','bookings','invoices','passengers','password_resets',
    'payment_methods','payments','qr_codes','tickets','user_devices','user_sessions','users',
    'wallet_transactions','wallets','user_roles','user_notification_settings','ticket_validation_logs'
  ];
BEGIN
  CREATE SCHEMA IF NOT EXISTS legacy;
  FOREACH t IN ARRAY tables LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
      IF n > 0 THEN
        RAISE EXCEPTION 'public.% has % rows - not moving it, check it first', t, n;
      END IF;
    END IF;
  END LOOP;
  FOREACH t IN ARRAY tables LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I SET SCHEMA legacy', t);
      RAISE NOTICE 'moved % to legacy', t;
    END IF;
  END LOOP;
END $$;
