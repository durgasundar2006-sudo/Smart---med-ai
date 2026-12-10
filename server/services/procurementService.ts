import type {
  HospitalSummary,
  LocationFilterParams,
  MedicineInventoryItem,
  ProcurementOrderRecord,
  ProcurementPlanItem,
  ProcurementPriority,
  ProcurementWorkflowStatus,
} from '../../src/types/inventory.ts';
import { INVENTORY_THRESHOLDS } from '../config/constants.ts';
import { calculateDaysUntilExpiry, classifyExpiryStatus } from './expiryService.ts';
import {
  addReceivedProcurementStock,
  getAllHospitals,
  getInventoryItemById,
  getInventoryItems,
  getProcurementOrderById,
  getProcurementOrders,
  getTransferHistory,
  saveNewProcurementOrder,
  updateProcurementOrderRecord,
} from './inventoryStore.ts';
import { getRedistributionAnalysis } from './redistributionService.ts';
import {
  calculateAverageDailyConsumption,
  classifyStockoutRisk,
} from './stockoutService.ts';

/**
 * Pure JavaScript Procurement Planning Engine (Stage 9).
 * Integrates Stage 5 Inventory, Stage 6 Stockout Prediction, Stage 7 Expiry Intelligence,
 * and Stage 8 Redistribution without double-counting confirmed stock or altering inventory
 * before an order is explicitly marked Received.
 */

export interface ProcurementFilterOptions extends LocationFilterParams {
  hospitalId?: string;
  priority?: string;
  status?: string;
  search?: string;
  includeZeroNeed?: boolean;
}

function determineProcurementPriority(params: {
  usableStock: number;
  minimumStockLevel: number;
  stockoutRisk: ReturnType<typeof classifyStockoutRisk>;
  expiryStatus: ReturnType<typeof classifyExpiryStatus>;
  recommendedOrderQuantity: number;
  requiredStock: number;
}): ProcurementPriority {
  const {
    usableStock,
    minimumStockLevel,
    stockoutRisk,
    expiryStatus,
    recommendedOrderQuantity,
    requiredStock,
  } = params;

  if (recommendedOrderQuantity <= 0) {
    return 'Low';
  }
  if (
    usableStock <= 0 ||
    stockoutRisk === 'Critical' ||
    expiryStatus === 'Expired' ||
    usableStock < minimumStockLevel * 0.5
  ) {
    return 'Critical';
  }
  if (stockoutRisk === 'High Risk' || usableStock < minimumStockLevel) {
    return 'High';
  }
  if (stockoutRisk === 'Warning' || usableStock < requiredStock * 0.75) {
    return 'Medium';
  }
  return 'Low';
}

function buildExpiryConsiderationNote(
  item: MedicineInventoryItem,
  expiryStatus: ReturnType<typeof classifyExpiryStatus>,
  daysUntilExpiry: number | null
): string {
  if (expiryStatus === 'Expired') {
    return `Batch expired (${item.expiryDate}): ${item.availableStock} ${item.unit} excluded from usable stock.`;
  }
  if (expiryStatus === 'Invalid Date' || daysUntilExpiry === null) {
    return 'Expiry date missing or invalid: excluded from usable stock until verified.';
  }
  if (expiryStatus === 'Critical') {
    return `Batch expires in ${daysUntilExpiry}d (${item.expiryDate}): procure in staged lots to prevent wastage.`;
  }
  if (expiryStatus === 'High Risk') {
    return `Expires within 30d (${daysUntilExpiry}d left): factor current FEFO consumption before full reorder.`;
  }
  if (expiryStatus === 'Warning') {
    return `Expires within 60d (${daysUntilExpiry}d left): monitor shelf-life turnover.`;
  }
  return `Valid shelf life (${daysUntilExpiry}d left).`;
}

export function getProcurementAnalysis(
  filters: ProcurementFilterOptions = {},
  referenceNow: Date = new Date()
) {
  const scopedHospitals = getAllHospitals(filters).filter(
    (h) => !filters.hospitalId || filters.hospitalId === 'all' || h.id === filters.hospitalId
  );
  const hospitalMap = new Map<string, HospitalSummary>(
    scopedHospitals.map((h) => [h.id, h])
  );
  const scopedItems = getInventoryItems({
    hospitalId: filters.hospitalId,
    countryCode: filters.countryCode,
    admin1: filters.admin1,
    admin2: filters.admin2,
    city: filters.city,
    locality: filters.locality,
  });
  const allOrders = getProcurementOrders();
  const orders = allOrders.filter((o) => hospitalMap.has(o.hospitalId));
  const transferHistory = getTransferHistory();
  const redistribution = getRedistributionAnalysis({ radiusKm: 25 }, referenceNow);

  const planItems: ProcurementPlanItem[] = scopedItems.map((item) => {
    const hospital = hospitalMap.get(item.hospitalId);
    const dailyAvg = calculateAverageDailyConsumption(item);
    const daysUntilExpiry = calculateDaysUntilExpiry(item.expiryDate, referenceNow);
    const expiryStatus = classifyExpiryStatus(daysUntilExpiry);

    // Rule: Exclude expired or invalid-date batches from usable stock
    const isUsableBatch =
      expiryStatus !== 'Expired' && expiryStatus !== 'Invalid Date';
    const currentUsableStock = isUsableBatch ? item.availableStock : 0;

    const daysRemaining =
      dailyAvg > 0 ? Number((currentUsableStock / dailyAvg).toFixed(1)) : null;
    const stockoutRisk = classifyStockoutRisk(currentUsableStock, daysRemaining);

    // Required Stock = Expected Demand (30d window) + Safety Stock
    const expectedDemand = Math.ceil(
      dailyAvg * INVENTORY_THRESHOLDS.TARGET_COVERAGE_DAYS
    );
    const safetyStock = Math.max(item.minimumStockLevel, Math.ceil(dailyAvg * 7));
    const requiredStock = expectedDemand + safetyStock;

    // Stage 8 confirmed incoming transfers are ALREADY inside item.availableStock when confirmed;
    // display them for traceability without double-subtracting them!
    const confirmedIncomingTransfers = transferHistory
      .filter(
        (tr) =>
          tr.targetHospitalId === item.hospitalId &&
          tr.medicineName === item.medicineName
      )
      .reduce((sum, tr) => sum + tr.quantity, 0);

    // Unconfirmed Stage 8 transfer recommendations are NOT counted as incoming stock
    const unconfirmedTransferQty = redistribution.recommendations
      .filter((r) => r.targetItemId === item.id)
      .reduce((sum, r) => sum + r.recommendedQuantity, 0);

    // Active confirmed supplier orders placed (not yet received into inventory)
    const inTransitProcurementQty = orders
      .filter(
        (o) =>
          o.itemId === item.id &&
          o.status === 'Order Placed'
      )
      .reduce((sum, o) => sum + (o.approvedQuantity ?? o.requestedQuantity), 0);

    const activeOrder = orders.find(
      (o) =>
        o.itemId === item.id &&
        o.status !== 'Received' &&
        o.status !== 'Rejected'
    );

    const latestReceivedOrder = !activeOrder
      ? orders.find((o) => o.itemId === item.id && o.status === 'Received')
      : undefined;

    const recommendedOrderQuantity = Math.max(
      0,
      requiredStock - currentUsableStock - inTransitProcurementQty
    );

    const priority = determineProcurementPriority({
      usableStock: currentUsableStock,
      minimumStockLevel: item.minimumStockLevel,
      stockoutRisk,
      expiryStatus,
      recommendedOrderQuantity,
      requiredStock,
    });

    const hasValidPrice =
      typeof item.unitCost === 'number' &&
      Number.isFinite(item.unitCost) &&
      item.unitCost > 0;
    const unitCost = hasValidPrice ? Number(item.unitCost.toFixed(2)) : null;
    const estimatedCost =
      hasValidPrice && unitCost !== null
        ? Number((recommendedOrderQuantity * unitCost).toFixed(2))
        : null;
    const priceStatus = hasValidPrice
      ? 'Simulated Demonstration Price'
      : 'Price Data Unavailable';
    const priceLabel =
      hasValidPrice && unitCost !== null
        ? `$${unitCost.toFixed(2)} / ${item.unit} (Simulated Demo)`
        : 'Price data unavailable.';

    let redistributionCoverageNote = 'No nearby Stage 8 donor surplus available.';
    if (confirmedIncomingTransfers > 0 && unconfirmedTransferQty > 0) {
      redistributionCoverageNote = `${confirmedIncomingTransfers} ${item.unit} confirmed transfer applied to stock; ${unconfirmedTransferQty} ${item.unit} additional unconfirmed transfer available (not yet deducted).`;
    } else if (confirmedIncomingTransfers > 0) {
      redistributionCoverageNote = `${confirmedIncomingTransfers} ${item.unit} received via confirmed Stage 8 transfer (already reflected in usable stock).`;
    } else if (unconfirmedTransferQty > 0) {
      redistributionCoverageNote = `Unconfirmed Stage 8 transfer (${unconfirmedTransferQty} ${item.unit}) available — confirm transfer first to reduce order quantity.`;
    }

    const workflowStatus: ProcurementWorkflowStatus = activeOrder
      ? activeOrder.status
      : latestReceivedOrder && recommendedOrderQuantity === 0
      ? 'Received'
      : 'Recommendation Generated';

    const reasonParts: string[] = [
      `Required ${requiredStock} ${item.unit} (${expectedDemand} expected 30d demand + ${safetyStock} safety stock)`,
      `less ${currentUsableStock} usable stock`,
    ];
    if (inTransitProcurementQty > 0) {
      reasonParts.push(`less ${inTransitProcurementQty} on order`);
    }
    if (!isUsableBatch) {
      reasonParts.push(`(${item.availableStock} ${item.unit} excluded as ${expiryStatus})`);
    }

    return {
      itemId: item.id,
      hospitalId: item.hospitalId,
      hospitalName: hospital?.name ?? item.hospitalName,
      hospitalDataStatus: hospital?.dataStatus ?? 'Simulated Demo Data',
      countryCode: hospital?.location.countryCode ?? 'IN',
      countryName: hospital?.location.countryName ?? 'India',
      city: hospital?.location.city ?? '',
      medicineName: item.medicineName,
      strength: item.strength,
      dosageForm: item.dosageForm,
      category: item.category,
      unit: item.unit,
      rawAvailableStock: item.availableStock,
      currentUsableStock,
      minimumStockLevel: item.minimumStockLevel,
      calculatedDailyAvg: dailyAvg,
      expectedDemand,
      safetyStock,
      requiredStock,
      confirmedIncomingTransfers,
      inTransitProcurementQty,
      confirmedIncomingQuantity: inTransitProcurementQty,
      recommendedOrderQuantity,
      priority,
      expiryConsiderations: buildExpiryConsiderationNote(
        item,
        expiryStatus,
        daysUntilExpiry
      ),
      redistributionCoverageNote,
      unitCost,
      estimatedCost,
      priceStatus,
      priceLabel,
      workflowStatus,
      activeOrderId: activeOrder?.id ?? null,
      reason: `${reasonParts.join(', ')} = ${recommendedOrderQuantity} ${item.unit} recommended.`,
    };
  });

  const actionableItems = planItems.filter((p) => p.recommendedOrderQuantity > 0);
  const priorityOrder: Record<ProcurementPriority, number> = {
    Critical: 0,
    High: 1,
    Medium: 2,
    Low: 3,
  };

  const sortedAll = [...planItems].sort((a, b) => {
    const pDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
    if (pDiff !== 0) return pDiff;
    return b.recommendedOrderQuantity - a.recommendedOrderQuantity;
  });

  const filtered = sortedAll.filter((item) => {
    if (!filters.includeZeroNeed && item.recommendedOrderQuantity <= 0 && !item.activeOrderId) {
      return false;
    }
    if (
      filters.priority &&
      filters.priority !== 'all' &&
      item.priority !== filters.priority
    ) {
      return false;
    }
    if (
      filters.status &&
      filters.status !== 'all' &&
      item.workflowStatus !== filters.status
    ) {
      return false;
    }
    if (filters.search && filters.search.trim().length > 0) {
      const term = filters.search.trim().toLowerCase();
      return (
        item.medicineName.toLowerCase().includes(term) ||
        item.hospitalName.toLowerCase().includes(term) ||
        item.city.toLowerCase().includes(term) ||
        item.countryName.toLowerCase().includes(term) ||
        item.category.toLowerCase().includes(term)
      );
    }
    return true;
  });

  const pricedActionable = actionableItems.filter((i) => i.estimatedCost !== null);
  const totalEstimatedBudget =
    pricedActionable.length > 0
      ? Number(
          pricedActionable
            .reduce((sum, i) => sum + (i.estimatedCost ?? 0), 0)
            .toFixed(2)
        )
      : null;

  const summary = {
    totalRecommendations: actionableItems.length,
    criticalCount: actionableItems.filter((i) => i.priority === 'Critical').length,
    highCount: actionableItems.filter((i) => i.priority === 'High').length,
    mediumCount: actionableItems.filter((i) => i.priority === 'Medium').length,
    lowCount: actionableItems.filter((i) => i.priority === 'Low').length,
    totalRequiredUnits: actionableItems.reduce(
      (sum, i) => sum + i.recommendedOrderQuantity,
      0
    ),
    estimatedBudget: totalEstimatedBudget,
    budgetStatus:
      pricedActionable.length === actionableItems.length && pricedActionable.length > 0
        ? 'Simulated Demonstration Budget'
        : pricedActionable.length > 0
        ? 'Partial Simulated Budget (Some items missing price)'
        : 'Price data unavailable.',
    pendingRequestsCount: orders.filter(
      (o) => o.status === 'Request Created' || o.status === 'Approved'
    ).length,
    orderedItemsCount: orders.filter((o) => o.status === 'Order Placed').length,
    receivedItemsCount: orders.filter((o) => o.status === 'Received').length,
  };

  return {
    summary,
    recommendations: filtered,
    orders,
  };
}

export function createProcurementRequest(input: {
  itemId: string;
  requestedQuantity?: number;
  notes?: string;
}): { error?: string; statusCode?: number; order?: ProcurementOrderRecord } {
  const item = getInventoryItemById(input.itemId);
  if (!item) {
    return { statusCode: 404, error: `Inventory record "${input.itemId}" not found.` };
  }

  const analysis = getProcurementAnalysis({ includeZeroNeed: true });
  const plan = analysis.recommendations.find((r) => r.itemId === input.itemId);
  if (!plan) {
    return { statusCode: 404, error: 'Procurement analysis item not found.' };
  }

  const existingActive = getProcurementOrders().find(
    (o) =>
      o.itemId === input.itemId &&
      o.status !== 'Received' &&
      o.status !== 'Rejected'
  );
  if (existingActive) {
    return {
      statusCode: 409,
      error: `An active procurement request (${existingActive.id}, status: ${existingActive.status}) already exists for ${plan.medicineName} at ${plan.hospitalName}.`,
    };
  }

  const qty =
    typeof input.requestedQuantity === 'number' && input.requestedQuantity > 0
      ? Math.round(input.requestedQuantity)
      : plan.recommendedOrderQuantity;

  if (!Number.isFinite(qty) || qty <= 0) {
    return {
      statusCode: 400,
      error: 'Requested procurement quantity must be greater than 0.',
    };
  }

  const now = new Date().toISOString();
  const order: ProcurementOrderRecord = {
    id: `po-${Date.now().toString(36)}`,
    itemId: plan.itemId,
    hospitalId: plan.hospitalId,
    hospitalName: plan.hospitalName,
    countryName: plan.countryName,
    city: plan.city,
    medicineName: plan.medicineName,
    strength: plan.strength,
    dosageForm: plan.dosageForm,
    unit: plan.unit,
    requestedQuantity: qty,
    approvedQuantity: null,
    receivedQuantity: null,
    priority: plan.priority,
    unitCost: plan.unitCost,
    estimatedCost:
      plan.unitCost !== null ? Number((qty * plan.unitCost).toFixed(2)) : null,
    priceStatus: plan.priceStatus,
    sourceType: 'Standard Replenishment',
    status: 'Request Created',
    notes: (input.notes ?? '').trim() || plan.reason,
    createdAt: now,
    updatedAt: now,
  };

  saveNewProcurementOrder(order);
  return { order };
}

export function createExternalSupplyProcurementOrder(input: {
  itemId: string;
  emergencyRequestId: string;
  externalFacilityId: string;
  externalFacilityName: string;
  requestedQuantity: number;
  confirmedUnitPrice: number | null;
  notes?: string;
}): { error?: string; statusCode?: number; order?: ProcurementOrderRecord } {
  const item = getInventoryItemById(input.itemId);
  if (!item) {
    return { statusCode: 404, error: `Inventory record "${input.itemId}" not found.` };
  }

  const analysis = getProcurementAnalysis({ includeZeroNeed: true });
  const plan = analysis.recommendations.find((r) => r.itemId === input.itemId);
  if (!plan) {
    return { statusCode: 404, error: 'Procurement analysis item not found.' };
  }

  const existingForEmergency = getProcurementOrders().find(
    (o) =>
      o.emergencyRequestId === input.emergencyRequestId &&
      o.status !== 'Rejected'
  );
  if (existingForEmergency) {
    return {
      statusCode: 409,
      error: `Procurement order ${existingForEmergency.id} is already linked to emergency request ${input.emergencyRequestId}.`,
    };
  }

  const existingActiveForItem = getProcurementOrders().find(
    (o) =>
      o.itemId === input.itemId &&
      o.status !== 'Received' &&
      o.status !== 'Rejected'
  );
  if (existingActiveForItem) {
    return {
      statusCode: 409,
      error: `An active procurement request (${existingActiveForItem.id}, status: ${existingActiveForItem.status}) already exists for ${plan.medicineName} at ${plan.hospitalName}.`,
    };
  }

  const qty = Math.round(input.requestedQuantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    return {
      statusCode: 400,
      error: 'Requested procurement quantity must be greater than 0.',
    };
  }

  const hasQuote =
    typeof input.confirmedUnitPrice === 'number' &&
    Number.isFinite(input.confirmedUnitPrice) &&
    input.confirmedUnitPrice > 0;
  const unitCost = hasQuote
    ? Number(input.confirmedUnitPrice!.toFixed(2))
    : plan.unitCost;
  const estimatedCost =
    unitCost !== null ? Number((qty * unitCost).toFixed(2)) : null;
  const priceStatus: ProcurementOrderRecord['priceStatus'] = hasQuote
    ? 'External Supplier Quote'
    : plan.priceStatus;

  const now = new Date().toISOString();
  const order: ProcurementOrderRecord = {
    id: `po-ext-${Date.now().toString(36)}`,
    itemId: plan.itemId,
    hospitalId: plan.hospitalId,
    hospitalName: plan.hospitalName,
    countryName: plan.countryName,
    city: plan.city,
    medicineName: plan.medicineName,
    strength: plan.strength,
    dosageForm: plan.dosageForm,
    unit: plan.unit,
    requestedQuantity: qty,
    approvedQuantity: null,
    receivedQuantity: null,
    priority: plan.priority === 'Low' ? 'High' : plan.priority,
    unitCost,
    estimatedCost,
    priceStatus,
    sourceType: 'External Supplier Opportunity',
    externalFacilityId: input.externalFacilityId,
    externalFacilityName: input.externalFacilityName,
    emergencyRequestId: input.emergencyRequestId,
    status: 'Request Created',
    notes:
      (input.notes ?? '').trim() ||
      `External facility availability confirmed by ${input.externalFacilityName} (${input.externalFacilityId}) via Emergency Request ${input.emergencyRequestId}. Stock increases only after Stage 9 delivery receipt.`,
    createdAt: now,
    updatedAt: now,
  };

  saveNewProcurementOrder(order);
  return { order };
}

export function transitionProcurementOrder(
  orderId: string,
  action: 'approve' | 'reject' | 'place' | 'receive',
  payload?: { approvedQuantity?: number; receivedQuantity?: number; notes?: string }
): {
  error?: string;
  statusCode?: number;
  order?: ProcurementOrderRecord;
  stockChange?: { before: number; after: number };
} {
  const existing = getProcurementOrderById(orderId);
  if (!existing) {
    return { statusCode: 404, error: `Procurement order "${orderId}" was not found.` };
  }

  const now = new Date().toISOString();

  if (action === 'approve') {
    if (existing.status !== 'Request Created') {
      return {
        statusCode: 400,
        error: `Only "Request Created" orders can be approved (current status: ${existing.status}).`,
      };
    }
    const approvedQty =
      typeof payload?.approvedQuantity === 'number' && payload.approvedQuantity > 0
        ? Math.round(payload.approvedQuantity)
        : existing.requestedQuantity;
    const updated = updateProcurementOrderRecord(orderId, (cur) => ({
      ...cur,
      approvedQuantity: approvedQty,
      estimatedCost:
        cur.unitCost !== null ? Number((approvedQty * cur.unitCost).toFixed(2)) : null,
      status: 'Approved',
      approvedAt: now,
      updatedAt: now,
      notes: payload?.notes?.trim() ? payload.notes.trim() : cur.notes,
    }));
    return { order: updated };
  }

  if (action === 'reject') {
    if (existing.status !== 'Request Created' && existing.status !== 'Approved') {
      return {
        statusCode: 400,
        error: `Cannot reject an order with status "${existing.status}".`,
      };
    }
    const updated = updateProcurementOrderRecord(orderId, (cur) => ({
      ...cur,
      status: 'Rejected',
      updatedAt: now,
      notes: payload?.notes?.trim()
        ? `${cur.notes} | Rejection note: ${payload.notes.trim()}`
        : cur.notes,
    }));
    return { order: updated };
  }

  if (action === 'place') {
    if (existing.status !== 'Approved') {
      return {
        statusCode: 400,
        error: `Order must be Approved before placing (current status: ${existing.status}).`,
      };
    }
    const updated = updateProcurementOrderRecord(orderId, (cur) => ({
      ...cur,
      status: 'Order Placed',
      orderedAt: now,
      updatedAt: now,
    }));
    return { order: updated };
  }

  // Receive order: ONLY NOW updates inventory!
  if (existing.status !== 'Order Placed') {
    return {
      statusCode: 400,
      error: `Only "Order Placed" orders can be marked as Received (current status: ${existing.status}).`,
    };
  }

  const defaultQty = existing.approvedQuantity ?? existing.requestedQuantity;
  const receivedQty =
    typeof payload?.receivedQuantity === 'number' &&
    Number.isFinite(payload.receivedQuantity) &&
    Number.isInteger(payload.receivedQuantity) &&
    payload.receivedQuantity > 0
      ? payload.receivedQuantity
      : defaultQty;

  if (receivedQty <= 0 || receivedQty > 1000000) {
    return {
      statusCode: 400,
      error: 'Received quantity must be a whole number greater than 0.',
    };
  }

  const stockUpdate = addReceivedProcurementStock(existing.itemId, receivedQty);
  if (!stockUpdate) {
    return {
      statusCode: 404,
      error: `Linked inventory record "${existing.itemId}" could not be found.`,
    };
  }

  const updated = updateProcurementOrderRecord(orderId, (cur) => ({
    ...cur,
    receivedQuantity: receivedQty,
    status: 'Received',
    receivedAt: now,
    updatedAt: now,
  }));

  return {
    order: updated,
    stockChange: { before: stockUpdate.before, after: stockUpdate.after },
  };
}
