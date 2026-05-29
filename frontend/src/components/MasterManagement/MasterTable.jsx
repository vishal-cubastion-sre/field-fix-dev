import React from 'react';
import { FiEdit2, FiTrash2 } from 'react-icons/fi';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../app/components/ui/table';

const MasterTable = ({ masterType, records, startIndex = 0, onEdit, onDelete }) => {
  const masterTypeConfig = {
    region: { codeHeader: 'Region Code', nameHeader: 'Region Name' },
    regioncenter: { codeHeader: 'Regional Office Code', nameHeader: 'Regional Office Name' },
    countries: { codeHeader: 'Country Code', nameHeader: 'Country Name', hasIsoId: true },
    model: { codeHeader: 'Model Code', nameHeader: 'Model Name' },
    smtype: { codeHeader: 'SM Type Code', nameHeader: 'SM Type Name' },
    aggregate: { codeHeader: 'Aggregate Code', nameHeader: 'Aggregate Name' },
    subaggregate: { codeHeader: 'Sub Aggregate Code', nameHeader: 'Sub Aggregate Name' },
    categories: { codeHeader: 'Category Code', nameHeader: 'Category Name', hasApplicableBusiness: true },
  };

  const config = masterTypeConfig[masterType] || {};

  if (records.length === 0) {
    return (
      <div className="text-center py-12 text-text-secondary bg-bg-secondary rounded-lg border border-border">
        <p className="m-0 text-base font-medium">No records found.</p>
      </div>
    );
  }

  return (
    <div className="min-w-0 w-full max-w-full overflow-x-auto rounded-lg border border-border bg-card shadow-sm">
      <Table variant="data" withScrollContainer={false}>
        <TableHeader>
          <TableRow className="border-0 hover:bg-transparent">
            <TableHead className="sticky top-0 z-10 bg-[#F5F6F8]">S. No.</TableHead>
            <TableHead className="sticky top-0 z-10 bg-[#F5F6F8]">{config.nameHeader || 'Name'}</TableHead>
            {config.hasIsoId && (
              <TableHead className="sticky top-0 z-10 bg-[#F5F6F8]">ISO ID</TableHead>
            )}
            {config.hasAggregate && (
              <TableHead className="sticky top-0 z-10 bg-[#F5F6F8]">Aggregate</TableHead>
            )}
            {config.hasApplicableBusiness && (
              <TableHead className="sticky top-0 z-10 bg-[#F5F6F8]">Applicable Business</TableHead>
            )}
            <TableHead className="sticky top-0 z-10 bg-[#F5F6F8]">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {records.map((record, index) => (
            <TableRow key={record.id}>
              <TableCell>{startIndex + index + 1}</TableCell>
              <TableCell>{record.name}</TableCell>
              {config.hasIsoId && <TableCell className="text-muted-foreground">{record.isoId || '-'}</TableCell>}
              {config.hasAggregate && <TableCell>{record.aggregateName || '-'}</TableCell>}
              {config.hasApplicableBusiness && (
                <TableCell className="text-muted-foreground">{record.applicableBusiness || '-'}</TableCell>
              )}
              <TableCell>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className="flex cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-[#344054] transition-all duration-200 hover:text-[#1F2937]"
                    onClick={() => onEdit(record)}
                    title="Edit"
                    aria-label="Edit record"
                  >
                    <FiEdit2 size={18} />
                  </button>
                  <button
                    type="button"
                    className="flex cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-[#FF0000] transition-all duration-200 hover:text-[#D80C0C]"
                    onClick={() => onDelete(record.id)}
                    title="Delete"
                    aria-label="Delete record"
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

export default MasterTable;
