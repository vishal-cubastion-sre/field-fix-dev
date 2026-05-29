import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, UserCampaignNotification } from '../../../lib/api';
import { campaignNotificationDetailPath } from '../utils/campaignNotificationRoutes';
import NotificationInboxList from '../components/NotificationInboxList';
import ReleaseToROModal from '../components/ReleaseToROModal';

const NotificationCSView: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<UserCampaignNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [releaseModal, setReleaseModal] = useState<{ open: boolean; notificationId: number | null }>({
    open: false,
    notificationId: null,
  });

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.campaignNotifications.getUserNotifications();
      setNotifications(data.filter((n) => n.notification_level === 'cs'));
    } catch (e) {
      console.error('Failed to load CS notifications:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleRowClick = (n: UserCampaignNotification) => {
    navigate(campaignNotificationDetailPath(n));
  };

  const handleReleaseClick = (notificationId: number) => {
    setReleaseModal({ open: true, notificationId });
  };

  const handleReleaseComplete = () => {
    setReleaseModal({ open: false, notificationId: null });
    loadNotifications();
  };

  return (
    <>
      <NotificationInboxList
        notifications={notifications}
        loading={loading}
        onRowClick={handleRowClick}
        actionLabel={t('notifications.actions.releaseToRO')}
        actionCondition={(n) => n.status === 'released_to_cs'}
        onAction={handleReleaseClick}
      />

      {releaseModal.open && releaseModal.notificationId && (
        <ReleaseToROModal
          notificationId={releaseModal.notificationId}
          onClose={() => setReleaseModal({ open: false, notificationId: null })}
          onComplete={handleReleaseComplete}
        />
      )}
    </>
  );
};

export default NotificationCSView;
