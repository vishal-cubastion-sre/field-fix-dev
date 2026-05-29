import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, UserCampaignNotification } from '../../../lib/api';
import { campaignNotificationDetailPath } from '../utils/campaignNotificationRoutes';
import NotificationInboxList from '../components/NotificationInboxList';
import ReleaseToGDModal from '../components/ReleaseToGDModal';

interface NotificationROViewProps {
  roRegionId?: string | null;
}

const NotificationROView: React.FC<NotificationROViewProps> = ({ roRegionId }) => {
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
      const data = await api.campaignNotifications.getUserNotifications(
        roRegionId ? { roRegionId } : undefined
      );
      setNotifications(
        data.filter((n) => {
          const level = String(n.notification_level ?? '').toLowerCase();
          return level === 'rc' || level === 'ro';
        })
      );
    } catch (e) {
      console.error('Failed to load RO notifications:', e);
    } finally {
      setLoading(false);
    }
  }, [roRegionId]);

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
        actionLabel={t('notifications.actions.releaseToGD')}
        actionCondition={(n) => n.status === 'released_to_rc' || n.status === 'partially_released_to_gd'}
        onAction={handleReleaseClick}
      />

      {releaseModal.open && releaseModal.notificationId && (
        <ReleaseToGDModal
          notificationId={releaseModal.notificationId}
          onClose={() => setReleaseModal({ open: false, notificationId: null })}
          onComplete={handleReleaseComplete}
          roRegionId={roRegionId ?? null}
          requireRoRegionForGdModal
        />
      )}
    </>
  );
};

export default NotificationROView;
