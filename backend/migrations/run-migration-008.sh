#!/bin/bash

# Script to manually run migration 008
# This fixes the kit part number generation function

echo "Running migration 008 to fix kit part number generation..."

# Read database credentials from environment or use defaults
DB_HOST="${PG_HOST:-localhost}"
DB_PORT="${PG_PORT:-5432}"
DB_NAME="${PG_DATABASE:-FFP}"
DB_USER="${PG_USER:-postgres}"

# Check if migration already applied
CHECK_SQL="SELECT version FROM schema_migrations WHERE version = '008_fix_kit_part_generation';"

echo "Checking if migration 008 already applied..."
RESULT=$(PGPASSWORD=$PG_PASSWORD psql -h $DB_HOST -p $DB_PORT -U $DB_USER -d $DB_NAME -t -c "$CHECK_SQL" 2>&1)

if echo "$RESULT" | grep -q "008_fix_kit_part_generation"; then
  echo "✓ Migration 008 already applied"
  exit 0
fi

echo "Applying migration 008..."
PGPASSWORD=$PG_PASSWORD psql -h $DB_HOST -p $DB_PORT -U $DB_USER -d $DB_NAME -f "$(dirname "$0")/008_fix_kit_part_generation.sql"

if [ $? -eq 0 ]; then
  echo "✓ Migration 008 applied successfully"
  echo "Kit part number generation should now work correctly"
else
  echo "✗ Migration 008 failed"
  exit 1
fi
