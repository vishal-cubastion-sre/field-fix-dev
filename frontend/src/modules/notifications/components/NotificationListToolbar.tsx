import React from 'react';
import { useTranslation } from 'react-i18next';
import { Search, Filter, Upload } from 'lucide-react';

export interface NotificationListToolbarProps {
  title?: string;
  /** Muted one-line context under the title (e.g. Field Fix name). */
  subtitle?: string;
  recordCount: number;
  searchPlaceholder?: string;
  searchValue: string;
  onSearchChange: (value: string) => void;
  onClear: () => void;
  onExport: () => void;
  showNewButton?: boolean;
  newButtonLabel?: string;
  onNew?: () => void;
  filterOpen?: boolean;
  onFilterToggle?: () => void;
  filterPanel?: React.ReactNode;
}

const NotificationListToolbar: React.FC<NotificationListToolbarProps> = ({
  title,
  subtitle,
  recordCount,
  searchPlaceholder,
  searchValue,
  onSearchChange,
  onClear,
  onExport,
  showNewButton,
  newButtonLabel,
  onNew,
  filterOpen,
  onFilterToggle,
  filterPanel,
}) => {
  const { t } = useTranslation();
  const resolvedTitle = title ?? t('notifications.pageTitle');
  const resolvedSearchPh = searchPlaceholder ?? t('notifications.toolbar.searchPlaceholder');
  const resolvedNewLabel = newButtonLabel ?? t('notifications.toolbar.newNotification');
  return (
    <div className="notification-list-toolbar-wrap">
      <div className="notification-list-toolbar">
        <div>
          <h2 className="notification-list-title">
            {resolvedTitle}{' '}
            <span className="notification-list-count">{t('notifications.common.records', { count: recordCount })}</span>
          </h2>
          {subtitle != null && subtitle.trim() !== '' && (
            <p className="notification-list-subtitle">{subtitle.trim()}</p>
          )}
        </div>
        <div className="notification-list-toolbar-actions">
          {showNewButton && onNew && (
            <button type="button" className="notification-btn-outline" onClick={onNew}>
              {resolvedNewLabel}
            </button>
          )}
        </div>
      </div>

      <div className="notification-search-row">
        <div className="notification-search-field">
          <Search className="notification-search-icon" size={18} aria-hidden />
          <input
            type="search"
            className="notification-search-input"
            placeholder={resolvedSearchPh}
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label={resolvedSearchPh}
          />
          {onFilterToggle && (
            <button
              type="button"
              className={`notification-filter-icon-btn ${filterOpen ? 'active' : ''}`}
              onClick={onFilterToggle}
              aria-expanded={filterOpen}
              aria-label={t('notifications.toolbar.toggleFilters')}
            >
              <Filter size={18} />
            </button>
          )}
        </div>
        <div className="notification-search-actions">
          <button type="button" className="notification-btn-outline" onClick={onClear}>
            {t('notifications.common.clear')}
          </button>
          <button type="button" className="notification-btn-outline notification-btn-with-icon" onClick={onExport}>
            <Upload size={16} aria-hidden />
            {t('notifications.common.export')}
          </button>
        </div>
      </div>

      {filterOpen && filterPanel && (
        <div className="notification-filter-panel">{filterPanel}</div>
      )}
    </div>
  );
};

export default NotificationListToolbar;
