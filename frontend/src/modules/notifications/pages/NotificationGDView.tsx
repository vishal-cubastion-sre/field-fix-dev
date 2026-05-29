import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, UserCampaignNotification } from '../../../lib/api';
import { campaignNotificationDetailPath } from '../utils/campaignNotificationRoutes';
import NotificationInboxList from '../components/NotificationInboxList';

interface NotificationGDViewProps {
  gdCountry?: string | null;
}

const NotificationGDView: React.FC<NotificationGDViewProps> = ({ gdCountry }) => {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<UserCampaignNotification[]>([]);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.campaignNotifications.getUserNotifications(
        gdCountry ? { gdCountry } : undefined
      );
      setNotifications(data.filter((n) => n.notification_level === 'gd'));
    } catch (e) {
      console.error('Failed to load GD notifications:', e);
    } finally {
      setLoading(false);
    }
  }, [gdCountry]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleRowClick = (n: UserCampaignNotification) => {
    navigate(campaignNotificationDetailPath(n));
  };

  return (
    <NotificationInboxList
      notifications={notifications}
      loading={loading}
      onRowClick={handleRowClick}
    />
  );
};

export default NotificationGDView;
