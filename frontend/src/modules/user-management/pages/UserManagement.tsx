import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { PageContainer, PageContent, PageHeader } from '../../../app/components/layout';

const UserManagement: React.FC = () => {
  const { hasPermission } = useAuth();

  const menuItems = [
    {
      name: 'Manage Users',
      path: '/user-management/manage-users',
      moduleKey: 'MANAGE_USERS',
      description: 'View and manage all system users'
    },
    {
      name: 'Manage Roles',
      path: '/user-management/manage-roles',
      moduleKey: 'MANAGE_ROLES',
      description: 'Configure role permissions and access control'
    },
    {
      name: 'Deactivated Users',
      path: '/user-management/deactivated-users',
      moduleKey: 'DEACTIVATED_USERS',
      description: 'View and manage deactivated user accounts'
    },
    {
      name: 'API Registry',
      path: '/user-management/api-registry',
      moduleKey: 'MANAGE_ROLES',
      description: 'Map API endpoints to modules and manage RBAC registrations'
    }
  ];

  // Filter items based on permissions
  const accessibleItems = menuItems.filter(item => {
    if (item.moduleKey) {
      return hasPermission(item.moduleKey, 'read_only');
    }
    return true;
  });

  return (
    <PageContainer>
      <PageHeader title="User Management" breadcrumb="User Management" />
      <PageContent>
        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
          {accessibleItems.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className="group relative flex flex-col rounded-lg border-2 border-transparent bg-card p-8 shadow-md transition-all hover:-translate-y-1 hover:border-[#007bff] hover:shadow-lg"
            >
              <h2 className="mb-2 text-2xl font-semibold text-[#333]">{item.name}</h2>
              <p className="m-0 flex-1 text-[#666]">{item.description}</p>
              <span className="absolute right-6 top-6 text-2xl text-[#007bff] opacity-0 transition-opacity group-hover:opacity-100">
                →
              </span>
            </Link>
          ))}
        </div>
        {accessibleItems.length === 0 && (
          <div className="mt-8 rounded-lg bg-card p-12 text-center shadow-md">
            <p className="text-lg text-[#999]">You don&apos;t have access to any user management features.</p>
          </div>
        )}
      </PageContent>
    </PageContainer>
  );
};

export default UserManagement;

