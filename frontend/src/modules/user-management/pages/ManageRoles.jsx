import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { roleService } from '../services/roleService';
import { permissionService } from '../services/permissionService';
import { accessObjectService } from '../services/accessObjectService';
import AddRoleModal from '../components/RoleManagement/AddRoleModal';
import { useSnackbar } from '../context/SnackbarContext';
import '../styles/Common.css';
import './ManageRoles.css';
import {
  PageHeader,
  PagePanel,
  UserManagementTabButton,
  UserManagementTabList,
} from '../../../app/components/layout';

const ManageRoles = () => {
  const navigate = useNavigate();
  const { success, error: showError } = useSnackbar();
  const [activeTab, setActiveTab] = useState('roles');
  const [roles, setRoles] = useState([]);
  const [selectedRole, setSelectedRole] = useState(null);
  const [modules, setModules] = useState([]);
  const [permissions, setPermissions] = useState({});
  const [expandedModules, setExpandedModules] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [addingRole, setAddingRole] = useState(false);
  const [selectedFeatures, setSelectedFeatures] = useState(new Set());

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [rolesData, modulesData] = await Promise.all([
        roleService.getAll(),
        accessObjectService.getAll(true) // Get hierarchical structure
      ]);

      setRoles(rolesData);
      
      // Filter to get only parent modules (no parentKey)
      const parentModules = modulesData.filter(obj => !obj.parentKey);
      setModules(parentModules);

      // Select first role by default and load its permissions in the same flow
      if (rolesData.length > 0) {
        const roleToSelect = selectedRole || rolesData[0];
        setSelectedRole(roleToSelect);
        await loadPermissionsForRole(roleToSelect.id);
      }
    } catch (error) {
      console.error('Failed to load data:', error);
      showError('Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  const loadPermissionsForRole = async (roleId) => {
    try {
      const permissionsData = await permissionService.getByRole(roleId);
      
      // Build permissions map: { moduleKey: access }
      const permissionsMap = {};
      permissionsData.forEach(perm => {
        permissionsMap[perm.moduleKey] = perm.access || 'NONE';
      });
      setPermissions(permissionsMap);
      
      // Update selected features count
      updateSelectedFeatures(permissionsMap);
    } catch (error) {
      console.error('Failed to load permissions:', error);
      showError('Failed to load permissions');
    }
  };

  const updateSelectedFeatures = (perms) => {
    const selected = new Set();
    Object.entries(perms).forEach(([key, access]) => {
      if (access === 'READ' || access === 'FULL') {
        selected.add(key);
      }
    });
    setSelectedFeatures(selected);
  };

  const toggleModuleExpand = (moduleKey) => {
    setExpandedModules(prev => {
      const newSet = new Set(prev);
      if (newSet.has(moduleKey)) {
        newSet.delete(moduleKey);
      } else {
        newSet.add(moduleKey);
      }
      return newSet;
    });
  };

  const handleRoleSelect = async (role) => {
    setSelectedRole(role);
    await loadPermissionsForRole(role.id);
  };

  const handlePermissionChange = async (moduleKey, accessType, checked) => {
    if (!selectedRole) return;

    const currentAccess = permissions[moduleKey] || 'NONE';
    let newAccess = 'NONE';

    if (accessType === 'full') {
      newAccess = checked ? 'FULL' : 'NONE';
    } else if (accessType === 'read') {
      newAccess = checked ? 'READ' : 'NONE';
    }

    // Update local state immediately
    const newPermissions = { ...permissions };
    newPermissions[moduleKey] = newAccess;
    setPermissions(newPermissions);
    updateSelectedFeatures(newPermissions);

    // Update backend
    try {
      await permissionService.bulkUpdate([{
        roleId: selectedRole.id,
        moduleKey: moduleKey,
        access: newAccess
      }]);
      success('Permission updated successfully');
    } catch (error) {
      console.error('Failed to update permission:', error);
      showError('Failed to update permission');
      
      // Revert on error
      newPermissions[moduleKey] = currentAccess;
      setPermissions(newPermissions);
      updateSelectedFeatures(newPermissions);
    }
  };

  const handleSelectAllReadOnly = async (module, checked) => {
    if (!selectedRole) return;

    // Get all features in this module (including children)
    const allFeatures = getAllFeaturesInModule(module);
    
    const updates = [];
    const newPermissions = { ...permissions };

    allFeatures.forEach(feature => {
      if (checked) {
        // When checked, set to READ access
        newPermissions[feature.key] = 'READ';
        updates.push({
          roleId: selectedRole.id,
          moduleKey: feature.key,
          access: 'READ'
        });
      } else {
        // When unchecked, only set to NONE if Full Access is not already set
        const currentAccess = permissions[feature.key] || 'NONE';
        if (currentAccess === 'READ') {
          newPermissions[feature.key] = 'NONE';
          updates.push({
            roleId: selectedRole.id,
            moduleKey: feature.key,
            access: 'NONE'
          });
        }
      }
    });

    setPermissions(newPermissions);
    updateSelectedFeatures(newPermissions);

    if (updates.length > 0) {
      try {
        await permissionService.bulkUpdate(updates);
        success(checked ? 'Read only access applied to all features' : 'Read only access removed');
      } catch (error) {
        console.error('Failed to update permissions:', error);
        showError('Failed to update permissions');
        loadPermissionsForRole(selectedRole.id);
      }
    }
  };

  const handleSelectAllFullAccess = async (module, checked) => {
    if (!selectedRole) return;

    // Get all features in this module (including children)
    const allFeatures = getAllFeaturesInModule(module);
    
    const updates = [];
    const newPermissions = { ...permissions };

    allFeatures.forEach(feature => {
      if (checked) {
        // When checked, set to FULL access
        newPermissions[feature.key] = 'FULL';
        updates.push({
          roleId: selectedRole.id,
          moduleKey: feature.key,
          access: 'FULL'
        });
      } else {
        // When unchecked, only set to NONE if it was FULL
        const currentAccess = permissions[feature.key] || 'NONE';
        if (currentAccess === 'FULL') {
          newPermissions[feature.key] = 'NONE';
          updates.push({
            roleId: selectedRole.id,
            moduleKey: feature.key,
            access: 'NONE'
          });
        }
      }
    });

    setPermissions(newPermissions);
    updateSelectedFeatures(newPermissions);

    if (updates.length > 0) {
      try {
        await permissionService.bulkUpdate(updates);
        success(checked ? 'Full access applied to all features' : 'Full access removed');
      } catch (error) {
        console.error('Failed to update permissions:', error);
        showError('Failed to update permissions');
        loadPermissionsForRole(selectedRole.id);
      }
    }
  };

  /** Child screens, or the parent itself when it is a leaf (e.g. UNIVERSAL_SEARCH has no child rows). */
  const getAllFeaturesInModule = (module) => {
    if (module.children && module.children.length > 0) {
      return module.children;
    }
    if (module.key) {
      return [{ key: module.key, name: module.name }];
    }
    return [];
  };

  const handleClear = async () => {
    if (!selectedRole) return;

    const allModuleKeys = [];
    modules.forEach(module => {
      getAllFeaturesInModule(module).forEach((f) => allModuleKeys.push(f.key));
    });

    const updates = allModuleKeys.map(key => ({
      roleId: selectedRole.id,
      moduleKey: key,
      access: 'NONE'
    }));

    const newPermissions = { ...permissions };
    allModuleKeys.forEach(key => {
      newPermissions[key] = 'NONE';
    });

    setPermissions(newPermissions);
    setSelectedFeatures(new Set());

    try {
      await permissionService.bulkUpdate(updates);
      success('All permissions cleared');
    } catch (error) {
      console.error('Failed to clear permissions:', error);
      showError('Failed to clear permissions');
      loadPermissionsForRole(selectedRole.id);
    }
  };

  const handleAddRole = () => {
    setIsModalOpen(true);
  };

  const handleModalClose = () => {
    setIsModalOpen(false);
  };

  const handleModalSave = async (roleData) => {
    try {
      setAddingRole(true);
      await roleService.create(roleData);
      await loadData();
      setIsModalOpen(false);
      success('Role added successfully');
    } catch (error) {
      console.error('Failed to add role:', error);
      showError(error.response?.data?.error || 'Failed to add role');
    } finally {
      setAddingRole(false);
    }
  };

  const getFeatureCount = (module) => getAllFeaturesInModule(module).length;

  return (
    <div className="manage-roles-container">
      <PagePanel className="user-management-wrapper">
        <PageHeader title="User Management" />

        <UserManagementTabList className="user-management-tabs">
          <UserManagementTabButton
            active={activeTab === 'roles'}
            onClick={() => setActiveTab('roles')}
          >
            Manage Roles
          </UserManagementTabButton>
          <UserManagementTabButton
            active={activeTab === 'users'}
            onClick={() => {
              setActiveTab('users');
              navigate('/user-management/manage-users');
            }}
          >
            Manage Users
          </UserManagementTabButton>
        </UserManagementTabList>

        {activeTab === 'roles' && (
          <div className="manage-roles-content">
          {/* Left Column - Role List */}
          <div className="roles-list-column">
            <h2 className="flex items-center gap-2">
              Manage Role
              <span className="inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-md bg-[#EAECF0] text-[#667085] text-xs font-medium">
                {modules.length}
              </span>
            </h2>
            <div className="roles-list">
              {roles.map(role => (
                <div
                  key={role.id}
                  className={`role-item ${selectedRole?.id === role.id ? 'selected' : ''}`}
                  onClick={() => handleRoleSelect(role)}
                >
                  {role.name}
                </div>
              ))}
            </div>
          </div>

          {/* Right Column - Module Management */}
          <div className="modules-column">
            <button 
              className="new-role-button"
              onClick={handleAddRole}
            >
              + New Role
            </button>

            {selectedRole && (
              <>
                <div className="modules-list">
                  {modules.map(module => {
                    const isExpanded = expandedModules.has(module.key);
                    const featureCount = getFeatureCount(module);
                    const targets = getAllFeaturesInModule(module);
                    // Check if all features have READ access
                    const allReadOnly =
                      targets.length > 0 &&
                      targets.every((child) => {
                        const access = permissions[child.key] || 'NONE';
                        return access === 'READ';
                      });
                    // Check if all features have FULL access
                    const allFullAccess =
                      targets.length > 0 &&
                      targets.every((child) => {
                        const access = permissions[child.key] || 'NONE';
                        return access === 'FULL';
                      });

                    return (
                      <div key={module.key} className="module-section">
                        <div 
                          className="module-header"
                          onClick={() => toggleModuleExpand(module.key)}
                        >
                          <div className="module-title">
                            <span className="module-name">{module.name}</span>
                            {featureCount > 0 && (
                              <span className="module-badge">{featureCount}</span>
                            )}
                          </div>
                          <svg
                            className={`expand-icon ${isExpanded ? 'expanded' : ''}`}
                            width="16"
                            height="16"
                            viewBox="0 0 16 16"
                            fill="none"
                            xmlns="http://www.w3.org/2000/svg"
                          >
                            <path
                              d="M4 6L8 10L12 6"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </div>

                        {isExpanded && targets.length > 0 && (
                          <div className="module-features">
                            {targets.map(feature => {
                              const access = permissions[feature.key] || 'NONE';
                              const isViewOnly = access === 'READ';
                              const isFullAccess = access === 'FULL';

                              return (
                                <div key={feature.key} className="feature-row">
                                  <span className="feature-name">{feature.name}</span>
                                  <div className="permission-checkbox-group">
                                    <label className="permission-checkbox-label">
                                      <input
                                        type="checkbox"
                                        checked={isViewOnly}
                                        onChange={(e) => handlePermissionChange(feature.key, 'read', e.target.checked)}
                                      />
                                      <span>Read Only</span>
                                    </label>
                                    <label className="permission-checkbox-label">
                                      <input
                                        type="checkbox"
                                        checked={isFullAccess}
                                        onChange={(e) => handlePermissionChange(feature.key, 'full', e.target.checked)}
                                      />
                                      <span>Full Access</span>
                                    </label>
                                  </div>
                                </div>
                              );
                            })}
                            
                            <div className="module-actions">
                              <label className="select-all-checkbox">
                                <input
                                  type="checkbox"
                                  checked={allReadOnly}
                                  onChange={(e) => handleSelectAllReadOnly(module, e.target.checked)}
                                />
                                <span>Select all screens for Read Only</span>
                              </label>
                              <label className="select-all-checkbox">
                                <input
                                  type="checkbox"
                                  checked={allFullAccess}
                                  onChange={(e) => handleSelectAllFullAccess(module, e.target.checked)}
                                />
                                <span>Select all screens for Full Access</span>
                              </label>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {!loading && !selectedRole && (
              <div className="no-role-selected">
                <p>Please select a role to manage permissions</p>
              </div>
            )}
          </div>
        </div>
        )}
      </PagePanel>

      <AddRoleModal
        isOpen={isModalOpen}
        onClose={handleModalClose}
        onSave={handleModalSave}
        loading={addingRole}
      />
    </div>
  );
};

export default ManageRoles;

