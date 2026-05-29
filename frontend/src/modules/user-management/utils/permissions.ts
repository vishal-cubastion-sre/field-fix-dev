interface Permission {
  moduleKey: string;
  moduleName: string;
  access: 'FULL' | 'READ' | 'NONE';
}

export const hasPermission = (
  permissions: Permission[],
  moduleKey: string,
  requiredLevel: 'read_only' | 'full' = 'read_only'
): boolean => {
  const permission = permissions.find(p => p.moduleKey === moduleKey);
  
  if (!permission) {
    return false;
  }

  if (permission.access === 'NONE') {
    return false;
  }

  if (requiredLevel === 'read_only') {
    return permission.access === 'READ' || permission.access === 'FULL';
  }

  if (requiredLevel === 'full') {
    return permission.access === 'FULL';
  }

  return false;
};

