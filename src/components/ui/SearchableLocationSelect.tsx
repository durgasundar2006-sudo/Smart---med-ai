import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Loader2, Search, X } from 'lucide-react';

export interface SearchableOption {
  key?: string;
  value: string;
  label: string;
  sublabel?: string;
}

interface SearchableLocationSelectProps {
  label: string;
  value: string;
  options: SearchableOption[];
  placeholder: string;
  emptyOptionLabel?: string;
  isLoading?: boolean;
  disabled?: boolean;
  totalCountHint?: number;
  onChange: (value: string) => void;
  onQueryChange?: (query: string) => void;
}

/**
 * Accessible searchable combobox dropdown for dynamic global location selection.
 * Supports typing to filter, clicking suggestions, keyboard navigation,
 * clear selection button, loading states, and no-results state.
 */
export function SearchableLocationSelect({
  label,
  value,
  options,
  placeholder,
  emptyOptionLabel,
  isLoading = false,
  disabled = false,
  totalCountHint,
  onChange,
  onQueryChange,
}: SearchableLocationSelectProps) {
  const inputId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  // Sync display text when value changes externally (e.g., parent selection cleared)
  useEffect(() => {
    if (!isOpen) {
      if (value && value !== 'all') {
        setSearchText(selectedOption?.label ?? value);
      } else {
        setSearchText('');
      }
    }
  }, [value, selectedOption, isOpen]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const filteredOptions = useMemo(() => {
    const term = searchText.trim().toLowerCase();
    // If parent passed server-searched options via onQueryChange, or if user hasn't typed a new query
    if (!term || (selectedOption && term === selectedOption.label.toLowerCase())) {
      return options;
    }
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(term) ||
        opt.value.toLowerCase().includes(term) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(term))
    );
  }, [options, searchText, selectedOption]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [filteredOptions.length, isOpen]);

  const handleInputFocus = () => {
    if (disabled) return;
    setIsOpen(true);
    if (selectedOption && searchText === selectedOption.label) {
      setSearchText('');
      onQueryChange?.('');
    }
  };

  const handleInputChange = (nextText: string) => {
    setSearchText(nextText);
    setIsOpen(true);
    onQueryChange?.(nextText);
  };

  const handleSelectOption = (nextValue: string, nextLabel?: string) => {
    onChange(nextValue);
    setSearchText(nextValue === 'all' || nextValue === '' ? '' : nextLabel ?? nextValue);
    setIsOpen(false);
    onQueryChange?.('');
  };

  const handleClear = () => {
    const clearedValue = emptyOptionLabel ? 'all' : '';
    onChange(clearedValue);
    setSearchText('');
    onQueryChange?.('');
    setIsOpen(false);
  };

  const hasClearableSelection = Boolean(value && value !== 'all');

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={inputId}
        className="mb-1 flex items-center justify-between gap-2 text-xs font-medium text-slate-600"
      >
        <span className="truncate">{label}</span>
        {typeof totalCountHint === 'number' && totalCountHint > 0 && (
          <span className="font-mono-tabular text-[11px] font-normal text-slate-400 shrink-0">
            {totalCountHint.toLocaleString()}
          </span>
        )}
      </label>

      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          disabled={disabled}
          value={
            isOpen
              ? searchText
              : hasClearableSelection
              ? selectedOption?.label ?? value
              : ''
          }
          placeholder={
            hasClearableSelection
              ? selectedOption?.label ?? value
              : emptyOptionLabel ?? placeholder
          }
          onFocus={handleInputFocus}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={(e) => {
            if (!isOpen && (e.key === 'ArrowDown' || e.key === 'Enter')) {
              setIsOpen(true);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setHighlightedIndex((prev) =>
                Math.min(prev + 1, Math.max(0, filteredOptions.length - 1))
              );
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHighlightedIndex((prev) => Math.max(prev - 1, 0));
            } else if (e.key === 'Enter' && isOpen) {
              e.preventDefault();
              const chosen = filteredOptions[highlightedIndex];
              if (chosen) {
                handleSelectOption(chosen.value, chosen.label);
              }
            } else if (e.key === 'Escape') {
              setIsOpen(false);
            }
          }}
          className="w-full rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-12 text-xs text-slate-900 placeholder:text-slate-500 focus:border-teal-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
        />

        <div className="absolute right-1.5 flex items-center gap-0.5">
          {isLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700 mr-1" />
          ) : (
            <>
              {hasClearableSelection && !disabled && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label={`Clear ${label}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (disabled) return;
                  setIsOpen((prev) => !prev);
                }}
                className="rounded p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-40"
                aria-label={`Toggle ${label} options`}
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {isOpen && !disabled && (
        <div
          role="listbox"
          className="absolute z-40 mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg"
        >
          {emptyOptionLabel && (
            <button
              type="button"
              onClick={() => handleSelectOption('all', emptyOptionLabel)}
              className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-slate-50 ${
                value === 'all' || !value ? 'bg-teal-50 font-medium text-teal-800' : 'text-slate-600'
              }`}
            >
              <span>{emptyOptionLabel}</span>
            </button>
          )}

          {isLoading ? (
            <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" />
              <span>Loading matching locations...</span>
            </div>
          ) : filteredOptions.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-slate-500">
              No matching locations found
            </div>
          ) : (
            filteredOptions.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === highlightedIndex;
              return (
                <button
                  key={opt.key ?? `${opt.value}-${opt.label}-${opt.sublabel ?? ''}-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onClick={() => handleSelectOption(opt.value, opt.label)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs ${
                    isSelected
                      ? 'bg-teal-50 font-medium text-teal-800'
                      : isHighlighted
                      ? 'bg-slate-100 text-slate-900'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {opt.sublabel && (
                    <span className="shrink-0 font-mono-tabular text-[11px] text-slate-400">
                      {opt.sublabel}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
