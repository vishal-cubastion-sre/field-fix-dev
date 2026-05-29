import { AdminDashboard } from "../dashboard/AdminDashboard";
import type { FieldFixPagedScope } from "../../../hooks/useFieldFixPagedQuery";

interface GDDashboardProps {
  listScope: FieldFixPagedScope;
  onNavigate: (view: string) => void;
  userDisplayName?: string;
  roleLabel?: string;
}

export function GDDashboard({
  listScope,
  onNavigate,
  userDisplayName = "User",
  roleLabel = "GD",
}: GDDashboardProps) {
  return (
    <AdminDashboard
      listScope={listScope}
      onNavigate={onNavigate}
      userDisplayName={userDisplayName}
      roleLabel={roleLabel}
    />
  );
}
