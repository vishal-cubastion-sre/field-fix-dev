import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, CampaignNotification } from '../../../lib/api';
import NotificationListToolbar from '../components/NotificationListToolbar';
import NotificationTable from '../components/NotificationTable';
import NotificationPaginationBar from '../components/NotificationPaginationBar';
import NotificationCreateModal from '../components/NotificationCreateModal';
import NotificationResultDialog from '../components/NotificationResultDialog';
import { campaignNotificationDetailPath } from '../utils/campaignNotificationRoutes';

const PAGE_SIZE = 10;

const NotificationCreate: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [myNotifications, setMyNotifications] = useState<CampaignNotification[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [releasing, setReleasing] = useState<number | null>(null);
  const [confirmCsForId, setConfirmCsForId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{
    open: boolean;
    variant: 'success' | 'error';
    message: string;
  }>({ open: false, variant: 'success', message: '' });

  const loadMyNotifications = useCallback(async () => {
    try {
      const data = await api.campaignNotifications.getAll();
      setMyNotifications(data);
    } catch (e) {
      console.error('Failed to load notifications:', e);
    }
  }, []);

  useEffect(() => {
    loadMyNotifications();
  }, [loadMyNotifications]);

  const typeOptions = useMemo(() => {
    const s = new Set<string>();
    myNotifications.forEach((n) => {
      if (n.notification_type) s.add(n.notification_type);
    });
    return Array.from(s).sort();
  }, [myNotifications]);

  const filtered = useMemo(() => {
    let list = [...myNotifications];
    const q = searchInput.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (n) =>
          String(n.notification_id).includes(q) ||
          (n.title && n.title.toLowerCase().includes(q)) ||
          (n.cft_number && n.cft_number.toLowerCase().includes(q))
      );
    }
    if (typeFilter) {
      list = list.filter((n) => n.notification_type === typeFilter);
    }
    if (statusFilter) {
      list = list.filter((n) => n.status === statusFilter);
    }
    return list;
  }, [myNotifications, searchInput, typeFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, filtered.length);
  const displayedRows = filtered.slice(start, end);

  useEffect(() => {
    setPage(1);
  }, [searchInput, typeFilter, statusFilter]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const handleClear = () => {
    setSearchInput('');
    setTypeFilter('');
    setStatusFilter('');
    setFilterOpen(false);
  };

  const exportCsv = () => {
    const headers = [
      t('notifications.csv.id'),
      t('notifications.csv.type'),
      t('notifications.csv.cftNo'),
      t('notifications.csv.cftTeam'),
      t('notifications.csv.title'),
      t('notifications.csv.failureDescription'),
      t('notifications.csv.status'),
      t('notifications.csv.releaseDate'),
    ];
    const escape = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      headers.join(','),
      ...filtered.map((n) =>
        [
          n.notification_id,
          n.notification_type,
          n.cft_number,
          n.cft_team,
          n.title,
          (n.failure_description || '').split('\n')[0],
          n.status,
          n.release_date || '',
        ].map((c) => escape(String(c ?? ''))).join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `notifications-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleReleaseToCS = async () => {
    if (!confirmCsForId) return;
    setReleasing(confirmCsForId);
    try {
      const result = await api.campaignNotifications.releaseToCS(confirmCsForId);
      await loadMyNotifications();
      setFeedback({
        open: true,
        variant: 'success',
        message: t('notifications.detail.alertReleasedCs', { count: result.targetCount }),
      });
    } catch (err: any) {
      setFeedback({
        open: true,
        variant: 'error',
        message: err.message || t('notifications.detail.releaseFailed'),
      });
    } finally {
      setReleasing(null);
      setConfirmCsForId(null);
    }
  };

  return (
    <div className="notification-page-inner">
      <div className="notification-list-card">
        <NotificationListToolbar
          recordCount={filtered.length}
          searchValue={searchInput}
          onSearchChange={setSearchInput}
          onClear={handleClear}
          onExport={exportCsv}
          showNewButton
          onNew={() => setModalOpen(true)}
          filterOpen={filterOpen}
          onFilterToggle={() => setFilterOpen((o) => !o)}
          filterPanel={
            <div className="notification-filter-grid">
              <div>
                <label>{t('notifications.filter.type')}</label>
                <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                  <option value="">{t('notifications.filter.allTypes')}</option>
                  {typeOptions.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>{t('notifications.filter.status')}</label>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="">{t('notifications.filter.allStatuses')}</option>
                  <option value="draft">{t('notifications.status.draft')}</option>
                  <option value="released_to_cs">{t('notifications.status.released_to_cs')}</option>
                  <option value="released_to_rc">{t('notifications.status.released_to_rc')}</option>
                  <option value="released_to_gd">{t('notifications.status.released_to_gd')}</option>
                  <option value="completed">{t('notifications.status.completed')}</option>
                </select>
              </div>
            </div>
          }
        />

        <NotificationTable
          variant="creator"
          rows={displayedRows}
          onRowClick={(n) => navigate(campaignNotificationDetailPath(n))}
          onSendDraft={(id) => setConfirmCsForId(id)}
          sendingId={releasing}
        />

        <NotificationPaginationBar
          currentPage={safePage}
          totalPages={totalPages}
          totalRecords={filtered.length}
          endIndex={end}
          onPageChange={setPage}
        />
      </div>

      <NotificationCreateModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={loadMyNotifications}
      />

      {confirmCsForId && (
        <div className="modal-overlay" onClick={() => !releasing && setConfirmCsForId(null)}>
          <div className="modal-content notification-release-modal" onClick={(e) => e.stopPropagation()}>
            <h3>{t('notifications.create.sendToCsTitle')}</h3>
            <p className="notification-release-modal-text">
              {t('notifications.create.sendToCsBody')}
            </p>
            <div className="modal-actions">
              <button type="button" className="notification-btn-muted" onClick={() => setConfirmCsForId(null)} disabled={!!releasing}>
                {t('notifications.common.cancel')}
              </button>
              <button type="button" className="notification-btn-solid" onClick={handleReleaseToCS} disabled={!!releasing}>
                {releasing ? t('notifications.create.sendingEllipsis') : t('notifications.create.confirmSend')}
              </button>
            </div>
          </div>
        </div>
      )}
      <NotificationResultDialog
        open={feedback.open}
        variant={feedback.variant}
        message={feedback.message}
        onDismiss={() => setFeedback((f) => ({ ...f, open: false }))}
      />
    </div>
  );
};

export default NotificationCreate;
