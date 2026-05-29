import { AdminDashboard } from "../dashboard/AdminDashboard";
import type { FieldFixPagedScope } from "../../../hooks/useFieldFixPagedQuery";

interface CSHQDashboardProps {
  listScope: FieldFixPagedScope;
  onNavigate: (view: string) => void;
  userDisplayName?: string;
  roleLabel?: string;
}

export function CSHQDashboard({
  listScope,
  onNavigate,
  userDisplayName = "User",
  roleLabel = "CS User",
}: CSHQDashboardProps) {
  return (
    <AdminDashboard
      listScope={listScope}
      onNavigate={onNavigate}
      userDisplayName={userDisplayName}
      roleLabel={roleLabel}
    />
  );
}
