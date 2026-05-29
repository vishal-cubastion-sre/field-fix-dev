import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '../../hooks/useLanguage';
import DropdownSelect from '../../../../components/common/DropdownSelect';
import { masterService } from '../../../../services/masterService';

const CLEAR_ROLE_VALUE = '__clear_role__';
const SUPPORTED_PROFILE_LANGS = ['en', 'de', 'es', 'it', 'fr'];

// MultiSelect Component with Chips (dropdown rendered in portal so it isn't clipped by modal)
const MultiSelect = ({
  options,
  value,
  onChange,
  placeholder,
  disabled,
  error,
  getOptionLabel = (opt) => opt.label || opt
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const MENU_MAX_HEIGHT = 320;
  const [menuStyle, setMenuStyle] = useState({ top: 0, left: 0, width: 200, openAbove: false });
  const wrapperRef = useRef(null);
  const menuRef = useRef(null);

  useLayoutEffect(() => {
    if (isOpen && wrapperRef.current) {
      const rect = wrapperRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const openAbove = spaceBelow < MENU_MAX_HEIGHT && spaceAbove >= spaceBelow;
      setMenuStyle({
        ...(openAbove
          ? { bottom: window.innerHeight - rect.top + 4, top: undefined }
          : { top: rect.bottom + 4, bottom: undefined }
        ),
        left: rect.left,
        width: Math.max(rect.width, 220),
        openAbove
      });
    }
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (wrapperRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return;
      setIsOpen(false);
      setSearchTerm('');
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedValues = Array.isArray(value) ? value : [];

  const filteredOptions = options.filter(opt => {
    const label = typeof opt === 'string' ? opt : (opt.label || opt.value || '');
    return label.toLowerCase().includes(searchTerm.toLowerCase()) &&
      !selectedValues.includes(typeof opt === 'string' ? opt : opt.value);
  });

  const handleSelect = (optionValue) => {
    if (!selectedValues.includes(optionValue)) {
      onChange([...selectedValues, optionValue]);
    }
    setSearchTerm('');
    setIsOpen(false);
  };

  const handleRemove = (valueToRemove) => {
    onChange(selectedValues.filter(v => v !== valueToRemove));
  };

  const getDisplayLabel = (val) => {
    const option = options.find(opt => {
      const optValue = typeof opt === 'string' ? opt : opt.value;
      return optValue === val;
    });
    if (typeof option === 'string') return option;
    return option?.label || option?.value || val;
  };

  return (
    <div className="multi-select-wrapper relative" ref={wrapperRef}>
      <div
        className={`multi-select-trigger min-h-[42px] border rounded-lg px-3 py-1.5 cursor-text bg-white transition-all duration-200 ${error ? 'border-[#FECACA] bg-[#FEF2F2]' : 'border-[#D1D5DB]'
          } ${disabled ? 'opacity-70 cursor-not-allowed bg-[#F9FAFB]' : 'hover:border-[#9CA3AF] focus-within:border-[#D80C0C] focus-within:ring-2 focus-within:ring-[#FFD4D4]'}`}
        onClick={() => !disabled && setIsOpen(true)}
      >
        <div className="flex flex-wrap gap-1.5 items-center pr-6">
          {selectedValues.map((val) => (
            <span
              key={val}
              className="inline-flex items-center gap-1 px-2 py-1 bg-[#F5F6F8] text-[#344054] rounded-md text-xs font-medium border border-[#E5E7EB]"
            >
              {getDisplayLabel(val)}
              {!disabled && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemove(val);
                  }}
                  className="text-[#98A2B3] hover:text-[#D80C0C] focus:outline-none leading-none"
                >
                  <span className="text-xs font-bold">×</span>
                </button>
              )}
            </span>
          ))}
          <input
            type="text"
            placeholder={selectedValues.length === 0 ? placeholder : ''}
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setIsOpen(true);
            }}
            onFocus={() => setIsOpen(true)}
            onClick={() => setIsOpen(true)}
            disabled={disabled}
            className="multi-select-input flex-1 outline-none bg-transparent text-sm text-[#344054] placeholder:text-[#98A2B3] min-w-[120px] py-1"
          />
        </div>
        <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-[#98A2B3]">
          <svg width="12" height="8" viewBox="0 0 12 8" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M1 1L6 6L11 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </div>

      {isOpen && !disabled && createPortal(
        <div
          ref={menuRef}
          className="multi-select-menu fixed z-[10000] bg-white border border-[#E5E7EB] rounded-lg shadow-xl overflow-y-auto py-1"
          style={{
            ...(menuStyle.openAbove ? { bottom: menuStyle.bottom } : { top: menuStyle.top }),
            left: menuStyle.left,
            width: menuStyle.width,
            maxHeight: 'min(320px, 60vh)',
            scrollbarWidth: 'thin'
          }}
        >
          <div className="multi-select-dropdown">
            {filteredOptions.length > 0 ? (
              filteredOptions.map((option, index) => {
                const optValue = typeof option === 'string' ? option : option.value;
                const optLabel = typeof option === 'string' ? option : (option.label || option.value);
                return (
                  <div
                    key={index}
                    onClick={() => handleSelect(optValue)}
                    className="px-3 py-2.5 hover:bg-[#F9FAFB] cursor-pointer text-sm text-[#344054] transition-colors"
                  >
                    {optLabel}
                  </div>
                );
              })
            ) : (
              <div className="px-3 py-2.5 text-sm text-[#98A2B3]">
                {searchTerm ? 'No options found' : 'No available options'}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

// Role codes that use checkboxes + region/country (excluded from "Other Roles" dropdown)
const RO_GD_ROLE_CODES = ['RC_USER', 'GD_USER', 'RC', 'GD'];

const getRoleCode = (r) => (r?.code ?? r?.role_code ?? '').toString().trim();
const getRoleName = (r) => (r?.name ?? '').toString().trim().toLowerCase();

const isRoOrGdRole = (r) => {
  const code = getRoleCode(r);
  if (RO_GD_ROLE_CODES.includes(code)) return true;
  const name = getRoleName(r);
  return ['ro', 'gd', 'rc user', 'gd user'].includes(name);
};

const isRoRole = (r) => {
  const code = getRoleCode(r);
  if (code === 'RC_USER' || code === 'RC') return true;
  return getRoleName(r) === 'ro' || getRoleName(r) === 'rc user';
};
const isGdRole = (r) => {
  const code = getRoleCode(r);
  if (code === 'GD_USER' || code === 'GD') return true;
  return getRoleName(r) === 'gd' || getRoleName(r) === 'gd user';
};

// Prefer canonical role when duplicates exist (e.g. "RO User" + "legacy RC code" → show only "RO User")
const pickCanonicalRoGd = (roleList) => {
  const ro = roleList.filter((r) => isRoRole(r));
  const gd = roleList.filter((r) => isGdRole(r));
  const prefer = (list, preferredCodes) => {
    const byCode = list.find((r) => preferredCodes.includes(getRoleCode(r)));
    return byCode || list[0] || null;
  };
  return [
    prefer(ro, ['RC_USER']),
    prefer(gd, ['GD_USER'])
  ].filter(Boolean);
};

const UserForm = ({ user, roles, onSubmit, onCancel, readOnly = false }) => {
  const { t } = useLanguage();
  const { t: tRoot } = useTranslation();

  // RO/GD roles: checkboxes only (one RO, one GD even if DB has duplicates). Other roles: dropdown only.
  const roGdRoles = pickCanonicalRoGd(roles.filter(isRoOrGdRole));
  const otherRoles = roles.filter((r) => !isRoOrGdRole(r));

  // Region options - fetched from gd_regioncenter (same source as Notification release modal)
  const [regionOptions, setRegionOptions] = useState([]);
  useEffect(() => {
    masterService.getAll('regioncenter', { isActive: true })
      .then((data) => {
        setRegionOptions(data.map((r) => ({ value: r.name, label: r.name })));
      })
      .catch(() => setRegionOptions([]));
  }, []);

  // Initialize with empty form data
  const getInitialFormData = () => ({
    name: '',
    email: '',
    password: '',
    roleIds: [],
    nonRoGdRoleId: '',
    iamShortId: '',
    address: '',
    region: [],
    country: [],
    language: 'en'
  });

  const [formData, setFormData] = useState(() => getInitialFormData());
  const [errors, setErrors] = useState({});
  const [showPasswordField, setShowPasswordField] = useState(false);
  const isEditMode = !!user;

  // Country options - fetched from DB (country_rc_mapping) when regions change (must be after formData)
  const [countryOptions, setCountryOptions] = useState([]);
  useEffect(() => {
    const regions = Array.isArray(formData.region) ? formData.region : [];
    if (regions.length === 0) {
      setCountryOptions([]);
      return;
    }
    masterService.getCountriesByRegions(regions)
      .then((list) => {
        const options = (list || []).map((c) => ({
          value: c.country_name,
          label: c.country_name
        }));
        setCountryOptions(options);
      })
      .catch(() => setCountryOptions([]));
  }, [formData.region]);

  useEffect(() => {
    // Always reset form first, then populate if editing
    if (user === null || user === undefined || !user.id) {
      // Reset form for new user - ensure all fields are completely empty
      // Use a fresh object to avoid any reference issues
      setFormData({
        name: '',
        email: '',
        password: '',
        roleIds: [],
        nonRoGdRoleId: '',
        iamShortId: '',
        address: '',
        region: [],
        country: [],
        language: 'en'
      });
      setShowPasswordField(true); // Show password field for new users
      setErrors({}); // Clear errors
    } else if (user && user.id) {
      // Extract roles from user object
      // Handle both array format and single role format
      let userRoles = [];
      if (Array.isArray(user.roles)) {
        userRoles = user.roles;
      } else if (user.roleId && user.roleName && user.roleCode) {
        // Handle case where roles come as single role object from getAll
        userRoles = [{
          id: user.roleId,
          name: user.roleName,
          code: user.roleCode
        }];
      }

      const userRoGdRoleIds = userRoles
        .filter(isRoOrGdRole)
        .map(r => r.id);
      const userOtherRole = userRoles.find((r) => !isRoOrGdRole(r));

      // Map legacy region names to gd_regioncenter names (same as Notification release modal)
      const legacyRegionMap = { 'North America': 'Americas', 'Middle East': 'Middle East Africa' };
      const rawRegions = Array.isArray(user.regions) ? user.regions : (user.region ? [user.region] : []);
      const mappedRegions = rawRegions.map(r => legacyRegionMap[r] || r);

      setFormData({
        name: user.name || '',
        email: user.email || '',
        password: '', // Don't populate password in edit mode
        roleIds: userRoGdRoleIds,
        nonRoGdRoleId: userOtherRole ? userOtherRole.id : '',
        iamShortId: user.iamShortId || user.ssoId || user.sso_id || '',
        address: user.address || '',
        region: mappedRegions,
        country: Array.isArray(user.country) ? user.country : (user.country ? [user.country] : []),
        language: SUPPORTED_PROFILE_LANGS.includes(user.language) ? user.language : 'en'
      });
      setShowPasswordField(false); // Hide password field initially in edit mode
      setErrors({}); // Clear errors
    }
  }, [user]);

  const validate = () => {
    const newErrors = {};

    if (!formData.name.trim()) {
      newErrors.name = 'Name is required';
    }

    if (!formData.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Invalid email format';
    }

    // Password required only for new users or if user wants to change it
    if (!isEditMode && !formData.password) {
      newErrors.password = 'Password is required';
    } else if (formData.password && formData.password.length < 6) {
      newErrors.password = 'Password must be at least 6 characters';
    }

    // Validate at least one role is selected (mutually exclusive)
    if (formData.roleIds.length === 0 && !formData.nonRoGdRoleId) {
      newErrors.roles = 'At least one role is required';
    }

    // Ensure mutual exclusivity - user should not have both types selected
    if (formData.roleIds.length > 0 && formData.nonRoGdRoleId) {
      newErrors.roles = 'Please select either other roles OR RO/GD roles, not both';
    }

    // Check if RO or GD roles are selected
    const selectedRoGdRoles = roGdRoles.filter(r => formData.roleIds.includes(r.id));
    const hasRoRole = selectedRoGdRoles.some((r) => isRoRole(r));
    const hasGdRole = selectedRoGdRoles.some((r) => isGdRole(r));
    const hasRoOrGd = hasRoRole || hasGdRole;

    // Validate region is required for RO and GD roles
    if (hasRoOrGd) {
      if (!formData.region || !Array.isArray(formData.region) || formData.region.length === 0) {
        newErrors.region = 'At least one region is required for RO and GD users';
      }
    }

    // Validate country for GD role (or when both RO and GD are selected - follow GD behavior)
    if (hasGdRole || (hasRoRole && hasGdRole)) {
      if (!formData.country || !Array.isArray(formData.country) || formData.country.length === 0) {
        newErrors.country = 'At least one country is required for GD users';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (readOnly) return;
    if (validate()) {
      const submitData = { ...formData };

      // Combine roleIds and nonRoGdRoleId into roleIds array
      const allRoleIds = [...submitData.roleIds];
      if (submitData.nonRoGdRoleId) {
        allRoleIds.push(submitData.nonRoGdRoleId);
      }
      submitData.roleIds = allRoleIds;

      // Remove nonRoGdRoleId (not needed in API)
      delete submitData.nonRoGdRoleId;

      // Remove password if not provided or empty string
      if (!submitData.password) {
        delete submitData.password;
      }

      // Check if country is required (for GD role)
      const selectedRoGdRoles = roGdRoles.filter(r => submitData.roleIds.includes(r.id));
      const hasGdRole = selectedRoGdRoles.some(r => isGdRole(r));
      const hasRoRole = selectedRoGdRoles.some(r => isRoRole(r));
      const isRegionRequired = submitData.roleIds.length > 0;
      const isCountryRequired = hasGdRole || (hasRoRole && hasGdRole);

      Object.keys(submitData).forEach(key => {
        if (submitData[key] === '' && ['iamShortId', 'address'].includes(key)) {
          delete submitData[key];
        }
        // Remove region only if it's empty and not required
        if (key === 'region' && (!Array.isArray(submitData[key]) || submitData[key].length === 0) && !isRegionRequired) {
          delete submitData[key];
        }
        // Remove country only if it's empty and not required
        if (key === 'country' && (!Array.isArray(submitData[key]) || submitData[key].length === 0) && !isCountryRequired) {
          delete submitData[key];
        }
        // Remove empty roleIds array
        if (key === 'roleIds' && Array.isArray(submitData[key]) && submitData[key].length === 0) {
          delete submitData[key];
        }
      });

      // Map iamShortId to ssoId for backend
      if (submitData.hasOwnProperty('iamShortId')) {
        submitData.ssoId = submitData.iamShortId;
        delete submitData.iamShortId;
      }

      onSubmit(submitData);
    }
  };

  const handleChange = (field, value) => {
    let updatedFormData = { ...formData, [field]: value };

    // Make role selection mutually exclusive
    if (field === 'nonRoGdRoleId') {
      // If user selects an "other role", clear RO/GD checkboxes
      if (value) {
        updatedFormData.roleIds = [];
        // Clear region and country since they're only required for RO/GD
        updatedFormData.region = [];
        updatedFormData.country = [];
      }
    } else if (field === 'roleIds') {
      // If user selects RO/GD checkboxes, clear "other role" dropdown
      if (value.length > 0) {
        updatedFormData.nonRoGdRoleId = '';
      } else {
        // If no RO/GD roles selected, clear region and country
        updatedFormData.region = [];
        updatedFormData.country = [];
      }
    }

    // Handle region change - reset country when region changes
    if (field === 'region') {
      updatedFormData.country = [];
    }

    setFormData(updatedFormData);

    // Clear error for the changed field
    if (errors[field]) {
      setErrors({ ...errors, [field]: '' });
    }

    // Validate requirements when RO/GD roles change
    if (field === 'roleIds') {
      const selectedRoGdRoles = roGdRoles.filter(r => value.includes(r.id));
      const hasRoRole = selectedRoGdRoles.some(r => isRoRole(r));
      const hasGdRole = selectedRoGdRoles.some(r => isGdRole(r));
      const hasRoOrGd = hasRoRole || hasGdRole;

      if (hasRoOrGd) {
        if (!updatedFormData.region || !Array.isArray(updatedFormData.region) || updatedFormData.region.length === 0) {
          setErrors({ ...errors, region: 'At least one region is required for RO and GD users' });
        } else {
          const newErrors = { ...errors };
          delete newErrors.region;
          setErrors(newErrors);
        }

        // For GD role (or both RO and GD), validate country
        if (hasGdRole || (hasRoRole && hasGdRole)) {
          if (!updatedFormData.country || !Array.isArray(updatedFormData.country) || updatedFormData.country.length === 0) {
            setErrors({ ...errors, country: 'At least one country is required for GD users' });
          }
        }
      } else {
        // Clear all RO/GD related errors if no RO/GD roles selected
        const newErrors = { ...errors };
        delete newErrors.region;
        delete newErrors.country;
        setErrors(newErrors);
      }
    }

    // If region changed and RO/GD roles are selected, clear error
    if (field === 'region' && updatedFormData.roleIds.length > 0) {
      const selectedRoGdRoles = roGdRoles.filter(r => updatedFormData.roleIds.includes(r.id));
      const hasRoOrGd = selectedRoGdRoles.length > 0;
      if (hasRoOrGd && value && Array.isArray(value) && value.length > 0) {
        const newErrors = { ...errors };
        delete newErrors.region;
        setErrors(newErrors);
      }
    }

    // If country changed and GD role is selected, clear error
    if (field === 'country' && Array.isArray(value) && value.length > 0) {
      const selectedRoGdRoles = roGdRoles.filter(r => updatedFormData.roleIds.includes(r.id));
      const hasGdRole = selectedRoGdRoles.some(r => isGdRole(r));
      const hasRoRole = selectedRoGdRoles.some(r => isRoRole(r));
      if (hasGdRole || (hasRoRole && hasGdRole)) {
        const newErrors = { ...errors };
        delete newErrors.country;
        setErrors(newErrors);
      }
    }
  };

  const handleRoleCheckboxChange = (roleId, checked) => {
    const currentRoleIds = [...formData.roleIds];
    if (checked) {
      currentRoleIds.push(roleId);
    } else {
      const index = currentRoleIds.indexOf(roleId);
      if (index > -1) {
        currentRoleIds.splice(index, 1);
      }
    }
    // handleChange will automatically clear nonRoGdRoleId when roleIds is set
    handleChange('roleIds', currentRoleIds);
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex justify-center items-center z-[1000] p-4" onClick={onCancel}>
      <div className="bg-white rounded-lg w-full max-w-[800px] max-h-[90vh] overflow-y-auto shadow-lg user-form-modal" onClick={(e) => e.stopPropagation()} style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
        <style>{`
          .user-form-modal {
            -ms-overflow-style: none !important;
            scrollbar-width: none !important;
          }
          .user-form-modal::-webkit-scrollbar {
            display: none !important;
            width: 0 !important;
            height: 0 !important;
          }
          .user-form-modal select[multiple],
          .user-form-modal .country-select {
            -ms-overflow-style: none !important;
            scrollbar-width: none !important;
          }
          .user-form-modal select[multiple]::-webkit-scrollbar,
          .user-form-modal .country-select::-webkit-scrollbar {
            display: none !important;
            width: 0 !important;
            height: 0 !important;
          }
          .user-form-modal .modal-cancel-btn {
            border: 2px solid #6A7282 !important;
            background: #ffffff !important;
            color: #6A7282 !important;
          }
          .user-form-modal .modal-cancel-btn:hover {
            background: #F5F6F8 !important;
          }
          .user-form-modal .modal-submit-btn {
            border: 1px solid #D80C0C !important;
            background: #ffffff !important;
            color: #D80C0C !important;
          }
          .user-form-modal .modal-submit-btn:hover {
            background: #fff3f3 !important;
          }
        `}</style>
        <div className="flex justify-between items-center p-6 border-b border-gray-300">
          <h2 className="m-0 text-gray-800 text-2xl">
            {readOnly ? "View user" : isEditMode ? t("editUser") : t("addNewUser")}
          </h2>
          <button className="bg-transparent border-none text-3xl text-gray-600 cursor-pointer leading-none p-0 w-8 h-8 flex items-center justify-center rounded transition-colors hover:bg-gray-100" onClick={onCancel}>×</button>
        </div>

        <form onSubmit={handleSubmit} className="p-6">
          {readOnly && (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              You have read-only access to user management. Changes cannot be saved.
            </div>
          )}
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div className="flex flex-col">
              <label htmlFor="name" className="mb-2 text-gray-800 font-medium text-sm">
                {t('name')} <span className="font-bold" style={{ color: '#D80C0C' }}>*</span>
              </label>
              <input
                id="name"
                type="text"
                value={formData.name}
                onChange={(e) => handleChange('name', e.target.value)}
                disabled={readOnly}
                className={`py-3.5 px-4 border-2 rounded-lg text-[0.95rem] transition-all duration-300 bg-bg-secondary text-text-primary font-sans hover:border-gray-300 hover:bg-white focus:outline-none focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10 ${errors.name ? 'border-danger bg-red-50' : 'border-gray-200'}`}
                placeholder={t('name')}
              />
              {errors.name && <span className="mt-1 text-sm text-danger">{errors.name}</span>}
            </div>

            <div className="flex flex-col">
              <label htmlFor="email" className="mb-2 text-gray-800 font-medium text-sm">
                {t('email')} <span className="font-bold" style={{ color: '#D80C0C' }}>*</span>
              </label>
              <input
                key={`email-${user?.id || 'new'}`}
                id="email"
                type="email"
                value={formData.email}
                onChange={(e) => handleChange('email', e.target.value)}
                disabled={readOnly}
                className={`py-3.5 px-4 border-2 rounded-lg text-[0.95rem] transition-all duration-300 bg-bg-secondary text-text-primary font-sans hover:border-gray-300 hover:bg-white focus:outline-none focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10 ${errors.email ? 'border-danger bg-red-50' : 'border-gray-200'}`}
                placeholder={t('email')}
                autoComplete="off"
              />
              {errors.email && <span className="mt-1 text-sm text-danger">{errors.email}</span>}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-4">
            <div className="flex flex-col">
              <label className="mb-2 text-gray-800 font-medium text-sm">
                {t('roles')} <span className="font-bold" style={{ color: '#D80C0C' }}>*</span>
              </label>
              {otherRoles.length > 0 && (
                <div className="mb-3">
                  <label className="block mb-2 text-sm font-medium text-gray-700">{t('otherRoles')}:</label>
                  <DropdownSelect
                    value={formData.nonRoGdRoleId || ''}
                    onValueChange={(value) => {
                      if (!value || value === CLEAR_ROLE_VALUE) {
                        handleChange('nonRoGdRoleId', '');
                        return;
                      }
                      handleChange('nonRoGdRoleId', parseInt(value, 10));
                    }}
                    placeholder="Select a role"
                    disabled={readOnly || formData.roleIds.length > 0}
                    triggerClassName={`h-[54px] py-3.5 px-4 border-2 rounded-lg text-[0.95rem] transition-all duration-300 bg-bg-secondary text-text-primary font-sans hover:border-gray-300 hover:bg-white focus:outline-none focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10 disabled:bg-bg-tertiary ${
                      errors.roles ? 'border-danger bg-red-50' : 'border-gray-200'
                    }`}
                    options={[
                      { value: CLEAR_ROLE_VALUE, label: 'Select Role' },
                      ...otherRoles.map((role) => ({
                        value: role.id,
                        label: role.name
                      }))
                    ]}
                  />
                  {formData.roleIds.length > 0 && (
                    <small className="text-text-secondary mt-1 block text-sm">
                      Clear RO/GD roles to select other roles
                    </small>
                  )}
                </div>
              )}
              {roGdRoles.length > 0 && (
                <div className="mb-3">
                  <label className="block mb-2 text-sm font-medium text-gray-700">{t('roGdRoles')}:</label>
                  <div className="flex flex-col gap-2">
                    {roGdRoles.map(role => (
                      <label
                        key={role.id}
                        className={`!flex !items-center gap-3 cursor-pointer ${formData.nonRoGdRoleId ? 'opacity-50' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={formData.roleIds.includes(role.id)}
                          onChange={(e) => handleRoleCheckboxChange(role.id, e.target.checked)}
                          disabled={readOnly || !!formData.nonRoGdRoleId}
                          className="w-4 h-4 text-primary border-gray-300 rounded focus:ring-primary"
                        />
                        <span className="text-sm text-gray-700">{role.name}</span>
                      </label>
                    ))}
                  </div>
                  {formData.nonRoGdRoleId && (
                    <small className="text-text-secondary mt-1 block text-sm">
                      Clear other role selection to select RO/GD roles
                    </small>
                  )}
                </div>
              )}
              {errors.roles && <span className="mt-1 text-sm text-danger">{errors.roles}</span>}
            </div>
          </div>

          {(!isEditMode || showPasswordField) && !readOnly && (
            <div className="flex flex-col mb-4">
              <label htmlFor="password" className="mb-2 text-gray-800 font-medium text-sm">
                {isEditMode ? (
                  t('newPassword')
                ) : (
                  <>
                    {t('password')} <span className="font-bold" style={{ color: '#D80C0C' }}>*</span>
                  </>
                )}
                {isEditMode && <span className="font-normal text-gray-600 ml-2 text-xs">({t('leaveBlankToKeepCurrent')})</span>}
              </label>
              <input
                key={`password-${user?.id || 'new'}`}
                id="password"
                type="password"
                value={formData.password}
                onChange={(e) => handleChange('password', e.target.value)}
                className={`py-3.5 px-4 border-2 rounded-lg text-[0.95rem] transition-all duration-300 bg-bg-secondary text-text-primary font-sans hover:border-gray-300 hover:bg-white focus:outline-none focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10 ${errors.password ? 'border-danger bg-red-50' : 'border-gray-200'}`}
                placeholder={isEditMode ? t('enterNewPasswordOptional') : t('passwordMinLength')}
                autoComplete="new-password"
              />
              {errors.password && <span className="mt-1 text-sm text-danger">{errors.password}</span>}
            </div>
          )}

          {isEditMode && !showPasswordField && !readOnly && (
            <div className="flex flex-col mb-4">
              <button
                type="button"
                className="self-start px-4 py-2 text-sm text-primary border border-primary rounded-lg bg-transparent hover:bg-primary/10 transition-colors"
                onClick={() => setShowPasswordField(true)}
              >
                {t('changePassword')}
              </button>
            </div>
          )}

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-300"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-2 bg-white text-gray-500">{t('optionalFields')}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-4">
            <div className="flex flex-col">
              <label htmlFor="language" className="mb-2 text-gray-800 font-medium text-sm">{t('language')}</label>
              <DropdownSelect
                id="language"
                value={formData.language}
                onValueChange={(value) => handleChange('language', value)}
                disabled={readOnly}
                triggerClassName="h-[54px] py-3.5 px-4 border-2 border-gray-200 rounded-lg text-[0.95rem] transition-all duration-300 bg-bg-secondary text-text-primary font-sans hover:border-gray-300 hover:bg-white focus:outline-none focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10"
                options={SUPPORTED_PROFILE_LANGS.map((code) => ({
                  value: code,
                  label: tRoot(`lang.${code}`),
                }))}
              />
            </div>

            <div className="flex flex-col">
              <label htmlFor="iamShortId" className="mb-2 text-gray-800 font-medium text-sm">{t('iamShortId')}</label>
              <input
                id="iamShortId"
                type="text"
                value={formData.iamShortId}
                onChange={(e) => handleChange('iamShortId', e.target.value)}
                disabled={readOnly}
                className="py-3.5 px-4 border-2 border-gray-200 rounded-lg text-[0.95rem] transition-all duration-300 bg-bg-secondary text-text-primary font-sans hover:border-gray-300 hover:bg-white focus:outline-none focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10"
                placeholder={t('enterIamShortId')}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-4">
            <div className="flex flex-col">
              <label htmlFor="region" className="mb-2 text-gray-800 font-medium text-sm">
                {t('region')}
                {(() => {
                  const selectedRoGdRoles = roGdRoles.filter(r => formData.roleIds.includes(r.id));
                  const hasRoRole = selectedRoGdRoles.some(r => isRoRole(r));
                  const hasGdRole = selectedRoGdRoles.some(r => isGdRole(r));
                  return (hasRoRole || hasGdRole) && <span className="font-bold" style={{ color: '#D80C0C' }}> *</span>;
                })()}
              </label>
              <MultiSelect
                options={regionOptions}
                value={Array.isArray(formData.region) ? formData.region : []}
                onChange={(selected) => handleChange('region', selected)}
                placeholder="Select Regions"
                disabled={readOnly || (() => {
                  const selectedRoGdRoles = roGdRoles.filter(r => formData.roleIds.includes(r.id));
                  const hasRoRole = selectedRoGdRoles.some(r => isRoRole(r));
                  const hasGdRole = selectedRoGdRoles.some(r => isGdRole(r));
                  return !(hasRoRole || hasGdRole);
                })()}
                error={errors.region}
                getOptionLabel={(opt) => opt.label || opt.value}
              />
              {errors.region && <span className="mt-1 text-sm text-danger">{errors.region}</span>}
            </div>

            <div className="flex flex-col">
              <label htmlFor="address" className="mb-2 text-gray-800 font-medium text-sm">{t('address')}</label>
              <textarea
                id="address"
                value={formData.address}
                onChange={(e) => handleChange('address', e.target.value)}
                disabled={readOnly}
                className="py-3.5 px-4 border-2 border-gray-200 rounded-lg text-[0.95rem] transition-all duration-300 bg-bg-secondary text-text-primary font-sans hover:border-gray-300 hover:bg-white focus:outline-none focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10"
                placeholder={t('enterAddress')}
                rows="3"
              />
            </div>
          </div>

          {/* Country field - shown only for GD role (or when both RO and GD are selected) */}
          {(() => {
            const selectedRoGdRoles = roGdRoles.filter(r => formData.roleIds.includes(r.id));
            const hasGdRole = selectedRoGdRoles.some(r => isGdRole(r));
            const hasRoRole = selectedRoGdRoles.some(r => isRoRole(r));
            const showGdFields = hasGdRole || (hasRoRole && hasGdRole);

            if (!showGdFields) return null;

            return (
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div className="flex flex-col">
                  <label htmlFor="country" className="mb-2 text-gray-800 font-medium text-sm">
                    Country <span className="font-bold" style={{ color: '#D80C0C' }}>*</span>
                  </label>
                  <MultiSelect
                    options={countryOptions.filter((opt) => opt.value !== '')}
                    value={Array.isArray(formData.country) ? formData.country : []}
                    onChange={(selected) => handleChange('country', selected)}
                    placeholder="Select Country"
                    disabled={
                      readOnly ||
                      !formData.region ||
                      !Array.isArray(formData.region) ||
                      formData.region.length === 0
                    }
                    error={errors.country}
                    getOptionLabel={(opt) => opt.label || opt.value}
                  />
                  {errors.country && <span className="mt-1 text-sm text-danger">{errors.country}</span>}
                </div>
              </div>
            );
          })()}

          <div className="flex justify-end gap-4 mt-6">
            <button
              type="button"
              className="modal-cancel-btn px-6 py-2.5 rounded-lg font-medium cursor-pointer transition-all duration-300"
              onClick={onCancel}
            >
              {t('cancel')}
            </button>
            {!readOnly && (
              <button
                type="submit"
                className="modal-submit-btn px-6 py-2.5 rounded-lg text-sm font-semibold cursor-pointer transition-all duration-300 flex items-center gap-2"
              >
                {isEditMode ? t("updateUser") : t("createUser")}
                <span style={{ color: "#D80C0C" }}>›</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

export default UserForm;


