import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import FieldFixProgressUpdate from './FieldFixProgressUpdate';
import FieldFixProgressUpdateRO from './FieldFixProgressUpdateRO';
import FalconUpdates from './FalconUpdates';
import OnHoldFieldFixProgress from './OnHoldFieldFixProgress';
import ArchivedFieldFixProgress from './ArchivedFieldFixProgress';
import '../../modules/user-management/styles/Common.css';
import './FieldFixProgress.css';
import {
  PageHeader,
  PagePanel,
  UserManagementTabButton,
  UserManagementTabList,
} from '../../app/components/layout';

const FieldFixProgress = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { hasPermission } = useAuth();

  const allTabs = useMemo(() => [
    { key: 'update', label: t('pages.fieldFixProgress.tabUpdate'), accessObjectName: 'FIELD_FIX_PROGRESS_UPDATE' },
    { key: 'update-ro', label: t('pages.fieldFixProgress.tabUpdateRo'), accessObjectName: 'FIELD_FIX_PROGRESS_UPDATE_RC' },
    { key: 'falcon-updates', label: t('pages.fieldFixProgress.tabFalcon'), accessObjectName: 'FALCON_UPDATES' },
    { key: 'on-hold', label: t('pages.fieldFixProgress.tabOnHold'), accessObjectName: 'ON_HOLD_FIELD_FIX_PROGRESS' },
    { key: 'archived', label: t('pages.fieldFixProgress.tabArchived'), accessObjectName: 'ARCHIVED_FIELD_FIX_PROGRESS' }
  ], [t]);

  const visibleTabs = useMemo(
    () => allTabs.filter((tab) => hasPermission(tab.accessObjectName, 'read_only')),
    [allTabs, hasPermission]
  );

  const getActiveTabFromPath = (availableTabs) => {
    const path = location.pathname;
    if (path.includes('/update-ro')) return 'update-ro';
    if (path.includes('/update')) return 'update';
    if (path.includes('/falcon-updates')) return 'falcon-updates';
    if (path.includes('/on-hold')) return 'on-hold';
    if (path.includes('/archived')) return 'archived';
    return availableTabs.length > 0 ? availableTabs[0].key : null;
  };

  const [activeTab, setActiveTab] = useState(null);

  useEffect(() => {
    if (visibleTabs.length === 0) {
      navigate('/dashboard');
      return;
    }

    const tab = getActiveTabFromPath(visibleTabs);
    const currentTab = allTabs.find((t) => t.key === tab);
    if (currentTab && !hasPermission(currentTab.accessObjectName, 'read_only')) {
      navigate(`/field-fix-progress/${visibleTabs[0].key}`);
      setActiveTab(visibleTabs[0].key);
    } else if (tab) {
      setActiveTab(tab);
    } else {
      navigate(`/field-fix-progress/${visibleTabs[0].key}`);
      setActiveTab(visibleTabs[0].key);
    }
  }, [location.pathname, hasPermission, visibleTabs, navigate, allTabs]);

  const handleTabChange = (tab) => {
    const tabInfo = allTabs.find((t) => t.key === tab);
    if (tabInfo && hasPermission(tabInfo.accessObjectName, 'read_only')) {
      setActiveTab(tab);
      navigate(`/field-fix-progress/${tab}`);
    }
  };

  return (
    <div className="manage-field-fix-progress-container">
      <PagePanel className="user-management-wrapper">
        <PageHeader title={t('pages.fieldFixProgress.title')} />

        {visibleTabs.length > 0 && (
          <UserManagementTabList className="user-management-tabs">
            {visibleTabs.map((tab) => (
              <UserManagementTabButton
                key={tab.key}
                active={activeTab === tab.key}
                onClick={() => handleTabChange(tab.key)}
              >
                {tab.label}
              </UserManagementTabButton>
            ))}
          </UserManagementTabList>
        )}

        <div className="field-fix-progress-content">
          {activeTab === 'update' && <FieldFixProgressUpdate />}
          {activeTab === 'update-ro' && <FieldFixProgressUpdateRO />}
          {activeTab === 'falcon-updates' && <FalconUpdates />}
          {activeTab === 'on-hold' && <OnHoldFieldFixProgress />}
          {activeTab === 'archived' && <ArchivedFieldFixProgress />}
        </div>
      </PagePanel>
    </div>
  );
};

export default FieldFixProgress;

