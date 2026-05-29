import React from 'react';
import { FiEdit2, FiTrash2 } from 'react-icons/fi';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../../app/components/ui/table';

const CountryMappingTable = ({ records, currentPage, recordsPerPage, onEdit, onDelete }) => {
  if (records.length === 0) {
    return (
      <div className="text-center py-12 text-text-secondary bg-bg-secondary rounded-lg border border-border">
        <p className="m-0 text-base font-medium">No mappings found.</p>
      </div>
    );
  }

  const getSerialNumber = (index) => (currentPage - 1) * recordsPerPage + index + 1;

  return (
    <div className="min-w-0 w-full max-w-full overflow-x-auto rounded-lg border border-border bg-card">
      <Table variant="data" withScrollContainer={false}>
        <TableHeader>
          <TableRow className="border-0 hover:bg-transparent">
            <TableHead className="sticky top-0 z-10 bg-[#F5F6F8]">S. No.</TableHead>
            <TableHead className="sticky top-0 z-10 bg-[#F5F6F8]">Regional Office</TableHead>
            <TableHead className="sticky top-0 z-10 bg-[#F5F6F8]">Country</TableHead>
            <TableHead className="sticky top-0 z-10 bg-[#F5F6F8]">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {records.map((record, index) => (
            <TableRow key={record.id}>
              <TableCell>{getSerialNumber(index)}</TableCell>
              <TableCell>{record.regionalOfficeName}</TableCell>
              <TableCell>{record.countryName}</TableCell>
              <TableCell>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className="flex cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-[#344054] transition-all duration-200 hover:text-[#1F2937]"
                    onClick={() => onEdit(record)}
                    title="Edit"
                    aria-label="Edit mapping"
                  >
                    <FiEdit2 size={18} />
                  </button>
                  <button
                    type="button"
                    className="flex cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-[#FF0000] transition-all duration-200 hover:text-[#D80C0C]"
                    onClick={() => onDelete(record.id)}
                    title="Delete"
                    aria-label="Delete mapping"
                  >
                    <FiTrash2 size={18} />
                  </button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

export default CountryMappingTable;
