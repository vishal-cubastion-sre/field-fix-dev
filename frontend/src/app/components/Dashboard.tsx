import { UserRole } from "../App";
import { QMDashboard } from "./dashboard/QMDashboard";
import { AdminDashboard } from "./dashboard/AdminDashboard";
import { CSHQDashboard } from "./cshq";
import { RODashboard } from "./ro";
import { GDDashboard } from "./gd";
import type { FieldFixPagedScope } from "../../hooks/useFieldFixPagedQuery";

export type DashboardKind = "qm" | "cs" | "ro" | "gd" | "admin";

interface DashboardProps {
  listScope: FieldFixPagedScope;
  userRole: UserRole;
  onNavigate: (view: string) => void;
  roRegionId?: string | null;
  gdCountry?: string | null;
  userDisplayName?: string;
  roleLabel?: string;
  dashboardKind?: DashboardKind;
  legacyLayout?: boolean;
}

type DashboardBaseProps = Omit<DashboardProps, "dashboardKind" | "legacyLayout" | "userRole">;

function buildListScope(
  userRole: UserRole,
  props: DashboardBaseProps,
): FieldFixPagedScope {
  return {
    portalRole: userRole,
    roRegionId: userRole === "ro" ? props.roRegionId ?? null : null,
    gdCountry: userRole === "gd" ? props.gdCountry ?? null : null,
  };
}

function legacyLayoutForRole(userRole: UserRole, props: DashboardBaseProps) {
  const listScope = buildListScope(userRole, props);
  const { onNavigate, userDisplayName, roleLabel } = props;
  switch (userRole) {
    case "creator":
      return (
        <QMDashboard
          listScope={listScope}
          onNavigate={onNavigate}
          userDisplayName={userDisplayName}
          roleLabel={roleLabel}
        />
      );
    case "cshq":
    case "cs_approver":
      return (
        <CSHQDashboard
          listScope={listScope}
          onNavigate={onNavigate}
          userDisplayName={userDisplayName}
          roleLabel={roleLabel}
        />
      );
    case "ro":
      return (
        <RODashboard
          listScope={listScope}
          onNavigate={onNavigate}
          userDisplayName={userDisplayName}
          roleLabel={roleLabel}
        />
      );
    case "gd":
      return (
        <GDDashboard
          listScope={listScope}
          onNavigate={onNavigate}
          userDisplayName={userDisplayName}
          roleLabel={roleLabel}
        />
      );
    case "approver":
    case "admin":
      return (
        <QMDashboard
          listScope={listScope}
          onNavigate={onNavigate}
          userDisplayName={userDisplayName}
          roleLabel={roleLabel}
        />
      );
    default:
      return (
        <QMDashboard
          listScope={listScope}
          onNavigate={onNavigate}
          userDisplayName={userDisplayName}
          roleLabel={roleLabel}
        />
      );
  }
}

function defaultKindForUserRole(userRole: UserRole): DashboardKind {
  switch (userRole) {
    case "admin":
      return "admin";
    case "cshq":
    case "cs_approver":
      return "cs";
    case "ro":
      return "ro";
    case "gd":
      return "gd";
    default:
      return "qm";
  }
}

function renderByKind(kind: DashboardKind, userRole: UserRole, props: DashboardBaseProps) {
  const listScope = buildListScope(userRole, props);
  const { onNavigate, userDisplayName, roleLabel } = props;
  switch (kind) {
    case "admin":
      return (
        <AdminDashboard
          listScope={listScope}
          onNavigate={onNavigate}
          userDisplayName={userDisplayName}
          roleLabel={roleLabel}
        />
      );
    case "qm":
      return (
        <QMDashboard
          listScope={listScope}
          onNavigate={onNavigate}
          userDisplayName={userDisplayName}
          roleLabel={roleLabel}
        />
      );
    case "cs":
      return (
        <CSHQDashboard
          listScope={listScope}
          onNavigate={onNavigate}
          userDisplayName={userDisplayName}
          roleLabel={roleLabel}
        />
      );
    case "ro":
      return (
        <RODashboard
          listScope={listScope}
          onNavigate={onNavigate}
          userDisplayName={userDisplayName}
          roleLabel={roleLabel}
        />
      );
    case "gd":
      return (
        <GDDashboard
          listScope={listScope}
          onNavigate={onNavigate}
          userDisplayName={userDisplayName}
          roleLabel={roleLabel}
        />
      );
    default:
      return (
        <QMDashboard
          listScope={listScope}
          onNavigate={onNavigate}
          userDisplayName={userDisplayName}
          roleLabel={roleLabel}
        />
      );
  }
}

export function Dashboard({
  listScope,
  userRole,
  onNavigate,
  roRegionId,
  gdCountry,
  userDisplayName,
  roleLabel,
  dashboardKind,
  legacyLayout,
}: DashboardProps) {
  const baseProps = {
    listScope,
    onNavigate,
    roRegionId,
    gdCountry,
    userDisplayName,
    roleLabel,
  };

  if (legacyLayout) {
    return legacyLayoutForRole(userRole, baseProps);
  }

  const kind = dashboardKind ?? defaultKindForUserRole(userRole);
  return renderByKind(kind, userRole, baseProps);
}
