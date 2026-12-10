import { CalendarClock, Search } from 'lucide-react';
import { StatCard } from '../ui/StatCard';
import { EmptyDataState } from '../ui/EmptyDataState';
import type { ExpirySummary, HospitalWithStats } from '../../services/api';
import type { ExpiryAssessment, ExpiryStatus } from '../../types/inventory';

interface ExpiryMonitoringViewProps {
  isCompact: boolean;
  isLoading: boolean;
  evaluatedDate: string;
  hospitals: HospitalWithStats[];
  assessments: ExpiryAssessment[];
  summary: ExpirySummary;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  selectedHospital: string;
  onHospitalChange: (value: string) => void;
  selectedExpiryStatus: 'all' | ExpiryStatus;
  onExpiryStatusChange: (status: 'all' | ExpiryStatus) => void;
  onEditItemById: (itemId: string) => void;
}

const EXPIRY_FILTER_OPTIONS: Array<{ value: 'all' | ExpiryStatus; label: string }> = [
  { value: 'all', label: 'All Batches' },
  { value: 'Expired', label: 'Expired' },
  { value: 'Critical', label: 'Critical (0–7d)' },
  { value: 'High Risk', label: 'High Risk (8–30d)' },
  { value: 'Warning', label: 'Warning (31–60d)' },
  { value: 'Safe', label: 'Safe (>60d)' },
];

function getExpiryTextClass(status: ExpiryStatus): string {
  if (status === 'Expired') return 'text-red-800';
  if (status === 'Critical') return 'text-red-700';
  if (status === 'High Risk') return 'text-orange-700';
  if (status === 'Warning') return 'text-amber-700';
  if (status === 'Invalid Date') return 'text-slate-600';
  return 'text-emerald-700';
}

function getExpiryBarClass(status: ExpiryStatus): string {
  if (status === 'Expired') return 'bg-red-800';
  if (status === 'Critical') return 'bg-red-600';
  if (status === 'High Risk') return 'bg-orange-500';
  if (status === 'Warning') return 'bg-amber-500';
  return 'bg-emerald-600';
}

function formatDaysRemaining(days: number | null): string {
  if (days === null) return 'Invalid date';
  if (days < 0) return `${Math.abs(days)}d overdue`;
  if (days === 0) return 'Expires today';
  return `${days} days`;
}

export function ExpiryMonitoringView({
  isCompact,
  isLoading,
  evaluatedDate,
  hospitals,
  assessments,
  summary,
  searchQuery,
  onSearchChange,
  selectedHospital,
  onHospitalChange,
  selectedExpiryStatus,
  onExpiryStatusChange,
  onEditItemById,
}: ExpiryMonitoringViewProps) {
  const sectionGap = isCompact ? 'space-y-4' : 'space-y-6';
  const hasFilters =
    searchQuery.trim() !== '' || selectedHospital !== 'all' || selectedExpiryStatus !== 'all';

  const totalEvaluated = Math.max(summary.totalEvaluated, 1);
  const timelineBatches = assessments.slice(0, 8);

  return (
    <div className={sectionGap}>
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Medicine Expiry Intelligence
          </h2>
          <p className="text-sm text-slate-600">
            Evaluates batch expiry dates against today&apos;s date ({evaluatedDate || 'Current Date'}) to prevent supply wastage.
          </p>
        </div>
        <span className="text-xs text-slate-500 font-mono-tabular whitespace-nowrap">
          {summary.expiredCount} expired · {summary.atRiskBatchCount} at-risk batches (≤60d)
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Expired Units"
          value={isLoading ? '...' : summary.expiredUnits.toLocaleString()}
          detail={`Across ${summary.expiredCount} expired batch(es)`}
          tone={summary.expiredUnits > 0 ? 'critical' : 'positive'}
          isCompact={isCompact}
        />
        <StatCard
          label="Units at Risk (≤ 60 Days)"
          value={isLoading ? '...' : summary.atRiskUnits.toLocaleString()}
          detail={`Across ${summary.atRiskBatchCount} expiring batch(es)`}
          tone={summary.atRiskUnits > 0 ? 'warning' : 'positive'}
          isCompact={isCompact}
        />
        <StatCard
          label="Critical / High Risk (≤ 30d)"
          value={isLoading ? '...' : String(summary.criticalCount + summary.highRiskCount)}
          detail={`${summary.criticalCount} critical (0–7d) · ${summary.highRiskCount} high risk`}
          tone={summary.criticalCount + summary.highRiskCount > 0 ? 'critical' : 'positive'}
          isCompact={isCompact}
        />
        <StatCard
          label="Safe Batches (> 60 Days)"
          value={isLoading ? '...' : String(summary.safeCount)}
          detail={`${summary.safeUnits.toLocaleString()} safe units in network`}
          tone="positive"
          isCompact={isCompact}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Soonest Expiring &amp; Expired Batches
              </h3>
              <p className="text-xs text-slate-500">
                Timeline bar scaled up to 90 days · Expired batches highlighted at full bar
              </p>
            </div>
            <span className="text-xs text-slate-500 font-mono-tabular">
              Top {timelineBatches.length} shown
            </span>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="h-6 w-full rounded bg-slate-100" />
              ))}
            </div>
          ) : timelineBatches.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No batches match your active filters.
            </p>
          ) : (
            <div className="space-y-3">
              {timelineBatches.map((item) => {
                const days = item.daysUntilExpiry;
                let widthPercent = 0;
                if (days !== null) {
                  widthPercent =
                    days < 0
                      ? 100
                      : Math.min(100, Math.max(4, (Math.min(days, 90) / 90) * 100));
                }

                return (
                  <div key={item.itemId} className="space-y-1">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="truncate font-medium text-slate-800">
                        {item.medicineName}{' '}
                        <span className="font-normal text-slate-500">
                          · {item.hospitalName} ({item.availableStock} {item.unit})
                        </span>
                      </span>
                      <span
                        className={`font-mono-tabular font-semibold whitespace-nowrap ${getExpiryTextClass(
                          item.status
                        )}`}
                      >
                        {formatDaysRemaining(days)} · {item.status}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-sm bg-slate-100">
                      <div
                        className={`h-full transition-all duration-200 ${getExpiryBarClass(
                          item.status
                        )}`}
                        style={{ width: `${widthPercent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Batch Expiry Distribution
            </h3>
            <p className="text-xs text-slate-500">
              Classification of all {summary.totalEvaluated} tracked medicine batches
            </p>
          </div>

          <div className="flex h-4 w-full overflow-hidden rounded-sm bg-slate-100">
            <div
              className="bg-red-800"
              style={{ width: `${(summary.expiredCount / totalEvaluated) * 100}%` }}
              title={`Expired: ${summary.expiredCount}`}
            />
            <div
              className="bg-red-600"
              style={{ width: `${(summary.criticalCount / totalEvaluated) * 100}%` }}
              title={`Critical: ${summary.criticalCount}`}
            />
            <div
              className="bg-orange-500"
              style={{ width: `${(summary.highRiskCount / totalEvaluated) * 100}%` }}
              title={`High Risk: ${summary.highRiskCount}`}
            />
            <div
              className="bg-amber-500"
              style={{ width: `${(summary.warningCount / totalEvaluated) * 100}%` }}
              title={`Warning: ${summary.warningCount}`}
            />
            <div
              className="bg-emerald-600"
              style={{ width: `${(summary.safeCount / totalEvaluated) * 100}%` }}
              title={`Safe: ${summary.safeCount}`}
            />
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            {[
              { label: 'Expired (< 0 days)', count: summary.expiredCount, dot: 'bg-red-800' },
              { label: 'Critical (0–7 days)', count: summary.criticalCount, dot: 'bg-red-600' },
              { label: 'High Risk (8–30 days)', count: summary.highRiskCount, dot: 'bg-orange-500' },
              { label: 'Warning (31–60 days)', count: summary.warningCount, dot: 'bg-amber-500' },
              { label: 'Safe (> 60 days)', count: summary.safeCount, dot: 'bg-emerald-600' },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between py-2">
                <div className="flex items-center gap-2 text-slate-700">
                  <span className={`h-2.5 w-2.5 rounded-xs ${row.dot}`} aria-hidden="true" />
                  <span>{row.label}</span>
                </div>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {row.count}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search medicine or hospital..."
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="expiry-hospital-filter"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Hospital:
            </label>
            <select
              id="expiry-hospital-filter"
              value={selectedHospital}
              disabled={hospitals.length === 0}
              onChange={(e) => onHospitalChange(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
            >
              <option value="all">
                {hospitals.length === 0
                  ? 'No Hospitals in Location'
                  : `All ${hospitals.length} Hospital${hospitals.length === 1 ? '' : 's'} in Scope`}
              </option>
              {hospitals.map((hospital) => (
                <option key={hospital.id} value={hospital.id}>
                  {hospital.name}
                </option>
              ))}
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  onHospitalChange('all');
                  onExpiryStatusChange('all');
                }}
                className="rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Clear Filters
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1">
            {EXPIRY_FILTER_OPTIONS.map((option) => {
              const isActive = selectedExpiryStatus === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => onExpiryStatusChange(option.value)}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <span className="text-xs text-slate-500 font-mono-tabular">
            Showing {assessments.length} batches
          </span>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
            <tr>
              <th className="px-4 py-3">Hospital</th>
              <th className="px-4 py-3">Medicine</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Available Qty</th>
              <th className="px-4 py-3 whitespace-nowrap">Expiry Date</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Days Remaining</th>
              <th className="px-4 py-3 whitespace-nowrap">Expiry Status</th>
              <th className="px-4 py-3 min-w-[280px]">Inventory Wastage Action</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {isLoading ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr key={idx}>
                  <td className="px-4 py-3.5" colSpan={8}>
                    <div className="h-4 w-full rounded bg-slate-100" />
                  </td>
                </tr>
              ))
            ) : assessments.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-6">
                  <EmptyDataState
                    icon={CalendarClock}
                    title={
                      hospitals.length === 0
                        ? 'No hospitals registered in selected location'
                        : 'No matching expiry records'
                    }
                    description={
                      hospitals.length === 0
                        ? 'Expiry monitoring evaluates batches from registered SmartMed hospitals in your selected location.'
                        : 'No medicine batches matched your current search, hospital, or expiry status filter.'
                    }
                    nextStageNote={
                      hospitals.length === 0
                        ? 'Register a hospital and add medicine batches in this location, or reset to Global View.'
                        : 'Try clearing filters to view all batches in the active scope.'
                    }
                    actionLabel={hasFilters ? 'Clear Filters' : undefined}
                    onAction={
                      hasFilters
                        ? () => {
                            onSearchChange('');
                            onHospitalChange('all');
                            onExpiryStatusChange('all');
                          }
                        : undefined
                    }
                  />
                </td>
              </tr>
            ) : (
              assessments.map((item) => (
                <tr key={item.itemId} className="hover:bg-slate-50 transition-colors align-top">
                  <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                    {item.hospitalName}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="font-medium text-slate-900">
                      {item.medicineName}{' '}
                      {item.strength && (
                        <span className="font-normal text-slate-600">({item.strength})</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      Batch {item.batchNumber} · {item.category} · {item.supplier || 'Supplier unavailable'}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                    {item.availableStock} {item.unit}
                  </td>
                  <td className="px-4 py-3.5 font-mono-tabular text-slate-700 whitespace-nowrap">
                    {item.expiryDate || 'Missing'}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                    {formatDaysRemaining(item.daysUntilExpiry)}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <span className={`text-xs font-semibold ${getExpiryTextClass(item.status)}`}>
                      {item.status}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-600 leading-relaxed">
                    {item.recommendedAction}
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onEditItemById(item.itemId)}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700 transition-colors"
                    >
                      Update Stock
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
