import type { UserRole } from "../../../app/App";

type HasPermission = (moduleKey: string, level: "read_only" | "full") => boolean;

const CS_PORTAL_ROLES: UserRole[] = ["cshq", "cs_approver"];
const DOWNSTREAM_PORTAL_ROLES: UserRole[] = ["ro", "gd"];

/** Field-fix campaign notifications: CS starts the flow; RO/GD can view downstream. QM cannot access. */
export function canAccessFieldFixNotifications(userRole: UserRole, hasPermission: HasPermission): boolean {
  if (CS_PORTAL_ROLES.includes(userRole) || DOWNSTREAM_PORTAL_ROLES.includes(userRole)) {
    return true;
  }
  if (hasPermission("NOTIFICATION_CS", "read_only")) return true;
  if (hasPermission("NOTIFICATION_RC", "read_only")) return true;
  if (hasPermission("NOTIFICATION_GD", "read_only")) return true;
  return false;
}

/** Only CS users may create or send field-fix campaign notifications. */
export function canCreateFieldFixNotifications(userRole: UserRole, hasPermission: HasPermission): boolean {
  if (!CS_PORTAL_ROLES.includes(userRole)) return false;
  return hasPermission("NOTIFICATION_CS", "full");
}
