import React from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../../../app/components/ui/table';

const ApiRegistryTable = ({ apis, modules, onEdit, onDelete }) => {
  const getModuleName = (moduleKey) => {
    const module = modules.find((m) => m.key === moduleKey);
    return module ? module.name : moduleKey;
  };

  const getMethodBadgeColors = (method) => {
    const colors = {
      GET: 'bg-blue-500 text-white',
      POST: 'bg-green-500 text-white',
      PUT: 'bg-orange-500 text-white',
      DELETE: 'bg-red-500 text-white',
      PATCH: 'bg-teal-500 text-white',
    };
    return colors[method] || 'bg-gray-500 text-white';
  };

  const getAccessBadgeColors = (access) => {
    return access === 'FULL' ? 'bg-green-600 text-white' : 'bg-cyan-600 text-white';
  };

  if (apis.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-muted/30 py-12 text-center text-muted-foreground">
        <p className="m-0 text-base font-medium">
          No API registrations found. Click &quot;Add API&quot; to register a new endpoint.
        </p>
      </div>
    );
  }

  return (
    <Table variant="data" className="rounded-md shadow-md">
      <TableHeader>
        <TableRow className="border-0 hover:bg-transparent">
          <TableHead>Method</TableHead>
          <TableHead>Path</TableHead>
          <TableHead>Module</TableHead>
          <TableHead>Required Access</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {apis.map((api) => (
          <TableRow
            key={api.id}
            data-inactive={!api.isActive ? 'true' : undefined}
            className={!api.isActive ? 'opacity-60' : undefined}
          >
            <TableCell>
              <span
                className={`inline-block rounded px-3 py-1 text-xs font-semibold uppercase ${getMethodBadgeColors(api.method)}`}
              >
                {api.method}
              </span>
            </TableCell>
            <TableCell className="font-mono">
              <code className="rounded bg-gray-100 px-2 py-1 text-gray-800">{api.path}</code>
            </TableCell>
            <TableCell>{getModuleName(api.moduleKey)}</TableCell>
            <TableCell>
              <span
                className={`inline-block rounded px-3 py-1 text-xs font-semibold ${getAccessBadgeColors(api.requiredAccess)}`}
              >
                {api.requiredAccess}
              </span>
            </TableCell>
            <TableCell>
              <span
                className={`inline-block rounded px-3 py-1 text-xs font-medium ${
                  api.isActive ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                }`}
              >
                {api.isActive ? 'Active' : 'Inactive'}
              </span>
            </TableCell>
            <TableCell>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="cursor-pointer rounded border-0 bg-transparent px-2 py-1 text-xl transition-colors hover:bg-blue-100"
                  onClick={() => onEdit(api)}
                  title="Edit"
                >
                  ✏️
                </button>
                <button
                  type="button"
                  className="cursor-pointer rounded border-0 bg-transparent px-2 py-1 text-xl transition-colors hover:bg-red-100"
                  onClick={() => onDelete(api.id)}
                  title="Delete"
                >
                  🗑️
                </button>
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
};

export default ApiRegistryTable;
