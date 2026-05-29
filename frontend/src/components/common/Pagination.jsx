import React from 'react';

const Pagination = ({
  currentPage,
  totalPages,
  totalRecords,
  endIndex,
  onPageChange,
  disabled = false,
  statusText = null,
}) => {
  if (totalRecords === 0) return null;

  return (
    <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 mt-4">
      <span className="text-gray-500 text-sm">
        {statusText ?? `Showing ${Math.min(endIndex, totalRecords)} results out of ${totalRecords}`}
      </span>
      {totalPages > 1 && (
        <div className="flex gap-2 items-center">
          <button
            className="w-8 h-8 border border-gray-300 bg-white rounded-md text-sm font-medium text-gray-700 flex items-center justify-center"
            style={{ border: '0.8px solid #D1D5DC' }}
          >
            {currentPage}
          </button>
          <span className="text-sm text-gray-700">of {totalPages}</span>
          <div className="flex border border-gray-300 rounded-md overflow-hidden">
            <button
              className="w-8 h-8 bg-white border-r border-gray-300 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white text-sm font-medium flex items-center justify-center text-gray-500 hover:bg-gray-50 transition-colors"
              disabled={disabled || currentPage === 1}
              onClick={() => onPageChange(currentPage - 1)}
            >
              ‹
            </button>
            <button
              className="w-8 h-8 bg-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed text-sm rounded-none font-medium flex items-center justify-center text-gray-500 hover:bg-gray-50 transition-colors"
              disabled={disabled || currentPage === totalPages}
              onClick={() => onPageChange(currentPage + 1)}
            >
              ›
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Pagination;
