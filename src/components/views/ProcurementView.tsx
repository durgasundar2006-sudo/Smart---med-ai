import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Info,
  PackageCheck,
  Search,
} from 'lucide-react';
import { StatCard } from '../ui/StatCard';
import { EmptyDataState } from '../ui/EmptyDataState';
import {
  approveProcurementOrderApi,
  createProcurementRequestApi,
  placeProcurementOrderApi,
  receiveProcurementOrderApi,
  rejectProcurementOrderApi,
  type HospitalWithStats,
  type ProcurementSummary,
} from '../../services/api';
import type {
  ProcurementOrderRecord,
  ProcurementPlanItem,
  ProcurementPriority,
  ProcurementWorkflowStatus,
} from '../../types/inventory';

interface ProcurementViewProps {
  isCompact: boolean;
  isLoading: boolean;
  hospitals: HospitalWithStats[];
  recommendations: ProcurementPlanItem[];
  orders: ProcurementOrderRecord[];
  summary: ProcurementSummary;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  selectedHospital: string;
  onHospitalChange: (hospitalId: string) => void;
  selectedPriority: 'all' | ProcurementPriority;
  onPriorityChange: (priority: 'all' | ProcurementPriority) => void;
  selectedStatus: 'all' | ProcurementWorkflowStatus;
  onStatusChange: (status: 'all' | ProcurementWorkflowStatus) => void;
  includeZeroNeed: boolean;
  onToggleIncludeZeroNeed: (val: boolean) => void;
  onWorkflowSuccess: (message: string) => Promise<void>;
}

const PRIORITY_OPTIONS: Array<'all' | ProcurementPriority> = [
  'all',
  'Critical',
  'High',
  'Medium',
  'Low',
];

const WORKFLOW_STATUS_OPTIONS: Array<'all' | ProcurementWorkflowStatus> = [
  'all',
  'Recommendation Generated',
  'Request Created',
  'Approved',
  'Order Placed',
  'Received',
  'Rejected',
];

function getPriorityColor(priority: ProcurementPriority): string {
  if (priority === 'Critical') return 'text-red-700';
  if (priority === 'High') return 'text-orange-700';
  if (priority === 'Medium') return 'text-amber-700';
  return 'text-emerald-700';
}

function getWorkflowStatusColor(status: ProcurementWorkflowStatus): string {
  if (status === 'Received') return 'text-emerald-700';
  if (status === 'Order Placed') return 'text-teal-700';
  if (status === 'Approved') return 'text-sky-700';
  if (status === 'Request Created') return 'text-amber-700';
  if (status === 'Rejected') return 'text-red-700';
  return 'text-slate-600';
}

export function ProcurementView({
  isCompact,
  isLoading,
  hospitals,
  recommendations,
  orders,
  summary,
  searchQuery,
  onSearchChange,
  selectedHospital,
  onHospitalChange,
  selectedPriority,
  onPriorityChange,
  selectedStatus,
  onStatusChange,
  includeZeroNeed,
  onToggleIncludeZeroNeed,
  onWorkflowSuccess,
}: ProcurementViewProps) {
  const sectionGap = isCompact ? 'space-y-4' : 'space-y-6';

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [receivingOrder, setReceivingOrder] = useState<ProcurementOrderRecord | null>(null);
  const [receiveQtyInput, setReceiveQtyInput] = useState('');

  const runWorkflowAction = async (
    key: string,
    fn: () => Promise<{ message: string }>
  ) => {
    setBusyKey(key);
    setActionError(null);
    try {
      const res = await fn();
      await onWorkflowSuccess(res.message);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to complete procurement action.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const openReceivePrompt = (order: ProcurementOrderRecord) => {
    setReceivingOrder(order);
    setReceiveQtyInput(String(order.approvedQuantity ?? order.requestedQuantity));
    setActionError(null);
  };

  const handleConfirmReceive = async () => {
    if (!receivingOrder) return;
    const qty = Number(receiveQtyInput);
    if (!Number.isFinite(qty) || !Number.isInteger(qty) || qty <= 0) {
      setActionError('Received quantity must be a positive whole number.');
      return;
    }
    await runWorkflowAction(`receive-${receivingOrder.id}`, async () => {
      const res = await receiveProcurementOrderApi(receivingOrder.id, qty);
      setReceivingOrder(null);
      return res;
    });
  };

  const orderMap = new Map(orders.map((o) => [o.id, o]));

  const hasFilters =
    searchQuery.trim() !== '' ||
    selectedHospital !== 'all' ||
    selectedPriority !== 'all' ||
    selectedStatus !== 'all';

  return (
    <div className={sectionGap}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Smart Procurement Planning (Stage 9)
          </h2>
          <p className="text-sm text-slate-600">
            Integrates inventory, 7-day consumption forecast, expiry exclusions, and confirmed Stage 8 transfers. Inventory increases only when an order is marked Received.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono-tabular text-slate-600 whitespace-nowrap">
          <span>Pending: {summary.pendingRequestsCount}</span>
          <span aria-hidden="true">·</span>
          <span>Ordered: {summary.orderedItemsCount}</span>
          <span aria-hidden="true">·</span>
          <span>Received: {summary.receivedItemsCount}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Procurement Recommendations"
          value={isLoading ? '...' : String(summary.totalRecommendations)}
          detail={`${summary.criticalCount} critical · ${summary.highCount} high priority`}
          tone={summary.criticalCount > 0 ? 'critical' : 'positive'}
          isCompact={isCompact}
        />
        <StatCard
          label="Critical / High Items"
          value={isLoading ? '...' : String(summary.criticalCount + summary.highCount)}
          detail={`${summary.mediumCount} medium · ${summary.lowCount} low`}
          tone={summary.criticalCount + summary.highCount > 0 ? 'warning' : 'positive'}
          isCompact={isCompact}
        />
        <StatCard
          label="Total Required Units"
          value={isLoading ? '...' : summary.totalRequiredUnits.toLocaleString()}
          detail="Required stock = 30d demand + safety stock"
          tone="neutral"
          isCompact={isCompact}
        />
        <StatCard
          label="Estimated Budget (Simulated)"
          value={
            isLoading
              ? '...'
              : summary.estimatedBudget !== null
              ? `$${summary.estimatedBudget.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}`
              : 'Unavailable'
          }
          detail={summary.budgetStatus}
          tone="neutral"
          isCompact={isCompact}
        />
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-900"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {receivingOrder && (
        <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              Confirm Delivery Receipt: {receivingOrder.medicineName} ({receivingOrder.hospitalName})
            </p>
            <p className="text-xs text-slate-600">
              Order {receivingOrder.id} · Approved qty:{' '}
              {receivingOrder.approvedQuantity ?? receivingOrder.requestedQuantity}{' '}
              {receivingOrder.unit}. Confirming receipt will add units to available stock.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label htmlFor="receive-qty" className="text-xs font-medium text-slate-700">
              Received Qty:
            </label>
            <input
              id="receive-qty"
              type="number"
              min={1}
              value={receiveQtyInput}
              onChange={(e) => setReceiveQtyInput(e.target.value)}
              className="w-24 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono-tabular text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            />
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void handleConfirmReceive()}
              className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
            >
              {busyKey === `receive-${receivingOrder.id}` ? 'Updating...' : 'Confirm & Add Stock'}
            </button>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => setReceivingOrder(null)}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search medicine, hospital, city, or category..."
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filter by hospital"
              value={selectedHospital}
              disabled={hospitals.length === 0}
              onChange={(e) => onHospitalChange(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
            >
              <option value="all">
                {hospitals.length === 0
                  ? 'No Hospitals in Location'
                  : `All Hospitals in Scope (${hospitals.length})`}
              </option>
              {hospitals.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by priority"
              value={selectedPriority}
              onChange={(e) =>
                onPriorityChange(e.target.value as 'all' | ProcurementPriority)
              }
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            >
              {PRIORITY_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {p === 'all' ? 'All Priorities' : p}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by workflow status"
              value={selectedStatus}
              onChange={(e) =>
                onStatusChange(e.target.value as 'all' | ProcurementWorkflowStatus)
              }
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            >
              {WORKFLOW_STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s === 'all' ? 'All Workflow Statuses' : s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-slate-100 pt-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeZeroNeed}
                onChange={(e) => onToggleIncludeZeroNeed(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>Show sufficiently stocked items (0 order needed)</span>
            </label>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] text-slate-500 flex items-center gap-1">
              <Info className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              Expired batches excluded from usable stock; unconfirmed Stage 8 transfers not auto-deducted.
            </span>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  onHospitalChange('all');
                  onPriorityChange('all');
                  onStatusChange('all');
                }}
                className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Procurement Requirements &amp; Replenishment Plan
            </h3>
            <p className="text-xs text-slate-500">
              Formula: Required Stock (30d Expected Demand + Safety Stock) − Usable Available Stock − Confirmed On-Order Qty
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-slate-500 whitespace-nowrap">
            {recommendations.length} item(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="px-4 py-3">Medicine</th>
                <th className="px-4 py-3">Hospital &amp; Location</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Usable / Min</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">30d Demand + Safety</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">On Order</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Recommended Qty</th>
                <th className="px-4 py-3 whitespace-nowrap">Priority</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Est. Cost</th>
                <th className="px-4 py-3">Expiry &amp; Redistribution Note</th>
                <th className="px-4 py-3 whitespace-nowrap">Status</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {isLoading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={11} className="px-4 py-4">
                      <div className="h-4 w-full rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : recommendations.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-6">
                    <EmptyDataState
                      icon={ClipboardList}
                      title="No procurement recommendations match current filters"
                      description="All filtered medicines either meet 30-day demand + safety stock or have no matching records."
                      nextStageNote="Check 'Show sufficiently stocked items' or clear filters to inspect all records."
                      actionLabel={hasFilters ? 'Reset Filters' : undefined}
                      onAction={
                        hasFilters
                          ? () => {
                              onSearchChange('');
                              onHospitalChange('all');
                              onPriorityChange('all');
                              onStatusChange('all');
                            }
                          : undefined
                      }
                    />
                  </td>
                </tr>
              ) : (
                recommendations.map((item) => {
                  const activeOrder = item.activeOrderId
                    ? orderMap.get(item.activeOrderId)
                    : undefined;

                  return (
                    <tr key={item.itemId} className="hover:bg-slate-50 align-top">
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-900">{item.medicineName}</div>
                        <div className="text-xs text-slate-500">
                          {item.strength} · {item.dosageForm}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-800">{item.hospitalName}</div>
                        <div className="text-xs text-slate-500">
                          {item.city ? `${item.city}, ` : ''}
                          {item.countryName} · {item.hospitalDataStatus}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-tabular whitespace-nowrap">
                        <div className="font-medium text-slate-900">
                          {item.currentUsableStock} / {item.minimumStockLevel}
                        </div>
                        {item.rawAvailableStock !== item.currentUsableStock && (
                          <div className="text-[11px] text-red-700">
                            ({item.rawAvailableStock} raw excluded)
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                        <div className="font-medium text-slate-900">
                          {item.requiredStock} {item.unit}
                        </div>
                        <div className="text-slate-500">
                          {item.expectedDemand} ({item.calculatedDailyAvg}/d) + {item.safetyStock}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                        {item.inTransitProcurementQty} {item.unit}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-tabular font-semibold text-teal-700 whitespace-nowrap">
                        {item.recommendedOrderQuantity} {item.unit}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className={`text-xs font-semibold ${getPriorityColor(item.priority)}`}>
                          {item.priority}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-tabular text-xs whitespace-nowrap">
                        {item.estimatedCost !== null ? (
                          <div>
                            <div className="font-semibold text-slate-900">
                              ${item.estimatedCost.toLocaleString(undefined, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </div>
                            <div className="text-[11px] text-slate-500">{item.priceLabel}</div>
                          </div>
                        ) : (
                          <span className="text-slate-500">Price data unavailable.</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 max-w-[260px] space-y-1">
                        <p>{item.expiryConsiderations}</p>
                        <p className="text-slate-500">{item.redistributionCoverageNote}</p>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${getWorkflowStatusColor(
                            item.workflowStatus
                          )}`}
                        >
                          {item.workflowStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        {!activeOrder && item.recommendedOrderQuantity > 0 && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void runWorkflowAction(`create-${item.itemId}`, () =>
                                createProcurementRequestApi({ itemId: item.itemId })
                              )
                            }
                            className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60"
                          >
                            {busyKey === `create-${item.itemId}`
                              ? 'Creating...'
                              : 'Create Request'}
                          </button>
                        )}
                        {activeOrder?.status === 'Request Created' && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void runWorkflowAction(`approve-${activeOrder.id}`, () =>
                                  approveProcurementOrderApi(activeOrder.id)
                                )
                              }
                              className="rounded-md bg-sky-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-60"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void runWorkflowAction(`reject-${activeOrder.id}`, () =>
                                  rejectProcurementOrderApi(activeOrder.id)
                                )
                              }
                              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                        {activeOrder?.status === 'Approved' && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void runWorkflowAction(`place-${activeOrder.id}`, () =>
                                placeProcurementOrderApi(activeOrder.id)
                              )
                            }
                            className="rounded-md bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60"
                          >
                            Place Order
                          </button>
                        )}
                        {activeOrder?.status === 'Order Placed' && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => openReceivePrompt(activeOrder)}
                            className="rounded-md bg-emerald-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                          >
                            Mark Received
                          </button>
                        )}
                        {!activeOrder && item.recommendedOrderQuantity === 0 && (
                          <span className="text-xs text-slate-400">Sufficient</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <PackageCheck className="h-4 w-4 text-teal-700" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Procurement Request &amp; Order History
              </h3>
              <p className="text-xs text-slate-500">
                Audit log: Recommendation Generated → Request Created → Approved / Rejected → Order Placed → Received
              </p>
            </div>
          </div>
          <span className="font-mono-tabular text-xs text-slate-500 whitespace-nowrap">
            {orders.length} order(s)
          </span>
        </div>

        {orders.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            No procurement requests created yet. Click &quot;Create Request&quot; on any recommended item above to initiate the approval and ordering workflow.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Order ID</th>
                  <th className="px-4 py-3">Medicine &amp; Hospital</th>
                  <th className="px-4 py-3 text-right">Requested</th>
                  <th className="px-4 py-3 text-right">Approved</th>
                  <th className="px-4 py-3 text-right">Received</th>
                  <th className="px-4 py-3 text-right">Est. Cost</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Workflow Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {orders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono-tabular text-slate-600 whitespace-nowrap">
                      <div>{order.id}</div>
                      <div className="text-[11px] text-slate-400">
                        {new Date(order.createdAt).toLocaleString()}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {order.medicineName} ({order.strength})
                      </div>
                      <div className="text-slate-600">
                        {order.hospitalName} · {order.city ? `${order.city}, ` : ''}
                        {order.countryName}
                      </div>
                      {order.sourceType === 'External Supplier Opportunity' && order.externalFacilityName && (
                        <div className="text-[11px] font-medium text-teal-700 mt-0.5">
                          External Supplier: {order.externalFacilityName}
                          {order.emergencyRequestId ? ` · Req ${order.emergencyRequestId}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-slate-900 whitespace-nowrap">
                      {order.requestedQuantity} {order.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                      {order.approvedQuantity !== null
                        ? `${order.approvedQuantity} ${order.unit}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-emerald-700 whitespace-nowrap">
                      {order.receivedQuantity !== null
                        ? `${order.receivedQuantity} ${order.unit}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                      {order.estimatedCost !== null ? (
                        <span>
                          ${order.estimatedCost.toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}{' '}
                          <span className="text-[11px] text-slate-400">(Sim)</span>
                        </span>
                      ) : (
                        'Price data unavailable.'
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`font-semibold ${getWorkflowStatusColor(order.status)}`}>
                        {order.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {order.status === 'Request Created' && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void runWorkflowAction(`approve-hist-${order.id}`, () =>
                                approveProcurementOrderApi(order.id)
                              )
                            }
                            className="rounded border border-sky-200 bg-sky-50 px-2.5 py-1 font-medium text-sky-800 hover:bg-sky-100"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void runWorkflowAction(`reject-hist-${order.id}`, () =>
                                rejectProcurementOrderApi(order.id)
                              )
                            }
                            className="rounded border border-red-200 bg-red-50 px-2.5 py-1 font-medium text-red-800 hover:bg-red-100"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                      {order.status === 'Approved' && (
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void runWorkflowAction(`place-hist-${order.id}`, () =>
                              placeProcurementOrderApi(order.id)
                            )
                          }
                          className="rounded border border-teal-200 bg-teal-50 px-2.5 py-1 font-medium text-teal-800 hover:bg-teal-100"
                        >
                          Place Order
                        </button>
                      )}
                      {order.status === 'Order Placed' && (
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => openReceivePrompt(order)}
                          className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800 hover:bg-emerald-100"
                        >
                          Confirm Receipt
                        </button>
                      )}
                      {order.status === 'Received' && (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Stock Credited
                        </span>
                      )}
                      {order.status === 'Rejected' && (
                        <span className="text-slate-400">Closed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
