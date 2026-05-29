import { Route } from "react-router-dom";
import ProtectedRoute from "../../modules/user-management/components/ProtectedRoute";
import { CodeGenerationListPage } from "../../modules/code-generation/pages/CodeGenerationListPage";
import { CodeGenerationCreatePage } from "../../modules/code-generation/pages/CodeGenerationCreatePage";

export const CodeGenerationRoutes = [
    <Route key="cg-list" path="/code-generation" element={<ProtectedRoute requiredPermission="CODE_GENERATION_MAIN" requiredLevel="read_only"><CodeGenerationListPage /></ProtectedRoute>} />,
    <Route key="cg-create" path="/code-generation/create" element={<ProtectedRoute requiredPermission="CODE_GENERATION_MAIN" requiredLevel="full"><CodeGenerationCreatePage /></ProtectedRoute>} />
];
