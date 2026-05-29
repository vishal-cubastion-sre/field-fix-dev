-- UI allows "Critical" (Create Field Fix); align DB check with frontend.
ALTER TABLE field_fixes DROP CONSTRAINT IF EXISTS field_fixes_severity_check;
ALTER TABLE field_fixes ADD CONSTRAINT field_fixes_severity_check
  CHECK (severity IN ('High', 'Medium', 'Low', 'Critical'));
