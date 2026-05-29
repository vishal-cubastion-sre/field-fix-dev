-- field_fix_documents: align created_by with integer users; unique QM/region per field fix
ALTER TABLE field_fix_documents DROP CONSTRAINT IF EXISTS field_fix_documents_created_by_fkey;

ALTER TABLE field_fix_documents
  ALTER COLUMN created_by DROP NOT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'field_fix_documents'
      AND column_name = 'created_by' AND udt_name = 'uuid'
  ) THEN
    ALTER TABLE field_fix_documents
      ALTER COLUMN created_by TYPE INTEGER USING NULL;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'field_fix_documents_created_by_fkey'
  ) THEN
    ALTER TABLE field_fix_documents
      ADD CONSTRAINT field_fix_documents_created_by_fkey
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
  END IF;
END $$;

DROP INDEX IF EXISTS idx_field_fix_documents_ff_type_qm_region;

CREATE UNIQUE INDEX idx_field_fix_documents_ff_type_qm_region
  ON field_fix_documents (field_fix_id, document_type)
  WHERE document_type IN ('qm_document', 'region_document');

INSERT INTO schema_migrations (version)
SELECT '041_field_fix_documents_blob_support'
WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '041_field_fix_documents_blob_support');
