import type {
  ExpiryAssessment,
  ExpiryStatus,
  LocationFilterParams,
  MedicineInventoryItem,
} from '../../src/types/inventory.ts';
import { INVENTORY_THRESHOLDS } from '../config/constants.ts';
import { getInventoryItems } from './inventoryStore.ts';
import { calculateAverageDailyConsumption } from './stockoutService.ts';

/**
 * Pure JavaScript expiry intelligence engine (Stage 7).
 * Compares each batch expiry date against the actual current date,
 * safely handles invalid/missing dates, calculates expired and at-risk units,
 * and suggests supply-chain wastage-reduction actions.
 */

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export function parseIsoCalendarDate(dateStr: string | undefined | null): Date | null {
  if (typeof dateStr !== 'string') {
    return null;
  }
  const trimmed = dateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  return parsed;
}

export function getTodayUtcMidnight(referenceNow: Date = new Date()): Date {
  return new Date(
    Date.UTC(
      referenceNow.getFullYear(),
      referenceNow.getMonth(),
      referenceNow.getDate()
    )
  );
}

export function calculateDaysUntilExpiry(
  expiryDateStr: string | undefined | null,
  referenceNow: Date = new Date()
): number | null {
  const expiryUtc = parseIsoCalendarDate(expiryDateStr);
  if (!expiryUtc) {
    return null;
  }

  const todayUtc = getTodayUtcMidnight(referenceNow);
  return Math.round((expiryUtc.getTime() - todayUtc.getTime()) / MS_PER_DAY);
}

export function classifyExpiryStatus(daysUntilExpiry: number | null): ExpiryStatus {
  if (daysUntilExpiry === null) {
    return 'Invalid Date';
  }
  if (daysUntilExpiry < 0) {
    return 'Expired';
  }
  if (daysUntilExpiry <= INVENTORY_THRESHOLDS.CRITICAL_EXPIRY_DAYS) {
    return 'Critical';
  }
  if (daysUntilExpiry <= INVENTORY_THRESHOLDS.HIGH_RISK_EXPIRY_DAYS) {
    return 'High Risk';
  }
  if (daysUntilExpiry <= INVENTORY_THRESHOLDS.WARNING_EXPIRY_DAYS) {
    return 'Warning';
  }
  return 'Safe';
}

export function buildWastageReductionAction(
  item: MedicineInventoryItem,
  status: ExpiryStatus,
  daysUntilExpiry: number | null,
  estimatedUnused: number
): string {
  if (status === 'Invalid Date' || daysUntilExpiry === null) {
    return 'Expiry date is missing or invalid. Inspect the physical batch label and update the inventory record.';
  }
  if (status === 'Expired') {
    return `Expired ${Math.abs(daysUntilExpiry)} day(s) ago. Quarantine ${item.availableStock} ${item.unit}, remove from active supply, and schedule replacement procurement.`;
  }
  if (status === 'Critical') {
    return `Expires in ${daysUntilExpiry} day(s). Apply strict FEFO (First-Expired, First-Out) dispatch and prioritize immediate redistribution of any excess (${estimatedUnused} ${item.unit} projected unused).`;
  }
  if (status === 'High Risk') {
    return `Expires within 30 days (${daysUntilExpiry} days left). Pause new orders for this item and evaluate transferring surplus units to higher-demand hospitals.`;
  }
  if (status === 'Warning') {
    return `Expires within 60 days (${daysUntilExpiry} days left). Monitor weekly consumption pace and queue excess stock for proactive redistribution if needed.`;
  }
  return `Safe shelf life (${daysUntilExpiry} days remaining). Continue standard FEFO rotation.`;
}

export function assessExpiryForItem(
  item: MedicineInventoryItem,
  referenceNow: Date = new Date()
): ExpiryAssessment {
  const daysUntilExpiry = calculateDaysUntilExpiry(item.expiryDate, referenceNow);
  const status = classifyExpiryStatus(daysUntilExpiry);
  const dailyAvg = calculateAverageDailyConsumption(item);

  let estimatedUnusedBeforeExpiry = 0;
  if (status === 'Expired') {
    estimatedUnusedBeforeExpiry = item.availableStock;
  } else if (daysUntilExpiry !== null && daysUntilExpiry >= 0) {
    const projectedUse = Math.floor(dailyAvg * daysUntilExpiry);
    estimatedUnusedBeforeExpiry = Math.max(0, item.availableStock - projectedUse);
  }

  const recommendedAction = buildWastageReductionAction(
    item,
    status,
    daysUntilExpiry,
    estimatedUnusedBeforeExpiry
  );

  return {
    itemId: item.id,
    batchNumber: item.batchNumber || 'Information unavailable',
    hospitalId: item.hospitalId,
    hospitalName: item.hospitalName,
    medicineName: item.medicineName,
    strength: item.strength,
    dosageForm: item.dosageForm,
    category: item.category,
    unit: item.unit,
    availableStock: item.availableStock,
    dailyConsumption: dailyAvg,
    expiryDate: item.expiryDate || 'Missing',
    daysUntilExpiry,
    status,
    supplier: item.supplier || 'Information unavailable',
    lastUpdated: item.lastUpdated || 'Information unavailable',
    estimatedUnusedBeforeExpiry,
    recommendedAction,
  };
}

export interface ExpiryFilterOptions extends LocationFilterParams {
  hospitalId?: string;
  status?: string;
  search?: string;
}

export function getExpiryAssessments(
  filters: ExpiryFilterOptions = {},
  referenceNow: Date = new Date()
) {
  const { hospitalId, status, search, countryCode, admin1, admin2, city, locality } = filters;

  // Scope first by location + hospitalId so summary unit counts match the active scope
  const scopedItems = getInventoryItems({
    hospitalId,
    countryCode,
    admin1,
    admin2,
    city,
    locality,
  });
  const scopedAssessments = scopedItems.map((item) => assessExpiryForItem(item, referenceNow));

  const expiredItems = scopedAssessments.filter((a) => a.status === 'Expired');
  const criticalItems = scopedAssessments.filter((a) => a.status === 'Critical');
  const highRiskItems = scopedAssessments.filter((a) => a.status === 'High Risk');
  const warningItems = scopedAssessments.filter((a) => a.status === 'Warning');
  const safeItems = scopedAssessments.filter((a) => a.status === 'Safe');
  const invalidDateItems = scopedAssessments.filter((a) => a.status === 'Invalid Date');

  const expiredUnits = expiredItems.reduce((sum, a) => sum + a.availableStock, 0);
  const atRiskUnits = [...criticalItems, ...highRiskItems, ...warningItems].reduce(
    (sum, a) => sum + a.availableStock,
    0
  );
  const safeUnits = safeItems.reduce((sum, a) => sum + a.availableStock, 0);

  const summary = {
    totalEvaluated: scopedAssessments.length,
    expiredCount: expiredItems.length,
    criticalCount: criticalItems.length,
    highRiskCount: highRiskItems.length,
    warningCount: warningItems.length,
    safeCount: safeItems.length,
    invalidDateCount: invalidDateItems.length,
    atRiskBatchCount: criticalItems.length + highRiskItems.length + warningItems.length,
    expiredUnits,
    atRiskUnits,
    safeUnits,
  };

  const filtered = scopedAssessments
    .filter((assessment) => {
      if (status && status !== 'all' && assessment.status !== status) {
        return false;
      }
      if (search && search.trim().length > 0) {
        const term = search.trim().toLowerCase();
        return (
          assessment.medicineName.toLowerCase().includes(term) ||
          assessment.hospitalName.toLowerCase().includes(term) ||
          assessment.category.toLowerCase().includes(term) ||
          assessment.batchNumber.toLowerCase().includes(term)
        );
      }
      return true;
    })
    // Sort most urgent (expired and soonest expiring) first; Invalid Date at end
    .sort((a, b) => {
      if (a.daysUntilExpiry === null && b.daysUntilExpiry === null) return 0;
      if (a.daysUntilExpiry === null) return 1;
      if (b.daysUntilExpiry === null) return -1;
      return a.daysUntilExpiry - b.daysUntilExpiry;
    });

  const evaluatedDate = getTodayUtcMidnight(referenceNow).toISOString().slice(0, 10);

  return {
    evaluatedDate,
    summary,
    assessments: filtered,
  };
}
