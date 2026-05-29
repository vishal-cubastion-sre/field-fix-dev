import React from 'react';
import { useTranslation } from 'react-i18next';
import { MoreVertical } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../../../app/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../../../app/components/ui/dropdown-menu';

const UserTable = ({
  users,
  roles,
  loading = false,
  allowMutations = true,
  onEdit,
  onActivate,
  onDeactivate,
  onDelete,
}) => {
  const { t } = useTranslation();
  const getRoleName = (user) => {
    if (Array.isArray(user.roles) && user.roles.length > 0) {
      return user.roles.map((role) => role.name).join(', ');
    }

    const role = roles.find((r) => r.id === user.roleId);
    return role ? role.name : t('userManagement.unknownRole');
  };

  const getStatusBadge = (isActive) => {
    return (
      <span
        className={
          isActive
            ? 'inline-flex items-center rounded-md bg-[#d1fae5] px-3 py-1 text-xs font-semibold uppercase text-[#065f46]'
            : 'inline-flex items-center rounded-md bg-[#e5e7eb] px-3 py-1 text-xs font-semibold uppercase text-[#6b7280]'
        }
      >
        {isActive ? t('userManagement.active') : t('userManagement.statusDeactivated')}
      </span>
    );
  };

  const handleMenuAction = (action, user) => {
    if (action === 'edit') {
      onEdit(user);
    } else if (action === 'deactivate') {
      onDeactivate(user.id);
    } else if (action === 'activate') {
      onActivate(user.id);
    } else if (action === 'delete') {
      onDelete(user.id);
    }
  };

  if (loading) {
    return null;
  }

  if (users.length === 0) {
    return (
      <div className="py-12 text-center text-[#6b7280]">
        <p className="m-0 text-base font-medium">No users found.</p>
      </div>
    );
  }

  return (
    <Table variant="data" withScrollContainer={false}>
      <TableHeader>
        <TableRow className="border-0 hover:bg-transparent">
          <TableHead>{t('userManagement.name')}</TableHead>
          <TableHead>{t('userManagement.email')}</TableHead>
          <TableHead>{t('userManagement.role')}</TableHead>
          <TableHead>{t('userManagement.region')}</TableHead>
          <TableHead>{t('userManagement.status')}</TableHead>
          <TableHead className="text-center">{t('userManagement.tableActionColumn')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {users.map((user) => (
          <TableRow key={user.id} data-inactive={!user.isActive ? 'true' : undefined}>
            <TableCell className="font-medium text-[#364153]">{user.name}</TableCell>
            <TableCell className="text-[#364153]">{user.email}</TableCell>
            <TableCell>{getRoleName(user)}</TableCell>
            <TableCell className="text-xs font-medium text-[#6A7282]">
              {Array.isArray(user.regions) && user.regions.length > 0
                ? user.regions.join(', ')
                : user.region || '—'}
            </TableCell>
            <TableCell>{getStatusBadge(user.isActive)}</TableCell>
            <TableCell className="text-center">
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#6A7282] transition-colors hover:bg-[#F5F6F8] hover:text-[#364153] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D80C0C]/25"
                    aria-label={t('userManagement.actionsMenuAria')}
                  >
                    <MoreVertical className="h-4 w-4" strokeWidth={2} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-[10rem]">
                  <DropdownMenuItem
                    className="cursor-pointer"
                    onSelect={() => handleMenuAction("edit", user)}
                  >
                    {allowMutations ? t('userManagement.edit') : t('userManagement.view')}
                  </DropdownMenuItem>
                  {allowMutations && user.isActive ? (
                    <DropdownMenuItem
                      className="cursor-pointer"
                      onSelect={() => handleMenuAction("deactivate", user)}
                    >
                      {t('userManagement.deactivate')}
                    </DropdownMenuItem>
                  ) : null}
                  {allowMutations && !user.isActive ? (
                    <DropdownMenuItem
                      className="cursor-pointer"
                      onSelect={() => handleMenuAction("activate", user)}
                    >
                      Activate
                    </DropdownMenuItem>
                  ) : null}
                  {allowMutations ? (
                    <DropdownMenuItem
                      variant="destructive"
                      className="cursor-pointer"
                      onSelect={() => handleMenuAction("delete", user)}
                    >
                      {t('userManagement.delete')}
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
};

export default UserTable;
