import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { masterService } from '../../services/masterService';
import MasterTable from '../../components/MasterManagement/MasterTable';
import MasterForm from '../../components/MasterManagement/MasterForm';
import ConfirmationModal from '../../modules/user-management/components/common/ConfirmationModal';
import { useSnackbar } from '../../modules/user-management/context/SnackbarContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { usePagination } from '../../hooks/usePagination';
import Pagination from '../../components/common/Pagination';
import '../../modules/user-management/styles/Common.css';

const ManageMasters = () => {
  const { t } = useTranslation();
  const { success, error: showError } = useSnackbar();
  const [selectedMasterType, setSelectedMasterType] = useState('regioncenter');
  const [records, setRecords] = useState([]);
  const [aggregates, setAggregates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [searchInput, setSearchInput] = useState('');
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, recordId: null });

  const debouncedSearch = useDebouncedValue(searchInput);
  const { displayedItems, currentPage, setCurrentPage, totalRecords, totalPages, startIndex, endIndex, resetPage } = usePagination(records);

  const masterTypeOptions = useMemo(() => [
    { value: 'regioncenter', label: t('pages.manageMasters.typeRegionCenter') },
    { value: 'model', label: t('pages.manageMasters.typeModel') },
    { value: 'smtype', label: t('pages.manageMasters.typeSmType') },
    { value: 'countries', label: t('pages.manageMasters.typeCountries') },
    { value: 'aggregate', label: t('pages.manageMasters.typeAggregate') },
    { value: 'subaggregate', label: t('pages.manageMasters.typeSubaggregate') },
  ], [t]);

  const getMasterTypeLabel = (type) => {
    const option = masterTypeOptions.find(opt => opt.value === type);
    return option ? option.label : type;
  };

  useEffect(() => {
    resetPage();
    loadData();
    if (selectedMasterType === 'subaggregate') {
      loadAggregates();
    }
  }, [selectedMasterType, debouncedSearch]);

  const loadAggregates = async () => {
    try {
      const data = await masterService.getAll('aggregate', { isActive: 1 });
      setAggregates(data);
    } catch (error) {
      console.error('Failed to load aggregates:', error);
      showError(t('pages.manageMasters.toastLoadAggregates'));
    }
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const data = await masterService.getAll(selectedMasterType, {
        isActive: 1,
        ...(debouncedSearch && { search: debouncedSearch })
      });
      setRecords(data);
    } catch (error) {
      console.error('Failed to load data:', error);
      showError(t('pages.manageMasters.toastLoadData'));
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = async () => {
    if (selectedMasterType === 'subaggregate') {
      await loadAggregates();
    }
    setEditingRecord(null);
    setShowForm(true);
  };

  const handleEdit = async (record) => {
    try {
      if (selectedMasterType === 'subaggregate') {
        await loadAggregates();
      }
      const fullRecord = await masterService.getById(selectedMasterType, record.id);
      setEditingRecord(fullRecord);
      setShowForm(true);
    } catch (error) {
      console.error('Failed to load record data:', error);
      showError(t('pages.manageMasters.toastLoadEdit'));
    }
  };

  const handleDelete = (id) => {
    setConfirmModal({ isOpen: true, recordId: id });
  };

  const confirmDelete = async () => {
    const recordId = confirmModal.recordId;
    setConfirmModal({ isOpen: false, recordId: null });
    try {
      await masterService.delete(selectedMasterType, recordId);
      success(t('pages.manageMasters.toastDeleteOk'));
      loadData();
    } catch (error) {
      showError(error.response?.data?.error || t('pages.manageMasters.toastDeleteFail'));
    }
  };

  const handleFormSubmit = async (formData) => {
    try {
      if (editingRecord) {
        await masterService.update(selectedMasterType, editingRecord.id, formData);
        success(t('pages.manageMasters.toastUpdateOk'));
      } else {
        await masterService.create(selectedMasterType, formData);
        success(t('pages.manageMasters.toastCreateOk'));
      }
      setShowForm(false);
      setEditingRecord(null);
      loadData();
      if (selectedMasterType === 'aggregate') {
        await loadAggregates();
      }
    } catch (error) {
      showError(error.response?.data?.error || t('pages.manageMasters.toastSaveFail'));
    }
  };

  const handleFormCancel = () => {
    setShowForm(false);
    setEditingRecord(null);
  };

  const selectedMasterLabel = getMasterTypeLabel(selectedMasterType);
  const selectedMasterEntity = selectedMasterLabel.replace(/\s*Master$/, '').trim();

  return (
    <div className="manage-masters-content min-w-0 w-full">
      <div className="bg-white rounded-[10px] p-4 shadow-[0_2px_8px_rgba(0,0,0,0.04)] md:p-5">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-semibold text-[#344054] flex items-center gap-2">
            {t('pages.manageMasters.title')}
            <span className="inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-md bg-[#EAECF0] text-[#667085] text-xs font-medium">
              {masterTypeOptions.length}
            </span>
          </h2>
        </div>

        <div className="flex min-w-0 flex-col gap-6 md:flex-row">
          <div className="masters-list-column">
            <div className="masters-list">
              {masterTypeOptions.map(option => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setSelectedMasterType(option.value)}
                  className={`master-item ${selectedMasterType === option.value ? 'selected' : ''}`}
                  title={option.label}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-base font-semibold text-[#344054] flex items-center gap-2">
                {selectedMasterLabel}
                <span className="inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-md bg-[#EAECF0] text-[#667085] text-xs font-medium">
                  {totalRecords}
                </span>
              </div>
              <div className="ml-auto flex w-full flex-wrap items-center gap-3 md:w-auto">
                <div className="relative min-w-0 w-full max-w-full flex-1 md:max-w-md">
                  <span className="absolute inset-y-0 left-3 flex items-center text-[#98A2B3]">
                    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.5" />
                      <path d="M15 15L12.5 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                  </span>
                  <input
                    type="text"
                    placeholder={t('pages.manageMasters.searchByEntity', { entity: selectedMasterEntity.toLowerCase() })}
                    value={searchInput}
                    onChange={e => setSearchInput(e.target.value)}
                    className="h-10 min-w-0 w-full rounded-lg border border-[#EAECF0] bg-white pl-10 pr-4 text-sm leading-5 text-[#475467] transition-all duration-200 placeholder:text-[#98A2B3] focus:border-[#D0D5DD] focus:outline-none focus:ring-0"
                  />
                </div>
                <button
                  className="border-common h-10 px-4 py-2 flex items-center gap-2 text-sm"
                  onClick={handleAdd}
                >
                  <span>+</span>
                  {t('pages.manageMasters.newEntity', { entity: selectedMasterEntity })}
                </button>
              </div>
            </div>

            <div className="master-table-container min-w-0 overflow-x-auto rounded-lg border border-gray-200">
              <MasterTable
                masterType={selectedMasterType}
                records={displayedItems}
                startIndex={startIndex}
                onEdit={handleEdit}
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
        </div>

        {showForm && (
          <MasterForm
            masterType={selectedMasterType}
            record={editingRecord}
            aggregates={aggregates}
            onSubmit={handleFormSubmit}
            onCancel={handleFormCancel}
          />
        )}

        <ConfirmationModal
          isOpen={confirmModal.isOpen}
          onClose={() => setConfirmModal({ isOpen: false, recordId: null })}
          onConfirm={confirmDelete}
          title={t('pages.manageMasters.deleteTitle')}
          message={t('pages.manageMasters.deleteMessage')}
          confirmText={t('pages.manageMasters.deleteConfirm')}
          cancelText={t('pages.manageMasters.cancel')}
          type="danger"
        />
      </div>
    </div>
  );
};

export default ManageMasters;
