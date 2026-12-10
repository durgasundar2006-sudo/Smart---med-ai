import { Menu, RefreshCw } from 'lucide-react';
import { NAV_ITEMS, type NavSectionId } from './Sidebar';

interface TopBarProps {
  activeSection: NavSectionId;
  onOpenMobileMenu: () => void;
  isCompact: boolean;
  onToggleDensity: () => void;
  isLoading: boolean;
  onRefresh: () => void;
}

export function TopBar({
  activeSection,
  onOpenMobileMenu,
  isCompact,
  onToggleDensity,
  isLoading,
  onRefresh,
}: TopBarProps) {
  const currentNav = NAV_ITEMS.find((item) => item.id === activeSection);
  const sectionTitle = currentNav ? currentNav.label : 'Dashboard Overview';

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:hidden shrink-0"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-500 whitespace-nowrap hidden sm:inline">
            SmartMed AI
          </span>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="font-semibold text-slate-900 truncate">
            {sectionTitle}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
          Demonstration Data · Express REST API
        </span>

        <button
          type="button"
          onClick={onToggleDensity}
          className="hidden sm:inline-flex rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
        >
          {isCompact ? 'Standard Spacing' : 'Compact Spacing'}
        </button>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>{isLoading ? 'Loading...' : 'Refresh Data'}</span>
        </button>
      </div>
    </header>
  );
}
