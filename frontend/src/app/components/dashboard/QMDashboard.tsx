import { AdminDashboard } from "./AdminDashboard";
import type { FieldFixPagedScope } from "../../../hooks/useFieldFixPagedQuery";

interface QMDashboardProps {
  listScope: FieldFixPagedScope;
  onNavigate: (view: string) => void;
  userDisplayName?: string;
  roleLabel?: string;
}

export function QMDashboard({
  listScope,
  onNavigate,
  userDisplayName = "User",
  roleLabel = "QM",
}: QMDashboardProps) {
  return (
    <AdminDashboard
      listScope={listScope}
      onNavigate={onNavigate}
      userDisplayName={userDisplayName}
      roleLabel={roleLabel}
    />
  );
}
