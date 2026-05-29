import React, { useState, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { UserCampaignNotification } from '../../../lib/api';
import NotificationListToolbar from './NotificationListToolbar';
import NotificationTable from './NotificationTable';
import NotificationPaginationBar from './NotificationPaginationBar';

const PAGE_SIZE = 10;

export interface NotificationInboxListProps {
  notifications: UserCampaignNotification[];
  loading: boolean;
  onRowClick: (n: UserCampaignNotification) => void;
  actionLabel?: string;
  actionCondition?: (n: UserCampaignNotification) => boolean;
  onAction?: (notificationId: number) => void;
}

const NotificationInboxList: React.FC<NotificationInboxListProps> = ({
  notifications,
  loading,
  onRowClick,
  actionLabel,
  actionCondition,
  onAction,
}) => {
  const { t } = useTranslation();
  const [searchInput, setSearchInput] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [typeFilter, setTypeFilter] = useState('');
  const [readFilter, setReadFilter] = useState<'all' | 'read' | 'unread'>('all');
  const [page, setPage] = useState(1);

  const typeOptions = useMemo(() => {
    const s = new Set<string>();
    notifications.forEach((n) => {
      if (n.notification_type) s.add(n.notification_type);
    });
    return Array.from(s).sort();
  }, [notifications]);

  const filtered = useMemo(() => {
    let list = [...notifications];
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
    if (readFilter === 'read') {
      list = list.filter((n) => n.read_status);
    }
    if (readFilter === 'unread') {
      list = list.filter((n) => !n.read_status);
    }
    return list;
  }, [notifications, searchInput, typeFilter, readFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, filtered.length);
  const displayedRows = filtered.slice(start, end);

  useEffect(() => {
    setPage(1);
  }, [searchInput, typeFilter, readFilter]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const handleClear = () => {
    setSearchInput('');
    setTypeFilter('');
    setReadFilter('all');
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
      t('notifications.csv.read'),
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
          n.cft_team ?? '',
          n.title,
          (n.failure_description || '').split('\n')[0],
          n.status,
          n.read_status ? 'Yes' : 'No',
          n.release_date || '',
        ].map((c) => escape(String(c ?? ''))).join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `notifications-inbox-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
                <label>{t('notifications.filter.readStatus')}</label>
                <select
                  value={readFilter}
                  onChange={(e) => setReadFilter(e.target.value as 'all' | 'read' | 'unread')}
                >
                  <option value="all">{t('notifications.filter.all')}</option>
                  <option value="unread">{t('notifications.filter.unread')}</option>
                  <option value="read">{t('notifications.filter.read')}</option>
                </select>
              </div>
            </div>
          }
        />

        {loading ? null : (
          <NotificationTable
            variant="inbox"
            rows={displayedRows}
            onRowClick={onRowClick}
            actionLabel={actionLabel}
            actionCondition={actionCondition}
            onAction={onAction}
          />
        )}

        {!loading && (
          <NotificationPaginationBar
            currentPage={safePage}
            totalPages={totalPages}
            totalRecords={filtered.length}
            endIndex={end}
            onPageChange={setPage}
          />
        )}
      </div>
    </div>
  );
};

export default NotificationInboxList;
