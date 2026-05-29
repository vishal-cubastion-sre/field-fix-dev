import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { countryRoMappingService } from '../../services/countryRoMappingService';
import CountryMappingTable from './components/CountryMappingTable';
import CountryMappingForm from './components/CountryMappingForm';
import ConfirmationModal from '../../modules/user-management/components/common/ConfirmationModal';
import { useSnackbar } from '../../modules/user-management/context/SnackbarContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { usePagination } from '../../hooks/usePagination';
import Pagination from '../../components/common/Pagination';

const CountryMapping = () => {
  const { t } = useTranslation();
  const { success, error: showError } = useSnackbar();
  const [records, setRecords] = useState([]);
  const [regionCenters, setRegionCenters] = useState([]);
  const [countries, setCountries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [searchInput, setSearchInput] = useState('');
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, recordId: null });

  const debouncedSearch = useDebouncedValue(searchInput);
  const { displayedItems, currentPage, setCurrentPage, totalRecords, totalPages, startIndex, endIndex, resetPage } = usePagination(records);

  useEffect(() => {
    loadDropdowns();
  }, []);

  useEffect(() => {
    resetPage();
    loadMappings();
  }, [debouncedSearch]);

  const loadDropdowns = async () => {
    try {
      const data = await countryRoMappingService.getDropdownData();
      setRegionCenters(data.regionCenters || []);
      setCountries(data.countries || []);
    } catch (error) {
      showError(error.message || 'Failed to load dropdown data');
    }
  };

  const loadMappings = async () => {
    try {
      setLoading(true);
      const data = await countryRoMappingService.getAll({
        isActive: true,
        search: debouncedSearch || undefined
      });
      setRecords(data);
    } catch (error) {
      showError(error.message || t('pages.countryMapping.toastLoadFail'));
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = () => {
    setEditingRecord(null);
    setShowForm(true);
  };

  const handleEdit = (record) => {
    setEditingRecord(record);
    setShowForm(true);
  };

  const handleDelete = (id) => {
    setConfirmModal({ isOpen: true, recordId: id });
  };

  const confirmDelete = async () => {
    const recordId = confirmModal.recordId;
    setConfirmModal({ isOpen: false, recordId: null });
    try {
      await countryRoMappingService.delete(recordId);
      success('Mapping deleted successfully');
      await loadMappings();
    } catch (error) {
      showError(error.message || 'Failed to delete mapping');
    }
  };

  const handleFormSubmit = async (formData) => {
    try {
      if (editingRecord) {
        await countryRoMappingService.update(editingRecord.id, formData);
        success('Mapping updated successfully');
      } else {
        await countryRoMappingService.create(formData);
        success('Mapping created successfully');
      }
      setShowForm(false);
      setEditingRecord(null);
      await loadMappings();
    } catch (error) {
      showError(error.message || 'Failed to save mapping');
    }
  };

  return (
    <div className="manage-masters-content">
      <div className="bg-white rounded-[10px] p-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
        <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
          <div className="text-base font-semibold text-[#344054] flex items-center gap-2">
            {t('pages.countryMapping.listTitle')}
            <span className="inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-md bg-[#EAECF0] text-[#667085] text-xs font-medium">
              {totalRecords}
            </span>
          </div>
          <div className="flex items-center gap-3 flex-wrap ml-auto">
            <div className="relative flex-1 min-w-[min(100%,17rem)] sm:min-w-[18rem] sm:flex-initial sm:shrink-0">
              <span className="absolute inset-y-0 left-3 flex items-center text-[#98A2B3]">
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M15 15L12.5 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </span>
              <input
                type="text"
                placeholder={t('pages.countryMapping.searchPlaceholder')}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="w-full sm:w-96 sm:min-w-[22rem] min-w-0 h-11 pl-10 pr-4 border border-[#EAECF0] rounded-lg text-sm leading-5 bg-white text-[#475467] transition-all duration-200 focus:outline-none focus:border-[#D0D5DD] focus:ring-0 placeholder:text-[#98A2B3]"
              />
            </div>
            <button className="border-common h-10 px-4 py-2 flex items-center gap-2 text-sm" onClick={handleAdd}>
              <span>+</span>
              New Country Mapping
            </button>
          </div>
        </div>

        <div className="border border-gray-200 rounded-lg overflow-hidden master-table-container">
          {loading ? (
            <div className="p-8 text-center text-sm text-[#667085]">{t('pages.countryMapping.loading')}</div>
          ) : (
            <CountryMappingTable
              records={displayedItems}
              currentPage={currentPage}
              recordsPerPage={10}
              onEdit={handleEdit}
              onDelete={handleDelete}
            />
          )}
        </div>

        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalRecords={totalRecords}
          endIndex={endIndex}
          onPageChange={setCurrentPage}
        />
      </div>

      {showForm && (
        <CountryMappingForm
          record={editingRecord}
          regionCenters={regionCenters}
          countries={countries}
          onSubmit={handleFormSubmit}
          onCancel={() => {
            setShowForm(false);
            setEditingRecord(null);
          }}
        />
      )}

      <ConfirmationModal
        isOpen={confirmModal.isOpen}
        onClose={() => setConfirmModal({ isOpen: false, recordId: null })}
        onConfirm={confirmDelete}
        title={t('pages.countryMapping.deleteTitle')}
        message={t('pages.countryMapping.deleteMessage')}
        confirmText={t('pages.countryMapping.deleteConfirm')}
        cancelText={t('pages.countryMapping.cancel')}
        type="danger"
      />
    </div>
  );
};

export default CountryMapping;
