import React, { useMemo, useState } from 'react';
import { HiPencil } from 'react-icons/hi';
import DropdownSelect from '../../components/common/DropdownSelect';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../app/components/ui/table';
import './MasterModel.css';

const baseRows = [
  { name: 'severity', parentId: 'FieldFix', description: 'Severity', status: 'Active' },
  { name: 'File Format', parentId: 'DROPDOWN', description: 'Campaign Launch Year', status: 'Active' },
  { name: 'Campaign Launch Year', parentId: 'MENU_COUNT', description: 'Severity', status: 'Active' },
  { name: 'DROPDOWN', parentId: 'FieldFix', description: 'Severity', status: 'Active' },
  { name: 'Vehicle Category', parentId: 'FieldFix', description: 'Vehicle Category', status: 'Active' },
  { name: 'Campaign Progress Percentage', parentId: 'DROPDOWN', description: 'Campaign Progress Percentage', status: 'Inactive' },
  { name: 'Help Manual', parentId: 'FieldFix', description: 'Help Manual', status: 'Inactive' },
  { name: 'Field Fix', parentId: 'FieldFix', description: 'Severity', status: 'Active' },
  { name: 'Target Date', parentId: 'DROPDOWN', description: 'Target Date', status: 'Active' },
  { name: 'Source Of Supply', parentId: 'FieldFix', description: 'Source Of Supply', status: 'Active' },
];

const generatedRows = Array.from({ length: 18 }, (_, idx) => ({
  name: `Config Group ${idx + 11}`,
  parentId: idx % 2 === 0 ? 'FieldFix' : 'DROPDOWN',
  description: `Description ${idx + 11}`,
  status: idx % 5 === 0 ? 'Inactive' : 'Active',
}));

const initialConfigGroups = [...baseRows, ...generatedRows].map((item, index) => ({
  id: index + 1,
  ...item,
  additionalFields: Array.from({ length: 10 }, (_, i) => (i === 0 ? item.name : '')),
}));

const emptyForm = {
  groupName: '',
  parentId: '',
  status: '',
  description: '',
  additionalFields: Array.from({ length: 12 }, () => ''),
};

const ConfigGroup = () => {
  const [configGroups, setConfigGroups] = useState(initialConfigGroups);
  const [searchText, setSearchText] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState(emptyForm);
  const recordsPerPage = 10;

  const filteredGroups = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return configGroups;
    return configGroups.filter(row => row.name.toLowerCase().includes(q));
  }, [configGroups, searchText]);

  const totalRecords = filteredGroups.length;
  const totalPages = Math.max(1, Math.ceil(totalRecords / recordsPerPage));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * recordsPerPage;
  const endIndex = startIndex + recordsPerPage;
  const displayedGroups = filteredGroups.slice(startIndex, endIndex);

  const parentOptions = useMemo(() => {
    const set = new Set(configGroups.map(row => row.parentId).filter(Boolean));
    return Array.from(set);
  }, [configGroups]);

  const openAddModal = () => {
    setEditingId(null);
    setFormData(emptyForm);
    setIsModalOpen(true);
  };

  const openEditModal = (row) => {
    setEditingId(row.id);
    setFormData({
      groupName: row.name,
      parentId: row.parentId,
      status: row.status,
      description: row.description,
      additionalFields: Array.from({ length: 12 }, (_, i) => row.additionalFields[i] || ''),
    });
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
    setFormData(emptyForm);
  };

  const handleFieldChange = (key, value) => {
    setFormData(prev => ({ ...prev, [key]: value }));
  };

  const handleAdditionalFieldChange = (index, value) => {
    setFormData(prev => {
      const additionalFields = [...prev.additionalFields];
      additionalFields[index] = value;
      return { ...prev, additionalFields };
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.groupName.trim() || !formData.parentId || !formData.status || !formData.description.trim()) {
      return;
    }

    const payload = {
      name: formData.groupName.trim(),
      parentId: formData.parentId,
      status: formData.status,
      description: formData.description.trim(),
      additionalFields: formData.additionalFields.slice(0, 10),
    };

    if (editingId) {
      setConfigGroups(prev => prev.map(row => (row.id === editingId ? { ...row, ...payload } : row)));
    } else {
      setConfigGroups(prev => [{ id: Date.now(), ...payload }, ...prev]);
      setCurrentPage(1);
    }

    closeModal();
  };

  return (
    <div className="master-model-tab-content">
      <div className="bg-white rounded-[10px] p-3 border border-[#EAECF0]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <h3 className="text-[15px] font-semibold text-[#344054] flex items-center gap-2">
            Config Groups
            <span className="inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-md bg-[#EAECF0] text-[#667085] text-xs font-medium">
              {totalRecords}
            </span>
          </h3>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="relative flex-1 min-w-0 md:flex-initial">
              <span className="absolute inset-y-0 left-3 flex items-center text-[#98A2B3]">
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M15 15L12.5 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </span>
              <input
                type="text"
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search by group name"
                className="w-full md:w-56 h-10 pl-10 pr-3 border border-[#EAECF0] rounded-lg text-sm text-[#475467] bg-white placeholder:text-[#98A2B3] focus:outline-none focus:border-[#D0D5DD]"
              />
            </div>

            <button
              type="button"
              onClick={openAddModal}
              className="border-common h-10 px-4 py-2 text-sm flex items-center gap-2"
            >
              <span>+</span>
              Config Group
            </button>
          </div>
        </div>

        <div className="min-w-0 max-w-full overflow-hidden rounded-lg border border-[#EAECF0]">
          <div className="overflow-x-auto" style={{ WebkitOverflowScrolling: 'touch' }}>
            <Table variant="data" withScrollContainer={false}>
              <TableHeader>
                <TableRow className="border-0 hover:bg-transparent">
                  <TableHead className="px-3 py-3 text-left text-xs font-medium text-[#667085]">Group Name</TableHead>
                  <TableHead className="px-3 py-3 text-left text-xs font-medium text-[#667085]">Parent Id</TableHead>
                  <TableHead className="px-3 py-3 text-left text-xs font-medium text-[#667085]">Description</TableHead>
                  <TableHead className="px-3 py-3 text-center text-xs font-medium text-[#667085]" colSpan={10}>
                    Additional Fields
                  </TableHead>
                  <TableHead className="px-3 py-3 text-left text-xs font-medium text-[#667085]">Status</TableHead>
                  <TableHead className="px-3 py-3 text-left text-xs font-medium text-[#667085]">Action</TableHead>
                </TableRow>
                <TableRow className="border-0 hover:bg-transparent">
                  <TableHead className="px-3 py-2" />
                  <TableHead className="px-3 py-2" />
                  <TableHead className="px-3 py-2" />
                  {Array.from({ length: 10 }, (_, i) => (
                    <TableHead key={`field-col-${i + 1}`} className="min-w-7 px-2 py-2 text-center text-xs font-medium text-[#667085]">
                      {i + 1}
                    </TableHead>
                  ))}
                  <TableHead className="px-3 py-2" />
                  <TableHead className="px-3 py-2" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {displayedGroups.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="px-3 py-2.5 text-sm text-[#475467]">{row.name}</TableCell>
                    <TableCell className="px-3 py-2.5 text-sm text-[#475467]">{row.parentId}</TableCell>
                    <TableCell className="px-3 py-2.5 text-sm text-[#475467]">{row.description}</TableCell>
                    {Array.from({ length: 10 }, (_, index) => (
                      <TableCell key={`${row.id}-af-${index}`} className="px-2 py-2.5 text-center text-xs text-[#98A2B3]">
                        {row.additionalFields[index] ? '•' : ''}
                      </TableCell>
                    ))}
                    <TableCell className="px-3 py-2.5">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-medium ${
                          row.status === 'Active'
                            ? 'bg-[#D1FADF] text-[#027A48]'
                            : 'bg-[#EAECF0] text-[#475467]'
                        }`}
                      >
                        {row.status}
                      </span>
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      <button type="button" onClick={() => openEditModal(row)} className="text-[#475467] hover:text-[#101828]">
                        <HiPencil size={14} />
                      </button>
                    </TableCell>
                  </TableRow>
                ))}
                {displayedGroups.length === 0 && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={16} className="px-3 py-10 text-center text-sm text-[#98A2B3]">
                      No config groups found.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 mt-4">
          <span className="text-sm text-[#667085]">
            Showing {Math.min(endIndex, totalRecords)} results out of {totalRecords}
          </span>
          <div className="flex gap-2 items-center">
            <button className="w-8 h-8 border border-[#D0D5DD] bg-white rounded-md text-sm font-medium text-[#344054]">
              {safeCurrentPage}
            </button>
            <span className="text-sm text-[#667085]">of {totalPages}</span>
            <div className="flex border border-[#D0D5DD] rounded-md overflow-hidden">
              <button
                type="button"
                className="w-8 h-8 bg-white text-[#667085] disabled:opacity-40"
                disabled={safeCurrentPage === 1}
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              >
                &#8249;
              </button>
              <button
                type="button"
                className="w-8 h-8 bg-white text-[#667085] border-l border-[#D0D5DD] disabled:opacity-40"
                disabled={safeCurrentPage === totalPages}
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              >
                &#8250;
              </button>
            </div>
          </div>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-[860px] max-h-[90vh] overflow-y-auto shadow-xl border border-[#EAECF0]">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#EAECF0]">
              <h4 className="text-[28px] leading-none font-semibold text-[#344054]">
                {editingId ? 'Edit Config Group' : 'Add Config Group'}
              </h4>
              <button type="button" onClick={closeModal} className="text-[#667085] hover:text-[#344054] text-lg leading-none">×</button>
            </div>

            <form onSubmit={handleSubmit} className="p-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                <div>
                  <label className="block text-xs text-[#344054] mb-1">Group Name<span className="text-[#D92D20]">*</span></label>
                  <input
                    type="text"
                    value={formData.groupName}
                    onChange={(e) => handleFieldChange('groupName', e.target.value)}
                    placeholder="Enter group name"
                    className="w-full h-10 px-3 text-sm border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#D0D5DD]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#344054] mb-1">Parent Id<span className="text-[#D92D20]">*</span></label>
                  <DropdownSelect
                    value={formData.parentId}
                    onValueChange={(value) => handleFieldChange('parentId', value)}
                    placeholder="Select parent ID"
                    triggerClassName="h-10 border-[#D0D5DD] focus:border-[#D0D5DD] focus:ring-[#D0D5DD]/20"
                    options={parentOptions.map((opt) => ({ value: opt, label: opt }))}
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#344054] mb-1">Status<span className="text-[#D92D20]">*</span></label>
                  <DropdownSelect
                    value={formData.status}
                    onValueChange={(value) => handleFieldChange('status', value)}
                    placeholder="Select status"
                    triggerClassName="h-10 border-[#D0D5DD] focus:border-[#D0D5DD] focus:ring-[#D0D5DD]/20"
                    options={[
                      { value: 'Active', label: 'Active' },
                      { value: 'Inactive', label: 'Inactive' }
                    ]}
                  />
                </div>
              </div>

              <div className="mb-3">
                <label className="block text-xs text-[#344054] mb-1">Description<span className="text-[#D92D20]">*</span></label>
                <textarea
                  value={formData.description}
                  onChange={(e) => handleFieldChange('description', e.target.value)}
                  placeholder="Enter description"
                  rows={2}
                  className="w-full px-3 py-2 text-sm border border-[#D0D5DD] rounded-lg resize-none focus:outline-none focus:border-[#D0D5DD]"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
                {Array.from({ length: 12 }, (_, idx) => (
                  <div key={`af-input-${idx + 1}`}>
                    <label className="block text-xs text-[#344054] mb-1">
                      Additional Field {idx + 1}{idx < 10 ? <span className="text-[#D92D20]">*</span> : null}
                    </label>
                    <input
                      type="text"
                      value={formData.additionalFields[idx]}
                      onChange={(e) => handleAdditionalFieldChange(idx, e.target.value)}
                      placeholder="Enter name"
                      className="w-full h-10 px-3 text-sm border border-[#D0D5DD] rounded-lg focus:outline-none focus:border-[#D0D5DD]"
                    />
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={closeModal} className="h-10 px-4 border border-[#D0D5DD] rounded-lg text-[#475467] text-sm font-medium hover:bg-[#F9FAFB]">
                  Cancel
                </button>
                <button type="submit" className="h-10 px-5 border border-[#D80C0C] rounded-lg text-[#D80C0C] text-sm font-medium hover:bg-[#FFF3F3]">
                  {editingId ? 'Save' : 'Add'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ConfigGroup;




