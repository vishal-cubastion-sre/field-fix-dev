-- Migration: Create GD_CATEGORIES table

CREATE TABLE IF NOT EXISTS gd_categories (
  category_id SERIAL PRIMARY KEY,
  category_code VARCHAR(50) NOT NULL UNIQUE,
  category_name VARCHAR(100) NOT NULL,
  applicable_business VARCHAR(100) NULL,
  is_active BOOLEAN DEFAULT TRUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  created_by INTEGER NOT NULL,
  updated_at TIMESTAMPTZ,
  updated_by INTEGER,
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_gd_categories_category_code ON gd_categories(category_code);
CREATE INDEX IF NOT EXISTS idx_gd_categories_is_active ON gd_categories(is_active);
CREATE INDEX IF NOT EXISTS idx_gd_categories_created_by ON gd_categories(created_by);
CREATE INDEX IF NOT EXISTS idx_gd_categories_updated_by ON gd_categories(updated_by);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('034_create_gd_categories_table')
ON CONFLICT (version) DO NOTHING;

