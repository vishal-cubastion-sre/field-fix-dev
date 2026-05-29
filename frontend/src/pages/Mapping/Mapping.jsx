import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import CountryMapping from './CountryMapping';
import GeneralDistributors from './GeneralDistributors';
import '../../modules/user-management/styles/Common.css';
import './Mapping.css';
import {
  PageHeader,
  PagePanel,
  UserManagementTabButton,
  UserManagementTabList,
} from '../../app/components/layout';

const Mapping = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { hasPermission } = useAuth();

  const allTabs = useMemo(() => [
    { key: 'country-mapping', label: t('pages.mapping.tabCountryMapping'), accessObjectName: 'COUNTRY_MAPPING' },
    { key: 'general-distributors', label: t('pages.mapping.tabGeneralDistributors'), accessObjectName: 'GENERAL_DISTRIBUTORS' }
  ], [t]);

  const visibleTabs = useMemo(
    () => allTabs.filter((tab) => hasPermission(tab.accessObjectName, 'read_only')),
    [allTabs, hasPermission]
  );

  const getActiveTabFromPath = (availableTabs) => {
    const path = location.pathname;
    if (path.includes('/country-mapping')) return 'country-mapping';
    if (path.includes('/general-distributors')) return 'general-distributors';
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
      navigate(`/mapping/${visibleTabs[0].key}`);
      setActiveTab(visibleTabs[0].key);
    } else if (tab) {
      setActiveTab(tab);
    } else {
      navigate(`/mapping/${visibleTabs[0].key}`);
      setActiveTab(visibleTabs[0].key);
    }
  }, [location.pathname, hasPermission, visibleTabs, navigate, allTabs]);

  const handleTabChange = (tab) => {
    const tabInfo = allTabs.find((t) => t.key === tab);
    if (tabInfo && hasPermission(tabInfo.accessObjectName, 'read_only')) {
      setActiveTab(tab);
      navigate(`/mapping/${tab}`);
    }
  };

  return (
    <div className="manage-mapping-container">
      <PagePanel className="user-management-wrapper">
        <PageHeader title={t('pages.mapping.title')} />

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

        <div className="mapping-content">
          {activeTab === 'country-mapping' && <CountryMapping />}
          {activeTab === 'general-distributors' && <GeneralDistributors />}
        </div>
      </PagePanel>
    </div>
  );
};

export default Mapping;

