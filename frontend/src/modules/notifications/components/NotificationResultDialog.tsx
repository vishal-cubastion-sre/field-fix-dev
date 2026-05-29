import React from 'react';
import { useTranslation } from 'react-i18next';
import '../styles/Notifications.css';

export type NotificationResultVariant = 'success' | 'error';

export interface NotificationResultDialogProps {
  open: boolean;
  variant: NotificationResultVariant;
  message: string;
  onDismiss: () => void;
}

/**
 * In-app feedback after release actions (replaces browser alert), styled like notification modals.
 */
const NotificationResultDialog: React.FC<NotificationResultDialogProps> = ({
  open,
  variant,
  message,
  onDismiss,
}) => {
  const { t } = useTranslation();
  if (!open) return null;

  return (
    <div
      className="notification-result-dialog-overlay"
      role="presentation"
      onClick={onDismiss}
    >
      <div
        className="modal-content notification-result-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="notification-result-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="notification-result-title">
          {variant === 'success'
            ? t('notifications.feedback.successTitle')
            : t('notifications.feedback.errorTitle')}
        </h3>
        <p
          className={`notification-result-dialog-message ${variant === 'error' ? 'is-error' : ''}`}
        >
          {message}
        </p>
        <div className="modal-actions">
          <button type="button" className="btn-success" onClick={onDismiss}>
            {t('notifications.common.ok')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default NotificationResultDialog;
