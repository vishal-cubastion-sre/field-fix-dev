import React from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '../../app/components/ui/select';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const joinClasses = (...classes) => classes.filter(Boolean).join(' ');

/** Shared with Mapping module and create screens — SelectTrigger styling */
export const MAPPING_DROPDOWN_TRIGGER_CLASS =
  '!h-11 !w-full !rounded-[10px] !border !border-[#D0D5DD] !bg-white !px-4 !text-left !text-[15px] !font-medium !text-[#344054] !shadow-none !justify-between hover:!border-[#D0D5DD] focus:!border-[#D0D5DD] focus:!ring-2 focus:!ring-[#D0D5DD]/25 data-[placeholder]:!text-[#667085] [&_svg]:!opacity-100 [&_svg]:!text-[#475467] disabled:!cursor-not-allowed disabled:!opacity-60';

export const MAPPING_DROPDOWN_CONTENT_CLASS =
  'z-[2100] rounded-xl border border-[#EAECF0] bg-white p-1 shadow-[0_10px_24px_rgba(16,24,40,0.12)]';

export const MAPPING_DROPDOWN_ITEM_CLASS =
  'min-h-10 rounded-lg px-3 py-2 text-sm text-[#344054] data-[state=checked]:bg-[#F2F4F7] data-[state=checked]:text-[#101828] focus:bg-[#F2F4F7] focus:text-[#101828]';

/** Use on plain `<button>` triggers (e.g. popover openers); Radix SelectTrigger already adds flex. */
export const MAPPING_DROPDOWN_BUTTON_TRIGGER_CLASS = joinClasses(
  MAPPING_DROPDOWN_TRIGGER_CLASS,
  'flex items-center'
);

const DEFAULT_MIN_SEARCH_LENGTH = 1;
const DEFAULT_SEARCH_DEBOUNCE_MS = 250;
const MAX_FILTER_RESULTS = 500;

function useDebouncedValue(value, delayMs) {
  const [debounced, setDebounced] = React.useState(value);

  React.useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);

  return debounced;
}

const DropdownSelect = ({
  id,
  name,
  value,
  onValueChange,
  options = [],
  placeholder = 'Select',
  triggerClassName = '',
  contentClassName = '',
  itemClassName = '',
  disabled = false,
  searchable = false,
  searchPlaceholder = 'Search...',
  pagination = false,
  pageSize = 50,
  largeListThreshold = null,
  minSearchLength = DEFAULT_MIN_SEARCH_LENGTH,
  emptyValue = null,
  searchDebounceMs = DEFAULT_SEARCH_DEBOUNCE_MS,
  maxFilterResults = MAX_FILTER_RESULTS
}) => {
  const [open, setOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [currentPage, setCurrentPage] = React.useState(1);
  const debouncedSearchQuery = useDebouncedValue(searchQuery, searchDebounceMs);

  const isLargeList =
    largeListThreshold != null && options.length > largeListThreshold;
  const searchReady = debouncedSearchQuery.trim().length >= minSearchLength;
  const isSearchPending =
    searchable && searchQuery.trim() !== debouncedSearchQuery.trim();

  const allFilteredOptions = React.useMemo(() => {
    if (isLargeList && !searchReady) {
      const pinned = [];
      if (emptyValue != null) {
        const clearOption = options.find((option) => String(option.value) === String(emptyValue));
        if (clearOption) pinned.push(clearOption);
      }
      const selectedValue = value === undefined || value === null ? '' : String(value);
      if (selectedValue && selectedValue !== String(emptyValue ?? '')) {
        const selectedOption = options.find((option) => String(option.value) === selectedValue);
        if (selectedOption && !pinned.some((option) => String(option.value) === selectedValue)) {
          pinned.push(selectedOption);
        }
      }
      return pinned;
    }

    const query = debouncedSearchQuery.trim().toLowerCase();
    let filtered = options;
    if (query) {
      filtered = options.filter((option) =>
        String(option.label ?? '').toLowerCase().includes(query)
      );
    }

    if (filtered.length > maxFilterResults) {
      filtered = filtered.slice(0, maxFilterResults);
    }

    return filtered;
  }, [
    options,
    debouncedSearchQuery,
    emptyValue,
    isLargeList,
    maxFilterResults,
    searchReady,
    value
  ]);

  const filteredResultsTruncated = React.useMemo(() => {
    if (isLargeList && !searchReady) return false;
    const query = debouncedSearchQuery.trim().toLowerCase();
    if (!query) return false;
    let count = 0;
    for (const option of options) {
      if (String(option.label ?? '').toLowerCase().includes(query)) {
        count += 1;
        if (count > maxFilterResults) return true;
      }
    }
    return false;
  }, [debouncedSearchQuery, isLargeList, maxFilterResults, options, searchReady]);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearchQuery]);

  const totalPages = Math.max(1, Math.ceil(allFilteredOptions.length / pageSize));

  const paginatedOptions = React.useMemo(() => {
    if (!pagination) return allFilteredOptions;
    const start = (currentPage - 1) * pageSize;
    return allFilteredOptions.slice(start, start + pageSize);
  }, [allFilteredOptions, pagination, currentPage, pageSize]);

  const showLargeListHint = isLargeList && !searchReady;
  const showNoResults =
    !showLargeListHint &&
    !isSearchPending &&
    paginatedOptions.length === 0;

  return (
    <Select
      value={value === undefined || value === null ? '' : String(value)}
      onValueChange={onValueChange}
      disabled={disabled}
      name={name}
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          setSearchQuery('');
          setCurrentPage(1);
        }
      }}
    >
      <SelectTrigger id={id} className={joinClasses(MAPPING_DROPDOWN_TRIGGER_CLASS, triggerClassName)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent
        position="popper"
        className={joinClasses(
          MAPPING_DROPDOWN_CONTENT_CLASS,
          contentClassName,
          'overflow-hidden p-0 [&_[data-radix-select-viewport]]:h-auto [&_[data-radix-select-viewport]]:max-h-none [&_[data-radix-select-viewport]]:w-full [&_[data-radix-select-viewport]]:min-w-[var(--radix-select-trigger-width)] [&_[data-radix-select-viewport]]:p-0'
        )}
      >
        {searchable && (
          <div className="sticky top-0 z-10 border-b border-[#EAECF0] bg-white p-2">
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => event.stopPropagation()}
              placeholder={searchPlaceholder}
              className="h-9 w-full rounded-md border border-[#D0D5DD] bg-white px-3 text-sm text-[#344054] outline-none focus:border-[#D0D5DD] focus:ring-2 focus:ring-[#D0D5DD]/25"
            />
          </div>
        )}

        <div className="flex max-h-[320px] flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto p-1">
            {showLargeListHint && (
              <div className="px-3 py-2 text-sm text-[#667085]">
                {minSearchLength > 1
                  ? `Type at least ${minSearchLength} characters to search ${options.length.toLocaleString()} options.`
                  : `Type to search ${options.length.toLocaleString()} options.`}
              </div>
            )}

            {isSearchPending && (
              <div className="px-3 py-2 text-sm text-[#667085]">Searching…</div>
            )}

            {showNoResults && (
              <div className="px-3 py-2 text-sm text-[#667085]">No results found</div>
            )}

            {!isSearchPending &&
              paginatedOptions.map((option) => {
                const optionValue = String(option.value);
                return (
                  <SelectItem
                    key={optionValue}
                    value={optionValue}
                    disabled={Boolean(option.disabled)}
                    title={String(option.label ?? '')}
                    className={joinClasses(MAPPING_DROPDOWN_ITEM_CLASS, itemClassName)}
                  >
                    {option.label}
                  </SelectItem>
                );
              })}

            {filteredResultsTruncated && !isSearchPending && (
              <div className="px-3 py-2 text-xs text-[#667085]">
                Showing first {maxFilterResults.toLocaleString()} matches. Refine your search for more.
              </div>
            )}
          </div>

          {pagination && allFilteredOptions.length > pageSize && !isSearchPending && (
            <div className="flex shrink-0 items-center justify-between border-t border-[#EAECF0] bg-white px-2 py-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onPointerDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setCurrentPage((p) => Math.max(1, p - 1));
                }}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-[#D0D5DD] px-2.5 text-xs font-medium text-[#344054] hover:bg-[#F9FAFB] disabled:opacity-30 disabled:hover:bg-transparent"
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </button>
              <span className="px-2 text-xs font-medium text-[#475467]">
                Page {currentPage} of {totalPages}
                <span className="mt-0.5 block text-center text-[10px] font-normal text-[#98A2B3]">
                  {allFilteredOptions.length.toLocaleString()} results
                </span>
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onPointerDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setCurrentPage((p) => Math.min(totalPages, p + 1));
                }}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-[#D0D5DD] px-2.5 text-xs font-medium text-[#344054] hover:bg-[#F9FAFB] disabled:opacity-30 disabled:hover:bg-transparent"
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </SelectContent>
    </Select>
  );
};

export default DropdownSelect;
