-- Align notifications.user_id with users.id (INTEGER + FK) when the column was UUID.
-- Canonical schema: backend/migrations/035_create_notifications_table.sql (users.id is SERIAL = INTEGER).
-- If your users.id is BIGINT, edit this migration: use BIGINT instead of INTEGER for the new user_id column.
--
-- DESTRUCTIVE: TRUNCATEs all rows in public.notifications (legacy in-app inbox).
-- Back up first if you need to keep history. UUID user_id values cannot be cast to integers.
--
-- After apply: deploy restarts the server; NotificationModel column-type caches are cleared on boot (server.js).

DO $$
DECLARE
  fk_name TEXT;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'notifications'
  ) THEN
    RAISE NOTICE '045_align_notifications_user_id_integer: notifications table missing; skipping';
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'notifications'
      AND column_name = 'user_id'
      AND data_type = 'uuid'
  ) THEN
    RAISE NOTICE '045_align_notifications_user_id_integer: notifications.user_id is not uuid; skipping';
    RETURN;
  END IF;

  SELECT tc.constraint_name INTO fk_name
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_catalog = kcu.constraint_catalog
    AND tc.constraint_schema = kcu.constraint_schema
    AND tc.constraint_name = kcu.constraint_name
  WHERE tc.table_schema = 'public'
    AND tc.table_name = 'notifications'
    AND tc.constraint_type = 'FOREIGN KEY'
    AND kcu.column_name = 'user_id'
  LIMIT 1;

  IF fk_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT %I', fk_name);
  END IF;

  TRUNCATE TABLE public.notifications;

  ALTER TABLE public.notifications RENAME COLUMN user_id TO user_id_uuid;

  ALTER TABLE public.notifications ADD COLUMN user_id INTEGER;
  ALTER TABLE public.notifications ALTER COLUMN user_id SET NOT NULL;
  ALTER TABLE public.notifications
    ADD CONSTRAINT notifications_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

  ALTER TABLE public.notifications DROP COLUMN user_id_uuid;

  CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);
  CREATE INDEX IF NOT EXISTS idx_notifications_user_id_is_read ON public.notifications(user_id, is_read);
END $$;

INSERT INTO schema_migrations (version) VALUES ('045_align_notifications_user_id_integer')
ON CONFLICT (version) DO NOTHING;
