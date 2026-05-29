import React, { useState, useEffect } from 'react';
import { userService } from '../services/userService';
import { roleService } from '../services/roleService';
import UserTable from '../components/UserManagement/UserTable';
import UserForm from '../components/UserManagement/UserForm';
import ConfirmationModal from '../components/common/ConfirmationModal';
import { useSnackbar } from '../context/SnackbarContext';
import DropdownSelect from '../../../components/common/DropdownSelect';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import { usePagination } from '../../../hooks/usePagination';
import Pagination from '../../../components/common/Pagination';
import '../styles/Common.css';

const DeactivatedUsers = () => {
  const { success, error: showError } = useSnackbar();
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [formKey, setFormKey] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, type: null, userId: null });

  const debouncedSearch = useDebouncedValue(searchInput);
  const { displayedItems, currentPage, setCurrentPage, totalRecords, totalPages, endIndex, resetPage } = usePagination(users);

  useEffect(() => {
    resetPage();
    loadData();
  }, [debouncedSearch, roleFilter]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [usersData, rolesData] = await Promise.all([
        userService.getAll({ 
          isActive: false,
          ...(roleFilter && { roleId: parseInt(roleFilter) }),
          ...(debouncedSearch && { search: debouncedSearch })
        }),
        roleService.getAll()
      ]);
      setUsers(usersData);
      setRoles(rolesData);
    } catch (error) {
      console.error('Failed to load data:', error);
      showError('Failed to load deactivated users data');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = async (user) => {
    try {
      const fullUserData = await userService.getById(user.id);
      setEditingUser(fullUserData);
      setShowForm(true);
    } catch (error) {
      console.error('Failed to load user data:', error);
      showError('Failed to load user data for editing');
    }
  };

  const handleActivate = (id) => {
    setConfirmModal({ isOpen: true, type: 'activate', userId: id });
  };

  const confirmActivate = async () => {
    const userId = confirmModal.userId;
    setConfirmModal({ isOpen: false, type: null, userId: null });
    try {
      await userService.activate(userId);
      success('User activated successfully');
      loadData();
    } catch (error) {
      showError(error.response?.data?.error || 'Failed to activate user');
    }
  };

  const handleDelete = (id) => {
    setConfirmModal({ isOpen: true, type: 'delete', userId: id });
  };

  const confirmDelete = async () => {
    const userId = confirmModal.userId;
    setConfirmModal({ isOpen: false, type: null, userId: null });
    try {
      await userService.delete(userId);
      success('User deleted successfully');
      loadData();
    } catch (error) {
      showError(error.response?.data?.error || 'Failed to delete user');
    }
  };

  const handleFormSubmit = async (userData) => {
    try {
      await userService.update(editingUser.id, userData);
      success('User updated successfully');
      setShowForm(false);
      setEditingUser(null);
      loadData();
    } catch (error) {
      showError(error.response?.data?.error || error.response?.data?.errors?.[0]?.msg || 'Failed to update user');
    }
  };

  const handleFormCancel = () => {
    setShowForm(false);
    setEditingUser(null);
    setFormKey(0);
  };

  const handleClear = () => {
    setSearchInput('');
    setRoleFilter('');
    resetPage();
  };

  if (loading) return null;

  return (
    <div className="">
      <div className="bg-white rounded-[10px] p-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
        <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 mb-4">
          <h2 className="text-lg font-semibold">
            Deactivated Users
            <span className="text-gray-400 ml-1.5 font-normal">({totalRecords} Records)</span>
          </h2>
        </div>
  
        <div className="mb-6">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="relative flex items-center flex-1 min-w-0">
              <input
                type="text"
                placeholder="Search by name or email"
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                className="w-full sm:w-60 h-18 px-4 pl-10 border border-gray-300 rounded-lg text-sm bg-white text-gray-700 transition-all duration-200 focus:outline-none focus:border-danger focus:ring-2 focus:ring-danger/10 placeholder:text-gray-400"
              />
            </div>
            
            <DropdownSelect
              value={roleFilter}
              onValueChange={(value) => setRoleFilter(value)}
              placeholder="All Roles"
              triggerClassName="w-full sm:w-60 h-18 border border-gray-300 rounded-lg bg-white text-gray-700 text-sm font-medium hover:bg-gray-50 hover:border-gray-400 focus:border-danger focus:ring-danger/10"
              options={roles.map((r) => ({ value: r.id, label: r.name }))}
            />
            
            <button 
              className="h-18 px-4 border-common text-sm font-medium flex items-center justify-center gap-2"
              onClick={handleClear}
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M10.5 3.5L3.5 10.5M3.5 3.5L10.5 10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              Clear
            </button>
          </div>
        </div>
  
        <div 
          className="border border-gray-200 rounded-lg overflow-x-auto overflow-y-auto user-table-container min-h-[300px] md:min-h-0 md:h-[calc(100vh-370px)]" 
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          <UserTable
            users={displayedItems}
            roles={roles}
            onEdit={handleEdit}
            onActivate={handleActivate}
            onDeactivate={() => {}}
            onDelete={handleDelete}
          />
        </div>
  
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalRecords={totalRecords}
          endIndex={endIndex}
          onPageChange={setCurrentPage}
        />

        {showForm && (
          <UserForm
            key={formKey}
            user={editingUser}
            roles={roles}
            onSubmit={handleFormSubmit}
            onCancel={handleFormCancel}
          />
        )}

        <ConfirmationModal
          isOpen={confirmModal.isOpen}
          onClose={() => setConfirmModal({ isOpen: false, type: null, userId: null })}
          onConfirm={confirmModal.type === 'delete' ? confirmDelete : confirmActivate}
          title={confirmModal.type === 'delete' ? 'Delete User' : 'Activate User'}
          message={confirmModal.type === 'delete' 
            ? 'Are you sure you want to permanently delete this user? This action cannot be undone.'
            : 'Are you sure you want to activate this user?'
          }
          confirmText={confirmModal.type === 'delete' ? 'Delete' : 'Activate'}
          cancelText="Cancel"
          type={confirmModal.type === 'delete' ? 'danger' : 'warning'}
        />
      </div>
    </div>
  );
};

export default DeactivatedUsers;
