/*
  # Per-region multi-file uploads + QM additional cascade

  Adds:
  - `region_id` column on `field_fix_documents` (nullable; NULL means
    field-fix-wide / QM-stage; non-null means per-region attachment).
  - Two new `document_type` values:
      * `qm_additional`     - QM creator additional uploads (region_id IS NULL)
      * `region_additional` - CS-HQ / CS Approver per-region uploads
                              (region_id IS NOT NULL)
  - Composite index for fast lookups by (field_fix_id, region_id, document_type).

  The legacy single-slot unique index from migration 041 is preserved -
  it only constrains `qm_document` / `region_document`, so `qm_additional`
  and `region_additional` rows can be appended freely (multi-file).
*/

ALTER TABLE field_fix_documents
  ADD COLUMN IF NOT EXISTS region_id UUID NULL REFERENCES regions(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'field_fix_documents_document_type_check'
      AND table_name = 'field_fix_documents'
  ) THEN
    ALTER TABLE field_fix_documents
      DROP CONSTRAINT field_fix_documents_document_type_check;
  END IF;
END $$;

ALTER TABLE field_fix_documents
  ADD CONSTRAINT field_fix_documents_document_type_check
  CHECK (document_type IN (
    'cover_letter',
    'work_order',
    'vin_list',
    'qm_document',
    'region_document',
    'qm_additional',
    'region_additional',
    'other'
  ));

CREATE INDEX IF NOT EXISTS idx_field_fix_documents_ff_region_type
  ON field_fix_documents (field_fix_id, region_id, document_type);

INSERT INTO schema_migrations (version)
SELECT '074_field_fix_documents_region_id'
WHERE NOT EXISTS (
  SELECT 1 FROM schema_migrations WHERE version = '074_field_fix_documents_region_id'
);
