import { useState, useEffect, useCallback, useMemo } from "react";
import { Routes, Route, Navigate, useNavigate, useParams, useLocation } from "react-router-dom";
import { api, DBFieldFix } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import ProtectedRoute from "../modules/user-management/components/ProtectedRoute";
import Login from "../modules/user-management/pages/Login";
import { authEntryRoute, isSsoEnabled } from "../lib/authEntry";
import ManageUsers from "../modules/user-management/pages/ManageUsers";
import ManageRoles from "../modules/user-management/pages/ManageRoles";
import DeactivatedUsers from "../modules/user-management/pages/DeactivatedUsers";
import ApiRegistryManagement from "../modules/user-management/pages/ApiRegistryManagement";
import { AppShell } from "./components/AppShell";
import { Dashboard } from "./components/Dashboard";
import { DashboardRedirect } from "./components/dashboard/DashboardRedirect";
import { ANY_DASHBOARD_PERMISSIONS } from "./lib/dashboardPermissions";
import { FieldFixListRoute } from "./components/field-fix/FieldFixListRoute";
import { CreateFieldFix } from "./components/CreateFieldFix";
import { FieldFixList } from "./components/FieldFixList";
import { FieldFixDetail } from "./components/FieldFixDetail";
import { CSHQFieldFixList, CSHQFieldFixDetail } from "./components/cshq";
import { ROFieldFixList, ROFieldFixDetail } from "./components/ro";
import { GDFieldFixList, GDFieldFixDetail } from "./components/gd";
import { CSApproverFieldFixDetail } from "./components/csapprover";
import { FieldFixNotificationsPage } from "./components/field-fix/FieldFixNotificationsPage";
import { VINSearch } from "./components/VINSearch";
import { UniversalSearch } from "./components/UniversalSearch";
import { UniversalSearchPage } from "./components/universalSearch/UniversalSearchPage";
import { CodeGenerationRoutes } from "./routes/codeGenerationRoutes";
import { ReportsGallery } from "./components/ReportsGallery";
import MasterModel from "../pages/MasterModel/MasterModel";
import Mapping from "../pages/Mapping/Mapping";
import FieldFixProgress from "../pages/FieldFixProgress/FieldFixProgress";
import SmartRedirect from "../modules/user-management/components/common/SmartRedirect";
import SmartHomeRedirect from "../modules/user-management/components/common/SmartHomeRedirect";
import Notifications from "../modules/notifications/pages/Notifications";
import NotificationDetail from "../modules/notifications/pages/NotificationDetail";
import { useFieldFixDetailById } from "../hooks/useFieldFixDetailById";
import { parseVinValidationState, type VinValidationState } from "./lib/vinValidationSummary";
import TemplateMasterPage from "./components/admin/TemplateMasterPage";
import NotificationRecipientPage from "./components/admin/NotificationRecipientPage";
import WscBucketMasterPage from "./components/admin/WscBucketMasterPage";

export type UserRole = "creator" | "fa_staff" | "pst_l4" | "qm_l4" | "qm_l3" | "approver" | "cs_approver" | "cshq" | "gd" | "ro" | "admin";

/** Map backend role code to app UserRole for dashboard/list routing */
function deriveUserRole(
  user: { roles?: Array<{ code: string }> } | null,
  selectedRoleCode: string | null
): UserRole {
  if (!user?.roles?.length) return "creator";
  const rawCode = selectedRoleCode || user.roles[0]?.code || "";
  // Normalize code: uppercase and convert spaces to underscores for robustness
  const code = rawCode.toUpperCase().replace(/\s+/g, '_');
  const map: Record<string, UserRole> = {
    ADMIN: "admin",
    CREATOR_QM: "creator",
    PST_L4_APPROVER: "pst_l4",
    QM_L4_APPROVER: "qm_l4",
    QM_L3_APPROVER: "qm_l3",
    CS_HQ_USER: "cshq",
    CS_APPROVER: "cs_approver",
    RC_USER: "ro",
    GD_USER: "gd",
    FIELD_FIX_VIEWER: "creator",
    // Legacy codes (if still in DB)
    APPROVER_L4: "qm_l4",
    CSHQ: "cshq",
    RC: "ro",
    GD: "gd",
    READ_ONLY: "creator",
  };
  return map[code] ?? "creator";
}

export interface FieldFix {
  id: string;
  name: string;
  qmCode: string;
  wscCode?: string;
  kitPartNumber?: string;
  mftbcAccountingOrder?: string;
  manufacturerKey?: string;
  qmReleaseDate: string;
  targetDate: string;
  totalVINs: number;
  completedVINs: number;
  campaignType: "Service" | "Recall" | "Fix Before Registration";
  severity: "High" | "Medium" | "Low";
  status: "draft" | "pending_fa_staff" | "pending_pst_l4" | "pending_qm_l4" | "pending_qm_l3" | "pending_cshq" | "pending_cs_approval" | "pending_rc" | "pending_gd" | "released" | "hold" | "archived" | "returned" | "returned_to_creator";
  regionId?: string;
  countryId?: string;
  regionCenter?: string;
  laborHours: number;
  vehicleCategory: string;
  vehicleModelId?: string;
  aggregateId?: string;
  aggregate: string;
  subAggregateId?: string;
  subAggregate: string;
  pqrTrpNumber?: string;
  partsNotApplicable: boolean;
  partsProgress: number;
  claimSubmission: number;
  version: string;
  remarks?: string;
  reasonForReturn?: string;
  vehicleModelName?: string;
  workDescription?: string;
  workSummary?: string;
  budgetAllocated?: number;
  /** Planned cost breakdown (QM / CS review) */
  plannedOemPartsCost?: number;
  plannedLabourCost?: number;
  plannedServicesCost?: number;
  plannedNonOemCost?: number;
  plannedJimuhiCost?: number;
  cftNumber?: string;
  cftType?: string;
  regionCode?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
  procedures?: any[];
  vinRows?: any[];
  /** Falcon sync state when provided by API; UI defaults by status if omitted */
  falconSynced?: boolean;
  csReleaseDate?: string;
  countryName?: string;
  /** True after CS Approver approves; required before CS-HQ can Release to RO */
  csApproverSignedOff?: boolean;
  /** Regions with at least one VIN (persisted country→region on VIN rows) */
  vinAffectedRegionIds?: string[];
  /** Overrides for document generation (JSONB column) */
  csOverrides?: Record<string, string>;
  /** RO-selected countries when releasing to GD (subset of VIN markets). */
  gdReleaseCountries?: string[];
  /** Legacy extra emails from older RO → GD releases; new releases are country-based only. */
  gdReleaseExternalEmails?: string[];
  /** RO: this field fix has been released to RO for at least one in-scope WSC region (see region releases). */
  roRegionReleasedToScope?: boolean;
  /** RO detail: workflow status for the selected RC region scope. */
  rcRegionScopedStatus?: FieldFix["status"];
  /** RO detail/list: true when the scoped region has released to GD. */
  rcRegionReleasedToGd?: boolean;
  rcRegionReleasedToGdAt?: string;
  rcRegionReleasedToGdBy?: string;
  /** FF-wide: at least one region has been released to RO. */
  anyRegionReleasedToRo?: boolean;
  /** FF-wide: at least one GD country has been selected/released. */
  anyGdCountryReleased?: boolean;
  /** FF-wide: distinct count of regions with a `released_to_rc_at` row. */
  releasedRegionCount?: number;
  /** FF-wide: distinct count of regions impacted by this field fix's VINs. */
  affectedRegionCount?: number;
  /** FF-wide: true when every impacted region has been released to RO. */
  allRegionsReleasedToRo?: boolean;
  /** Persisted VIN list validation result from create/submit (JSONB). */
  vinValidationState?: VinValidationState;
}

export type { VinValidationState, VinValidationSummary } from "./lib/vinValidationSummary";

interface FieldFixRouteAccess {
  path: string;
  permission: string;
}

function getFieldFixRouteAccessOrder(userRole: UserRole): FieldFixRouteAccess[] {
  switch (userRole) {
    case "cshq":
      return [
        { path: "/approvals", permission: "NEW_FIELD_FIX_FROM_QM" },
        { path: "/cshq/in-progress", permission: "READY_TO_RELEASE" },
        { path: "/released", permission: "RELEASED_FIELD_FIX" },
        { path: "/hold", permission: "ON_HOLD_FIELD_FIX" },
        { path: "/archived", permission: "ARCHIVED_FIELD_FIX" },
      ];
    case "ro":
      return [
        { path: "/field-fixes", permission: "FIELD_FIX_LIMITED_TO_RC" },
        { path: "/approvals", permission: "NEW_FIELD_FIX_FROM_CSHQ" },
        { path: "/released", permission: "RELEASED_FIELD_FIX_TO_GD" },
        { path: "/hold", permission: "ON_HOLD_FIELD_FIX" },
        { path: "/archived", permission: "ARCHIVED_FIELD_FIX" },
      ];
    case "gd":
      return [
        { path: "/field-fixes", permission: "FIELD_FIX" },
        { path: "/approvals", permission: "FIELD_FIX" },
        { path: "/released", permission: "RELEASED_FIELD_FIX" },
        { path: "/hold", permission: "ON_HOLD_FIELD_FIX" },
        { path: "/archived", permission: "ARCHIVED_FIELD_FIX" },
      ];
    default:
      return [
        { path: "/create", permission: "CREATE_NEW_FIELD_FIX" },
        { path: "/drafts", permission: "SAVED_FIELD_FIX" },
        { path: "/approvals", permission: "PENDING_FOR_APPROVAL" },
        { path: "/returned", permission: "RETURNED_FIELD_FIX" },
        { path: "/archived", permission: "ARCHIVED_FIELD_FIX" },
        { path: "/released", permission: "RELEASED_FIELD_FIX" },
        { path: "/hold", permission: "ON_HOLD_FIELD_FIX" },
      ];
  }
}

function getApprovalsPermission(userRole: UserRole): string {
  switch (userRole) {
    case "cshq":
      return "NEW_FIELD_FIX_FROM_QM";
    case "ro":
      return "NEW_FIELD_FIX_FROM_CSHQ";
    case "gd":
      return "FIELD_FIX";
    default:
      return "PENDING_FOR_APPROVAL";
  }
}

function getReleasedPermission(userRole: UserRole): string {
  return userRole === "ro" ? "RELEASED_FIELD_FIX_TO_GD" : "RELEASED_FIELD_FIX";
}

export function mapDbToFieldFix(db: DBFieldFix): FieldFix {
  return {
    id: db.id,
    name: db.name,
    qmCode: db.ff_qm_code_number || "",
    wscCode: (db.scoped_wsc_codes ?? db.wsc_code) || undefined,
    kitPartNumber: db.kit_part_number || undefined,
    mftbcAccountingOrder: db.mftbc_accounting_order || undefined,
    manufacturerKey: db.manufacturer_key || undefined,
    qmReleaseDate: db.qm_release_date || "",
    targetDate: db.target_end_date || "",
    totalVINs: (db.scoped_total_vins ?? db.total_vins) || 0,
    completedVINs: (db.scoped_completed_vins ?? db.completed_vins) || 0,
    campaignType: db.campaign_type,
    severity: db.severity,
    status: db.status as FieldFix["status"],
    regionId: db.region_id || undefined,
    countryId: db.country_id || undefined,
    regionCenter: (db.scoped_region_name ?? db.region_name) || undefined,
    laborHours: Number(db.labor_hours) || 0,
    vehicleCategory: db.vehicle_model_category || "Truck",
    vehicleModelId: db.vehicle_model_id || undefined,
    aggregateId: db.aggregate_id || undefined,
    aggregate: db.aggregate_name || "",
    subAggregateId: db.sub_aggregate_id || undefined,
    subAggregate: db.sub_aggregate_name || "",
    pqrTrpNumber: db.pqr_trp_number || undefined,
    partsNotApplicable: db.parts_not_applicable,
    partsProgress: 0, // TODO: compute from parts API when available
    claimSubmission: 0, // TODO: compute from claims API when available
    version: db.version,
    remarks: db.remarks || undefined,
    reasonForReturn: db.reason_for_return || undefined,
    vehicleModelName: db.vehicle_model_name || undefined,
    workDescription: db.work_description || undefined,
    workSummary: db.work_summary || undefined,
    budgetAllocated: db.budget_allocated,
    plannedOemPartsCost: db.planned_oem_parts_cost ?? undefined,
    plannedLabourCost: db.planned_labour_cost ?? undefined,
    plannedServicesCost: db.planned_services_cost ?? undefined,
    plannedNonOemCost: db.planned_non_oem_cost ?? undefined,
    plannedJimuhiCost: db.planned_jimuhi_cost ?? undefined,
    cftNumber: db.cft_number || undefined,
    cftType: db.cft_type || undefined,
    regionCode: db.region_code || undefined,
    createdAt: db.created_at,
    updatedAt: db.updated_at,
    procedures: db.procedures,
    vinRows: db.vins,
    falconSynced: db.falcon_synced ?? undefined,
    csReleaseDate: db.cs_release_date ?? undefined,
    countryName: db.scoped_country_name ?? db.country_name ?? undefined,
    csApproverSignedOff: db.cs_approver_signed_off === true,
    vinAffectedRegionIds: Array.isArray(db.vin_affected_region_ids) ? db.vin_affected_region_ids : undefined,
    csOverrides: db.cs_overrides && typeof db.cs_overrides === 'object' ? db.cs_overrides : undefined,
    gdReleaseCountries: Array.isArray(db.gd_release_countries) ? db.gd_release_countries : undefined,
    gdReleaseExternalEmails: Array.isArray(db.gd_release_external_emails)
      ? db.gd_release_external_emails
      : undefined,
    roRegionReleasedToScope: Boolean(db.rc_region_released_to_scope),
    rcRegionScopedStatus: db.rc_region_scoped_status
      ? (db.rc_region_scoped_status as FieldFix["status"])
      : db.rc_region_released_to_gd
        ? "pending_gd"
        : db.rc_region_released_to_scope
          ? "pending_rc"
          : undefined,
    rcRegionReleasedToGd: db.rc_region_released_to_gd === true,
    rcRegionReleasedToGdAt: db.rc_region_released_to_gd_at ?? undefined,
    rcRegionReleasedToGdBy: db.rc_region_released_to_gd_by ?? undefined,
    anyRegionReleasedToRo: Boolean(db.any_region_released_to_ro),
    anyGdCountryReleased: Boolean(db.any_gd_country_released),
    releasedRegionCount:
      typeof db.released_region_count === "number" ? db.released_region_count : undefined,
    affectedRegionCount:
      typeof db.affected_region_count === "number" ? db.affected_region_count : undefined,
    allRegionsReleasedToRo: Boolean(db.all_regions_released_to_ro),
    vinValidationState: parseVinValidationState(db.vin_validation_state),
  };
}

function useFieldFixBack(defaultPath = "/field-fixes") {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(() => {
    const returnTo = (location.state as { returnTo?: string } | null)?.returnTo;
    const detailMatch = location.pathname.match(/^\/field-fixes\/([^/]+)/);

    if (detailMatch) {
      if (location.pathname.includes("/notifications")) {
        navigate(`/field-fixes/${detailMatch[1]}`);
        return;
      }
      navigate(defaultPath);
      return;
    }

    const fieldFixModuleReturn =
      returnTo &&
      (returnTo.startsWith("/field-fixes") ||
        returnTo.startsWith("/create") ||
        returnTo.startsWith("/universal-search"));
    if (fieldFixModuleReturn) {
      navigate(returnTo);
      return;
    }

    navigate(defaultPath);
  }, [navigate, location, defaultPath]);
}

function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, logout, user, selectedRole, loading: authLoading, hasPermission } = useAuth();
  const userRole = useMemo(() => deriveUserRole(user, selectedRole), [user, selectedRole]);
  const dashboardRoleLabel = useMemo(() => {
    const r = user?.roles?.find((x: { code: string }) => x.code === selectedRole);
    return r?.name ?? userRole.replace(/_/g, " ").toUpperCase();
  }, [user, selectedRole, userRole]);
  const [roRegionId, setRORegionId] = useState<string | null>(null);
  const [gdCountry, setGdCountry] = useState<string | null>(null);
  const [fieldFixes, setFieldFixes] = useState<FieldFix[]>([]);
  const [loading, setLoading] = useState(true);
  const fieldFixRouteAccess = useMemo(() => getFieldFixRouteAccessOrder(userRole), [userRole]);
  const firstAccessibleFieldFixPath = useMemo(() => {
    for (const route of fieldFixRouteAccess) {
      if (hasPermission(route.permission, "read_only")) {
        return route.path;
      }
    }
    return null;
  }, [fieldFixRouteAccess, hasPermission]);


  async function fetchFieldFixes() {
    setLoading(true);
    try {
      const roRegion = userRole === "ro" ? roRegionId || undefined : undefined;
      const gd = userRole === "gd" ? gdCountry || undefined : undefined;
      const data = await api.fieldFixes.getAll(roRegion, gd, userRole);
      setFieldFixes(data.map(mapDbToFieldFix));
    } catch (error) {
      console.error("Error fetching field fixes:", error);
    }
    setLoading(false);
  }

  const handleSaveFieldFix = async (fieldFix: FieldFix) => {
    setFieldFixes([fieldFix, ...fieldFixes]);
    navigate("/field-fixes");
    await fetchFieldFixes();
  };

  const statusUpdateHandler = async (id: string, newStatus: FieldFix["status"], remarks?: string) => {
    try {
      await api.fieldFixes.update(id, { status: newStatus, remarks });
      setFieldFixes(prev => prev.map((ff: FieldFix) => ff.id === id ? { ...ff, status: newStatus, remarks } : ff));
    } catch (e) {
      console.error("Failed to update status", e);
    }
  };

  const listScope = {
    portalRole: userRole,
    roRegionId: userRole === "ro" ? roRegionId : null,
    gdCountry: userRole === "gd" ? gdCountry : null,
  };

  // Wait for auth to resolve before showing login or app
  if (authLoading) return (
    <div className="flex items-center justify-center min-h-screen bg-background">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <span className="text-sm text-muted-foreground">Loading…</span>
      </div>
    </div>
  );

  // Redirect to login if not authenticated
  if (!isAuthenticated) {
    const entry = authEntryRoute();
    return (
      <>
        <Routes>
          {isSsoEnabled() ? (
            <>
              <Route path="/" element={<Login />} />
              <Route path="/login" element={<Navigate to="/" replace />} />
            </>
          ) : (
            <Route path="/login" element={<Login />} />
          )}
          <Route path="*" element={<Navigate to={entry} replace />} />
        </Routes>
      </>
    );
  }

  return (
    <>
      <Routes>
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route element={<AppShell userRole={userRole} userProfile={user} onLogout={logout} roRegionId={roRegionId} setRORegionId={setRORegionId} gdCountry={gdCountry} setGdCountry={setGdCountry} />}>
        <Route index element={<SmartHomeRedirect />} />

        <Route path="/dashboard" element={
          <ProtectedRoute requiredPermissions={ANY_DASHBOARD_PERMISSIONS}>
            <DashboardRedirect />
          </ProtectedRoute>
        } />
        <Route path="/dashboard/legacy" element={
          <ProtectedRoute requiredPermission="DASHBOARD_HOME">
            <Dashboard
              listScope={listScope}
              userRole={userRole}
              gdCountry={gdCountry}
              legacyLayout
              userDisplayName={user?.name ?? "User"}
              roleLabel={dashboardRoleLabel}
              onNavigate={(view) => {
                if (view === "create-field-fix") navigate("/create");
                else if (view === "field-fixes") navigate("/field-fixes");
                else navigate(`/${view.replace("-field-fix", "")}`);
              }}
              roRegionId={roRegionId}
            />
          </ProtectedRoute>
        } />
        <Route path="/dashboard/qm" element={
          <ProtectedRoute requiredPermission="DASHBOARD_QM">
            <Dashboard
              listScope={listScope}
              userRole={userRole}
              gdCountry={gdCountry}
              dashboardKind="qm"
              userDisplayName={user?.name ?? "User"}
              roleLabel={dashboardRoleLabel}
              onNavigate={(view) => {
                if (view === "create-field-fix") navigate("/create");
                else if (view === "field-fixes") navigate("/field-fixes");
                else navigate(`/${view.replace("-field-fix", "")}`);
              }}
              roRegionId={roRegionId}
            />
          </ProtectedRoute>
        } />
        <Route path="/dashboard/cs" element={
          <ProtectedRoute requiredPermission="DASHBOARD_CS">
            <Dashboard
              listScope={listScope}
              userRole={userRole}
              gdCountry={gdCountry}
              dashboardKind="cs"
              userDisplayName={user?.name ?? "User"}
              roleLabel={dashboardRoleLabel}
              onNavigate={(view) => {
                if (view === "create-field-fix") navigate("/create");
                else if (view === "field-fixes") navigate("/field-fixes");
                else navigate(`/${view.replace("-field-fix", "")}`);
              }}
              roRegionId={roRegionId}
            />
          </ProtectedRoute>
        } />
        <Route path="/dashboard/ro" element={
          <ProtectedRoute requiredPermission="DASHBOARD_RC">
            <Dashboard
              fieldFixes={fieldFixes}
              userRole={userRole}
              loading={loading}
              dashboardKind="ro"
              userDisplayName={user?.name ?? "User"}
              roleLabel={dashboardRoleLabel}
              onNavigate={(view) => {
                if (view === "create-field-fix") navigate("/create");
                else if (view === "field-fixes") navigate("/field-fixes");
                else navigate(`/${view.replace("-field-fix", "")}`);
              }}
              roRegionId={roRegionId}
            />
          </ProtectedRoute>
        } />
        <Route path="/dashboard/gd" element={
          <ProtectedRoute requiredPermission="DASHBOARD_GD">
            <Dashboard
              listScope={listScope}
              userRole={userRole}
              gdCountry={gdCountry}
              dashboardKind="gd"
              userDisplayName={user?.name ?? "User"}
              roleLabel={dashboardRoleLabel}
              onNavigate={(view) => {
                if (view === "create-field-fix") navigate("/create");
                else if (view === "field-fixes") navigate("/field-fixes");
                else navigate(`/${view.replace("-field-fix", "")}`);
              }}
              roRegionId={roRegionId}
            />
          </ProtectedRoute>
        } />
        <Route path="/dashboard/admin" element={
          <ProtectedRoute requiredPermission="DASHBOARD_ADMIN">
            <Dashboard
              listScope={listScope}
              userRole={userRole}
              gdCountry={gdCountry}
              dashboardKind="admin"
              userDisplayName={user?.name ?? "User"}
              roleLabel={dashboardRoleLabel}
              onNavigate={(view) => {
                if (view === "create-field-fix") navigate("/create");
                else if (view === "field-fixes") navigate("/field-fixes");
                else navigate(`/${view.replace("-field-fix", "")}`);
              }}
              roRegionId={roRegionId}
            />
          </ProtectedRoute>
        } />

        {/* Master Model Routes */}
        <Route 
          path="/master-model" 
          element={
            <SmartRedirect 
              basePath="/master-model"
              tabs={[
                { key: 'manage-masters', accessObjectName: 'MANAGE_MASTERS' },
                { key: 'config-group', accessObjectName: 'CONFIG_GROUP' },
                { key: 'config-values', accessObjectName: 'CONFIG_VALUES' },
                { key: 'api-logs', accessObjectName: 'API_LOGS' },
                { key: 'data-migration', accessObjectName: 'DATA_MIGRATION' },
                { key: 'email-configurations', accessObjectName: 'EMAIL_CONFIGURATIONS' }
              ]}
            />
          } 
        />
        <Route path="/master-model/manage-masters" element={<ProtectedRoute requiredPermission="MANAGE_MASTERS" requiredLevel="read_only"><MasterModel /></ProtectedRoute>} />
        <Route path="/master-model/config-group" element={<ProtectedRoute requiredPermission="CONFIG_GROUP" requiredLevel="read_only"><MasterModel /></ProtectedRoute>} />
        <Route path="/master-model/config-values" element={<ProtectedRoute requiredPermission="CONFIG_VALUES" requiredLevel="read_only"><MasterModel /></ProtectedRoute>} />
        <Route path="/master-model/api-logs" element={<ProtectedRoute requiredPermission="API_LOGS" requiredLevel="read_only"><MasterModel /></ProtectedRoute>} />
        <Route path="/master-model/data-migration" element={<ProtectedRoute requiredPermission="DATA_MIGRATION" requiredLevel="read_only"><MasterModel /></ProtectedRoute>} />
        <Route path="/master-model/email-configurations" element={<ProtectedRoute requiredPermission="EMAIL_CONFIGURATIONS" requiredLevel="read_only"><MasterModel /></ProtectedRoute>} />

        {/* Mapping Routes */}
        <Route
          path="/mapping"
          element={
            <SmartRedirect
              basePath="/mapping"
              tabs={[
                { key: 'country-mapping', accessObjectName: 'COUNTRY_MAPPING' },
                { key: 'general-distributors', accessObjectName: 'GENERAL_DISTRIBUTORS' }
              ]}
            />
          }
        />
        <Route path="/mapping/country-mapping" element={<ProtectedRoute requiredPermission="COUNTRY_MAPPING" requiredLevel="read_only"><Mapping /></ProtectedRoute>} />
        <Route path="/mapping/general-distributors" element={<ProtectedRoute requiredPermission="GENERAL_DISTRIBUTORS" requiredLevel="read_only"><Mapping /></ProtectedRoute>} />

        {/* Field Fix Progress Routes */}
        <Route
          path="/field-fix-progress"
          element={
            <SmartRedirect
              basePath="/field-fix-progress"
              tabs={[
                { key: 'update', accessObjectName: 'FIELD_FIX_PROGRESS_UPDATE' },
                { key: 'update-ro', accessObjectName: 'FIELD_FIX_PROGRESS_UPDATE_RC' },
                { key: 'falcon-updates', accessObjectName: 'FALCON_UPDATES' },
                { key: 'on-hold', accessObjectName: 'ON_HOLD_FIELD_FIX_PROGRESS' },
                { key: 'archived', accessObjectName: 'ARCHIVED_FIELD_FIX_PROGRESS' }
              ]}
            />
          }
        />
        <Route path="/field-fix-progress/update" element={<ProtectedRoute requiredPermission="FIELD_FIX_PROGRESS_UPDATE" requiredLevel="read_only"><FieldFixProgress /></ProtectedRoute>} />
        <Route path="/field-fix-progress/update-ro" element={<ProtectedRoute requiredPermission="FIELD_FIX_PROGRESS_UPDATE_RC" requiredLevel="read_only"><FieldFixProgress /></ProtectedRoute>} />
        <Route path="/field-fix-progress/falcon-updates" element={<ProtectedRoute requiredPermission="FALCON_UPDATES" requiredLevel="read_only"><FieldFixProgress /></ProtectedRoute>} />
        <Route path="/field-fix-progress/on-hold" element={<ProtectedRoute requiredPermission="ON_HOLD_FIELD_FIX_PROGRESS" requiredLevel="read_only"><FieldFixProgress /></ProtectedRoute>} />
        <Route path="/field-fix-progress/archived" element={<ProtectedRoute requiredPermission="ARCHIVED_FIELD_FIX_PROGRESS" requiredLevel="read_only"><FieldFixProgress /></ProtectedRoute>} />

        <Route path="/field-fixes" element={
          <ProtectedRoute requiredPermission="FIELD_FIX">
            {userRole === "ro" && hasPermission("FIELD_FIX_LIMITED_TO_RC", "read_only") ? (
              <FieldFixListRoute viewType="ro-all" ListComponent={ROFieldFixList} {...listScope} />
            ) : userRole === "cshq" ? (
              <FieldFixListRoute viewType="cshq-all" ListComponent={CSHQFieldFixList} {...listScope} />
            ) : userRole === "gd" ? (
              <FieldFixListRoute viewType="gd-all" ListComponent={GDFieldFixList} {...listScope} />
            ) : (
              <FieldFixListRoute
                viewType="all-field-fix"
                ListComponent={FieldFixList}
                {...listScope}
                onUpdate={async (ff) => {
                  await api.fieldFixes.update(ff.id, { status: ff.status, remarks: ff.remarks });
                }}
              />
            )}
          </ProtectedRoute>
        } />

        <Route path="/create" element={
          <ProtectedRoute requiredPermission="CREATE_NEW_FIELD_FIX">
            <CreateFieldFix
              onCancel={() => navigate("/dashboard")}
              onSave={handleSaveFieldFix}
            />
          </ProtectedRoute>
        } />

        {CodeGenerationRoutes}

        {/* Notification Module Routes */}
        <Route
          path="/notifications"
          element={
            <SmartRedirect
              basePath="/notifications"
              tabs={[
                { key: 'create', accessObjectName: 'NOTIFICATION_CREATE' },
                { key: 'cs', accessObjectName: 'NOTIFICATION_CS' },
                { key: 'ro', accessObjectName: 'NOTIFICATION_RC' },
                { key: 'gd', accessObjectName: 'NOTIFICATION_GD' },
              ]}
            />
          }
        />
        <Route path="/notifications/create" element={<ProtectedRoute requiredPermission="NOTIFICATION_CREATE" requiredLevel="read_only"><Notifications roRegionId={roRegionId} gdCountry={gdCountry} /></ProtectedRoute>} />
        <Route path="/notifications/cs" element={<ProtectedRoute requiredPermission="NOTIFICATION_CS" requiredLevel="read_only"><Notifications roRegionId={roRegionId} gdCountry={gdCountry} /></ProtectedRoute>} />
        <Route path="/notifications/ro" element={<ProtectedRoute requiredPermission="NOTIFICATION_RC" requiredLevel="read_only"><Notifications roRegionId={roRegionId} gdCountry={gdCountry} /></ProtectedRoute>} />
        <Route path="/notifications/gd" element={<ProtectedRoute requiredPermission="NOTIFICATION_GD" requiredLevel="read_only"><Notifications roRegionId={roRegionId} gdCountry={gdCountry} /></ProtectedRoute>} />
        <Route
          path="/notifications/:id"
          element={
            <NotificationDetail gdCountry={gdCountry} />
          }
        />

        <Route
          path="/field-fixes/:id/notifications/:notificationId"
          element={
            <ProtectedRoute requiredPermission="FIELD_FIX">
              <FieldFixNotificationsPage userRole={userRole} roRegionId={roRegionId} gdCountry={gdCountry} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/field-fixes/:id/notifications"
          element={
            <ProtectedRoute requiredPermission="FIELD_FIX">
              <FieldFixNotificationsPage userRole={userRole} roRegionId={roRegionId} gdCountry={gdCountry} />
            </ProtectedRoute>
          }
        />

        <Route path="/field-fixes/:id" element={
          <ProtectedRoute requiredPermission="FIELD_FIX">
            {userRole === "cshq" ? (
              <CSHQFieldFixDetailWrapper />
            ) : userRole === "ro" ? (
              <ROFieldFixDetailWrapper roRegionId={roRegionId} />
            ) : userRole === "gd" ? (
              <GDFieldFixDetailWrapper gdCountry={gdCountry} />
            ) : userRole === "cs_approver" ? (
              <CSApproverFieldFixDetailWrapper />
            ) : (
              <FieldFixDetailWrapper userRole={userRole} onUpdateStatus={statusUpdateHandler} />
            )}
          </ProtectedRoute>
        } />

        <Route path="/drafts" element={
          <ProtectedRoute requiredPermission="SAVED_FIELD_FIX">
            <FieldFixListRoute
              viewType="saved-field-fix"
              ListComponent={FieldFixList}
              {...listScope}
              onUpdate={async (ff) => {
                await api.fieldFixes.update(ff.id, { status: ff.status, remarks: ff.remarks });
              }}
            />
          </ProtectedRoute>
        } />

        <Route path="/vin-search" element={<VINSearch />} />

        <Route path="/returned" element={
          <ProtectedRoute requiredPermission="RETURNED_FIELD_FIX">
            <FieldFixListRoute
              viewType="returned-field-fix"
              ListComponent={FieldFixList}
              {...listScope}
              onUpdate={async (ff) => {
                await api.fieldFixes.update(ff.id, { status: ff.status, remarks: ff.remarks });
              }}
            />
          </ProtectedRoute>
        } />

        <Route path="/approvals" element={
          <ProtectedRoute requiredPermission={getApprovalsPermission(userRole)}>
            {userRole === "cshq" ? (
              <FieldFixListRoute viewType="cshq-new-from-qm" ListComponent={CSHQFieldFixList} {...listScope} />
            ) : userRole === "ro" ? (
              <FieldFixListRoute viewType="ro-new-from-cshq" ListComponent={ROFieldFixList} {...listScope} />
            ) : userRole === "gd" ? (
              <FieldFixListRoute viewType="gd-pending" ListComponent={GDFieldFixList} {...listScope} />
            ) : (
              <FieldFixListRoute
                viewType="pending-approval-field-fix"
                ListComponent={FieldFixList}
                {...listScope}
                onUpdate={async (ff) => {
                  await api.fieldFixes.update(ff.id, { status: ff.status, remarks: ff.remarks });
                }}
              />
            )}
          </ProtectedRoute>
        } />

        <Route path="/released" element={
          <ProtectedRoute requiredPermission={getReleasedPermission(userRole)}>
            {userRole === "cshq" ? (
              <FieldFixListRoute viewType="cshq-released" ListComponent={CSHQFieldFixList} {...listScope} />
            ) : userRole === "ro" ? (
              <FieldFixListRoute viewType="ro-released" ListComponent={ROFieldFixList} {...listScope} />
            ) : userRole === "gd" ? (
              <FieldFixListRoute viewType="gd-released" ListComponent={GDFieldFixList} {...listScope} />
            ) : (
              <FieldFixListRoute
                viewType="released-field-fix"
                ListComponent={FieldFixList}
                {...listScope}
                onUpdate={async (ff) => {
                  await api.fieldFixes.update(ff.id, { status: ff.status, remarks: ff.remarks });
                }}
              />
            )}
          </ProtectedRoute>
        } />

        <Route path="/archived" element={
          <ProtectedRoute requiredPermission="ARCHIVED_FIELD_FIX">
            {userRole === "cshq" ? (
              <FieldFixListRoute viewType="cshq-archived" ListComponent={CSHQFieldFixList} {...listScope} />
            ) : userRole === "ro" ? (
              <FieldFixListRoute viewType="ro-archived" ListComponent={ROFieldFixList} {...listScope} />
            ) : userRole === "gd" ? (
              <FieldFixListRoute viewType="gd-archived" ListComponent={GDFieldFixList} {...listScope} />
            ) : (
              <FieldFixListRoute
                viewType="archived-field-fix"
                ListComponent={FieldFixList}
                {...listScope}
                onUpdate={async (ff) => {
                  await api.fieldFixes.update(ff.id, { status: ff.status, remarks: ff.remarks });
                }}
              />
            )}
          </ProtectedRoute>
        } />

        <Route path="/hold" element={
          <ProtectedRoute requiredPermission="ON_HOLD_FIELD_FIX">
            {userRole === "cshq" ? (
              <FieldFixListRoute viewType="cshq-hold" ListComponent={CSHQFieldFixList} {...listScope} />
            ) : userRole === "ro" ? (
              <FieldFixListRoute viewType="ro-hold" ListComponent={ROFieldFixList} {...listScope} />
            ) : userRole === "gd" ? (
              <FieldFixListRoute viewType="gd-hold" ListComponent={GDFieldFixList} {...listScope} />
            ) : (
              <FieldFixListRoute
                viewType="hold-field-fix"
                ListComponent={FieldFixList}
                {...listScope}
                onUpdate={async (ff) => {
                  await api.fieldFixes.update(ff.id, { status: ff.status, remarks: ff.remarks });
                }}
              />
            )}
          </ProtectedRoute>
        } />

        <Route path="/cshq/in-progress" element={
          <ProtectedRoute requiredPermission="READY_TO_RELEASE">
            <FieldFixListRoute viewType="cshq-in-progress" ListComponent={CSHQFieldFixList} {...listScope} />
          </ProtectedRoute>
        } />

        <Route path="/cshq/awaiting-cs-approval" element={
          <ProtectedRoute requiredPermission="FIELD_FIX">
            <FieldFixListRoute viewType="cshq-awaiting-cs-approval" ListComponent={CSHQFieldFixList} {...listScope} />
          </ProtectedRoute>
        } />

        <Route path="/profile" element={<Navigate to="/dashboard" replace />} />
        <Route path="/profile/signature" element={<Navigate to="/dashboard" replace />} />
        <Route path="/poc/signature" element={<Navigate to="/dashboard" replace />} />

        {/* Document generation admin pages */}
        <Route path="/admin/templates" element={<TemplateMasterPage />} />
        <Route path="/admin/notification-recipients" element={<NotificationRecipientPage />} />
        <Route path="/admin/wsc-buckets" element={<WscBucketMasterPage />} />

        <Route path="/reports-gallery" element={
          <ProtectedRoute requiredPermission="REPORTS_GALLERY_MAIN" requiredLevel="read_only">
            <ReportsGallery />
          </ProtectedRoute>
        } />
        {/* Legacy paths kept as redirects so existing bookmarks keep working. */}
        <Route path="/help-manual-upload" element={<Navigate to="/reports-gallery" replace />} />
        <Route path="/user-manual" element={<Navigate to="/reports-gallery" replace />} />
        <Route path="/report-gallery" element={<Navigate to="/reports-gallery" replace />} />

        <Route path="/search" element={
          <UniversalSearch
            fieldFixes={fieldFixes}
            allFieldFixes={fieldFixes}
            onViewFieldFix={(ff) =>
              navigate(`/field-fixes/${ff.id}`, {
                state: {
                  returnTo: location.pathname.startsWith("/field-fixes")
                    ? `${location.pathname}${location.search}`
                    : "/field-fixes",
                },
              })
            }
          />
        } />

        <Route path="/universal-search" element={
          <ProtectedRoute requiredPermission="UNIVERSAL_SEARCH" requiredLevel="read_only">
            <UniversalSearchPage
              roRegionId={userRole === "ro" ? roRegionId : null}
              gdCountry={userRole === "gd" ? gdCountry : null}
            />
          </ProtectedRoute>
        } />

        {/* User Management Routes */}
        <Route 
          path="/user-management" 
          element={
            <SmartRedirect 
              basePath="/user-management"
              tabs={[
                { key: 'manage-roles', accessObjectName: 'MANAGE_ROLES' },
                { key: 'manage-users', accessObjectName: 'MANAGE_USERS' },
                { key: 'deactivated-users', accessObjectName: 'DEACTIVATED_USERS' }
              ]}
            />
          } 
        />
        <Route path="/user-management/manage-users" element={
          <ProtectedRoute requiredPermission="MANAGE_USERS" requiredLevel="read_only">
            <ManageUsers />
          </ProtectedRoute>
        } />
        <Route path="/user-management/manage-roles" element={
          <ProtectedRoute requiredPermission="MANAGE_ROLES" requiredLevel="read_only">
            <ManageRoles />
          </ProtectedRoute>
        } />
        <Route path="/user-management/deactivated-users" element={
          <ProtectedRoute requiredPermission="DEACTIVATED_USERS" requiredLevel="read_only">
            <DeactivatedUsers />
          </ProtectedRoute>
        } />
        <Route path="/user-management/api-registry" element={
          <ProtectedRoute requiredPermission="MANAGE_ROLES">
            <ApiRegistryManagement />
          </ProtectedRoute>
        } />
        </Route>
      </Routes>
    </>
  );
}

function FieldFixDetailWrapper({ userRole, onUpdateStatus }: { userRole: UserRole; onUpdateStatus: (id: string, status: FieldFix["status"], remarks?: string) => void | Promise<void> }) {
  const { id } = useParams();
  const onBack = useFieldFixBack();
  const fetchById = useCallback((fieldFixId: string) => api.fieldFixes.getById(fieldFixId), []);
  const { detail, detailLoading, refetchDetail } = useFieldFixDetailById(id, fetchById);
  if (!id) return <div className="p-8 text-center text-muted-foreground font-medium">Invalid field fix.</div>;
  if (!detail && !detailLoading) return <div className="p-8 text-center text-muted-foreground font-medium">Field Fix not found.</div>;
  if (!detail || detail.id !== id) return null;
  return (
    <FieldFixDetail
      key={id}
      fieldFix={detail}
      userRole={userRole}
      onBack={onBack}
      onUpdateStatus={onUpdateStatus}
      onRefresh={refetchDetail}
    />
  );
}

function CSHQFieldFixDetailWrapper() {
  const { id } = useParams();
  const onBack = useFieldFixBack();
  const fetchById = useCallback((fieldFixId: string) => api.fieldFixes.getById(fieldFixId), []);
  const { detail, detailLoading, refetchDetail } = useFieldFixDetailById(id, fetchById);
  if (!id) return <div className="p-8 text-center text-muted-foreground font-medium">Invalid field fix.</div>;
  if (!detail && !detailLoading) return <div className="p-8 text-center text-muted-foreground font-medium">Field Fix not found.</div>;
  if (!detail || detail.id !== id) return null;
  return <CSHQFieldFixDetail key={id} fieldFix={detail} onBack={onBack} onRefresh={refetchDetail} />;
}

function ROFieldFixDetailWrapper({ roRegionId }: { roRegionId: string | null }) {
  const { id } = useParams();
  const onBack = useFieldFixBack();
  const fetchById = useCallback(
    (fieldFixId: string) =>
      api.fieldFixes.getById(fieldFixId, { portal_role: "ro", rc_region_id: roRegionId || undefined }),
    [roRegionId],
  );
  const { detail, detailLoading, refetchDetail } = useFieldFixDetailById(id, fetchById);
  if (!id) return <div className="p-8 text-center text-muted-foreground font-medium">Invalid field fix.</div>;
  if (!detail && !detailLoading) return <div className="p-8 text-center text-muted-foreground font-medium">Field Fix not found.</div>;
  if (!detail || detail.id !== id) return null;
  return (
    <ROFieldFixDetail
      key={id}
      fieldFix={detail}
      roRegionId={roRegionId}
      onBack={onBack}
      onRefresh={refetchDetail}
    />
  );
}

function GDFieldFixDetailWrapper({ gdCountry }: { gdCountry: string | null }) {
  const { id } = useParams();
  const onBack = useFieldFixBack();
  const fetchById = useCallback(
    (fieldFixId: string) =>
      api.fieldFixes.getById(fieldFixId, { portal_role: "gd", gd_country: gdCountry || undefined }),
    [gdCountry],
  );
  const { detail, detailLoading, refetchDetail } = useFieldFixDetailById(id, fetchById);
  if (!id) return <div className="p-8 text-center text-muted-foreground font-medium">Invalid field fix.</div>;
  if (!detail && !detailLoading) return <div className="p-8 text-center text-muted-foreground font-medium">Field Fix not found.</div>;
  if (!detail || detail.id !== id) return null;
  return (
    <GDFieldFixDetail
      key={id}
      fieldFix={detail}
      gdCountryFilter={gdCountry}
      onBack={onBack}
      onRefresh={refetchDetail}
    />
  );
}

function CSApproverFieldFixDetailWrapper() {
  const { id } = useParams();
  const onBack = useFieldFixBack();
  const fetchById = useCallback((fieldFixId: string) => api.fieldFixes.getById(fieldFixId), []);
  const { detail, detailLoading, refetchDetail } = useFieldFixDetailById(id, fetchById);
  if (!id) return <div className="p-8 text-center text-muted-foreground font-medium">Invalid field fix.</div>;
  if (!detail && !detailLoading) return <div className="p-8 text-center text-muted-foreground font-medium">Field Fix not found.</div>;
  if (!detail || detail.id !== id) return null;
  return <CSApproverFieldFixDetail key={id} fieldFix={detail} onBack={onBack} onRefresh={refetchDetail} />;
}

export default App;
