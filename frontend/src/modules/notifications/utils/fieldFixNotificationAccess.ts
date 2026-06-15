import type { UserRole } from "../../../app/App";

type HasPermission = (moduleKey: string, level: "read_only" | "full") => boolean;

const CS_PORTAL_ROLES: UserRole[] = ["cshq", "cs_approver"];
const DOWNSTREAM_PORTAL_ROLES: UserRole[] = ["ro", "gd"];

/** Field-fix campaign notifications: CS and RO create; GD views downstream. QM cannot access. */
export function canAccessFieldFixNotifications(userRole: UserRole, hasPermission: HasPermission): boolean {
  if (CS_PORTAL_ROLES.includes(userRole) || DOWNSTREAM_PORTAL_ROLES.includes(userRole)) {
    return true;
  }
  if (hasPermission("NOTIFICATION_CS", "read_only")) return true;
  if (hasPermission("NOTIFICATION_RC", "read_only")) return true;
  if (hasPermission("NOTIFICATION_GD", "read_only")) return true;
  return false;
}

/** CS and RO may create or send field-fix campaign notifications (CS → RO, RO → GD). */
export function canCreateFieldFixNotifications(userRole: UserRole, hasPermission: HasPermission): boolean {
  if (CS_PORTAL_ROLES.includes(userRole)) {
    return hasPermission("NOTIFICATION_CS", "full");
  }
  if (userRole === "ro") {
    return hasPermission("NOTIFICATION_RC", "full");
  }
  return false;
}
