import {
  LayoutDashboard,
  Package,
  TrendingDown,
  CalendarClock,
  ArrowLeftRight,
  MapPin,
  ClipboardList,
  Sparkles,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';

export type NavSectionId =
  | 'overview'
  | 'inventory'
  | 'stockout'
  | 'expiry'
  | 'redistribution'
  | 'emergency'
  | 'procurement'
  | 'ai-insights';

export interface NavItem {
  id: NavSectionId;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
  { id: 'inventory', label: 'Hospital Inventory', icon: Package },
  { id: 'stockout', label: 'Stockout Prediction', icon: TrendingDown },
  { id: 'expiry', label: 'Expiry Monitoring', icon: CalendarClock },
  { id: 'redistribution', label: 'Redistribution', icon: ArrowLeftRight },
  { id: 'emergency', label: 'Discovery & Emergency', icon: MapPin },
  { id: 'procurement', label: 'Procurement Planning', icon: ClipboardList },
  { id: 'ai-insights', label: 'AI Recommendations', icon: Sparkles },
];

interface SidebarProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  isMobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const handleSelect = (id: NavSectionId) => {
    onSelectSection(id);
    onCloseMobile();
  };

  return (
    <>
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-150 ease-out lg:static lg:translate-x-0 ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Primary Navigation"
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <button
            type="button"
            onClick={() => handleSelect('overview')}
            className="text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 rounded"
          >
            <span className="block text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap">
              SmartMed AI
            </span>
            <span className="block text-xs text-slate-500 whitespace-nowrap">
              Supply-Chain Workspace
            </span>
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-teal-700' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 px-5 py-4 text-xs text-slate-500 space-y-1">
          <p className="font-medium text-slate-700">Demonstration Mode</p>
          <p className="leading-relaxed">
            Logistics and inventory planning only. No clinical advice.
          </p>
        </div>
      </aside>
    </>
  );
}
