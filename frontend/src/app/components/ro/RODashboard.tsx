import { AdminDashboard } from "../dashboard/AdminDashboard";
import type { FieldFixPagedScope } from "../../../hooks/useFieldFixPagedQuery";

interface RODashboardProps {
  listScope: FieldFixPagedScope;
  onNavigate: (view: string) => void;
  userDisplayName?: string;
  roleLabel?: string;
}

export function RODashboard({
  listScope,
  onNavigate,
  userDisplayName = "User",
  roleLabel = "RO User",
}: RODashboardProps) {
  return (
    <AdminDashboard
      listScope={listScope}
      onNavigate={onNavigate}
      userDisplayName={userDisplayName}
      roleLabel={roleLabel}
    />
  );
}
