import type {
  HospitalLocation,
  HospitalSummary,
  MedicineInventoryItem,
  RedistributionRecommendation,
  StockRiskLevel,
  TransferHistoryRecord,
  UnresolvedShortage,
} from '../../src/types/inventory.ts';
import { INVENTORY_THRESHOLDS } from '../config/constants.ts';
import { calculateDaysUntilExpiry, classifyExpiryStatus } from './expiryService.ts';
import {
  executeTransferStockUpdate,
  getAllHospitals,
  getInventoryItems,
  getTransferHistory,
  recordTransferHistory,
} from './inventoryStore.ts';
import {
  calculateDistanceKm,
  normalizeLocationComparisonToken,
} from './locationService.ts';
import {
  calculateAverageDailyConsumption,
  classifyStockoutRisk,
} from './stockoutService.ts';

/**
 * Pure JavaScript Hospital-to-Hospital Redistribution Engine (Stage 8).
 * Matches shortage hospitals with eligible surplus donor hospitals using:
 * - Exact medicine name, strength, and dosage form matching
 * - Expiry exclusion (never transfers expired or invalid-date batches)
 * - Donor safety stock preservation
 * - Haversine geographical distance and same-city prioritization
 * - Explicit transfer confirmation before modifying inventory
 */

export interface RedistributionFilterOptions {
  radiusKm?: number;
  countryCode?: string;
  adminArea?: string;
  subAdminArea?: string;
  city?: string;
  locality?: string;
  medicine?: string;
  riskLevel?: string;
  hospitalId?: string;
  search?: string;
}

export interface EvaluatedDonorCandidate {
  itemId: string;
  hospitalId: string;
  hospitalName: string;
  locationLabel: string;
  distanceKm: number;
  isSameCity: boolean;
  isSameCountry: boolean;
  availableStock: number;
  safetyStock: number;
  transferableSurplus: number;
  expiryDate: string;
  daysUntilExpiry: number | null;
  expiryStatus: string;
  eligible: boolean;
  reason: string;
}

function formatLocationLabel(loc: HospitalLocation): string {
  const parts = [loc.locality, loc.city, loc.admin2Name, loc.admin1Name, loc.countryName].filter(
    (p) => typeof p === 'string' && p.trim().length > 0
  );
  return Array.from(new Set(parts)).join(', ');
}

function matchesLocationHierarchy(
  loc: HospitalLocation,
  filters: RedistributionFilterOptions
): boolean {
  if (
    filters.countryCode &&
    filters.countryCode !== 'all' &&
    loc.countryCode.toUpperCase() !== filters.countryCode.trim().toUpperCase()
  ) {
    return false;
  }

  if (filters.adminArea && filters.adminArea !== 'all') {
    const filterToken = normalizeLocationComparisonToken(filters.adminArea);
    const locToken = normalizeLocationComparisonToken(loc.admin1Name || '');
    const locCodeMatch =
      loc.admin1Code && loc.admin1Code.toLowerCase() === filters.adminArea.trim().toLowerCase();
    if (!locCodeMatch && locToken !== filterToken) {
      return false;
    }
  }

  if (filters.subAdminArea && filters.subAdminArea !== 'all') {
    const filterToken = normalizeLocationComparisonToken(filters.subAdminArea);
    const locToken = normalizeLocationComparisonToken(loc.admin2Name || '');
    if (locToken !== filterToken) {
      return false;
    }
  }

  if (filters.city && filters.city !== 'all') {
    const filterToken = normalizeLocationComparisonToken(filters.city);
    const cityToken = normalizeLocationComparisonToken(loc.city || '');
    const admin2Token = normalizeLocationComparisonToken(loc.admin2Name || '');
    if (cityToken !== filterToken && admin2Token !== filterToken) {
      return false;
    }
  }

  if (filters.locality && filters.locality !== 'all') {
    const filterToken = normalizeLocationComparisonToken(filters.locality);
    const localityToken = normalizeLocationComparisonToken(loc.locality || '');
    if (localityToken !== filterToken) {
      return false;
    }
  }

  return true;
}

function computeDonorSafetyStock(item: MedicineInventoryItem): number {
  const dailyAvg = calculateAverageDailyConsumption(item);
  return Math.max(
    Math.ceil(item.minimumStockLevel * INVENTORY_THRESHOLDS.SURPLUS_SAFETY_MULTIPLIER),
    Math.ceil(dailyAvg * 14)
  );
}

function computeReceivingRequiredQuantity(item: MedicineInventoryItem): number {
  const dailyAvg = calculateAverageDailyConsumption(item);
  const targetSafeLevel = Math.max(item.minimumStockLevel, Math.ceil(dailyAvg * 14));
  return Math.max(0, targetSafeLevel - item.availableStock);
}

function isSameMedicineSpec(a: MedicineInventoryItem, b: MedicineInventoryItem): boolean {
  return (
    a.medicineName.trim().toLowerCase() === b.medicineName.trim().toLowerCase() &&
    a.strength.trim().toLowerCase() === b.strength.trim().toLowerCase() &&
    a.dosageForm.trim().toLowerCase() === b.dosageForm.trim().toLowerCase()
  );
}

function evaluatePriority(riskLevel: StockRiskLevel): 'Critical' | 'High' | 'Medium' {
  if (riskLevel === 'Critical') return 'Critical';
  if (riskLevel === 'High Risk') return 'High';
  return 'Medium';
}

function evaluateExpirySuitability(
  daysUntilExpiry: number | null,
  receivingDailyAvg: number,
  transferQty: number
): string {
  if (daysUntilExpiry === null) return 'Invalid expiry date';
  if (daysUntilExpiry <= 7) {
    const consumeWindow =
      receivingDailyAvg > 0 ? Number((transferQty / receivingDailyAvg).toFixed(1)) : null;
    return consumeWindow !== null
      ? `Critical short shelf life (${daysUntilExpiry}d left — estimated ${consumeWindow}d to consume at receiver)`
      : `Critical short shelf life (${daysUntilExpiry}d left)`;
  }
  if (daysUntilExpiry <= 30) {
    return `High-Risk FEFO priority (${daysUntilExpiry}d left)`;
  }
  if (daysUntilExpiry <= 60) {
    return `FEFO candidate (${daysUntilExpiry}d until expiry)`;
  }
  return `Suitable shelf life (${daysUntilExpiry}d until expiry)`;
}

export function parseRadiusFilter(rawRadius: unknown): number {
  if (rawRadius === 'global' || rawRadius === 'all' || rawRadius === Infinity) {
    return Infinity;
  }
  if (rawRadius === undefined || rawRadius === null || rawRadius === '') {
    return 25;
  }
  const num = Number(rawRadius);
  if (!Number.isFinite(num) || num <= 0) {
    return 25;
  }
  return num;
}

export function getRedistributionAnalysis(
  filters: RedistributionFilterOptions = {},
  referenceNow: Date = new Date()
) {
  const radiusKm = parseRadiusFilter(filters.radiusKm);
  const hospitals = getAllHospitals();
  const hospitalMap = new Map<string, HospitalSummary>(
    hospitals.map((h) => [h.id, h])
  );

  const allItems = getInventoryItems();

  // Compute remaining transferable surplus per donor item so recommendations don't double-spend stock
  const remainingDonorSurplus = new Map<string, number>();
  const donorHospitalSet = new Set<string>();

  for (const item of allItems) {
    const daysUntilExpiry = calculateDaysUntilExpiry(item.expiryDate, referenceNow);
    const expiryStatus = classifyExpiryStatus(daysUntilExpiry);
    const safetyStock = computeDonorSafetyStock(item);
    const transferable = Math.max(0, item.availableStock - safetyStock);

    if (
      transferable > 0 &&
      expiryStatus !== 'Expired' &&
      expiryStatus !== 'Invalid Date'
    ) {
      remainingDonorSurplus.set(item.id, transferable);
      donorHospitalSet.add(item.hospitalId);
    } else {
      remainingDonorSurplus.set(item.id, 0);
    }
  }

  // Identify shortage items needing replenishment
  const shortageItems = allItems
    .map((item) => {
      const dailyAvg = calculateAverageDailyConsumption(item);
      const daysRemaining =
        dailyAvg > 0 ? Number((item.availableStock / dailyAvg).toFixed(1)) : null;
      const riskLevel = classifyStockoutRisk(item.availableStock, daysRemaining);
      const requiredQty = computeReceivingRequiredQuantity(item);
      return { item, dailyAvg, daysRemaining, riskLevel, requiredQty };
    })
    .filter(({ item, riskLevel, requiredQty }) => {
      const isShortage =
        item.availableStock < item.minimumStockLevel ||
        riskLevel === 'Critical' ||
        riskLevel === 'High Risk';
      return isShortage && requiredQty > 0;
    })
    .sort((a, b) => {
      const aDays = a.daysRemaining ?? 9999;
      const bDays = b.daysRemaining ?? 9999;
      return aDays - bDays;
    });

  const shortageHospitalSet = new Set<string>(
    shortageItems.map((s) => s.item.hospitalId)
  );

  const allRecommendations: RedistributionRecommendation[] = [];
  const unresolvedShortages: UnresolvedShortage[] = [];

  for (const shortage of shortageItems) {
    const targetItem = shortage.item;
    const targetHospital = hospitalMap.get(targetItem.hospitalId);
    if (!targetHospital) continue;

    let remainingNeed = shortage.requiredQty;
    let nearestExcludedDistance: number | null = null;
    let sawExpiredSameMed = false;
    let sawInsufficientSurplus = false;

    // Inspect all same-medicine items in other hospitals
    const candidatePairs = allItems
      .filter(
        (candidate) =>
          candidate.hospitalId !== targetItem.hospitalId &&
          isSameMedicineSpec(candidate, targetItem)
      )
      .map((donorItem) => {
        const donorHospital = hospitalMap.get(donorItem.hospitalId);
        const distanceKm = donorHospital
          ? calculateDistanceKm(
              donorHospital.location.latitude,
              donorHospital.location.longitude,
              targetHospital.location.latitude,
              targetHospital.location.longitude
            )
          : Infinity;

        const isSameCity =
          !!donorHospital &&
          donorHospital.location.countryCode === targetHospital.location.countryCode &&
          donorHospital.location.city.toLowerCase() ===
            targetHospital.location.city.toLowerCase();

        const isSameCountry =
          !!donorHospital &&
          donorHospital.location.countryCode === targetHospital.location.countryCode;

        const daysUntilExpiry = calculateDaysUntilExpiry(donorItem.expiryDate, referenceNow);
        const expiryStatus = classifyExpiryStatus(daysUntilExpiry);
        const transferableLeft = remainingDonorSurplus.get(donorItem.id) ?? 0;

        return {
          donorItem,
          donorHospital,
          distanceKm,
          isSameCity,
          isSameCountry,
          daysUntilExpiry,
          expiryStatus,
          transferableLeft,
        };
      })
      .sort((a, b) => {
        // Prioritize same city/locality first, then shortest distance, then FEFO earliest valid expiry
        if (a.isSameCity !== b.isSameCity) return a.isSameCity ? -1 : 1;
        if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
        return (a.daysUntilExpiry ?? 9999) - (b.daysUntilExpiry ?? 9999);
      });

    for (const candidate of candidatePairs) {
      if (remainingNeed <= 0) break;
      if (!candidate.donorHospital) continue;

      if (
        candidate.expiryStatus === 'Expired' ||
        candidate.expiryStatus === 'Invalid Date' ||
        candidate.daysUntilExpiry === null
      ) {
        sawExpiredSameMed = true;
        continue;
      }

      if (candidate.transferableLeft <= 0) {
        sawInsufficientSurplus = true;
        continue;
      }

      if (candidate.distanceKm > radiusKm) {
        if (
          nearestExcludedDistance === null ||
          candidate.distanceKm < nearestExcludedDistance
        ) {
          nearestExcludedDistance = candidate.distanceKm;
        }
        continue;
      }

      // If donor batch expires within 7 days, cap transfer to what receiver can consume before expiry
      const expiryConsumableCap =
        candidate.daysUntilExpiry <= 7
          ? Math.floor(shortage.dailyAvg * candidate.daysUntilExpiry)
          : candidate.transferableLeft;

      if (expiryConsumableCap <= 0) {
        continue;
      }

      const recommendedQuantity = Math.min(
        candidate.transferableLeft,
        remainingNeed,
        expiryConsumableCap
      );

      if (recommendedQuantity <= 0) {
        continue;
      }

      const donorSafetyStock = computeDonorSafetyStock(candidate.donorItem);
      const donorLoc = candidate.donorHospital.location;
      const targetLoc = targetHospital.location;

      const recommendationId = `red-${candidate.donorItem.id}-to-${targetItem.id}`;
      const expirySuitability = evaluateExpirySuitability(
        candidate.daysUntilExpiry,
        shortage.dailyAvg,
        recommendedQuantity
      );

      const proximityNote = candidate.isSameCity
        ? `same city (${donorLoc.city}, ${candidate.distanceKm} km away)`
        : `${candidate.distanceKm} km away in ${donorLoc.city}, ${donorLoc.countryName}`;

      const donorSelectionReason = `${candidate.donorHospital.name} (${proximityNote}) holds ${candidate.donorItem.availableStock} ${candidate.donorItem.unit} against a ${donorSafetyStock}-${candidate.donorItem.unit} safety threshold, leaving ${candidate.transferableLeft} ${candidate.donorItem.unit} in transferable surplus with valid expiry (${candidate.donorItem.expiryDate}).`;

      const receivingNeedReason = `${targetHospital.name} has ${targetItem.availableStock} ${targetItem.unit} (below min ${targetItem.minimumStockLevel} ${targetItem.unit}; ${shortage.daysRemaining !== null ? `${shortage.daysRemaining} days remaining` : 'low reserve'} at ${shortage.dailyAvg}/day), requiring ${shortage.requiredQty} ${targetItem.unit} to restore 14-day safe coverage.`;

      allRecommendations.push({
        id: recommendationId,
        medicineName: targetItem.medicineName,
        medicineStrength: targetItem.strength,
        dosageForm: targetItem.dosageForm,
        unit: targetItem.unit,
        sourceItemId: candidate.donorItem.id,
        sourceHospitalId: candidate.donorItem.hospitalId,
        sourceHospitalName: candidate.donorItem.hospitalName,
        sourceLocationLabel: formatLocationLabel(donorLoc),
        sourceCountryCode: donorLoc.countryCode,
        sourceCountryName: donorLoc.countryName,
        sourceAdminArea: donorLoc.admin1Name,
        sourceCity: donorLoc.city,
        sourceLocality: donorLoc.locality,
        targetItemId: targetItem.id,
        targetHospitalId: targetItem.hospitalId,
        targetHospitalName: targetItem.hospitalName,
        targetLocationLabel: formatLocationLabel(targetLoc),
        targetCountryCode: targetLoc.countryCode,
        targetCountryName: targetLoc.countryName,
        targetAdminArea: targetLoc.admin1Name,
        targetCity: targetLoc.city,
        targetLocality: targetLoc.locality,
        distanceKm: candidate.distanceKm,
        distanceSource:
          donorLoc.locationSource === 'Dataset Coordinates' &&
          targetLoc.locationSource === 'Dataset Coordinates'
            ? 'Dataset Coordinates'
            : 'Simulated Coordinates',
        isSameCity: candidate.isSameCity,
        isSameCountry: candidate.isSameCountry,
        donorAvailableStock: candidate.donorItem.availableStock,
        donorSafetyStock,
        donorTransferableSurplus: candidate.transferableLeft,
        donorStockAfterTransfer: candidate.donorItem.availableStock - recommendedQuantity,
        receivingCurrentStock: targetItem.availableStock,
        receivingMinimumLevel: targetItem.minimumStockLevel,
        receivingRequiredQuantity: shortage.requiredQty,
        receivingStockAfterTransfer: targetItem.availableStock + recommendedQuantity,
        receivingRiskLevel: shortage.riskLevel,
        recommendedQuantity,
        sourceExpiryDate: candidate.donorItem.expiryDate,
        sourceDaysUntilExpiry: candidate.daysUntilExpiry,
        expirySuitability,
        priority: evaluatePriority(shortage.riskLevel),
        status: 'Recommended',
        donorSelectionReason,
        receivingNeedReason,
        reason: `Transfer ${recommendedQuantity} ${targetItem.unit} of ${targetItem.medicineName} from ${candidate.donorHospital.name} (${candidate.distanceKm} km) to ${targetHospital.name} while preserving ${donorSafetyStock} ${targetItem.unit} safety stock.`,
      });

      remainingDonorSurplus.set(
        candidate.donorItem.id,
        candidate.transferableLeft - recommendedQuantity
      );
      remainingNeed -= recommendedQuantity;
    }

    if (remainingNeed > 0) {
      let reason = `No suitable nearby donor hospital found within ${radiusKm === Infinity ? 'global' : `${radiusKm} km`} radius.`;
      if (nearestExcludedDistance !== null) {
        reason = `No suitable nearby donor hospital found within ${radiusKm} km. Nearest eligible donor is ${nearestExcludedDistance} km away — expand search radius or schedule procurement.`;
      } else if (sawExpiredSameMed) {
        reason = `No suitable nearby donor hospital found: matching nearby stock is expired and excluded from transfer.`;
      } else if (sawInsufficientSurplus) {
        reason = `No suitable nearby donor hospital found: hospitals carrying this medicine have insufficient transferable surplus above safety stock.`;
      }

      unresolvedShortages.push({
        itemId: targetItem.id,
        hospitalId: targetItem.hospitalId,
        hospitalName: targetItem.hospitalName,
        locationLabel: formatLocationLabel(targetHospital.location),
        medicineName: targetItem.medicineName,
        medicineStrength: targetItem.strength,
        unit: targetItem.unit,
        availableStock: targetItem.availableStock,
        minimumStockLevel: targetItem.minimumStockLevel,
        requiredQuantity: remainingNeed,
        riskLevel: shortage.riskLevel,
        nearestExcludedDonorDistanceKm: nearestExcludedDistance,
        reason,
      });
    }
  }

  // Apply user filters to recommendations using normalized country-specific location hierarchy
  const filteredRecommendations = allRecommendations.filter((rec) => {
    const sourceHospital = hospitalMap.get(rec.sourceHospitalId);
    const targetHospital = hospitalMap.get(rec.targetHospitalId);

    const hasLocationFilter =
      (filters.countryCode && filters.countryCode !== 'all') ||
      (filters.adminArea && filters.adminArea !== 'all') ||
      (filters.subAdminArea && filters.subAdminArea !== 'all') ||
      (filters.city && filters.city !== 'all') ||
      (filters.locality && filters.locality !== 'all');

    if (hasLocationFilter) {
      const sourceMatch = sourceHospital
        ? matchesLocationHierarchy(sourceHospital.location, filters)
        : false;
      const targetMatch = targetHospital
        ? matchesLocationHierarchy(targetHospital.location, filters)
        : false;
      if (!sourceMatch && !targetMatch) {
        return false;
      }
    }

    if (
      filters.medicine &&
      filters.medicine !== 'all' &&
      rec.medicineName !== filters.medicine
    ) {
      return false;
    }
    if (
      filters.riskLevel &&
      filters.riskLevel !== 'all' &&
      rec.receivingRiskLevel !== filters.riskLevel
    ) {
      return false;
    }
    if (
      filters.hospitalId &&
      filters.hospitalId !== 'all' &&
      rec.sourceHospitalId !== filters.hospitalId &&
      rec.targetHospitalId !== filters.hospitalId
    ) {
      return false;
    }
    if (filters.search && filters.search.trim().length > 0) {
      const term = filters.search.trim().toLowerCase();
      return (
        rec.medicineName.toLowerCase().includes(term) ||
        rec.sourceHospitalName.toLowerCase().includes(term) ||
        rec.targetHospitalName.toLowerCase().includes(term) ||
        rec.sourceLocationLabel.toLowerCase().includes(term) ||
        rec.targetLocationLabel.toLowerCase().includes(term)
      );
    }
    return true;
  });

  const filteredUnresolved = unresolvedShortages.filter((u) => {
    const hospital = hospitalMap.get(u.hospitalId);
    if (hospital && !matchesLocationHierarchy(hospital.location, filters)) {
      return false;
    }
    if (
      filters.hospitalId &&
      filters.hospitalId !== 'all' &&
      u.hospitalId !== filters.hospitalId
    ) {
      return false;
    }
    if (
      filters.medicine &&
      filters.medicine !== 'all' &&
      u.medicineName !== filters.medicine
    ) {
      return false;
    }
    if (
      filters.riskLevel &&
      filters.riskLevel !== 'all' &&
      u.riskLevel !== filters.riskLevel
    ) {
      return false;
    }
    if (filters.search && filters.search.trim().length > 0) {
      const term = filters.search.trim().toLowerCase();
      return (
        u.medicineName.toLowerCase().includes(term) ||
        u.hospitalName.toLowerCase().includes(term) ||
        u.locationLabel.toLowerCase().includes(term)
      );
    }
    return true;
  });

  const scopedHospitalIds = new Set(
    hospitals
      .filter((h) => {
        if (!matchesLocationHierarchy(h.location, filters)) return false;
        if (filters.hospitalId && filters.hospitalId !== 'all' && h.id !== filters.hospitalId) {
          return false;
        }
        return true;
      })
      .map((h) => h.id)
  );

  const scopedDonorHospitalsCount = Array.from(donorHospitalSet).filter((id) =>
    scopedHospitalIds.has(id)
  ).length;
  const scopedShortageHospitalsCount = Array.from(shortageHospitalSet).filter((id) =>
    scopedHospitalIds.has(id)
  ).length;

  const filteredShortages = shortageItems.filter((s) =>
    scopedHospitalIds.has(s.item.hospitalId)
  );

  const summary = {
    radiusKm: radiusKm === Infinity ? null : radiusKm,
    isGlobalRadius: radiusKm === Infinity,
    totalSurplusHospitals: scopedDonorHospitalsCount,
    totalShortageHospitals: scopedShortageHospitalsCount,
    recommendedTransfers: filteredRecommendations.length,
    totalTransferableUnits: filteredRecommendations.reduce(
      (sum, r) => sum + r.recommendedQuantity,
      0
    ),
    unresolvedShortageCount: filteredUnresolved.length,
  };

  return {
    summary,
    recommendations: filteredRecommendations,
    unresolvedShortages: filteredUnresolved,
    shortages: filteredShortages.map((s) => ({
      itemId: s.item.id,
      hospitalId: s.item.hospitalId,
      hospitalName: s.item.hospitalName,
      medicineName: s.item.medicineName,
      strength: s.item.strength,
      availableStock: s.item.availableStock,
      minimumStockLevel: s.item.minimumStockLevel,
      requiredQuantity: s.requiredQty,
      riskLevel: s.riskLevel,
    })),
  };
}

export function findDonorHospitalsForShortage(
  targetItemId: string,
  rawRadius?: unknown,
  referenceNow: Date = new Date()
): {
  targetItem: MedicineInventoryItem;
  targetHospital: HospitalSummary;
  radiusKm: number | null;
  eligibleDonors: EvaluatedDonorCandidate[];
  excludedDonors: EvaluatedDonorCandidate[];
} | null {
  const radiusKm = parseRadiusFilter(rawRadius);
  const hospitals = getAllHospitals();
  const hospitalMap = new Map<string, HospitalSummary>(hospitals.map((h) => [h.id, h]));
  const allItems = getInventoryItems();

  const targetItem = allItems.find((item) => item.id === targetItemId);
  if (!targetItem) return null;
  const targetHospital = hospitalMap.get(targetItem.hospitalId);
  if (!targetHospital) return null;

  const eligibleDonors: EvaluatedDonorCandidate[] = [];
  const excludedDonors: EvaluatedDonorCandidate[] = [];

  for (const donorItem of allItems) {
    if (donorItem.hospitalId === targetItem.hospitalId) continue;
    if (!isSameMedicineSpec(donorItem, targetItem)) continue;

    const donorHospital = hospitalMap.get(donorItem.hospitalId);
    if (!donorHospital) continue;

    const distanceKm = calculateDistanceKm(
      donorHospital.location.latitude,
      donorHospital.location.longitude,
      targetHospital.location.latitude,
      targetHospital.location.longitude
    );
    const isSameCity =
      donorHospital.location.countryCode === targetHospital.location.countryCode &&
      donorHospital.location.city.toLowerCase() ===
        targetHospital.location.city.toLowerCase();
    const isSameCountry =
      donorHospital.location.countryCode === targetHospital.location.countryCode;

    const daysUntilExpiry = calculateDaysUntilExpiry(donorItem.expiryDate, referenceNow);
    const expiryStatus = classifyExpiryStatus(daysUntilExpiry);
    const safetyStock = computeDonorSafetyStock(donorItem);
    const transferableSurplus = Math.max(0, donorItem.availableStock - safetyStock);

    let eligible = true;
    let reason = `Eligible donor within ${radiusKm === Infinity ? 'global' : `${radiusKm} km`} radius (${transferableSurplus} ${donorItem.unit} transferable above safety stock).`;

    if (expiryStatus === 'Expired' || expiryStatus === 'Invalid Date') {
      eligible = false;
      reason = `Excluded: batch expired (${donorItem.expiryDate}) or invalid expiry date.`;
    } else if (transferableSurplus <= 0) {
      eligible = false;
      reason = `Excluded: no transferable surplus above ${safetyStock} ${donorItem.unit} safety stock.`;
    } else if (distanceKm > radiusKm) {
      eligible = false;
      reason = `Excluded: ${distanceKm} km away (outside ${radiusKm} km radius).`;
    }

    const entry: EvaluatedDonorCandidate = {
      itemId: donorItem.id,
      hospitalId: donorItem.hospitalId,
      hospitalName: donorItem.hospitalName,
      locationLabel: formatLocationLabel(donorHospital.location),
      distanceKm,
      isSameCity,
      isSameCountry,
      availableStock: donorItem.availableStock,
      safetyStock,
      transferableSurplus,
      expiryDate: donorItem.expiryDate,
      daysUntilExpiry,
      expiryStatus,
      eligible,
      reason,
    };

    if (eligible) eligibleDonors.push(entry);
    else excludedDonors.push(entry);
  }

  eligibleDonors.sort((a, b) => {
    if (a.isSameCity !== b.isSameCity) return a.isSameCity ? -1 : 1;
    return a.distanceKm - b.distanceKm;
  });

  excludedDonors.sort((a, b) => a.distanceKm - b.distanceKm);

  return {
    targetItem,
    targetHospital,
    radiusKm: radiusKm === Infinity ? null : radiusKm,
    eligibleDonors,
    excludedDonors,
  };
}

export function confirmRedistributionTransfer(
  recommendationId: string,
  rawRadius?: unknown
): {
  error?: string;
  statusCode?: number;
  transferRecord?: TransferHistoryRecord;
  recommendation?: RedistributionRecommendation;
} {
  const analysis = getRedistributionAnalysis({ radiusKm: parseRadiusFilter(rawRadius) });
  const match = analysis.recommendations.find((r) => r.id === recommendationId);

  if (!match) {
    return {
      statusCode: 404,
      error: `Redistribution recommendation "${recommendationId}" is no longer available or outside the selected search radius.`,
    };
  }

  if (match.recommendedQuantity <= 0) {
    return {
      statusCode: 400,
      error: 'Recommended transfer quantity must be greater than 0.',
    };
  }

  const stockUpdate = executeTransferStockUpdate(
    match.sourceItemId,
    match.targetItemId,
    match.recommendedQuantity
  );

  if (!stockUpdate) {
    return {
      statusCode: 400,
      error: 'Unable to execute simulated transfer: donor inventory no longer has sufficient stock.',
    };
  }

  const transferRecord: TransferHistoryRecord = {
    id: `tr-${Date.now()}`,
    recommendationId: match.id,
    medicineName: match.medicineName,
    medicineStrength: match.medicineStrength,
    unit: match.unit,
    sourceHospitalId: match.sourceHospitalId,
    sourceHospitalName: match.sourceHospitalName,
    sourceLocationLabel: match.sourceLocationLabel,
    targetHospitalId: match.targetHospitalId,
    targetHospitalName: match.targetHospitalName,
    targetLocationLabel: match.targetLocationLabel,
    quantity: match.recommendedQuantity,
    distanceKm: match.distanceKm,
    donorStockBefore: stockUpdate.sourceBefore,
    donorStockAfter: stockUpdate.sourceAfter,
    receivingStockBefore: stockUpdate.targetBefore,
    receivingStockAfter: stockUpdate.targetAfter,
    transferredAt: new Date().toISOString(),
    status: 'Confirmed (Simulated)',
  };

  recordTransferHistory(transferRecord);

  return {
    transferRecord,
    recommendation: {
      ...match,
      status: 'Confirmed',
    },
  };
}

export function listTransferHistory(): TransferHistoryRecord[] {
  return getTransferHistory();
}
