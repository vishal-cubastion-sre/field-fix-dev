#!/bin/bash
set -e

echo "Running database migrations..."

if [ -z "$DATABASE_URL" ]; then
  if [ -z "$PG_HOST" ] || [ -z "$PG_USER" ] || [ -z "$PG_PASSWORD" ] || [ -z "$PG_DATABASE" ]; then
    echo "Error: Database connection variables not set"
    echo "Required: DATABASE_URL or (PG_HOST, PG_USER, PG_PASSWORD, PG_DATABASE)"
    exit 1
  fi
  DATABASE_URL="postgresql://${PG_USER}:${PG_PASSWORD}@${PG_HOST}:${PG_PORT:-5432}/${PG_DATABASE}?sslmode=require"
fi

MIGRATIONS_DIR="$(dirname "$0")"

for migration_file in "$MIGRATIONS_DIR"/*.sql; do
  if [ -f "$migration_file" ]; then
    migration_name=$(basename "$migration_file" .sql)
    echo "Checking migration: $migration_name"

    check_result=$(psql "$DATABASE_URL" -t -c "SELECT version FROM schema_migrations WHERE version = '$migration_name'" 2>/dev/null || echo "")

    if [ -z "$(echo "$check_result" | tr -d '[:space:]')" ]; then
      echo "Applying migration: $migration_name"
      psql "$DATABASE_URL" -f "$migration_file"
      echo "Migration $migration_name applied successfully"
    else
      echo "Migration $migration_name already applied, skipping"
    fi
  fi
done

echo "All migrations completed successfully"
