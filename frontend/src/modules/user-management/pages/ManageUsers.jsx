import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { FileDown, Bell, Plus, Trash2 } from 'lucide-react';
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
import NotificationRichEditor from '../../notifications/components/NotificationRichEditor';
import '../../notifications/styles/Notifications.css';
import '../styles/Common.css';
import './ManageUsers.css';
import {
  PageHeader,
  PagePanel,
  PageSectionTitle,
  UserManagementTabButton,
  UserManagementTabList,
} from '../../../app/components/layout';
import { useAuth } from '../../../context/AuthContext';

function htmlToPlainText(html) {
  if (!html) return '';
  const d = document.createElement('div');
  d.innerHTML = html;
  return (d.textContent || d.innerText || '').trim();
}

/** Aligns loosely with backend `manualEmailRecipients` validation. */
const BROADCAST_EXTRA_EMAIL_RE =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

/**
 * One email per row; empty rows skipped. Dedupes case-insensitively, max 200.
 * @param {string[]} rows
 * @returns {{ emails: string[], invalid: string[] }}
 */
function collectBroadcastAdditionalEmails(rows) {
  const emails = [];
  const invalid = [];
  const seen = new Set();
  for (const raw of rows) {
    const t = String(raw ?? '').trim();
    if (!t) continue;
    const lower = t.toLowerCase();
    if (seen.has(lower)) continue;
    if (!BROADCAST_EXTRA_EMAIL_RE.test(t)) {
      invalid.push(t);
      continue;
    }
    seen.add(lower);
    emails.push(t);
    if (emails.length >= 200) break;
  }
  return { emails, invalid };
}

const ManageUsers = () => {
  const navigate = useNavigate();
  const { success, error: showError } = useSnackbar();
  const { hasPermission } = useAuth();
  const canManageUsersFull = hasPermission('MANAGE_USERS', 'full');
  const [activeTab, setActiveTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [formKey, setFormKey] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, type: null, userId: null });
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastEditorKey, setBroadcastEditorKey] = useState(0);
  const [broadcastSending, setBroadcastSending] = useState(false);
  const [broadcastError, setBroadcastError] = useState(null);
  /** One string per input row; empty strings are ignored on send. */
  const [broadcastEmailRows, setBroadcastEmailRows] = useState(['']);

  const debouncedSearch = useDebouncedValue(searchInput);
  const { displayedItems, currentPage, setCurrentPage, totalRecords, totalPages, endIndex, resetPage } = usePagination(users);

  useEffect(() => {
    resetPage();
    loadData();
  }, [debouncedSearch, statusFilter, roleFilter]);

  const loadData = async () => {
    try {
      setLoading(true);
      const filterParams = {
        ...(debouncedSearch && { search: debouncedSearch })
      };

      if (statusFilter === 'active') {
        filterParams.isActive = true;
      } else if (statusFilter === 'deactivated') {
        filterParams.isActive = false;
      }

      if (roleFilter !== 'all') {
        filterParams.roleId = Number(roleFilter);
      }

      const [usersData, rolesData] = await Promise.all([
        userService.getAll(filterParams),
        roleService.getAll()
      ]);
      setUsers(usersData);
      setRoles(rolesData);
    } catch (error) {
      console.error('Failed to load data:', error);
      showError('Failed to load users data');
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = () => {
    if (!canManageUsersFull) return;
    setShowForm(false);
    setEditingUser(null);
    setFormKey(prev => prev + 1);
    setTimeout(() => setShowForm(true), 10);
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

  const handleDeactivate = (id) => {
    setConfirmModal({ isOpen: true, type: 'deactivate', userId: id });
  };

  const confirmDeactivate = async () => {
    const userId = confirmModal.userId;
    setConfirmModal({ isOpen: false, type: null, userId: null });
    try {
      await userService.deactivate(userId);
      success('User deactivated successfully');
      loadData();
    } catch (error) {
      showError(error.response?.data?.error || 'Failed to deactivate user');
    }
  };

  const handleActivate = async (id) => {
    try {
      await userService.activate(id);
      success('User activated successfully');
      loadData();
    } catch (error) {
      showError(error.response?.data?.error || 'Failed to activate user');
    }
  };

  const handleFormSubmit = async (userData) => {
    try {
      if (editingUser) {
        await userService.update(editingUser.id, userData);
        success('User updated successfully');
      } else {
        await userService.create(userData);
        success('User created successfully');
      }
      setShowForm(false);
      setEditingUser(null);
      loadData();
    } catch (error) {
      showError(error.message || 'Failed to save user');
    }
  };

  const handleFormCancel = () => {
    setShowForm(false);
    setEditingUser(null);
    setFormKey(0);
  };

  const handleClear = () => {
    setSearchInput('');
    setStatusFilter('all');
    setRoleFilter('all');
    resetPage();
  };

  const getRoleNameForExport = (user) => {
    if (Array.isArray(user.roles) && user.roles.length > 0) {
      return user.roles.map((role) => role.name).join(', ');
    }
    const role = roles.find((r) => r.id === user.roleId);
    return role ? role.name : 'Unknown';
  };

  const openBroadcastModal = () => {
    setBroadcastError(null);
    setBroadcastTitle('');
    setBroadcastMessage('');
    setBroadcastEmailRows(['']);
    setBroadcastEditorKey((k) => k + 1);
    setBroadcastOpen(true);
  };

  const updateBroadcastEmailRow = (index, value) => {
    setBroadcastEmailRows((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  };

  const addBroadcastEmailRow = () => {
    setBroadcastEmailRows((prev) => (prev.length >= 200 ? prev : [...prev, '']));
  };

  const removeBroadcastEmailRow = (index) => {
    setBroadcastEmailRows((prev) => {
      if (prev.length <= 1) return [''];
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleBroadcastSend = async () => {
    const { emails: additionalEmails, invalid } = collectBroadcastAdditionalEmails(broadcastEmailRows);
    if (invalid.length > 0) {
      setBroadcastError(
        `Invalid email address(es): ${invalid.slice(0, 5).join(', ')}${invalid.length > 5 ? '…' : ''}`
      );
      return;
    }
    const userIds = users
      .map((u) => {
        const v = u.id ?? u.user_id;
        return v == null ? '' : String(v).trim();
      })
      .filter((id) => id !== '');
    if (userIds.length === 0 && additionalEmails.length === 0) {
      setBroadcastError('Add at least one filtered user or a valid additional email address.');
      return;
    }
    const title = broadcastTitle.trim();
    const messageHtml = broadcastMessage.trim();
    const messagePlain = htmlToPlainText(broadcastMessage);
    if (!title || !messagePlain) {
      setBroadcastError('Title and message are required.');
      return;
    }
    if (messageHtml.length > 10000) {
      setBroadcastError('Message is too long (max 10000 characters).');
      return;
    }
    setBroadcastSending(true);
    setBroadcastError(null);
    try {
      const result = await userService.broadcastNotification({
        userIds,
        title,
        message: messageHtml,
        type: 'info',
        ...(additionalEmails.length > 0 ? { additionalEmails } : {}),
      });
      const parts = [`${result.sent} in-app notification(s)`];
      if (userIds.length > 0) parts.push(`${userIds.length} filtered user(s)`);
      if (additionalEmails.length > 0) parts.push(`${additionalEmails.length} extra address(es)`);
      success(`Broadcast completed (${parts.join(', ')}).`);
      setBroadcastOpen(false);
      setBroadcastTitle('');
      setBroadcastMessage('');
      setBroadcastEmailRows(['']);
      setBroadcastEditorKey((k) => k + 1);
    } catch (err) {
      setBroadcastError(err?.message || 'Failed to send notification');
    } finally {
      setBroadcastSending(false);
    }
  };

  const handleExportUsers = () => {
    if (users.length === 0) {
      showError('No users to export');
      return;
    }
    const rows = users.map((user) => ({
      Name: user.name ?? '',
      Email: user.email ?? '',
      Role: getRoleNameForExport(user),
      Region:
        Array.isArray(user.regions) && user.regions.length > 0
          ? user.regions.join(', ')
          : user.region ?? '—',
      Status: user.isActive ? 'Active' : 'Deactivated',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Users');
    const date = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `users-export-${date}.xlsx`);
  };

  return (
    <div className="manage-users-container">
      <PagePanel className="user-management-wrapper">
        <PageHeader title="User Management" />

        <UserManagementTabList className="user-management-tabs">
          <UserManagementTabButton
            active={activeTab === 'roles'}
            onClick={() => {
              setActiveTab('roles');
              navigate('/user-management/manage-roles');
            }}
          >
            Manage Roles
          </UserManagementTabButton>
          <UserManagementTabButton
            active={activeTab === 'users'}
            onClick={() => setActiveTab('users')}
          >
            Manage Users
          </UserManagementTabButton>
        </UserManagementTabList>

        {activeTab === 'users' && (
          <div className="manage-users-content">
            <div className="users-header-section">
              <PageSectionTitle className="users-subheading flex items-center gap-2">
                Manage Users
                <span className="inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-md bg-[#EAECF0] text-[#667085] text-xs font-medium">
                  {totalRecords}
                </span>
              </PageSectionTitle>
              <button
                type="button"
                className="new-user-button"
                onClick={handleAdd}
                disabled={!canManageUsersFull}
                title={!canManageUsersFull ? 'Full access required to create users' : undefined}
              >
                + New User
              </button>
            </div>

            <div className="users-controls">
              <div className="search-container">
                <span className="users-search-icon-wrap">
                  <svg className="search-icon" width="16" height="16" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.5" />
                    <path d="M15 15L12.5 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </span>
                <input
                  type="text"
                  placeholder="Search by user name"
                  value={searchInput}
                  onChange={e => setSearchInput(e.target.value)}
                  className="search-input"
                />
              </div>

              <div className="controls-right">
                <div className="status-filter-container">
                  <label className="status-label">Select Status</label>
                  <DropdownSelect
                    value={statusFilter}
                    onValueChange={(value) => setStatusFilter(value)}
                    triggerClassName="status-dropdown-trigger h-10 w-[160px] rounded-[10px] border border-[#C7CFDA] bg-white px-3.5 text-[16px] font-medium text-[#344054] focus:border-[#C7CFDA] focus:ring-[#C7CFDA]/25"
                    options={[
                      { value: 'all', label: 'All' },
                      { value: 'active', label: 'Active' },
                      { value: 'deactivated', label: 'Deactivated' }
                    ]}
                  />
                </div>
                <div className="status-filter-container">
                  <label className="status-label">Select Role</label>
                  <DropdownSelect
                    value={roleFilter}
                    onValueChange={(value) => setRoleFilter(value)}
                    triggerClassName="status-dropdown-trigger h-10 w-[200px] rounded-[10px] border border-[#C7CFDA] bg-white px-3.5 text-[16px] font-medium text-[#344054] focus:border-[#C7CFDA] focus:ring-[#C7CFDA]/25"
                    options={[
                      { value: 'all', label: 'All roles' },
                      ...roles.map((r) => ({ value: String(r.id), label: r.name }))
                    ]}
                  />
                </div>
                <button type="button" className="clear-button" onClick={handleClear}>
                  Clear
                </button>
                <button type="button" className="users-notify-button" onClick={openBroadcastModal}>
                  <Bell className="h-4 w-4 shrink-0" aria-hidden />
                  Send notification
                </button>
                <button type="button" className="users-export-button" onClick={handleExportUsers}>
                  <FileDown className="h-4 w-4 shrink-0" aria-hidden />
                  Export
                </button>
              </div>
            </div>

            <div className="users-table-container">
              <UserTable
                users={displayedItems}
                roles={roles}
                loading={loading}
                allowMutations={canManageUsersFull}
                onEdit={handleEdit}
                onActivate={handleActivate}
                onDeactivate={handleDeactivate}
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
          </div>
        )}
      </PagePanel>

      {showForm && (
        <UserForm
          user={editingUser}
          roles={roles}
          readOnly={!canManageUsersFull}
          onSubmit={handleFormSubmit}
          onCancel={handleFormCancel}
        />
      )}

      {broadcastOpen && (
        <div
          className="um-broadcast-overlay"
          role="presentation"
          onClick={() => !broadcastSending && setBroadcastOpen(false)}
        >
          <div
            className="um-broadcast-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="um-broadcast-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="um-broadcast-header">
              <h2 id="um-broadcast-title" className="um-broadcast-title">
                Send notification
              </h2>
              <button
                type="button"
                className="um-broadcast-close"
                onClick={() => !broadcastSending && setBroadcastOpen(false)}
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <p className="um-broadcast-recipients">
              Filtered users: <strong>{users.length}</strong> (current table filters). Optional extra addresses: one per
              row; known users get the same bell + localized email as filtered recipients; unknown addresses get English
              email only.
            </p>
            {broadcastError && <div className="um-broadcast-error">{broadcastError}</div>}
            <div className="um-broadcast-field">
              <label htmlFor="um-broadcast-title-field">Title</label>
              <input
                id="um-broadcast-title-field"
                type="text"
                maxLength={255}
                value={broadcastTitle}
                onChange={(e) => setBroadcastTitle(e.target.value)}
                disabled={broadcastSending}
                placeholder="Notification title"
              />
            </div>
            <div className="um-broadcast-field um-broadcast-field-rich">
              <span className="um-broadcast-field-label" id="um-broadcast-message-label">
                Message
              </span>
              <div
                className={broadcastSending ? 'um-broadcast-rich-editor-wrap is-disabled' : 'um-broadcast-rich-editor-wrap'}
                aria-labelledby="um-broadcast-message-label"
              >
                <NotificationRichEditor
                  editorKey={broadcastEditorKey}
                  initialHtml={broadcastMessage}
                  onHtmlChange={setBroadcastMessage}
                />
              </div>
            </div>
            <div className="um-broadcast-field">
              <span className="um-broadcast-field-label" id="um-broadcast-extra-emails-label">
                Additional email addresses (optional)
              </span>
              <div
                className="um-broadcast-email-rows"
                role="group"
                aria-labelledby="um-broadcast-extra-emails-label"
              >
                {broadcastEmailRows.map((value, index) => (
                  <div key={index} className="um-broadcast-email-row">
                    <input
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      value={value}
                      onChange={(e) => updateBroadcastEmailRow(index, e.target.value)}
                      disabled={broadcastSending}
                      placeholder="name@company.com"
                      aria-label={`Additional email ${index + 1}`}
                    />
                    <button
                      type="button"
                      className="um-broadcast-email-remove"
                      onClick={() => removeBroadcastEmailRow(index)}
                      disabled={broadcastSending}
                      title="Remove row"
                      aria-label={`Remove email row ${index + 1}`}
                    >
                      <Trash2 className="um-broadcast-email-remove-icon" aria-hidden />
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="um-broadcast-add-email"
                onClick={addBroadcastEmailRow}
                disabled={broadcastSending || broadcastEmailRows.length >= 200}
              >
                <Plus className="um-broadcast-add-email-icon" aria-hidden />
                Add email
              </button>
            </div>
            <div className="um-broadcast-footer">
              <button
                type="button"
                className="um-broadcast-btn-muted"
                onClick={() => !broadcastSending && setBroadcastOpen(false)}
                disabled={broadcastSending}
              >
                Cancel
              </button>
              <button
                type="button"
                className="um-broadcast-btn-primary"
                onClick={handleBroadcastSend}
                disabled={
                  broadcastSending ||
                  (users.length === 0 &&
                    collectBroadcastAdditionalEmails(broadcastEmailRows).emails.length === 0)
                }
              >
                {broadcastSending ? 'Sending…' : 'Send'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={confirmModal.isOpen}
        onClose={() => setConfirmModal({ isOpen: false, type: null, userId: null })}
        onConfirm={confirmModal.type === 'delete' ? confirmDelete : confirmDeactivate}
        title={confirmModal.type === 'delete' ? 'Delete User' : 'Deactivate User'}
        message={confirmModal.type === 'delete'
          ? 'Are you sure you want to delete this user? This action cannot be undone.'
          : 'Are you sure you want to deactivate this user?'
        }
        confirmText={confirmModal.type === 'delete' ? 'Delete' : 'Deactivate'}
        cancelText="Cancel"
        type={confirmModal.type === 'delete' ? 'danger' : 'warning'}
      />
    </div>
  );
};

export default ManageUsers;
