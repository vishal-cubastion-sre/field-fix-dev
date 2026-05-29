-- Align legacy in-app notifications schema with NotificationModel usage.
-- Safe/idempotent patch for environments created from 035_create_notifications_table.sql.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'notifications'
  ) THEN
    RAISE NOTICE '048_align_notifications_legacy_columns: notifications table missing; skipping';
    RETURN;
  END IF;

  ALTER TABLE public.notifications
    ADD COLUMN IF NOT EXISTS field_fix_id UUID,
    ADD COLUMN IF NOT EXISTS link TEXT,
    ADD COLUMN IF NOT EXISTS priority VARCHAR(50),
    ADD COLUMN IF NOT EXISTS metadata JSONB,
    ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'notifications'
      AND column_name = 'data'
  ) THEN
    UPDATE public.notifications
    SET metadata = COALESCE(metadata, data, '{}'::jsonb)
    WHERE metadata IS NULL;
  END IF;

  UPDATE public.notifications
  SET metadata = '{}'::jsonb
  WHERE metadata IS NULL;

  ALTER TABLE public.notifications
    ALTER COLUMN metadata SET DEFAULT '{}'::jsonb;

  CREATE INDEX IF NOT EXISTS idx_notifications_field_fix_id
    ON public.notifications(field_fix_id);
END $$;

INSERT INTO schema_migrations (version) VALUES ('048_align_notifications_legacy_columns')
ON CONFLICT (version) DO NOTHING;
