import React from 'react';
import { TableHead } from '../../../../app/components/ui/table';

const RoleHeader = ({ role }) => {
  return (
    <TableHead className="border-b border-[#E7E7E7] bg-[#F5F6F8] px-3 py-2 text-center">
      <div className="flex flex-col items-center gap-3">
        <span
          className="text-center text-sm font-medium text-[#6A7282]"
          title={role.name}
        >
          {role.name.length > 20 ? `${role.name.substring(0, 20)}...` : role.name}
        </span>
        <div className="flex items-center justify-center gap-8">
          <span className="whitespace-nowrap text-[10px] font-medium text-[#6A7282]">
            Full
          </span>
          <span className="whitespace-nowrap text-[10px] font-medium text-[#6A7282]">
            Read
          </span>
        </div>
      </div>
    </TableHead>
  );
};

export default RoleHeader;
