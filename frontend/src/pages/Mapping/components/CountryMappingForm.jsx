import React, { useEffect, useState } from 'react';
import DropdownSelect from '../../../components/common/DropdownSelect';

const CountryMappingForm = ({ record, regionCenters, countries, onSubmit, onCancel }) => {
  const [formData, setFormData] = useState({
    roId: '',
    countryId: ''
  });
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (record) {
      setFormData({
        roId: String(record.roId),
        countryId: String(record.countryId)
      });
    } else {
      setFormData({
        roId: '',
        countryId: ''
      });
    }
    setErrors({});
  }, [record]);

  const validate = () => {
    const nextErrors = {};

    if (!formData.roId) {
      nextErrors.roId = 'Regional Office is required';
    }
    if (!formData.countryId) {
      nextErrors.countryId = 'Country is required';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!validate()) {
      return;
    }
    onSubmit({
      rcId: Number(formData.roId),
      countryId: Number(formData.countryId)
    });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex justify-center items-center z-[2000] p-4" onClick={onCancel}>
      <div className="bg-white rounded-xl w-full max-w-[520px] shadow-xl border border-[#EAECF0]" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 pt-5 pb-4 border-b border-[#EAECF0] flex items-center justify-between">
          <h2 className="text-[26px] font-semibold text-[#344054] leading-none">
            {record ? 'Edit Country Mapping' : 'Add New Country Mapping'}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            className="bg-transparent border-none text-[#98A2B3] text-lg leading-none cursor-pointer p-0"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 pb-5">
          <div className="mb-4">
            <label className="block mb-2 text-sm font-medium text-[#475467]">
              Regional Office<span className="text-[#D80C0C]">*</span>
            </label>
            <DropdownSelect
              value={formData.roId}
              onValueChange={(value) => setFormData((prev) => ({ ...prev, roId: value }))}
              placeholder="Select Regional Office"
              triggerClassName="h-11 border-[#EAECF0] focus:border-[#D0D5DD] focus:ring-[#D0D5DD]/20"
              options={regionCenters.map((item) => ({
                value: item.regioncenter_id,
                label: item.regioncenter_name
              }))}
            />
            {errors.roId && <p className="text-red-500 text-xs mt-1">{errors.roId}</p>}
          </div>

          <div className="mb-7">
            <label className="block mb-2 text-sm font-medium text-[#475467]">
              Country<span className="text-[#D80C0C]">*</span>
            </label>
            <DropdownSelect
              value={formData.countryId}
              onValueChange={(value) => setFormData((prev) => ({ ...prev, countryId: value }))}
              placeholder="Select Country"
              triggerClassName="h-11 border-[#EAECF0] focus:border-[#D0D5DD] focus:ring-[#D0D5DD]/20"
              options={countries.map((item) => ({
                value: item.country_id,
                label: item.country_name
              }))}
            />
            {errors.countryId && <p className="text-red-500 text-xs mt-1">{errors.countryId}</p>}
          </div>

          <div className="flex gap-3 justify-end">
            <button
              type="button"
              onClick={onCancel}
              className="min-w-[88px] h-10 px-4 rounded-lg border border-[#D0D5DD] text-[#667085] text-sm font-semibold bg-white hover:bg-gray-50"
              style={{ border: '1px solid #D0D5DD' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-w-[88px] h-10 px-4 rounded-lg border border-[#D80C0C] text-[#D80C0C] text-sm font-semibold bg-white hover:bg-[#fff3f3]"
              style={{ border: '1px solid #D80C0C' }}
            >
              {record ? 'Update' : 'Submit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CountryMappingForm;

