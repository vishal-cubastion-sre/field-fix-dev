-- PUT /api/users/:id requires MANAGE_USERS FULL; ADMIN was incorrectly left at READ in some DBs.
UPDATE role_permissions rp
SET access = 'FULL', updated_at = NOW()
FROM roles r
WHERE rp.role_id = r.id
  AND r.code = 'ADMIN'
  AND rp.module_key IN ('USER_MANAGEMENT', 'MANAGE_USERS')
  AND rp.access IS DISTINCT FROM 'FULL';
