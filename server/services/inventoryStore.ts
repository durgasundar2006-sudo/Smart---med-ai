import type {
  EmergencyAutomationConfig,
  EmergencyRequestRecord,
  HospitalDataStatus,
  HospitalLocation,
  HospitalSummary,
  HospitalType,
  LocationFilterParams,
  MedicineInventoryItem,
  ProcurementOrderRecord,
  StockStatus,
  TransferHistoryRecord,
} from '../../src/types/inventory.ts';
import { INITIAL_INVENTORY, SIMULATED_HOSPITALS } from '../data/simulatedData.ts';
import { normalizeLocationComparisonToken } from './locationService.ts';

/**
 * In-memory data store for SmartMed AI.
 * Maintains stable hospital IDs and keeps hospital names, inventory records,
 * transfer history, and procurement orders synchronized across all 10 stages.
 */

const hospitals: HospitalSummary[] = SIMULATED_HOSPITALS.map((h) => ({
  ...h,
  location: { ...h.location },
}));

const inventoryItems: MedicineInventoryItem[] = INITIAL_INVENTORY.map((item) => ({
  ...item,
  historicalConsumption: item.historicalConsumption.map((record) => ({ ...record })),
}));

const transferHistory: TransferHistoryRecord[] = [];
const procurementOrders: ProcurementOrderRecord[] = [];
const emergencyRequests: EmergencyRequestRecord[] = [];
let emergencyAutomationConfig: EmergencyAutomationConfig = {
  enabled: false,
  allowedPriorities: ['Critical'],
  maxMessagesPerHour: 5,
  maxFacilitiesPerShortage: 3,
  cooldownMinutes: 120,
  requireVerifiedContact: true,
  authorizedRoleLabel: 'Pharmacy & Supply Chain Lead',
  updatedAt: new Date().toISOString(),
};

const DISALLOWED_GENERIC_HOSPITAL_NAMES = new Set([
  'registered demonstration hospital',
  'demo hospital',
  'sample hospital',
  'unknown hospital',
  'test hospital',
  'hospital',
  'default hospital',
  'placeholder hospital',
]);

export function validateHospitalNameInput(rawName: unknown): {
  valid: boolean;
  name?: string;
  error?: string;
} {
  if (typeof rawName !== 'string') {
    return { valid: false, error: 'Hospital name is required.' };
  }
  const trimmed = rawName.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 3) {
    return {
      valid: false,
      error: 'Hospital name must be at least 3 characters long.',
    };
  }
  if (DISALLOWED_GENERIC_HOSPITAL_NAMES.has(trimmed.toLowerCase())) {
    return {
      valid: false,
      error: `"${trimmed}" is a generic placeholder name. Please enter a specific, meaningful hospital name.`,
    };
  }
  return { valid: true, name: trimmed };
}

export function classifyStockStatus(
  availableStock: number,
  minimumStockLevel: number
): StockStatus {
  if (availableStock < minimumStockLevel) {
    return 'Low Stock';
  }
  if (availableStock >= minimumStockLevel * 2) {
    return 'Surplus Stock';
  }
  return 'Normal Stock';
}

function enrichWithStockStatus(item: MedicineInventoryItem): MedicineInventoryItem {
  return {
    ...item,
    stockStatus: classifyStockStatus(item.availableStock, item.minimumStockLevel),
  };
}

export interface InventoryFilterOptions extends LocationFilterParams {
  hospitalId?: string;
  search?: string;
  status?: string;
}

export function hasActiveLocationFilter(filters?: LocationFilterParams): boolean {
  if (!filters) return false;
  return Boolean(
    (filters.countryCode && filters.countryCode !== 'all') ||
      (filters.admin1 && filters.admin1 !== 'all') ||
      (filters.admin2 && filters.admin2 !== 'all') ||
      (filters.city && filters.city !== 'all') ||
      (filters.locality && filters.locality !== 'all')
  );
}

export function matchesHospitalLocation(
  hospital: HospitalSummary | undefined,
  filters?: LocationFilterParams
): boolean {
  if (!hospital) return false;
  if (!filters || !hasActiveLocationFilter(filters)) return true;

  const loc = hospital.location;

  if (
    filters.countryCode &&
    filters.countryCode !== 'all' &&
    loc.countryCode.toUpperCase() !== filters.countryCode.trim().toUpperCase()
  ) {
    return false;
  }

  if (filters.admin1 && filters.admin1 !== 'all') {
    const filterTrimmed = filters.admin1.trim();
    const codeMatch =
      Boolean(loc.admin1Code) &&
      loc.admin1Code!.toLowerCase() === filterTrimmed.toLowerCase();
    const nameMatch =
      normalizeLocationComparisonToken(loc.admin1Name || '') ===
      normalizeLocationComparisonToken(filterTrimmed);
    if (!codeMatch && !nameMatch) {
      return false;
    }
  }

  if (filters.admin2 && filters.admin2 !== 'all') {
    const filterToken = normalizeLocationComparisonToken(filters.admin2);
    const admin2Token = normalizeLocationComparisonToken(loc.admin2Name || '');
    if (admin2Token !== filterToken) {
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

export function getKnownLocalitiesForHierarchy(filters?: LocationFilterParams): string[] {
  const matching = getAllHospitals({
    countryCode: filters?.countryCode,
    admin1: filters?.admin1,
    admin2: filters?.admin2,
    city: filters?.city,
  });
  const set = new Set<string>();
  for (const h of matching) {
    if (h.location.locality && h.location.locality.trim().length > 0) {
      set.add(h.location.locality.trim());
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function getAllHospitals(locationFilters?: LocationFilterParams): Array<
  HospitalSummary & {
    medicineRecordCount: number;
    totalUnits: number;
    lowStockCount: number;
  }
> {
  return hospitals
    .filter((hospital) => matchesHospitalLocation(hospital, locationFilters))
    .map((hospital) => {
      const records = inventoryItems.filter((item) => item.hospitalId === hospital.id);
      const totalUnits = records.reduce((sum, item) => sum + item.availableStock, 0);
      const lowStockCount = records.filter(
        (item) => classifyStockStatus(item.availableStock, item.minimumStockLevel) === 'Low Stock'
      ).length;

      return {
        ...hospital,
        location: { ...hospital.location },
        medicineRecordCount: records.length,
        totalUnits,
        lowStockCount,
      };
    });
}

export function getHospitalById(hospitalId: string): HospitalSummary | undefined {
  const found = hospitals.find((h) => h.id === hospitalId);
  return found ? { ...found, location: { ...found.location } } : undefined;
}

function syncHospitalNameAcrossRecords(hospitalId: string, newName: string) {
  for (const item of inventoryItems) {
    if (item.hospitalId === hospitalId) {
      item.hospitalName = newName;
    }
  }
  for (const tr of transferHistory) {
    if (tr.sourceHospitalId === hospitalId) {
      tr.sourceHospitalName = newName;
    }
    if (tr.targetHospitalId === hospitalId) {
      tr.targetHospitalName = newName;
    }
  }
  for (const order of procurementOrders) {
    if (order.hospitalId === hospitalId) {
      order.hospitalName = newName;
    }
  }
  for (const req of emergencyRequests) {
    if (req.requestingHospitalId === hospitalId) {
      req.requestingHospitalName = newName;
    }
    if (req.targetFacilityId === hospitalId || req.targetFacilityId === `network-${hospitalId}`) {
      req.targetFacilityName = newName;
    }
  }
}

export function registerHospital(input: {
  name: string;
  bedCapacity: number;
  hospitalType: HospitalType;
  dataStatus: HospitalDataStatus;
  location: HospitalLocation;
}): { hospital?: HospitalSummary; error?: string; statusCode?: number } {
  const duplicate = hospitals.find(
    (h) =>
      h.name.trim().toLowerCase() === input.name.trim().toLowerCase() &&
      h.location.countryCode === input.location.countryCode &&
      h.location.city.trim().toLowerCase() === input.location.city.trim().toLowerCase()
  );

  if (duplicate) {
    return {
      statusCode: 409,
      error: `A hospital named "${input.name}" in ${input.location.city}, ${input.location.countryName} is already registered.`,
    };
  }

  const slug = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 18);
  const uniqueId = `hosp-${slug || 'facility'}-${Date.now().toString(36)}`;

  const created: HospitalSummary = {
    id: uniqueId,
    name: input.name,
    city: input.location.city,
    bedCapacity: input.bedCapacity,
    hospitalType: input.hospitalType,
    dataStatus: input.dataStatus,
    location: { ...input.location },
  };

  hospitals.push(created);
  return { hospital: { ...created, location: { ...created.location } } };
}

export function updateHospitalDetails(
  hospitalId: string,
  updates: {
    name?: string;
    bedCapacity?: number;
    hospitalType?: HospitalType;
    dataStatus?: HospitalDataStatus;
    location?: HospitalLocation;
  }
): { hospital?: HospitalSummary; error?: string; statusCode?: number } {
  const target = hospitals.find((h) => h.id === hospitalId);
  if (!target) {
    return { statusCode: 404, error: `Hospital "${hospitalId}" was not found.` };
  }

  const nextName = updates.name ?? target.name;
  const nextLocation = updates.location ?? target.location;

  const duplicate = hospitals.find(
    (h) =>
      h.id !== hospitalId &&
      h.name.trim().toLowerCase() === nextName.trim().toLowerCase() &&
      h.location.countryCode === nextLocation.countryCode &&
      h.location.city.trim().toLowerCase() === nextLocation.city.trim().toLowerCase()
  );
  if (duplicate) {
    return {
      statusCode: 409,
      error: `Another hospital named "${nextName}" is already registered in ${nextLocation.city}, ${nextLocation.countryName}.`,
    };
  }

  if (updates.name && updates.name !== target.name) {
    target.name = updates.name;
    syncHospitalNameAcrossRecords(hospitalId, updates.name);
  }
  if (typeof updates.bedCapacity === 'number') {
    target.bedCapacity = updates.bedCapacity;
  }
  if (updates.hospitalType) {
    target.hospitalType = updates.hospitalType;
  }
  if (updates.dataStatus) {
    target.dataStatus = updates.dataStatus;
  }
  if (updates.location) {
    target.location = { ...updates.location };
    target.city = updates.location.city || target.city;
    for (const order of procurementOrders) {
      if (order.hospitalId === hospitalId) {
        order.countryName = updates.location.countryName;
        order.city = updates.location.city;
      }
    }
  }

  return { hospital: { ...target, location: { ...target.location } } };
}

export function updateHospitalLocation(
  hospitalId: string,
  newLocation: HospitalLocation
): HospitalSummary | undefined {
  const res = updateHospitalDetails(hospitalId, { location: newLocation });
  return res.hospital;
}

export function getInventoryItems(filters: InventoryFilterOptions = {}): MedicineInventoryItem[] {
  const { hospitalId, search, status } = filters;
  const hospitalMap = new Map(hospitals.map((h) => [h.id, h]));
  const applyLocationFilter = hasActiveLocationFilter(filters);

  return inventoryItems
    .map(enrichWithStockStatus)
    .filter((item) => {
      if (applyLocationFilter) {
        const hospital = hospitalMap.get(item.hospitalId);
        if (!matchesHospitalLocation(hospital, filters)) {
          return false;
        }
      }
      if (hospitalId && hospitalId !== 'all' && item.hospitalId !== hospitalId) {
        return false;
      }
      if (status && status !== 'all' && item.stockStatus !== status) {
        return false;
      }
      if (search && search.trim().length > 0) {
        const term = search.trim().toLowerCase();
        const matchesMedicine = item.medicineName.toLowerCase().includes(term);
        const matchesHospital = item.hospitalName.toLowerCase().includes(term);
        const matchesCategory = item.category.toLowerCase().includes(term);
        const matchesId = item.id.toLowerCase().includes(term);
        const matchesBatch = item.batchNumber.toLowerCase().includes(term);
        const matchesSupplier = item.supplier.toLowerCase().includes(term);
        const matchesStrength = item.strength.toLowerCase().includes(term);
        return (
          matchesMedicine ||
          matchesHospital ||
          matchesCategory ||
          matchesId ||
          matchesBatch ||
          matchesSupplier ||
          matchesStrength
        );
      }
      return true;
    });
}

export function getInventoryItemById(id: string): MedicineInventoryItem | undefined {
  const found = inventoryItems.find((item) => item.id === id);
  return found ? enrichWithStockStatus(found) : undefined;
}

export function addInventoryBatch(input: {
  hospitalId: string;
  medicineName: string;
  strength?: string;
  dosageForm?: string;
  category?: string;
  unit?: string;
  batchNumber?: string;
  availableStock: number;
  minimumStockLevel: number;
  dailyConsumption: number;
  expiryDate: string;
  unitCost?: number;
  supplier?: string;
}): { error?: string; statusCode?: number; item?: MedicineInventoryItem } {
  const hospital = hospitals.find((h) => h.id === input.hospitalId);
  if (!hospital) {
    return { statusCode: 404, error: `Hospital "${input.hospitalId}" was not found.` };
  }

  const now = new Date().toISOString();
  const id = `inv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const batchNumber =
    input.batchNumber && input.batchNumber.trim()
      ? input.batchNumber.trim()
      : `SM-B-${Date.now().toString().slice(-5)}`;

  const historicalConsumption =
    input.dailyConsumption > 0
      ? Array.from({ length: 7 }, (_, idx) => {
          const d = new Date(Date.now() - (7 - idx) * 24 * 60 * 60 * 1000);
          return {
            date: d.toISOString().slice(0, 10),
            unitsUsed: Math.round(input.dailyConsumption),
          };
        })
      : [];

  const created: MedicineInventoryItem = {
    id,
    batchNumber,
    hospitalId: hospital.id,
    hospitalName: hospital.name,
    medicineName: input.medicineName.trim(),
    strength: (input.strength ?? '').trim() || 'Standard',
    dosageForm: (input.dosageForm ?? '').trim() || 'Unit',
    category: (input.category ?? '').trim() || 'General',
    unit: (input.unit ?? '').trim() || 'units',
    availableStock: input.availableStock,
    minimumStockLevel: input.minimumStockLevel,
    dailyConsumption: input.dailyConsumption,
    expiryDate: input.expiryDate.trim(),
    unitCost:
      typeof input.unitCost === 'number' && Number.isFinite(input.unitCost) && input.unitCost > 0
        ? Number(input.unitCost.toFixed(2))
        : 0,
    supplier:
      input.supplier && input.supplier.trim()
        ? input.supplier.trim()
        : hospital.dataStatus === 'Verified Real Data'
        ? 'Hospital Pharmacy Entry'
        : 'Simulated Batch Entry',
    lastUpdated: now,
    historicalConsumption,
  };

  inventoryItems.unshift(created);
  return { item: enrichWithStockStatus(created) };
}

export function updateInventoryStock(
  id: string,
  newAvailableStock: number
): MedicineInventoryItem | undefined {
  const target = inventoryItems.find((item) => item.id === id);
  if (!target) {
    return undefined;
  }

  target.availableStock = newAvailableStock;
  target.lastUpdated = new Date().toISOString();
  return enrichWithStockStatus(target);
}

export function executeTransferStockUpdate(
  sourceItemId: string,
  targetItemId: string,
  quantity: number
): {
  sourceBefore: number;
  sourceAfter: number;
  targetBefore: number;
  targetAfter: number;
} | null {
  const sourceItem = inventoryItems.find((item) => item.id === sourceItemId);
  const targetItem = inventoryItems.find((item) => item.id === targetItemId);

  if (!sourceItem || !targetItem || quantity <= 0 || sourceItem.availableStock < quantity) {
    return null;
  }

  const sourceBefore = sourceItem.availableStock;
  const targetBefore = targetItem.availableStock;
  const now = new Date().toISOString();

  sourceItem.availableStock = sourceBefore - quantity;
  sourceItem.lastUpdated = now;
  targetItem.availableStock = targetBefore + quantity;
  targetItem.lastUpdated = now;

  return {
    sourceBefore,
    sourceAfter: sourceItem.availableStock,
    targetBefore,
    targetAfter: targetItem.availableStock,
  };
}

export function recordTransferHistory(entry: TransferHistoryRecord): TransferHistoryRecord {
  transferHistory.unshift(entry);
  return entry;
}

export function getTransferHistory(): TransferHistoryRecord[] {
  return [...transferHistory];
}

export function getProcurementOrders(): ProcurementOrderRecord[] {
  return procurementOrders.map((o) => ({ ...o }));
}

export function getProcurementOrderById(orderId: string): ProcurementOrderRecord | undefined {
  const found = procurementOrders.find((o) => o.id === orderId);
  return found ? { ...found } : undefined;
}

export function saveNewProcurementOrder(order: ProcurementOrderRecord): ProcurementOrderRecord {
  procurementOrders.unshift({ ...order });
  return { ...order };
}

export function updateProcurementOrderRecord(
  orderId: string,
  updater: (current: ProcurementOrderRecord) => ProcurementOrderRecord
): ProcurementOrderRecord | undefined {
  const idx = procurementOrders.findIndex((o) => o.id === orderId);
  if (idx === -1) return undefined;
  const updated = updater({ ...procurementOrders[idx] });
  procurementOrders[idx] = updated;
  return { ...updated };
}

export function addReceivedProcurementStock(
  itemId: string,
  receivedQuantity: number
): { before: number; after: number; item: MedicineInventoryItem } | null {
  const target = inventoryItems.find((item) => item.id === itemId);
  if (!target || receivedQuantity <= 0) return null;
  const before = target.availableStock;
  target.availableStock = before + receivedQuantity;
  target.lastUpdated = new Date().toISOString();
  return {
    before,
    after: target.availableStock,
    item: enrichWithStockStatus(target),
  };
}

export function getEmergencyAutomationConfigState(): EmergencyAutomationConfig {
  return {
    ...emergencyAutomationConfig,
    allowedPriorities: [...emergencyAutomationConfig.allowedPriorities],
  };
}

export function updateEmergencyAutomationConfigState(
  updater: (current: EmergencyAutomationConfig) => EmergencyAutomationConfig
): EmergencyAutomationConfig {
  emergencyAutomationConfig = updater(getEmergencyAutomationConfigState());
  return getEmergencyAutomationConfigState();
}

export function getAllEmergencyRequests(): EmergencyRequestRecord[] {
  return emergencyRequests.map((r) => ({
    ...r,
    auditTrail: r.auditTrail.map((a) => ({ ...a })),
  }));
}

export function getEmergencyRequestById(requestId: string): EmergencyRequestRecord | undefined {
  const found = emergencyRequests.find((r) => r.id === requestId);
  return found
    ? { ...found, auditTrail: found.auditTrail.map((a) => ({ ...a })) }
    : undefined;
}

export function saveNewEmergencyRequest(
  record: EmergencyRequestRecord
): EmergencyRequestRecord {
  const copy: EmergencyRequestRecord = {
    ...record,
    auditTrail: record.auditTrail.map((a) => ({ ...a })),
  };
  emergencyRequests.unshift(copy);
  return {
    ...copy,
    auditTrail: copy.auditTrail.map((a) => ({ ...a })),
  };
}

export function updateEmergencyRequestRecord(
  requestId: string,
  updater: (current: EmergencyRequestRecord) => EmergencyRequestRecord
): EmergencyRequestRecord | undefined {
  const idx = emergencyRequests.findIndex((r) => r.id === requestId);
  if (idx === -1) return undefined;
  const current = {
    ...emergencyRequests[idx],
    auditTrail: emergencyRequests[idx].auditTrail.map((a) => ({ ...a })),
  };
  const updated = updater(current);
  emergencyRequests[idx] = {
    ...updated,
    auditTrail: updated.auditTrail.map((a) => ({ ...a })),
  };
  return {
    ...emergencyRequests[idx],
    auditTrail: emergencyRequests[idx].auditTrail.map((a) => ({ ...a })),
  };
}

export function getBasicNetworkSummary(
  filters: { hospitalId?: string } & LocationFilterParams = {}
) {
  const scopedHospitals = getAllHospitals(filters).filter(
    (h) => !filters.hospitalId || filters.hospitalId === 'all' || h.id === filters.hospitalId
  );
  const scopedItems = getInventoryItems(filters);

  const totalHospitals = scopedHospitals.length;
  const totalRecords = scopedItems.length;
  const totalUnitsInStock = scopedItems.reduce((sum, item) => sum + item.availableStock, 0);

  let lowStockCount = 0;
  let normalStockCount = 0;
  let surplusStockCount = 0;

  for (const item of scopedItems) {
    const status = classifyStockStatus(item.availableStock, item.minimumStockLevel);
    if (status === 'Low Stock') lowStockCount += 1;
    else if (status === 'Normal Stock') normalStockCount += 1;
    else surplusStockCount += 1;
  }

  return {
    totalHospitals,
    totalRecords,
    totalUnitsInStock,
    belowMinimumCount: lowStockCount,
    lowStockCount,
    normalStockCount,
    surplusStockCount,
  };
}
