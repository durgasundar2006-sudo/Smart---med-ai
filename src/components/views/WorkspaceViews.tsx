import { useMemo, useState } from 'react';
import {
  Package,
  PackagePlus,
  Plus,
  Search,
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  X,
} from 'lucide-react';
import { StatCard } from '../ui/StatCard';
import { EmptyDataState } from '../ui/EmptyDataState';
import { StockoutPredictionView } from './StockoutPredictionView';
import { ExpiryMonitoringView } from './ExpiryMonitoringView';
import { RedistributionView } from './RedistributionView';
import { DiscoveryEmergencyView } from './DiscoveryEmergencyView';
import { ProcurementView } from './ProcurementView';
import { AiInsightsView } from './AiInsightsView';
import type { NavSectionId } from '../layout/Sidebar';
import type {
  ActiveLocationContext,
  ExpiryAssessment,
  ExpiryStatus,
  MedicineInventoryItem,
  ProcurementOrderRecord,
  ProcurementPlanItem,
  ProcurementPriority,
  ProcurementWorkflowStatus,
  RedistributionRecommendation,
  StockoutPrediction,
  StockRiskLevel,
  StockStatus,
  TransferHistoryRecord,
  UnresolvedShortage,
} from '../../types/inventory';
import type {
  AiAnalysisScopePayload,
  ExpirySummary,
  HospitalWithStats,
  NetworkSummary,
  ProcurementSummary,
  RedistributionDataSources,
  RedistributionSummary,
  StockoutSummary,
} from '../../services/api';

interface WorkspaceViewsProps {
  activeSection: NavSectionId;
  onNavigate: (section: NavSectionId) => void;
  isCompact: boolean;
  isLoading: boolean;
  errorMessage: string | null;
  onRetry: () => void;
  locationContext: ActiveLocationContext;
  knownLocalities: string[];
  aiScopePayload: AiAnalysisScopePayload;
  hospitals: HospitalWithStats[];
  inventoryItems: MedicineInventoryItem[];
  summary: NetworkSummary;
  stockoutPredictions: StockoutPrediction[];
  stockoutSummary: StockoutSummary;
  expiryAssessments: ExpiryAssessment[];
  expirySummary: ExpirySummary;
  expiryEvaluatedDate: string;
  redistributionRecommendations: RedistributionRecommendation[];
  unresolvedShortages: UnresolvedShortage[];
  transferHistory: TransferHistoryRecord[];
  redistributionSummary: RedistributionSummary;
  medicineCatalog: string[];
  redistributionDataSources: RedistributionDataSources | null;
  disclaimer: string;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  selectedHospital: string;
  onHospitalChange: (value: string) => void;
  selectedStatus: 'all' | StockStatus;
  onStatusChange: (status: 'all' | StockStatus) => void;
  selectedRiskLevel: 'all' | StockRiskLevel;
  onRiskLevelChange: (risk: 'all' | StockRiskLevel) => void;
  selectedExpiryStatus: 'all' | ExpiryStatus;
  onExpiryStatusChange: (status: 'all' | ExpiryStatus) => void;
  radiusFilter: string;
  onRadiusChange: (radius: string) => void;
  countryFilter: string;
  onCountryChange: (country: string) => void;
  adminAreaFilter: string;
  onAdminAreaChange: (adminArea: string) => void;
  subAdminAreaFilter: string;
  onSubAdminAreaChange: (subAdminArea: string) => void;
  cityFilter: string;
  onCityChange: (city: string) => void;
  localityFilter: string;
  onLocalityChange: (locality: string) => void;
  medicineFilter: string;
  onMedicineChange: (medicine: string) => void;
  onEditStock: (item: MedicineInventoryItem) => void;
  onEditStockById: (itemId: string) => void;
  onAddBatch: () => void;
  onSelectTransfer: (rec: RedistributionRecommendation) => void;
  onEditHospitalLocation: (hospital: HospitalWithStats) => void;
  onRegisterHospital: () => void;
  procurementRecommendations: ProcurementPlanItem[];
  procurementOrders: ProcurementOrderRecord[];
  procurementSummary: ProcurementSummary;
  selectedProcurementPriority: 'all' | ProcurementPriority;
  onProcurementPriorityChange: (priority: 'all' | ProcurementPriority) => void;
  selectedProcurementStatus: 'all' | ProcurementWorkflowStatus;
  onProcurementStatusChange: (status: 'all' | ProcurementWorkflowStatus) => void;
  includeZeroProcurement: boolean;
  onToggleIncludeZeroProcurement: (val: boolean) => void;
  onProcurementWorkflowSuccess: (message: string) => Promise<void>;
  preselectedShortageItemId: string | null;
  onClearPreselectedShortage: () => void;
  onTriggerEmergencyDiscovery: (itemId: string) => void;
  updateSuccessMessage: string | null;
  onDismissSuccess: () => void;
}

const STATUS_FILTER_OPTIONS: Array<{ value: 'all' | StockStatus; label: string }> = [
  { value: 'all', label: 'All Statuses' },
  { value: 'Low Stock', label: 'Low Stock' },
  { value: 'Normal Stock', label: 'Normal Stock' },
  { value: 'Surplus Stock', label: 'Surplus Stock' },
];

function getStatusColorClass(status: StockStatus): string {
  if (status === 'Low Stock') return 'text-red-700';
  if (status === 'Surplus Stock') return 'text-sky-700';
  return 'text-emerald-700';
}

export function WorkspaceViews({
  activeSection,
  onNavigate,
  isCompact,
  isLoading,
  errorMessage,
  onRetry,
  locationContext,
  knownLocalities,
  aiScopePayload,
  hospitals,
  inventoryItems,
  summary,
  stockoutPredictions,
  stockoutSummary,
  expiryAssessments,
  expirySummary,
  expiryEvaluatedDate,
  redistributionRecommendations,
  unresolvedShortages,
  transferHistory,
  redistributionSummary,
  medicineCatalog,
  redistributionDataSources,
  disclaimer,
  searchQuery,
  onSearchChange,
  selectedHospital,
  onHospitalChange,
  selectedStatus,
  onStatusChange,
  selectedRiskLevel,
  onRiskLevelChange,
  selectedExpiryStatus,
  onExpiryStatusChange,
  radiusFilter,
  onRadiusChange,
  countryFilter,
  onCountryChange,
  adminAreaFilter,
  onAdminAreaChange,
  subAdminAreaFilter,
  onSubAdminAreaChange,
  cityFilter,
  onCityChange,
  localityFilter,
  onLocalityChange,
  medicineFilter,
  onMedicineChange,
  onEditStock,
  onEditStockById,
  onAddBatch,
  onSelectTransfer,
  onEditHospitalLocation,
  onRegisterHospital,
  procurementRecommendations,
  procurementOrders,
  procurementSummary,
  selectedProcurementPriority,
  onProcurementPriorityChange,
  selectedProcurementStatus,
  onProcurementStatusChange,
  includeZeroProcurement,
  onToggleIncludeZeroProcurement,
  onProcurementWorkflowSuccess,
  preselectedShortageItemId,
  onClearPreselectedShortage,
  onTriggerEmergencyDiscovery,
  updateSuccessMessage,
  onDismissSuccess,
}: WorkspaceViewsProps) {
  const sectionGap = isCompact ? 'space-y-4' : 'space-y-6';
  const [inventorySortKey, setInventorySortKey] = useState<
    'medicineName' | 'availableStock' | 'expiryDate' | 'lastUpdated'
  >('medicineName');
  const [inventorySortDir, setInventorySortDir] = useState<'asc' | 'desc'>('asc');

  const sortedInventoryItems = useMemo(() => {
    const list = [...inventoryItems];
    list.sort((a, b) => {
      let cmp = 0;
      if (inventorySortKey === 'availableStock') {
        cmp = a.availableStock - b.availableStock;
      } else if (inventorySortKey === 'expiryDate') {
        cmp = (a.expiryDate || '9999-12-31').localeCompare(
          b.expiryDate || '9999-12-31'
        );
      } else if (inventorySortKey === 'lastUpdated') {
        cmp = (a.lastUpdated || '').localeCompare(b.lastUpdated || '');
      } else {
        cmp = a.medicineName.localeCompare(b.medicineName);
      }
      return inventorySortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [inventoryItems, inventorySortKey, inventorySortDir]);

  const toggleInventorySort = (
    key: 'medicineName' | 'availableStock' | 'expiryDate' | 'lastUpdated'
  ) => {
    if (inventorySortKey === key) {
      setInventorySortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setInventorySortKey(key);
      setInventorySortDir(key === 'lastUpdated' ? 'desc' : 'asc');
    }
  };

  const selectedHospitalObj =
    selectedHospital !== 'all'
      ? hospitals.find((h) => h.id === selectedHospital) ?? null
      : null;

  const errorBanner = errorMessage ? (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-medium">Unable to load data from backend API</p>
          <p className="text-xs text-red-800 mt-0.5">{errorMessage}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-md border border-red-300 bg-white px-3.5 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
      >
        Retry Request
      </button>
    </div>
  ) : null;

  const successBanner = updateSuccessMessage ? (
    <div
      role="status"
      className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
    >
      <div className="flex items-center gap-2.5">
        <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
        <span>{updateSuccessMessage}</span>
      </div>
      <button
        type="button"
        onClick={onDismissSuccess}
        className="rounded p-1 text-emerald-700 hover:bg-emerald-100"
        aria-label="Dismiss notification"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  ) : null;

  if (activeSection === 'overview') {
    return (
      <div className={sectionGap}>
        {errorBanner}
        {successBanner}

        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              Network Supply Overview
            </h2>
            <p className="text-sm text-slate-600">{disclaimer}</p>
          </div>
          <span className="text-xs text-slate-500 font-mono-tabular whitespace-nowrap">
            {isLoading
              ? 'Syncing with API...'
              : `${summary.totalHospitals} Hospitals · ${summary.totalRecords} Medicine Records`}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Total Units in Stock"
            value={isLoading ? '...' : summary.totalUnitsInStock.toLocaleString()}
            detail={`Across ${summary.totalRecords} records in ${summary.totalHospitals} hospitals`}
            tone="neutral"
            isCompact={isCompact}
          />
          <StatCard
            label="Low Stock Alerts"
            value={isLoading ? '...' : String(summary.lowStockCount)}
            detail="Below minimum stock threshold"
            tone={summary.lowStockCount > 0 ? 'critical' : 'positive'}
            isCompact={isCompact}
          />
          <StatCard
            label="Critical / High Risk (≤7d)"
            value={
              isLoading
                ? '...'
                : String(stockoutSummary.criticalCount + stockoutSummary.highRiskCount)
            }
            detail={`${stockoutSummary.criticalCount} critical · ${stockoutSummary.highRiskCount} high risk`}
            tone={
              stockoutSummary.criticalCount + stockoutSummary.highRiskCount > 0
                ? 'warning'
                : 'positive'
            }
            isCompact={isCompact}
          />
          <StatCard
            label="Redistribution Matches"
            value={isLoading ? '...' : String(redistributionSummary.recommendedTransfers)}
            detail={`${redistributionSummary.totalTransferableUnits.toLocaleString()} units transferable`}
            tone="positive"
            isCompact={isCompact}
          />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-col gap-2 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Registered Hospital Network
                </h3>
                <p className="text-xs text-slate-500">
                  Locations, types, and stock totals across {hospitals.length} registered hospital(s)
                </p>
              </div>
                <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onRegisterHospital}
                  className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Register Hospital</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onStatusChange('all');
                    onNavigate('inventory');
                  }}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
                >
                  Monitor {summary.totalRecords} Scoped Record{summary.totalRecords === 1 ? '' : 's'}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Hospital Name</th>
                    <th className="px-5 py-3">Location</th>
                    <th className="px-5 py-3 text-right">Beds</th>
                    <th className="px-5 py-3 text-right">Low Stock</th>
                    <th className="px-5 py-3 text-right">Total Units</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {isLoading && hospitals.length === 0 ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={idx}>
                        <td className="px-5 py-3.5" colSpan={6}>
                          <div className="h-4 w-full rounded bg-slate-100" />
                        </td>
                      </tr>
                    ))
                  ) : hospitals.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-sm text-slate-500">
                        No SmartMed Network Hospital is registered in the selected location. Use &quot;Register Hospital Here&quot; above to add one.
                      </td>
                    </tr>
                  ) : (
                    hospitals.map((hospital) => (
                      <tr
                        key={hospital.id}
                        className="hover:bg-slate-50 transition-colors"
                      >
                        <td className="px-5 py-3.5 font-medium text-slate-900">
                          <button
                            type="button"
                            onClick={() => {
                              onHospitalChange(hospital.id);
                              onStatusChange('all');
                              onNavigate('inventory');
                            }}
                            className="text-left hover:text-teal-700 transition-colors"
                          >
                            {hospital.name}
                          </button>
                          <div className="text-[11px] font-normal text-slate-500">
                            {hospital.hospitalType} · {hospital.dataStatus}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600">
                          {hospital.location.locality ? `${hospital.location.locality}, ` : ''}
                          {hospital.location.city}, {hospital.location.admin1Name || hospital.location.countryName} ({hospital.location.countryCode})
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono-tabular text-slate-700">
                          {hospital.bedCapacity}
                        </td>
                        <td
                          className={`px-5 py-3.5 text-right font-mono-tabular font-medium ${
                            hospital.lowStockCount > 0 ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {hospital.lowStockCount}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono-tabular font-medium text-slate-900">
                          {hospital.totalUnits.toLocaleString()}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onEditHospitalLocation(hospital)}
                            className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700"
                          >
                            Edit
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Supply Intelligence Modules
              </h3>
              <span className="text-xs text-slate-500">Stages 6–10</span>
            </div>
            <div className="divide-y divide-slate-200">
              {[
                {
                  id: 'stockout' as const,
                  title: 'Stockout Prediction',
                  note: `Active · ${stockoutSummary.atRiskCount} items within 15-day window`,
                },
                {
                  id: 'expiry' as const,
                  title: 'Expiry Monitoring',
                  note: `Active · ${expirySummary.expiredCount} expired · ${expirySummary.atRiskBatchCount} at risk`,
                },
                {
                  id: 'redistribution' as const,
                  title: 'Redistribution',
                  note: `Active · ${redistributionSummary.recommendedTransfers} transfer(s) · ${redistributionSummary.unresolvedShortageCount} unresolved`,
                },
                {
                  id: 'emergency' as const,
                  title: 'Discovery & Emergency',
                  note: 'Active · Global OpenStreetMap map & emergency outreach',
                },
                {
                  id: 'procurement' as const,
                  title: 'Procurement Planning',
                  note: `Active · ${procurementSummary.totalRecommendations} items to procure · ${procurementSummary.pendingRequestsCount} pending`,
                },
                {
                  id: 'ai-insights' as const,
                  title: 'AI Recommendations',
                  note: 'Active · Grounded server-side Gemini insights & Q&A',
                },
              ].map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => onNavigate(link.id)}
                  className="flex w-full items-center justify-between px-5 py-3.5 text-left hover:bg-slate-50 transition-colors"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{link.title}</p>
                    <p className="text-xs text-slate-500">{link.note}</p>
                  </div>
                  <span className="text-xs font-medium text-teal-700 whitespace-nowrap ml-3">
                    Open
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (activeSection === 'inventory') {
    const hasFilters =
      searchQuery.trim() !== '' || selectedHospital !== 'all' || selectedStatus !== 'all';

    return (
      <div className={sectionGap}>
        {errorBanner}
        {successBanner}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              Hospital Medicine Inventory Monitoring
            </h2>
            <p className="text-sm text-slate-600">
              {selectedHospitalObj
                ? `Scoped to ${selectedHospitalObj.name} (${selectedHospitalObj.location.city}). Stock changes automatically refresh predictions, expiry, redistribution, and procurement.`
                : hospitals.length === 0
                ? 'No SmartMed Network Hospital is currently registered in the active location.'
                : `Live batch inventory across ${hospitals.length} scoped hospital${hospitals.length === 1 ? '' : 's'}. Updating stock refreshes all downstream modules.`}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {hospitals.length > 0 && (
              <button
                type="button"
                onClick={onAddBatch}
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
              >
                <PackagePlus className="h-3.5 w-3.5" />
                <span>Add Medicine Batch</span>
              </button>
            )}
            <span className="text-xs text-slate-500 font-mono-tabular whitespace-nowrap">
              Showing {sortedInventoryItems.length} of {summary.totalRecords} records
            </span>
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
                placeholder="Search medicine, batch #, strength, supplier, or hospital..."
                className="w-full rounded-md border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label
                htmlFor="hospital-filter"
                className="text-xs font-medium text-slate-600 whitespace-nowrap"
              >
                Hospital:
              </label>
              <select
                id="hospital-filter"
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
                    onStatusChange('all');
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
              {STATUS_FILTER_OPTIONS.map((option) => {
                const isActive = selectedStatus === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => onStatusChange(option.value)}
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

            <div className="flex items-center gap-4 text-xs text-slate-500 font-mono-tabular">
              <span>Low: {summary.lowStockCount}</span>
              <span aria-hidden="true">·</span>
              <span>Normal: {summary.normalStockCount}</span>
              <span aria-hidden="true">·</span>
              <span>Surplus: {summary.surplusStockCount}</span>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="px-4 py-3 whitespace-nowrap">Batch #</th>
                <th className="px-4 py-3">Hospital</th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleInventorySort('medicineName')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Medicine</span>
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleInventorySort('availableStock')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Available Stock</span>
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Min Level</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Daily Avg</th>
                <th className="px-4 py-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleInventorySort('expiryDate')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Expiry Date</span>
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 whitespace-nowrap">Supplier</th>
                <th className="px-4 py-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleInventorySort('lastUpdated')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Updated</span>
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 whitespace-nowrap">Stock Status</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3.5" colSpan={11}>
                      <div className="h-4 w-full rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : sortedInventoryItems.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-6">
                    <EmptyDataState
                      icon={Package}
                      title={
                        hospitals.length === 0
                          ? 'No hospitals registered in selected location'
                          : 'No matching inventory records'
                      }
                      description={
                        hospitals.length === 0
                          ? 'Register a SmartMed Network Hospital in this location first, then add medicine batches to begin tracking.'
                          : 'No medicine batches matched your current search, hospital, or stock status filter.'
                      }
                      nextStageNote={
                        hospitals.length === 0
                          ? 'Click Register Hospital above or Add Medicine Batch once a hospital exists.'
                          : 'Clear active filters or add a new medicine batch for the selected hospital.'
                      }
                      actionLabel={
                        hospitals.length === 0
                          ? 'Register Hospital'
                          : hasFilters
                          ? 'Clear Filters'
                          : 'Add Medicine Batch'
                      }
                      onAction={
                        hospitals.length === 0
                          ? onRegisterHospital
                          : hasFilters
                          ? () => {
                              onSearchChange('');
                              onHospitalChange('all');
                              onStatusChange('all');
                            }
                          : onAddBatch
                      }
                    />
                  </td>
                </tr>
              ) : (
                sortedInventoryItems.map((item) => {
                  const status: StockStatus =
                    item.stockStatus ??
                    (item.availableStock < item.minimumStockLevel
                      ? 'Low Stock'
                      : item.availableStock >= item.minimumStockLevel * 2
                      ? 'Surplus Stock'
                      : 'Normal Stock');

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                        <div>{item.batchNumber}</div>
                        <div className="text-[11px] text-slate-400">{item.id}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {item.hospitalName}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {item.medicineName}{' '}
                          {item.strength && (
                            <span className="font-normal text-slate-600">
                              ({item.strength})
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {item.dosageForm} · {item.category} · {item.unit}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                        {item.availableStock}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                        {item.minimumStockLevel}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                        {item.dailyConsumption > 0 ? `${item.dailyConsumption}/day` : '0/day'}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-slate-700 whitespace-nowrap">
                        {item.expiryDate || 'Missing'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                        {item.supplier || 'Unavailable'}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-[11px] text-slate-500 whitespace-nowrap">
                        {item.lastUpdated
                          ? new Date(item.lastUpdated).toLocaleDateString()
                          : '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`text-xs font-semibold ${getStatusColorClass(status)}`}>
                          {status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onEditStock(item)}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700 transition-colors"
                        >
                          Update Stock
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (activeSection === 'stockout') {
    return (
      <div className={sectionGap}>
        {errorBanner}
        {successBanner}
        <StockoutPredictionView
          isCompact={isCompact}
          isLoading={isLoading}
          hospitals={hospitals}
          predictions={stockoutPredictions}
          summary={stockoutSummary}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          selectedHospital={selectedHospital}
          onHospitalChange={onHospitalChange}
          selectedRiskLevel={selectedRiskLevel}
          onRiskLevelChange={onRiskLevelChange}
          onEditItemById={onEditStockById}
          onTriggerEmergencyDiscovery={onTriggerEmergencyDiscovery}
        />
      </div>
    );
  }

  if (activeSection === 'expiry') {
    return (
      <div className={sectionGap}>
        {errorBanner}
        {successBanner}
        <ExpiryMonitoringView
          isCompact={isCompact}
          isLoading={isLoading}
          evaluatedDate={expiryEvaluatedDate}
          hospitals={hospitals}
          assessments={expiryAssessments}
          summary={expirySummary}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          selectedHospital={selectedHospital}
          onHospitalChange={onHospitalChange}
          selectedExpiryStatus={selectedExpiryStatus}
          onExpiryStatusChange={onExpiryStatusChange}
          onEditItemById={onEditStockById}
        />
      </div>
    );
  }

  if (activeSection === 'redistribution') {
    return (
      <div className={sectionGap}>
        {errorBanner}
        {successBanner}
        <RedistributionView
          isCompact={isCompact}
          isLoading={isLoading}
          hospitals={hospitals}
          knownLocalities={knownLocalities}
          recommendations={redistributionRecommendations}
          unresolvedShortages={unresolvedShortages}
          transferHistory={transferHistory}
          summary={redistributionSummary}
          medicineCatalog={medicineCatalog}
          dataSources={redistributionDataSources}
          radiusFilter={radiusFilter}
          onRadiusChange={onRadiusChange}
          countryFilter={countryFilter}
          onCountryChange={onCountryChange}
          adminAreaFilter={adminAreaFilter}
          onAdminAreaChange={onAdminAreaChange}
          subAdminAreaFilter={subAdminAreaFilter}
          onSubAdminAreaChange={onSubAdminAreaChange}
          cityFilter={cityFilter}
          onCityChange={onCityChange}
          localityFilter={localityFilter}
          onLocalityChange={onLocalityChange}
          medicineFilter={medicineFilter}
          onMedicineChange={onMedicineChange}
          riskFilter={selectedRiskLevel}
          onRiskChange={onRiskLevelChange}
          hospitalFilter={selectedHospital}
          onHospitalChange={onHospitalChange}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          onSelectTransfer={onSelectTransfer}
          onEditHospitalLocation={onEditHospitalLocation}
          onRegisterHospital={onRegisterHospital}
          onTriggerEmergencyDiscovery={onTriggerEmergencyDiscovery}
          onBackToDashboard={() => onNavigate('overview')}
        />
      </div>
    );
  }

  if (activeSection === 'emergency') {
    return (
      <div className={sectionGap}>
        {errorBanner}
        {successBanner}
        <DiscoveryEmergencyView
          isCompact={isCompact}
          hospitals={hospitals}
          locationContext={locationContext}
          selectedHospital={selectedHospital}
          preselectedShortageItemId={preselectedShortageItemId}
          onClearPreselectedShortage={onClearPreselectedShortage}
          onSelectStage8Transfer={onSelectTransfer}
          onProcurementCreated={onProcurementWorkflowSuccess}
          onNavigateToProcurement={() => onNavigate('procurement')}
        />
      </div>
    );
  }

  if (activeSection === 'procurement') {
    return (
      <div className={sectionGap}>
        {errorBanner}
        {successBanner}
        <ProcurementView
          isCompact={isCompact}
          isLoading={isLoading}
          hospitals={hospitals}
          recommendations={procurementRecommendations}
          orders={procurementOrders}
          summary={procurementSummary}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          selectedHospital={selectedHospital}
          onHospitalChange={onHospitalChange}
          selectedPriority={selectedProcurementPriority}
          onPriorityChange={onProcurementPriorityChange}
          selectedStatus={selectedProcurementStatus}
          onStatusChange={onProcurementStatusChange}
          includeZeroNeed={includeZeroProcurement}
          onToggleIncludeZeroNeed={onToggleIncludeZeroProcurement}
          onWorkflowSuccess={onProcurementWorkflowSuccess}
        />
      </div>
    );
  }

  return (
    <div className={sectionGap}>
      {errorBanner}
      {successBanner}
      <AiInsightsView
        isCompact={isCompact}
        aiScopePayload={aiScopePayload}
        hospitals={hospitals}
      />
    </div>
  );
}
