import type {
  LocationFilterParams,
  MedicineInventoryItem,
  StockoutPrediction,
  StockRiskLevel,
} from '../../src/types/inventory.ts';
import { INVENTORY_THRESHOLDS } from '../config/constants.ts';
import { getInventoryItems } from './inventoryStore.ts';

/**
 * Pure JavaScript stockout prediction engine (Stage 6).
 * Computes average daily consumption from historical records,
 * safely estimates days remaining without dividing by zero,
 * and classifies shortage risk levels.
 */

export function getConsumptionMetrics(item: MedicineInventoryItem): {
  calculatedDailyAvg: number;
  consumptionDataSource: StockoutPrediction['consumptionDataSource'];
} {
  const validHistory = (item.historicalConsumption ?? [])
    .filter(
      (entry) =>
        typeof entry.unitsUsed === 'number' &&
        Number.isFinite(entry.unitsUsed) &&
        entry.unitsUsed >= 0
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  const last7Days = validHistory.slice(-7);

  if (last7Days.length > 0) {
    const totalUsed = last7Days.reduce((sum, entry) => sum + entry.unitsUsed, 0);
    const average = totalUsed / last7Days.length;
    const rounded = Number(average.toFixed(1));
    return {
      calculatedDailyAvg: rounded,
      consumptionDataSource:
        rounded > 0 ? '7-Day Historical Consumption' : 'Data Unavailable',
    };
  }

  if (
    typeof item.dailyConsumption === 'number' &&
    Number.isFinite(item.dailyConsumption) &&
    item.dailyConsumption > 0
  ) {
    return {
      calculatedDailyAvg: Number(item.dailyConsumption.toFixed(1)),
      consumptionDataSource: 'Estimated Daily Rate',
    };
  }

  return {
    calculatedDailyAvg: 0,
    consumptionDataSource: 'Data Unavailable',
  };
}

export function calculateAverageDailyConsumption(item: MedicineInventoryItem): number {
  return getConsumptionMetrics(item).calculatedDailyAvg;
}

export function classifyStockoutRisk(
  availableStock: number,
  estimatedDaysRemaining: number | null
): StockRiskLevel {
  if (availableStock <= 0) {
    return 'Critical';
  }
  if (estimatedDaysRemaining === null) {
    return 'Safe';
  }
  if (estimatedDaysRemaining <= INVENTORY_THRESHOLDS.CRITICAL_DAYS_REMAINING) {
    return 'Critical';
  }
  if (estimatedDaysRemaining <= INVENTORY_THRESHOLDS.HIGH_RISK_DAYS_REMAINING) {
    return 'High Risk';
  }
  if (estimatedDaysRemaining <= INVENTORY_THRESHOLDS.WARNING_DAYS_REMAINING) {
    return 'Warning';
  }
  return 'Safe';
}

export function buildStockoutExplanation(
  item: MedicineInventoryItem,
  dailyAvg: number,
  daysRemaining: number | null,
  riskLevel: StockRiskLevel
): string {
  if (item.availableStock <= 0) {
    return `Out of stock (0 ${item.unit} available). Immediate replenishment is required.`;
  }

  if (dailyAvg <= 0 || daysRemaining === null) {
    return `${item.availableStock} ${item.unit} in stock; daily consumption history is unavailable or 0, so days remaining cannot be estimated.`;
  }

  const belowMinNote =
    item.availableStock < item.minimumStockLevel
      ? ` Stock is already below the minimum threshold (${item.minimumStockLevel} ${item.unit}).`
      : '';

  if (riskLevel === 'Critical') {
    return `At ~${dailyAvg} ${item.unit}/day, current stock (${item.availableStock} ${item.unit}) will run out in ${daysRemaining} days (0–3 day critical window).${belowMinNote}`;
  }
  if (riskLevel === 'High Risk') {
    return `At ~${dailyAvg} ${item.unit}/day, current stock (${item.availableStock} ${item.unit}) covers ${daysRemaining} days (4–7 day high-risk window).${belowMinNote}`;
  }
  if (riskLevel === 'Warning') {
    return `At ~${dailyAvg} ${item.unit}/day, supply lasts ${daysRemaining} days (8–15 day early warning window).${belowMinNote}`;
  }

  return `Supply is stable for ${daysRemaining} days at ~${dailyAvg} ${item.unit}/day (above 15-day safe threshold).`;
}

export function analyzeStockoutForItem(item: MedicineInventoryItem): StockoutPrediction {
  const { calculatedDailyAvg, consumptionDataSource } = getConsumptionMetrics(item);

  // Guard against division by zero when daily consumption is 0 or missing
  const estimatedDaysRemaining =
    calculatedDailyAvg > 0
      ? Number((item.availableStock / calculatedDailyAvg).toFixed(1))
      : null;

  const riskLevel = classifyStockoutRisk(item.availableStock, estimatedDaysRemaining);
  const explanation = buildStockoutExplanation(
    item,
    calculatedDailyAvg,
    estimatedDaysRemaining,
    riskLevel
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
    minimumStockLevel: item.minimumStockLevel,
    calculatedDailyAvg,
    consumptionDataSource,
    estimatedDaysRemaining,
    riskLevel,
    lastUpdated: item.lastUpdated || 'Information unavailable',
    explanation,
  };
}

export interface StockoutFilterOptions extends LocationFilterParams {
  hospitalId?: string;
  riskLevel?: string;
  search?: string;
}

export function getStockoutPredictions(filters: StockoutFilterOptions = {}) {
  const { hospitalId, riskLevel, search, countryCode, admin1, admin2, city, locality } = filters;

  // Scope first by location + hospitalId so summary metrics match the active selection
  const scopedItems = getInventoryItems({
    hospitalId,
    countryCode,
    admin1,
    admin2,
    city,
    locality,
  });
  const scopedPredictions = scopedItems.map(analyzeStockoutForItem);

  const summary = {
    totalEvaluated: scopedPredictions.length,
    criticalCount: scopedPredictions.filter((p) => p.riskLevel === 'Critical').length,
    highRiskCount: scopedPredictions.filter((p) => p.riskLevel === 'High Risk').length,
    warningCount: scopedPredictions.filter((p) => p.riskLevel === 'Warning').length,
    safeCount: scopedPredictions.filter((p) => p.riskLevel === 'Safe').length,
    atRiskCount: scopedPredictions.filter((p) => p.riskLevel !== 'Safe').length,
  };

  const filtered = scopedPredictions
    .filter((prediction) => {
      if (riskLevel && riskLevel !== 'all' && prediction.riskLevel !== riskLevel) {
        return false;
      }
      if (search && search.trim().length > 0) {
        const term = search.trim().toLowerCase();
        return (
          prediction.medicineName.toLowerCase().includes(term) ||
          prediction.hospitalName.toLowerCase().includes(term) ||
          prediction.category.toLowerCase().includes(term) ||
          prediction.batchNumber.toLowerCase().includes(term)
        );
      }
      return true;
    })
    // Sort most urgent (fewest days remaining) first; null (0/missing usage) goes last
    .sort((a, b) => {
      if (a.estimatedDaysRemaining === null && b.estimatedDaysRemaining === null) return 0;
      if (a.estimatedDaysRemaining === null) return 1;
      if (b.estimatedDaysRemaining === null) return -1;
      return a.estimatedDaysRemaining - b.estimatedDaysRemaining;
    });

  return {
    summary,
    predictions: filtered,
  };
}
