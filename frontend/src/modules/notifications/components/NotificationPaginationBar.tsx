import React from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface NotificationPaginationBarProps {
  currentPage: number;
  totalPages: number;
  totalRecords: number;
  endIndex: number;
  onPageChange: (page: number) => void;
}

const NotificationPaginationBar: React.FC<NotificationPaginationBarProps> = ({
  currentPage,
  totalPages,
  totalRecords,
  endIndex,
  onPageChange,
}) => {
  const { t } = useTranslation();
  if (totalRecords === 0) return null;

  const safeTotalPages = Math.max(1, totalPages);

  return (
    <div className="notification-pagination-bar">
      <span className="notification-pagination-summary">
        {t('notifications.pagination.showing', { end: endIndex, total: totalRecords })}
      </span>
      <div className="notification-pagination-controls">
        <span className="notification-pagination-page-label">
          {t('notifications.pagination.pageOf', { current: currentPage, total: safeTotalPages })}
        </span>
        <div className="notification-pagination-arrows">
          <button
            type="button"
            className="notification-pagination-arrow"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
            aria-label={t('notifications.pagination.prevPage')}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            className="notification-pagination-arrow"
            disabled={currentPage >= safeTotalPages}
            onClick={() => onPageChange(currentPage + 1)}
            aria-label={t('notifications.pagination.nextPage')}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
    </div>
  );
};

export default NotificationPaginationBar;
