import { useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { ComponentType } from "react";
import { FieldFix } from "../../App";
import { useFieldFixListQuery } from "../../../hooks/useFieldFixListQuery";
import type { UserRole } from "../../App";

export type FieldFixListQueryResult = ReturnType<typeof useFieldFixListQuery>;

export type FieldFixGetByIdScope = {
  portal_role?: string;
  rc_region_id?: string;
  gd_country?: string;
};

export interface FieldFixListChildProps {
  viewType: string;
  listQuery: FieldFixListQueryResult;
  fieldFixGetByIdScope?: FieldFixGetByIdScope;
  onViewDetail: (fieldFix: FieldFix) => void;
  onUpdate?: (fieldFix: FieldFix) => void | Promise<void>;
}

interface FieldFixListRouteProps {
  viewType: string;
  portalRole: UserRole;
  roRegionId?: string | null;
  gdCountry?: string | null;
  ListComponent: ComponentType<FieldFixListChildProps>;
  onUpdate?: (fieldFix: FieldFix) => void | Promise<void>;
}

export function FieldFixListRoute({
  viewType,
  portalRole,
  roRegionId = null,
  gdCountry = null,
  ListComponent,
  onUpdate,
}: FieldFixListRouteProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const listQuery = useFieldFixListQuery({
    viewType,
    portalRole,
    roRegionId,
    gdCountry,
  });

  const fieldFixGetByIdScope = useMemo((): FieldFixGetByIdScope => {
    const scope: FieldFixGetByIdScope = {};
    if (portalRole === "ro" || portalRole === "gd") {
      scope.portal_role = portalRole;
    }
    if (portalRole === "ro" && roRegionId) scope.rc_region_id = String(roRegionId);
    if (portalRole === "gd" && gdCountry) scope.gd_country = String(gdCountry);
    return scope;
  }, [portalRole, roRegionId, gdCountry]);

  const onViewDetail = (ff: FieldFix) => {
    navigate(`/field-fixes/${ff.id}`, {
      state: { returnTo: `${location.pathname}${location.search}` },
    });
  };

  return (
    <ListComponent
      viewType={viewType}
      listQuery={listQuery}
      fieldFixGetByIdScope={fieldFixGetByIdScope}
      onViewDetail={onViewDetail}
      onUpdate={onUpdate}
    />
  );
}
