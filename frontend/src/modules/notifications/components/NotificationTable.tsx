import React from 'react';
import { useTranslation } from 'react-i18next';
import { format, parseISO } from 'date-fns';
import { Send, Check } from 'lucide-react';
import { UserCampaignNotification, CampaignNotification } from '../../../lib/api';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../../app/components/ui/table';

type CreatorProps = {
  variant: 'creator';
  rows: CampaignNotification[];
  onRowClick: (n: CampaignNotification) => void;
  onSendDraft?: (notificationId: number) => void;
  sendingId?: number | null;
  /** When set (e.g. Field Fix list), replaces the default “Send” label for draft actions */
  sendDraftLabel?: string;
  /**
   * When set (e.g. RO on Field Fix notifications), show “Release to GD” instead of “Sent”
   * for notifications still at the RO stage of the campaign cascade.
   */
  onReleaseToGd?: (notificationId: number) => void;
  /** Override default: released_to_rc | partially_released_to_gd */
  releaseToGdCondition?: (n: CampaignNotification) => boolean;
};

type InboxProps = {
  variant: 'inbox';
  rows: UserCampaignNotification[];
  onRowClick: (n: UserCampaignNotification) => void;
  actionLabel?: string;
  actionCondition?: (n: UserCampaignNotification) => boolean;
  onAction?: (notificationId: number) => void;
};

export type NotificationTableProps = CreatorProps | InboxProps;

const NotificationTable: React.FC<NotificationTableProps> = (props) => {
  const { t } = useTranslation();
  const dash = t('notifications.common.emDash');

  const formatReleaseDate = (d: string | null | undefined): string => {
    if (!d) return dash;
    try {
      const date = d.includes('T') ? parseISO(d) : new Date(d);
      if (Number.isNaN(date.getTime())) return dash;
      return format(date, 'dd/MM/yyyy');
    } catch {
      return dash;
    }
  };

  const truncateDesc = (s: string | null | undefined, max = 72): string => {
    if (!s) return dash;
    const oneLine = s.split('\n')[0].trim();
    if (!oneLine) return dash;
    return oneLine.length > max ? `${oneLine.slice(0, max)}…` : oneLine;
  };

  if (props.variant === 'creator') {
    const { rows, onRowClick, onSendDraft, sendingId, sendDraftLabel, onReleaseToGd, releaseToGdCondition } = props;
    if (rows.length === 0) {
      return (
        <div className="notification-table-empty">
          <h3>{t('notifications.table.emptyTitle')}</h3>
          <p>{t('notifications.table.emptyCreator')}</p>
        </div>
      );
    }
    return (
      <div className="notification-table-container">
        <div className="notification-table-wrapper">
          <Table variant="data" withScrollContainer={false} className="notification-table min-w-[920px]">
            <TableHeader>
              <TableRow className="border-0 hover:bg-transparent">
                <TableHead>{t('notifications.table.action')}</TableHead>
                <TableHead>{t('notifications.table.notificationNo')}</TableHead>
                <TableHead>{t('notifications.table.notificationType')}</TableHead>
                <TableHead>{t('notifications.table.cftNo')}</TableHead>
                <TableHead>{t('notifications.table.cftTeam')}</TableHead>
                <TableHead>{t('notifications.table.title')}</TableHead>
                <TableHead>{t('notifications.table.failureDescription')}</TableHead>
                <TableHead>{t('notifications.table.dateOfRelease')}</TableHead>
                <TableHead>{t('notifications.table.documents')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((n) => {
                const isDraft = n.status === 'draft';
                const defaultRcToGd =
                  n.status === 'released_to_rc' || n.status === 'partially_released_to_gd';
                const showReleaseToGd =
                  !isDraft &&
                  typeof onReleaseToGd === 'function' &&
                  (releaseToGdCondition ? releaseToGdCondition(n) : defaultRcToGd);
                return (
                  <TableRow
                    key={n.notification_id}
                    className="notification-data-row cursor-pointer"
                    onClick={() => onRowClick(n)}
                  >
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      {isDraft && onSendDraft ? (
                        <button
                          type="button"
                          className="notification-action-send"
                          disabled={sendingId === n.notification_id}
                          onClick={() => onSendDraft(n.notification_id)}
                        >
                          <Send size={14} aria-hidden />
                          {sendingId === n.notification_id
                            ? t('notifications.table.sending')
                            : sendDraftLabel ?? t('notifications.table.send')}
                        </button>
                      ) : showReleaseToGd ? (
                        <button
                          type="button"
                          className="notification-action-send"
                          onClick={() => onReleaseToGd(n.notification_id)}
                        >
                          <Send size={14} aria-hidden />
                          {t('notifications.actions.releaseToGD')}
                        </button>
                      ) : isDraft ? (
                        <span className={`status-badge draft notification-table-action-draft`}>
                          {t('notifications.status.draft')}
                        </span>
                      ) : (
                        <span className="notification-sent-badge">
                          <Check size={14} strokeWidth={2.5} aria-hidden />
                          {t('notifications.table.sent')}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        className="notification-table-id-link"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRowClick(n);
                        }}
                      >
                        {n.notification_id}
                      </button>
                    </TableCell>
                    <TableCell>{n.notification_type || dash}</TableCell>
                    <TableCell>{n.cft_number || dash}</TableCell>
                    <TableCell>{n.cft_team || dash}</TableCell>
                    <TableCell className="notification-cell-ellipsis max-w-[160px]">{n.title || dash}</TableCell>
                    <TableCell className="notification-cell-desc max-w-[220px]">{truncateDesc(n.failure_description)}</TableCell>
                    <TableCell>{formatReleaseDate(n.release_date)}</TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="notification-table-doc-link" onClick={() => onRowClick(n)}>
                        {t('notifications.table.view')}
                      </button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>
    );
  }

  const { rows, onRowClick, actionLabel, actionCondition, onAction } = props;
  if (rows.length === 0) {
    return (
      <div className="notification-table-empty">
        <h3>{t('notifications.table.emptyTitle')}</h3>
        <p>{t('notifications.table.emptyInbox')}</p>
      </div>
    );
  }

  return (
    <div className="notification-table-container">
      <div className="notification-table-wrapper">
        <Table variant="data" withScrollContainer={false} className="notification-table min-w-[920px]">
          <TableHeader>
            <TableRow className="border-0 hover:bg-transparent">
              <TableHead>{t('notifications.table.action')}</TableHead>
              <TableHead>{t('notifications.table.notificationNo')}</TableHead>
              <TableHead>{t('notifications.table.notificationType')}</TableHead>
              <TableHead>{t('notifications.table.cftNo')}</TableHead>
              <TableHead>{t('notifications.table.cftTeam')}</TableHead>
              <TableHead>{t('notifications.table.title')}</TableHead>
              <TableHead>{t('notifications.table.failureDescription')}</TableHead>
              <TableHead>{t('notifications.table.dateOfRelease')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((n) => {
              const showAction = Boolean(actionLabel && actionCondition && actionCondition(n) && onAction);
              return (
                <TableRow
                  key={n.id}
                  className={`notification-data-row cursor-pointer ${!n.read_status ? 'notification-row-unread' : ''}`}
                  onClick={() => onRowClick(n)}
                >
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    {showAction ? (
                      <button type="button" className="notification-action-send" onClick={() => onAction!(n.notification_id)}>
                        <Send size={14} aria-hidden />
                        {actionLabel}
                      </button>
                    ) : n.read_status ? (
                      <span className="notification-sent-badge">
                        <Check size={14} strokeWidth={2.5} aria-hidden />
                        {t('notifications.table.sent')}
                      </span>
                    ) : (
                      <span className="notification-new-badge">{t('notifications.table.new')}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <button
                      type="button"
                      className="notification-table-id-link"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRowClick(n);
                      }}
                    >
                      {n.notification_id}
                    </button>
                  </TableCell>
                  <TableCell>{n.notification_type || dash}</TableCell>
                  <TableCell>{n.cft_number || dash}</TableCell>
                  <TableCell>{n.cft_team || dash}</TableCell>
                  <TableCell className="notification-cell-ellipsis max-w-[160px]">{n.title || dash}</TableCell>
                  <TableCell className="notification-cell-desc max-w-[220px]">{truncateDesc(n.failure_description)}</TableCell>
                  <TableCell>{formatReleaseDate(n.release_date)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};

export default NotificationTable;
