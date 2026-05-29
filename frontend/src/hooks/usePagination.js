import { useState, useMemo } from 'react';

export function usePagination(items, pageSize = 10) {
  const [currentPage, setCurrentPage] = useState(1);

  const totalRecords = items.length;
  const totalPages = Math.ceil(totalRecords / pageSize);

  const safeCurrentPage = Math.min(currentPage, Math.max(totalPages, 1));
  if (safeCurrentPage !== currentPage && totalPages > 0) {
    setCurrentPage(safeCurrentPage);
  }

  const startIndex = (safeCurrentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const displayedItems = useMemo(
    () => items.slice(startIndex, endIndex),
    [items, startIndex, endIndex]
  );

  const resetPage = () => setCurrentPage(1);

  return {
    displayedItems,
    currentPage: safeCurrentPage,
    setCurrentPage,
    totalRecords,
    totalPages,
    startIndex,
    endIndex: Math.min(endIndex, totalRecords),
    resetPage,
  };
}
