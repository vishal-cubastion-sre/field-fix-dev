import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../context/AuthContext';
import NotificationCreate from './NotificationCreate';
import NotificationCSView from './NotificationCSView';
import NotificationROView from './NotificationROView';
import NotificationGDView from './NotificationGDView';
import '../../../modules/user-management/styles/Common.css';
import '../styles/Notifications.css';
import { PageHeader, PagePanel, UserManagementTabButton, UserManagementTabList } from '../../../app/components/layout';

interface NotificationsProps {
  roRegionId?: string | null;
  gdCountry?: string | null;
}

const Notifications: React.FC<NotificationsProps> = ({ roRegionId, gdCountry }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { hasPermission } = useAuth();

  const allTabs = useMemo(
    () => [
      { key: 'create', labelKey: 'notifications.tabs.create', accessObjectName: 'NOTIFICATION_CREATE' },
      { key: 'cs', labelKey: 'notifications.tabs.cs', accessObjectName: 'NOTIFICATION_CS' },
      { key: 'ro', labelKey: 'notifications.tabs.ro', accessObjectName: 'NOTIFICATION_RC' },
      { key: 'gd', labelKey: 'notifications.tabs.gd', accessObjectName: 'NOTIFICATION_GD' },
    ],
    []
  );

  const visibleTabs = useMemo(
    () => allTabs.filter((tab) => hasPermission(tab.accessObjectName, 'read_only')),
    [allTabs, hasPermission]
  );

  const getActiveTabFromPath = (availableTabs: typeof allTabs) => {
    const path = location.pathname;
    if (path.includes('/notifications/create')) return 'create';
    if (path.includes('/notifications/cs')) return 'cs';
    if (path.includes('/notifications/ro')) return 'ro';
    if (path.includes('/notifications/gd')) return 'gd';
    return availableTabs.length > 0 ? availableTabs[0].key : null;
  };

  const [activeTab, setActiveTab] = useState<string | null>(null);

  useEffect(() => {
    if (visibleTabs.length === 0) {
      navigate('/dashboard');
      return;
    }

    const tab = getActiveTabFromPath(visibleTabs);
    const currentTab = allTabs.find((t) => t.key === tab);
    if (currentTab && !hasPermission(currentTab.accessObjectName, 'read_only')) {
      navigate(`/notifications/${visibleTabs[0].key}`);
      setActiveTab(visibleTabs[0].key);
    } else if (tab) {
      setActiveTab(tab);
    } else {
      navigate(`/notifications/${visibleTabs[0].key}`);
      setActiveTab(visibleTabs[0].key);
    }
  }, [location.pathname, hasPermission, visibleTabs, navigate, allTabs]);

  const handleTabChange = (tab: string) => {
    const tabInfo = allTabs.find((t) => t.key === tab);
    if (tabInfo && hasPermission(tabInfo.accessObjectName, 'read_only')) {
      setActiveTab(tab);
      navigate(`/notifications/${tab}`);
    }
  };

  return (
    <div className="notification-module-container">
      <PagePanel className="user-management-wrapper">
        <PageHeader title={t('notifications.pageTitle')} />

        {visibleTabs.length > 0 && (
          <UserManagementTabList className="user-management-tabs">
            {visibleTabs.map((tab) => (
              <UserManagementTabButton
                key={tab.key}
                active={activeTab === tab.key}
                onClick={() => handleTabChange(tab.key)}
              >
                {t(tab.labelKey)}
              </UserManagementTabButton>
            ))}
          </UserManagementTabList>
        )}

        <div className="mapping-content">
          {activeTab === 'create' && <NotificationCreate />}
          {activeTab === 'cs' && <NotificationCSView />}
          {activeTab === 'ro' && <NotificationROView roRegionId={roRegionId} />}
          {activeTab === 'gd' && <NotificationGDView gdCountry={gdCountry} />}
        </div>
      </PagePanel>
    </div>
  );
};

export default Notifications;
