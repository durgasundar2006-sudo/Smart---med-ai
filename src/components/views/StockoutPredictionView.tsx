import { Search, TrendingDown } from 'lucide-react';
import { StatCard } from '../ui/StatCard';
import { EmptyDataState } from '../ui/EmptyDataState';
import type { HospitalWithStats, StockoutSummary } from '../../services/api';
import type { StockoutPrediction, StockRiskLevel } from '../../types/inventory';

interface StockoutPredictionViewProps {
  isCompact: boolean;
  isLoading: boolean;
  hospitals: HospitalWithStats[];
  predictions: StockoutPrediction[];
  summary: StockoutSummary;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  selectedHospital: string;
  onHospitalChange: (value: string) => void;
  selectedRiskLevel: 'all' | StockRiskLevel;
  onRiskLevelChange: (risk: 'all' | StockRiskLevel) => void;
  onEditItemById: (itemId: string) => void;
  onTriggerEmergencyDiscovery?: (itemId: string) => void;
}

const RISK_FILTER_OPTIONS: Array<{ value: 'all' | StockRiskLevel; label: string }> = [
  { value: 'all', label: 'All Risks' },
  { value: 'Critical', label: 'Critical (0–3d)' },
  { value: 'High Risk', label: 'High Risk (4–7d)' },
  { value: 'Warning', label: 'Warning (8–15d)' },
  { value: 'Safe', label: 'Safe (>15d)' },
];

function getRiskTextClass(risk: StockRiskLevel): string {
  if (risk === 'Critical') return 'text-red-700';
  if (risk === 'High Risk') return 'text-orange-700';
  if (risk === 'Warning') return 'text-amber-700';
  return 'text-emerald-700';
}

function getRiskBarClass(risk: StockRiskLevel): string {
  if (risk === 'Critical') return 'bg-red-600';
  if (risk === 'High Risk') return 'bg-orange-500';
  if (risk === 'Warning') return 'bg-amber-500';
  return 'bg-emerald-600';
}

export function StockoutPredictionView({
  isCompact,
  isLoading,
  hospitals,
  predictions,
  summary,
  searchQuery,
  onSearchChange,
  selectedHospital,
  onHospitalChange,
  selectedRiskLevel,
  onRiskLevelChange,
  onEditItemById,
  onTriggerEmergencyDiscovery,
}: StockoutPredictionViewProps) {
  const sectionGap = isCompact ? 'space-y-4' : 'space-y-6';
  const hasFilters =
    searchQuery.trim() !== '' || selectedHospital !== 'all' || selectedRiskLevel !== 'all';

  const totalEvaluated = Math.max(summary.totalEvaluated, 1);
  const chartItems = predictions.slice(0, 10);

  return (
    <div className={sectionGap}>
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Intelligent Stockout Prediction
          </h2>
          <p className="text-sm text-slate-600">
            Estimates remaining days of supply from 7-day average daily consumption without dividing by zero.
          </p>
        </div>
        <span className="text-xs text-slate-500 font-mono-tabular whitespace-nowrap">
          {summary.atRiskCount} of {summary.totalEvaluated} items within 15-day alert window
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Critical (0–3 Days)"
          value={isLoading ? '...' : String(summary.criticalCount)}
          detail="Immediate shortage risk"
          tone={summary.criticalCount > 0 ? 'critical' : 'positive'}
          isCompact={isCompact}
        />
        <StatCard
          label="High Risk (4–7 Days)"
          value={isLoading ? '...' : String(summary.highRiskCount)}
          detail="Depletes within one week"
          tone={summary.highRiskCount > 0 ? 'warning' : 'positive'}
          isCompact={isCompact}
        />
        <StatCard
          label="Warning (8–15 Days)"
          value={isLoading ? '...' : String(summary.warningCount)}
          detail="Plan replenishment soon"
          tone="neutral"
          isCompact={isCompact}
        />
        <StatCard
          label="Safe (> 15 Days)"
          value={isLoading ? '...' : String(summary.safeCount)}
          detail="Adequate supply coverage"
          tone="positive"
          isCompact={isCompact}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Estimated Days Remaining (Most Urgent First)
              </h3>
              <p className="text-xs text-slate-500">
                Visual scale capped at 30 days · Formula: Available Stock / Average Daily Use
              </p>
            </div>
            <span className="text-xs text-slate-500 font-mono-tabular">
              Top {chartItems.length} shown
            </span>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="h-6 w-full rounded bg-slate-100" />
              ))}
            </div>
          ) : chartItems.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No predictions match your active filters.
            </p>
          ) : (
            <div className="space-y-3">
              {chartItems.map((item) => {
                const days = item.estimatedDaysRemaining;
                const widthPercent =
                  days === null ? 0 : Math.min(100, Math.max(3, (days / 30) * 100));

                return (
                  <div key={item.itemId} className="space-y-1">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="truncate font-medium text-slate-800">
                        {item.medicineName}{' '}
                        <span className="font-normal text-slate-500">
                          · {item.hospitalName}
                        </span>
                      </span>
                      <span
                        className={`font-mono-tabular font-semibold whitespace-nowrap ${getRiskTextClass(
                          item.riskLevel
                        )}`}
                      >
                        {days === null ? 'N/A (0/day)' : `${days} days`} · {item.riskLevel}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-sm bg-slate-100">
                      <div
                        className={`h-full transition-all duration-200 ${getRiskBarClass(
                          item.riskLevel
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
              Network Risk Distribution
            </h3>
            <p className="text-xs text-slate-500">
              Share of all {summary.totalEvaluated} tracked medicine records
            </p>
          </div>

          <div className="flex h-4 w-full overflow-hidden rounded-sm bg-slate-100">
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
              { label: 'Critical (0–3 days)', count: summary.criticalCount, dot: 'bg-red-600' },
              { label: 'High Risk (4–7 days)', count: summary.highRiskCount, dot: 'bg-orange-500' },
              { label: 'Warning (8–15 days)', count: summary.warningCount, dot: 'bg-amber-500' },
              { label: 'Safe (> 15 days)', count: summary.safeCount, dot: 'bg-emerald-600' },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between py-2.5">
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
              htmlFor="stockout-hospital-filter"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Hospital:
            </label>
            <select
              id="stockout-hospital-filter"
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
                  onRiskLevelChange('all');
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
            {RISK_FILTER_OPTIONS.map((option) => {
              const isActive = selectedRiskLevel === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => onRiskLevelChange(option.value)}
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
            Showing {predictions.length} predictions
          </span>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
            <tr>
              <th className="px-4 py-3">Hospital</th>
              <th className="px-4 py-3">Medicine</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Available</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Avg Daily Use</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Days Remaining</th>
              <th className="px-4 py-3 whitespace-nowrap">Risk Status</th>
              <th className="px-4 py-3 min-w-[260px]">Explanation</th>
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
            ) : predictions.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-6">
                  <EmptyDataState
                    icon={TrendingDown}
                    title={
                      hospitals.length === 0
                        ? 'No hospitals registered in selected location'
                        : 'No matching stockout predictions'
                    }
                    description={
                      hospitals.length === 0
                        ? 'Stockout predictions evaluate batches from registered SmartMed hospitals in your selected location.'
                        : 'No medicine predictions matched your current hospital, search, or risk filter.'
                    }
                    nextStageNote={
                      hospitals.length === 0
                        ? 'Register a hospital and add medicine batches in this location, or reset to Global View.'
                        : 'Try clearing filters to view all predictions in the active scope.'
                    }
                    actionLabel={hasFilters ? 'Clear Filters' : undefined}
                    onAction={
                      hasFilters
                        ? () => {
                            onSearchChange('');
                            onHospitalChange('all');
                            onRiskLevelChange('all');
                          }
                        : undefined
                    }
                  />
                </td>
              </tr>
            ) : (
              predictions.map((pred) => (
                <tr key={pred.itemId} className="hover:bg-slate-50 transition-colors align-top">
                  <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                    {pred.hospitalName}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="font-medium text-slate-900">
                      {pred.medicineName}{' '}
                      {pred.strength && (
                        <span className="font-normal text-slate-600">({pred.strength})</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      Batch {pred.batchNumber} · {pred.dosageForm} · Min {pred.minimumStockLevel} {pred.unit}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                    {pred.availableStock} {pred.unit}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                    <div>
                      {pred.consumptionDataSource === 'Data Unavailable'
                        ? 'Data Unavailable'
                        : `${pred.calculatedDailyAvg}/day`}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {pred.consumptionDataSource}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                    {pred.estimatedDaysRemaining === null
                      ? 'N/A'
                      : `${pred.estimatedDaysRemaining} days`}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <span className={`text-xs font-semibold ${getRiskTextClass(pred.riskLevel)}`}>
                      {pred.riskLevel}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-600 leading-relaxed">
                    {pred.explanation}
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {(pred.riskLevel === 'Critical' || pred.riskLevel === 'High Risk') &&
                        onTriggerEmergencyDiscovery && (
                          <button
                            type="button"
                            onClick={() => onTriggerEmergencyDiscovery(pred.itemId)}
                            className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 transition-colors"
                          >
                            Emergency Supply
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => onEditItemById(pred.itemId)}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700 transition-colors"
                      >
                        Update Stock
                      </button>
                    </div>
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
