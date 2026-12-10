import { Router } from 'express';
import { SYSTEM_NOTICE } from '../config/constants.ts';
import { getExpiryAssessments } from '../services/expiryService.ts';
import {
  addInventoryBatch,
  getAllHospitals,
  getBasicNetworkSummary,
  getHospitalById,
  getInventoryItemById,
  getInventoryItems,
  getKnownLocalitiesForHierarchy,
  registerHospital,
  updateHospitalDetails,
  updateHospitalLocation,
  updateInventoryStock,
  validateHospitalNameInput,
} from '../services/inventoryStore.ts';
import {
  getAdminDivisionsForCountry,
  getAllCountries,
  getCitiesForHierarchy,
  getCountrySchema,
  getSubDivisionsForAdmin1,
  isValidCountryCode,
  resolveAdmin1Division,
} from '../services/locationService.ts';
import {
  checkCityHospitalAvailability,
  searchNearbyRealFacilities,
} from '../services/nearbyFacilitiesService.ts';
import {
  createProcurementRequest,
  getProcurementAnalysis,
  transitionProcurementOrder,
} from '../services/procurementService.ts';
import {
  confirmRedistributionTransfer,
  findDonorHospitalsForShortage,
  getRedistributionAnalysis,
  listTransferHistory,
  parseRadiusFilter,
} from '../services/redistributionService.ts';
import {
  askSupplyChainQuestion,
  generateSupplyChainInsights,
  getGeminiStatus,
  SUGGESTED_AI_QUESTIONS,
} from '../services/geminiService.ts';
import {
  closeOrRejectEmergencyRequest,
  createEmergencyRequest,
  createProcurementFromEmergency,
  detectEmergencyShortages,
  getEmergencyAutomationConfig,
  getEmergencyProviderStatus,
  listEmergencyRequests,
  recordEmergencyFacilityResponse,
  recordManualContactAttempt,
  sendAutomatedEmergencyMessage,
  updateEmergencyAutomationConfig,
} from '../services/emergencyService.ts';
import { getStockoutPredictions } from '../services/stockoutService.ts';
import type {
  EmergencyContactChannel,
  HospitalDataStatus,
  HospitalLocation,
  HospitalType,
  LocationFilterParams,
  NearbyFacilityCategory,
} from '../../src/types/inventory.ts';

export const apiRouter = Router();

function extractLocationQuery(source: Record<string, unknown>): LocationFilterParams {
  const str = (val: unknown) =>
    typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
  return {
    countryCode: str(source.countryCode) ?? str(source.country),
    admin1: str(source.admin1) ?? str(source.adminArea),
    admin2: str(source.admin2) ?? str(source.subAdminArea),
    city: str(source.city),
    locality: str(source.locality),
  };
}

const VALID_HOSPITAL_TYPES: HospitalType[] = [
  'General Hospital',
  'Regional Medical Center',
  'Community Hospital',
  'Memorial Clinic',
  'Specialty Care Center',
  'Teaching Hospital',
  'Emergency & Trauma Center',
];
const VALID_DATA_STATUSES: HospitalDataStatus[] = [
  'Simulated Demo Data',
  'Verified Real Data',
];
const VALID_PROCUREMENT_PRIORITIES = ['Critical', 'High', 'Medium', 'Low'];
const VALID_PROCUREMENT_STATUSES = [
  'Recommendation Generated',
  'Request Created',
  'Approved',
  'Rejected',
  'Order Placed',
  'Received',
];

const VALID_STOCK_STATUSES = ['Low Stock', 'Normal Stock', 'Surplus Stock'];
const VALID_RISK_LEVELS = ['Critical', 'High Risk', 'Warning', 'Safe'];
const VALID_EXPIRY_STATUSES = [
  'Expired',
  'Critical',
  'High Risk',
  'Warning',
  'Safe',
  'Invalid Date',
];

/**
 * GET /api/health
 */
apiRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'SmartMed AI REST API',
    dataMode: SYSTEM_NOTICE.dataMode,
    timestamp: new Date().toISOString(),
  });
});

/**
 * GET /api/locations/countries?search=...
 * Returns worldwide countries with country-specific administrative hierarchy schemas.
 * Independent of the 5 simulated demonstration hospitals.
 */
apiRouter.get('/locations/countries', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const countries = getAllCountries(search);
  res.json({
    isGlobalDataset: true,
    datasetSource: 'country-state-city (ISO-3166) + India Districts + Singapore URA Planning Areas',
    count: countries.length,
    countries,
  });
});

/**
 * GET /api/locations/schema?countryCode=IN
 * Returns the dynamic country-specific administrative hierarchy schema.
 */
apiRouter.get('/locations/schema', (req, res) => {
  const countryCode =
    typeof req.query.countryCode === 'string' ? req.query.countryCode.trim().toUpperCase() : '';

  if (!countryCode) {
    res.status(400).json({ error: 'countryCode query parameter is required.' });
    return;
  }

  const schema = getCountrySchema(countryCode);
  if (!schema) {
    res.status(400).json({ error: `Invalid or unrecognized countryCode "${countryCode}".` });
    return;
  }

  res.json({ schema });
});

/**
 * GET /api/locations/divisions?countryCode=IN&admin1=KA&admin2=...&search=...
 * Dynamically loads country-specific administrative divisions (Level 1, optional Level 2, and cities)
 * with strict parent-child validation.
 */
apiRouter.get('/locations/divisions', (req, res) => {
  const countryCode =
    typeof req.query.countryCode === 'string' ? req.query.countryCode.trim().toUpperCase() : '';
  const admin1 =
    typeof req.query.admin1 === 'string'
      ? req.query.admin1.trim()
      : typeof req.query.stateCode === 'string'
      ? req.query.stateCode.trim()
      : undefined;
  const admin2 =
    typeof req.query.admin2 === 'string' ? req.query.admin2.trim() : undefined;
  const search =
    typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
  const limit =
    typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;

  if (!countryCode) {
    res.status(400).json({ error: 'countryCode query parameter is required.' });
    return;
  }

  const schema = getCountrySchema(countryCode);
  if (!schema) {
    res.status(400).json({ error: `Invalid or unrecognized countryCode "${countryCode}".` });
    return;
  }

  const divisions = getAdminDivisionsForCountry(countryCode, admin1 ? undefined : search);

  if (admin1) {
    const resolvedAdmin1 = resolveAdmin1Division(countryCode, admin1);
    if (!resolvedAdmin1) {
      res.status(400).json({
        error: `"${admin1}" is not a valid ${schema.admin1Label} in ${schema.countryName}.`,
      });
      return;
    }
  }

  const subRes =
    admin1 && schema.hasAdmin2Divisions
      ? getSubDivisionsForAdmin1(countryCode, admin1, admin2 ? undefined : search)
      : { valid: true, subDivisions: [] };

  if (!subRes.valid) {
    res.status(400).json({ error: subRes.error });
    return;
  }

  const cityRes = getCitiesForHierarchy({
    countryCode,
    admin1,
    admin2,
    search,
    limit: Number.isFinite(limit) ? limit : 150,
  });

  if (!cityRes.valid) {
    res.status(400).json({ error: cityRes.error });
    return;
  }

  res.json({
    isGlobalDataset: true,
    schema,
    divisions,
    subDivisions: subRes.subDivisions,
    cities: cityRes.cities,
    totalCityCount: cityRes.totalCount,
  });
});

/**
 * GET /api/locations/subdivisions?countryCode=IN&admin1=TN&search=chennai
 * Searchable Level 2 administrative subdivisions (e.g., Indian Districts, US Counties).
 */
apiRouter.get('/locations/subdivisions', (req, res) => {
  const countryCode =
    typeof req.query.countryCode === 'string' ? req.query.countryCode.trim().toUpperCase() : '';
  const admin1 = typeof req.query.admin1 === 'string' ? req.query.admin1.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;

  if (!countryCode || !admin1) {
    res.status(400).json({
      error: 'Both countryCode and admin1 query parameters are required.',
    });
    return;
  }

  const result = getSubDivisionsForAdmin1(countryCode, admin1, search);
  if (!result.valid) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.json({
    isGlobalDataset: true,
    countryCode,
    admin1: result.admin1,
    count: result.subDivisions.length,
    subDivisions: result.subDivisions,
  });
});

/**
 * GET /api/locations/cities?countryCode=US&admin1=CA&admin2=Los%20Angeles%20County&search=los
 * Searchable city / ward / planning area endpoint constrained to selected parent hierarchy.
 */
apiRouter.get('/locations/cities', (req, res) => {
  const countryCode =
    typeof req.query.countryCode === 'string' ? req.query.countryCode.trim().toUpperCase() : '';
  const admin1 = typeof req.query.admin1 === 'string' ? req.query.admin1.trim() : undefined;
  const admin2 = typeof req.query.admin2 === 'string' ? req.query.admin2.trim() : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
  const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 120;

  if (!countryCode) {
    res.status(400).json({ error: 'countryCode query parameter is required.' });
    return;
  }

  const result = getCitiesForHierarchy({
    countryCode,
    admin1,
    admin2,
    search,
    limit: Number.isFinite(limit) ? limit : 120,
  });

  if (!result.valid) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.json({
    isGlobalDataset: true,
    schema: result.schema,
    totalCount: result.totalCount,
    count: result.cities.length,
    cities: result.cities,
  });
});

/**
 * GET /api/locations/localities?countryCode=IN&admin1=KA&city=Bengaluru
 * Returns known localities strictly from registered hospitals in that city/division.
 */
apiRouter.get('/locations/localities', (req, res) => {
  const locFilters = extractLocationQuery(req.query as Record<string, unknown>);
  const localities = getKnownLocalitiesForHierarchy(locFilters);
  res.json({
    isGlobalDataset: false,
    count: localities.length,
    localities,
  });
});

/**
 * GET /api/medicines
 * Returns the distinct medicine catalogue derived strictly from registered inventory records.
 */
apiRouter.get('/medicines', (req, res) => {
  const locFilters = extractLocationQuery(req.query as Record<string, unknown>);
  const hospitalId = typeof req.query.hospitalId === 'string' ? req.query.hospitalId : undefined;
  const items = getInventoryItems({ ...locFilters, hospitalId });
  const seen = new Map<
    string,
    {
      medicineName: string;
      strength: string;
      dosageForm: string;
      category: string;
      unit: string;
    }
  >();

  for (const item of items) {
    if (!seen.has(item.medicineName)) {
      seen.set(item.medicineName, {
        medicineName: item.medicineName,
        strength: item.strength,
        dosageForm: item.dosageForm,
        category: item.category,
        unit: item.unit,
      });
    }
  }

  const medicines = Array.from(seen.values()).sort((a, b) =>
    a.medicineName.localeCompare(b.medicineName)
  );

  res.json({
    isDemonstrationData: true,
    count: medicines.length,
    medicines,
  });
});

/**
 * GET /api/hospitals
 * Supports optional global location hierarchy filtering.
 */
apiRouter.get('/hospitals', (req, res) => {
  const locFilters = extractLocationQuery(req.query as Record<string, unknown>);
  const hospitals = getAllHospitals(locFilters);
  const totalRegisteredCount = getAllHospitals().length;
  res.json({
    isDemonstrationData: true,
    dataMode: SYSTEM_NOTICE.dataMode,
    disclaimer: SYSTEM_NOTICE.disclaimer,
    count: hospitals.length,
    totalRegisteredCount,
    hospitals,
  });
});

function parseAndValidateHospitalLocation(
  body: Record<string, unknown>
): { valid: boolean; error?: string; location?: HospitalLocation } {
  const countryCode =
    typeof body.countryCode === 'string' ? body.countryCode.trim().toUpperCase() : '';
  const city = typeof body.city === 'string' ? body.city.trim() : '';
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);

  if (!countryCode || !city) {
    return { valid: false, error: 'countryCode and city are required.' };
  }
  if (!isValidCountryCode(countryCode)) {
    return { valid: false, error: `Invalid or unrecognized countryCode "${countryCode}".` };
  }
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return {
      valid: false,
      error: 'Valid latitude (-90 to 90) and longitude (-180 to 180) coordinates are required.',
    };
  }

  const schema = getCountrySchema(countryCode)!;
  let admin1Name = typeof body.admin1Name === 'string' ? body.admin1Name.trim() : '';
  let admin1Code = typeof body.admin1Code === 'string' ? body.admin1Code.trim() : undefined;
  const admin2Name = typeof body.admin2Name === 'string' ? body.admin2Name.trim() : '';

  if (schema.hasAdmin1Divisions && (admin1Code || admin1Name)) {
    const resolved = resolveAdmin1Division(countryCode, admin1Code || admin1Name);
    if (!resolved) {
      return {
        valid: false,
        error: `"${admin1Code || admin1Name}" is not a valid ${schema.admin1Label} in ${schema.countryName}.`,
      };
    }
    admin1Name = resolved.name;
    admin1Code = resolved.isoCode;
  }

  const locality = typeof body.locality === 'string' ? body.locality.trim() : '';
  const postalCode = typeof body.postalCode === 'string' ? body.postalCode.trim() : '';
  const fullAddressInput =
    typeof body.fullAddress === 'string' ? body.fullAddress.trim() : '';

  const addressParts = [locality, city, admin2Name, admin1Name, postalCode, schema.countryName].filter(
    (p) => p.length > 0
  );

  return {
    valid: true,
    location: {
      countryCode: schema.countryCode,
      countryName: schema.countryName,
      admin1Code,
      admin1Label: schema.admin1Label,
      admin1Name,
      admin2Label: schema.admin2Label,
      admin2Name,
      city,
      locality,
      postalCode,
      fullAddress: fullAddressInput || addressParts.join(', '),
      latitude: Number(latitude.toFixed(4)),
      longitude: Number(longitude.toFixed(4)),
      locationSource:
        body.locationSource === 'Dataset Coordinates'
          ? 'Dataset Coordinates'
          : 'Simulated Demonstration Location',
    },
  };
}

/**
 * POST /api/hospitals
 * Registers a new hospital into the SmartMed AI network with strict validation.
 */
apiRouter.post('/hospitals', (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const nameCheck = validateHospitalNameInput(body.name);
  if (!nameCheck.valid || !nameCheck.name) {
    res.status(400).json({ error: nameCheck.error });
    return;
  }

  const locCheck = parseAndValidateHospitalLocation(body);
  if (!locCheck.valid || !locCheck.location) {
    res.status(400).json({ error: locCheck.error });
    return;
  }

  const bedCapacityRaw = body.bedCapacity !== undefined ? Number(body.bedCapacity) : 250;
  if (!Number.isFinite(bedCapacityRaw) || !Number.isInteger(bedCapacityRaw) || bedCapacityRaw < 1 || bedCapacityRaw > 50000) {
    res.status(400).json({ error: 'bedCapacity must be a whole number between 1 and 50,000.' });
    return;
  }

  const hospitalType =
    typeof body.hospitalType === 'string' && VALID_HOSPITAL_TYPES.includes(body.hospitalType as HospitalType)
      ? (body.hospitalType as HospitalType)
      : 'General Hospital';

  const dataStatus =
    typeof body.dataStatus === 'string' && VALID_DATA_STATUSES.includes(body.dataStatus as HospitalDataStatus)
      ? (body.dataStatus as HospitalDataStatus)
      : 'Simulated Demo Data';

  const result = registerHospital({
    name: nameCheck.name,
    bedCapacity: bedCapacityRaw,
    hospitalType,
    dataStatus,
    location: locCheck.location,
  });

  if (result.error || !result.hospital) {
    res.status(result.statusCode ?? 400).json({ error: result.error });
    return;
  }

  res.status(201).json({
    isDemonstrationData: result.hospital.dataStatus === 'Simulated Demo Data',
    message: `Registered hospital "${result.hospital.name}" in ${result.hospital.location.city}, ${result.hospital.location.countryName}.`,
    hospital: result.hospital,
  });
});

/**
 * PATCH /api/hospitals/:id
 * Edits an existing hospital's name, type, bed capacity, data status, and/or location,
 * synchronizing name/location changes across all modules via stable hospitalId.
 */
apiRouter.patch('/hospitals/:id', (req, res) => {
  const existing = getHospitalById(req.params.id);
  if (!existing) {
    res.status(404).json({ error: `Hospital "${req.params.id}" was not found.` });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const updates: {
    name?: string;
    bedCapacity?: number;
    hospitalType?: HospitalType;
    dataStatus?: HospitalDataStatus;
    location?: HospitalLocation;
  } = {};

  if (body.name !== undefined) {
    const nameCheck = validateHospitalNameInput(body.name);
    if (!nameCheck.valid || !nameCheck.name) {
      res.status(400).json({ error: nameCheck.error });
      return;
    }
    updates.name = nameCheck.name;
  }

  if (body.bedCapacity !== undefined) {
    const bedCapacityRaw = Number(body.bedCapacity);
    if (!Number.isFinite(bedCapacityRaw) || !Number.isInteger(bedCapacityRaw) || bedCapacityRaw < 1 || bedCapacityRaw > 50000) {
      res.status(400).json({ error: 'bedCapacity must be a whole number between 1 and 50,000.' });
      return;
    }
    updates.bedCapacity = bedCapacityRaw;
  }

  if (body.hospitalType !== undefined) {
    if (
      typeof body.hospitalType !== 'string' ||
      !VALID_HOSPITAL_TYPES.includes(body.hospitalType as HospitalType)
    ) {
      res.status(400).json({ error: `Invalid hospitalType "${String(body.hospitalType)}".` });
      return;
    }
    updates.hospitalType = body.hospitalType as HospitalType;
  }

  if (body.dataStatus !== undefined) {
    if (
      typeof body.dataStatus !== 'string' ||
      !VALID_DATA_STATUSES.includes(body.dataStatus as HospitalDataStatus)
    ) {
      res.status(400).json({ error: `Invalid dataStatus "${String(body.dataStatus)}".` });
      return;
    }
    updates.dataStatus = body.dataStatus as HospitalDataStatus;
  }

  if (body.countryCode !== undefined || body.city !== undefined || body.latitude !== undefined) {
    const mergedLocInput: Record<string, unknown> = {
      countryCode: body.countryCode ?? existing.location.countryCode,
      admin1Code: body.admin1Code ?? existing.location.admin1Code,
      admin1Name: body.admin1Name ?? existing.location.admin1Name,
      admin2Name: body.admin2Name ?? existing.location.admin2Name,
      city: body.city ?? existing.location.city,
      locality: body.locality ?? existing.location.locality,
      postalCode: body.postalCode ?? existing.location.postalCode,
      fullAddress: body.fullAddress,
      latitude: body.latitude ?? existing.location.latitude,
      longitude: body.longitude ?? existing.location.longitude,
      locationSource: body.locationSource ?? existing.location.locationSource,
    };
    const locCheck = parseAndValidateHospitalLocation(mergedLocInput);
    if (!locCheck.valid || !locCheck.location) {
      res.status(400).json({ error: locCheck.error });
      return;
    }
    updates.location = locCheck.location;
  }

  const result = updateHospitalDetails(req.params.id, updates);
  if (result.error || !result.hospital) {
    res.status(result.statusCode ?? 400).json({ error: result.error });
    return;
  }

  res.json({
    isDemonstrationData: result.hospital.dataStatus === 'Simulated Demo Data',
    message: `Updated hospital details for "${result.hospital.name}". All linked inventory, transfers, and procurement views are synchronized.`,
    hospital: result.hospital,
  });
});

/**
 * GET /api/locations/availability?countryCode=IN&admin1=TN&city=Chennai
 * Checks registered/verified SmartMed AI hospital availability for a selected city/division.
 */
apiRouter.get('/locations/availability', (req, res) => {
  const countryCode =
    typeof req.query.countryCode === 'string' ? req.query.countryCode.trim().toUpperCase() : '';
  if (!countryCode) {
    res.status(400).json({ error: 'countryCode query parameter is required.' });
    return;
  }

  const check = checkCityHospitalAvailability({
    countryCode,
    admin1: typeof req.query.admin1 === 'string' ? req.query.admin1 : undefined,
    admin2: typeof req.query.admin2 === 'string' ? req.query.admin2 : undefined,
    city: typeof req.query.city === 'string' ? req.query.city : undefined,
  });

  if (!check.valid || !check.result) {
    res.status(400).json({ error: check.error });
    return;
  }

  res.json({ availability: check.result });
});

/**
 * GET /api/facilities/nearby?countryCode=IN&admin1=TN&city=Chennai&radiusKm=25&category=all
 * OR GET /api/facilities/nearby?centerLat=51.5074&centerLng=-0.1278&radiusKm=10&category=pharmacy
 * Searches real-world nearby hospitals, clinics, pharmacies, wholesalers, distributors & warehouses
 * via OpenStreetMap Overpass API + Nominatim alongside nearby SmartMed Network Hospitals.
 */
apiRouter.get('/facilities/nearby', async (req, res) => {
  const countryCode =
    typeof req.query.countryCode === 'string' && req.query.countryCode.trim()
      ? req.query.countryCode.trim().toUpperCase()
      : undefined;
  const centerLat =
    typeof req.query.centerLat === 'string' && req.query.centerLat.trim()
      ? Number(req.query.centerLat)
      : undefined;
  const centerLng =
    typeof req.query.centerLng === 'string' && req.query.centerLng.trim()
      ? Number(req.query.centerLng)
      : undefined;

  if (!countryCode && (centerLat === undefined || centerLng === undefined)) {
    res.status(400).json({
      error: 'Provide either countryCode or centerLat and centerLng query parameters.',
    });
    return;
  }

  const radiusNum = typeof req.query.radiusKm === 'string' ? Number(req.query.radiusKm) : 25;
  const searchRes = await searchNearbyRealFacilities({
    countryCode,
    admin1: typeof req.query.admin1 === 'string' ? req.query.admin1 : undefined,
    admin2: typeof req.query.admin2 === 'string' ? req.query.admin2 : undefined,
    city: typeof req.query.city === 'string' ? req.query.city : undefined,
    centerLat,
    centerLng,
    radiusKm: Number.isFinite(radiusNum) ? radiusNum : 25,
    category: typeof req.query.category === 'string' ? req.query.category : 'all',
  });

  if (!searchRes.valid || !searchRes.result) {
    res.status(400).json({ error: searchRes.error });
    return;
  }

  res.json(searchRes.result);
});

/**
 * PATCH /api/hospitals/:id/location
 * Updates a simulated hospital's country-specific location and coordinates.
 */
apiRouter.patch('/hospitals/:id/location', (req, res) => {
  const hospital = getHospitalById(req.params.id);
  if (!hospital) {
    res.status(404).json({ error: `Hospital "${req.params.id}" was not found.` });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const countryCode =
    typeof body.countryCode === 'string' ? body.countryCode.trim().toUpperCase() : '';
  const city = typeof body.city === 'string' ? body.city.trim() : '';
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);

  if (!countryCode || !city) {
    res.status(400).json({
      error: 'countryCode and city are required to update a hospital location.',
    });
    return;
  }

  if (!isValidCountryCode(countryCode)) {
    res.status(400).json({
      error: `Invalid or unrecognized countryCode "${countryCode}".`,
    });
    return;
  }

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    res.status(400).json({
      error: 'Valid latitude (-90 to 90) and longitude (-180 to 180) coordinates are required.',
    });
    return;
  }

  const schema = getCountrySchema(countryCode)!;
  const admin1Name = typeof body.admin1Name === 'string' ? body.admin1Name.trim() : '';
  const admin1Code = typeof body.admin1Code === 'string' ? body.admin1Code.trim() : undefined;
  const admin2Name = typeof body.admin2Name === 'string' ? body.admin2Name.trim() : '';

  if (schema.hasAdmin1Divisions && (admin1Code || admin1Name)) {
    const resolved = resolveAdmin1Division(countryCode, admin1Code || admin1Name);
    if (!resolved) {
      res.status(400).json({
        error: `"${admin1Code || admin1Name}" is not a valid ${schema.admin1Label} in ${schema.countryName}.`,
      });
      return;
    }
  }

  const locality = typeof body.locality === 'string' ? body.locality.trim() : '';
  const postalCode = typeof body.postalCode === 'string' ? body.postalCode.trim() : '';
  const fullAddressInput =
    typeof body.fullAddress === 'string' ? body.fullAddress.trim() : '';

  const addressParts = [locality, city, admin2Name, admin1Name, postalCode, schema.countryName].filter(
    (p) => p.length > 0
  );

  const updated = updateHospitalLocation(req.params.id, {
    countryCode: schema.countryCode,
    countryName: schema.countryName,
    admin1Code,
    admin1Label: schema.admin1Label,
    admin1Name,
    admin2Label: schema.admin2Label,
    admin2Name,
    city,
    locality,
    postalCode,
    fullAddress: fullAddressInput || `${addressParts.join(', ')} (Simulated)`,
    latitude: Number(latitude.toFixed(4)),
    longitude: Number(longitude.toFixed(4)),
    locationSource:
      body.locationSource === 'Dataset Coordinates'
        ? 'Dataset Coordinates'
        : 'Simulated Demonstration Location',
  });

  res.json({
    isDemonstrationData: true,
    message: `Updated demonstration location for ${updated?.name} to ${city}, ${schema.countryName}.`,
    hospital: updated,
  });
});

/**
 * GET /api/inventory
 */
apiRouter.get('/inventory', (req, res) => {
  const locFilters = extractLocationQuery(req.query as Record<string, unknown>);
  const hospitalId = typeof req.query.hospitalId === 'string' ? req.query.hospitalId : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;

  if (hospitalId && hospitalId !== 'all') {
    const knownHospitals = getAllHospitals();
    const exists = knownHospitals.some((h) => h.id === hospitalId);
    if (!exists) {
      res.status(400).json({
        error: `Unknown hospitalId "${hospitalId}". Please select a valid hospital.`,
      });
      return;
    }
  }

  if (status && status !== 'all' && !VALID_STOCK_STATUSES.includes(status)) {
    res.status(400).json({
      error: `Invalid status "${status}". Expected Low Stock, Normal Stock, or Surplus Stock.`,
    });
    return;
  }

  const items = getInventoryItems({ ...locFilters, hospitalId, search, status });
  const summary = getBasicNetworkSummary({ ...locFilters, hospitalId });

  res.json({
    isDemonstrationData: true,
    dataMode: SYSTEM_NOTICE.dataMode,
    disclaimer: SYSTEM_NOTICE.disclaimer,
    count: items.length,
    summary,
    items,
  });
});

/**
 * POST /api/inventory
 * Adds a new medicine batch record to an existing registered SmartMed Network Hospital.
 */
apiRouter.post('/inventory', (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const hospitalId = typeof body.hospitalId === 'string' ? body.hospitalId.trim() : '';
  const medicineName = typeof body.medicineName === 'string' ? body.medicineName.trim() : '';

  if (!hospitalId) {
    res.status(400).json({ error: 'hospitalId is required to add an inventory batch.' });
    return;
  }
  if (medicineName.length < 2) {
    res.status(400).json({ error: 'medicineName must be at least 2 characters long.' });
    return;
  }

  const availableStock = Number(body.availableStock);
  const minimumStockLevel = Number(body.minimumStockLevel);
  const dailyConsumption =
    body.dailyConsumption !== undefined && body.dailyConsumption !== ''
      ? Number(body.dailyConsumption)
      : 0;
  const unitCost =
    body.unitCost !== undefined && body.unitCost !== ''
      ? Number(body.unitCost)
      : 0;

  if (!Number.isFinite(availableStock) || !Number.isInteger(availableStock) || availableStock < 0 || availableStock > 1000000) {
    res.status(400).json({ error: 'availableStock must be a whole number between 0 and 1,000,000.' });
    return;
  }
  if (!Number.isFinite(minimumStockLevel) || !Number.isInteger(minimumStockLevel) || minimumStockLevel < 0 || minimumStockLevel > 1000000) {
    res.status(400).json({ error: 'minimumStockLevel must be a whole number between 0 and 1,000,000.' });
    return;
  }
  if (!Number.isFinite(dailyConsumption) || dailyConsumption < 0 || dailyConsumption > 100000) {
    res.status(400).json({ error: 'dailyConsumption must be a non-negative number.' });
    return;
  }

  const expiryDate = typeof body.expiryDate === 'string' ? body.expiryDate.trim() : '';
  const result = addInventoryBatch({
    hospitalId,
    medicineName,
    strength: typeof body.strength === 'string' ? body.strength : undefined,
    dosageForm: typeof body.dosageForm === 'string' ? body.dosageForm : undefined,
    category: typeof body.category === 'string' ? body.category : undefined,
    unit: typeof body.unit === 'string' ? body.unit : undefined,
    batchNumber: typeof body.batchNumber === 'string' ? body.batchNumber : undefined,
    availableStock,
    minimumStockLevel,
    dailyConsumption,
    expiryDate,
    unitCost,
    supplier: typeof body.supplier === 'string' ? body.supplier : undefined,
  });

  if (result.error || !result.item) {
    res.status(result.statusCode ?? 400).json({ error: result.error });
    return;
  }

  res.status(201).json({
    isDemonstrationData: true,
    message: `Added batch ${result.item.batchNumber} (${result.item.medicineName}) to ${result.item.hospitalName}.`,
    item: result.item,
    summary: getBasicNetworkSummary({ hospitalId }),
  });
});

/**
 * GET /api/inventory/:id
 */
apiRouter.get('/inventory/:id', (req, res) => {
  const item = getInventoryItemById(req.params.id);

  if (!item) {
    res.status(404).json({
      error: `Inventory record "${req.params.id}" was not found.`,
    });
    return;
  }

  res.json({
    isDemonstrationData: true,
    dataMode: SYSTEM_NOTICE.dataMode,
    item,
  });
});

/**
 * PATCH /api/inventory/:id
 */
apiRouter.patch('/inventory/:id', (req, res) => {
  const { id } = req.params;
  const body = req.body as { availableStock?: unknown };

  if (body === null || typeof body !== 'object' || body.availableStock === undefined) {
    res.status(400).json({
      error: 'Missing required field: availableStock.',
    });
    return;
  }

  const parsedStock = Number(body.availableStock);

  if (!Number.isFinite(parsedStock) || !Number.isInteger(parsedStock) || parsedStock < 0) {
    res.status(400).json({
      error: 'availableStock must be a whole number greater than or equal to 0.',
    });
    return;
  }

  if (parsedStock > 1000000) {
    res.status(400).json({
      error: 'availableStock cannot exceed 1,000,000 units.',
    });
    return;
  }

  const updatedItem = updateInventoryStock(id, parsedStock);

  if (!updatedItem) {
    res.status(404).json({
      error: `Inventory record "${id}" was not found.`,
    });
    return;
  }

  const summary = getBasicNetworkSummary();

  res.json({
    isDemonstrationData: true,
    dataMode: SYSTEM_NOTICE.dataMode,
    message: `Updated ${updatedItem.medicineName} at ${updatedItem.hospitalName} to ${updatedItem.availableStock} ${updatedItem.unit}.`,
    item: updatedItem,
    summary,
  });
});

/**
 * GET /api/predictions/stockout
 */
apiRouter.get('/predictions/stockout', (req, res) => {
  const locFilters = extractLocationQuery(req.query as Record<string, unknown>);
  const hospitalId = typeof req.query.hospitalId === 'string' ? req.query.hospitalId : undefined;
  const riskLevel = typeof req.query.riskLevel === 'string' ? req.query.riskLevel : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;

  if (hospitalId && hospitalId !== 'all') {
    const knownHospitals = getAllHospitals();
    const exists = knownHospitals.some((h) => h.id === hospitalId);
    if (!exists) {
      res.status(400).json({
        error: `Unknown hospitalId "${hospitalId}". Please select a valid hospital.`,
      });
      return;
    }
  }

  if (riskLevel && riskLevel !== 'all' && !VALID_RISK_LEVELS.includes(riskLevel)) {
    res.status(400).json({
      error: `Invalid riskLevel "${riskLevel}". Expected Critical, High Risk, Warning, or Safe.`,
    });
    return;
  }

  const result = getStockoutPredictions({ ...locFilters, hospitalId, riskLevel, search });

  res.json({
    isDemonstrationData: true,
    dataMode: SYSTEM_NOTICE.dataMode,
    disclaimer: SYSTEM_NOTICE.disclaimer,
    count: result.predictions.length,
    summary: result.summary,
    predictions: result.predictions,
  });
});

/**
 * GET /api/expiry
 */
apiRouter.get('/expiry', (req, res) => {
  const locFilters = extractLocationQuery(req.query as Record<string, unknown>);
  const hospitalId = typeof req.query.hospitalId === 'string' ? req.query.hospitalId : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;

  if (hospitalId && hospitalId !== 'all') {
    const knownHospitals = getAllHospitals();
    const exists = knownHospitals.some((h) => h.id === hospitalId);
    if (!exists) {
      res.status(400).json({
        error: `Unknown hospitalId "${hospitalId}". Please select a valid hospital.`,
      });
      return;
    }
  }

  if (status && status !== 'all' && !VALID_EXPIRY_STATUSES.includes(status)) {
    res.status(400).json({
      error: `Invalid expiry status "${status}". Expected Expired, Critical, High Risk, Warning, Safe, or Invalid Date.`,
    });
    return;
  }

  const result = getExpiryAssessments({ ...locFilters, hospitalId, status, search });

  res.json({
    isDemonstrationData: true,
    dataMode: SYSTEM_NOTICE.dataMode,
    disclaimer: SYSTEM_NOTICE.disclaimer,
    evaluatedDate: result.evaluatedDate,
    count: result.assessments.length,
    summary: result.summary,
    assessments: result.assessments,
  });
});

/**
 * GET /api/redistribution
 * Stage 8: Computes hospital-to-hospital medicine redistribution recommendations
 * with proximity radius, location filters, safety-stock rules, and unresolved shortages.
 */
apiRouter.get('/redistribution', (req, res) => {
  const locFilters = extractLocationQuery(req.query as Record<string, unknown>);
  const radiusKm = parseRadiusFilter(req.query.radiusKm);
  const medicine = typeof req.query.medicine === 'string' ? req.query.medicine : undefined;
  const riskLevel = typeof req.query.riskLevel === 'string' ? req.query.riskLevel : undefined;
  const hospitalId = typeof req.query.hospitalId === 'string' ? req.query.hospitalId : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;

  if (riskLevel && riskLevel !== 'all' && !VALID_RISK_LEVELS.includes(riskLevel)) {
    res.status(400).json({
      error: `Invalid riskLevel "${riskLevel}". Expected Critical, High Risk, Warning, or Safe.`,
    });
    return;
  }

  const result = getRedistributionAnalysis({
    radiusKm,
    countryCode: locFilters.countryCode,
    adminArea: locFilters.admin1,
    subAdminArea: locFilters.admin2,
    city: locFilters.city,
    locality: locFilters.locality,
    medicine,
    riskLevel,
    hospitalId,
    search,
  });

  const allInventory = getInventoryItems();
  const medicineCatalog = Array.from(new Set(allInventory.map((i) => i.medicineName))).sort();

  res.json({
    isDemonstrationData: true,
    dataMode: SYSTEM_NOTICE.dataMode,
    disclaimer: SYSTEM_NOTICE.disclaimer,
    summary: result.summary,
    medicineCatalog,
    dataSources: {
      globalLocationDataset:
        'country-state-city (250 countries) + India Districts + Singapore URA Regions & Planning Areas',
      registeredHospitalsCount: getAllHospitals().length,
      nearbyRealFacilitySearchConnected: true,
      nearbyRealFacilitySearchNote:
        'Real-world nearby facilities come from OpenStreetMap Nominatim and remain strictly separate from SmartMed AI simulated hospital transfers.',
    },
    recommendations: result.recommendations,
    unresolvedShortages: result.unresolvedShortages,
    receivingHospitals: result.shortages,
    transferHistory: listTransferHistory(),
  });
});

/**
 * GET /api/redistribution/receiving
 * Returns hospitals/items currently experiencing shortages.
 */
apiRouter.get('/redistribution/receiving', (req, res) => {
  const radiusKm = parseRadiusFilter(req.query.radiusKm);
  const result = getRedistributionAnalysis({ radiusKm });
  res.json({
    isDemonstrationData: true,
    count: result.shortages.length,
    receivingHospitals: result.shortages,
    unresolvedShortages: result.unresolvedShortages,
  });
});

/**
 * GET /api/redistribution/donors/:itemId
 * Evaluates eligible and excluded donor hospitals for a specific shortage item.
 */
apiRouter.get('/redistribution/donors/:itemId', (req, res) => {
  const result = findDonorHospitalsForShortage(req.params.itemId, req.query.radiusKm);
  if (!result) {
    res.status(404).json({
      error: `Inventory item "${req.params.itemId}" was not found.`,
    });
    return;
  }
  res.json({
    isDemonstrationData: true,
    ...result,
  });
});

/**
 * POST /api/redistribution/confirm
 * Confirms a recommended transfer (simulated), updates donor & receiver stock,
 * and records an entry in transfer history.
 */
apiRouter.post('/redistribution/confirm', (req, res) => {
  const body = req.body as { recommendationId?: unknown; radiusKm?: unknown };
  if (!body || typeof body.recommendationId !== 'string' || !body.recommendationId.trim()) {
    res.status(400).json({ error: 'recommendationId is required to confirm a transfer.' });
    return;
  }

  const result = confirmRedistributionTransfer(body.recommendationId.trim(), body.radiusKm);
  if (result.error) {
    res.status(result.statusCode ?? 400).json({ error: result.error });
    return;
  }

  res.json({
    isDemonstrationData: true,
    message: `Simulated transfer confirmed: ${result.transferRecord?.quantity} ${result.transferRecord?.unit} of ${result.transferRecord?.medicineName} from ${result.transferRecord?.sourceHospitalName} to ${result.transferRecord?.targetHospitalName}.`,
    transferRecord: result.transferRecord,
    recommendation: result.recommendation,
    transferHistory: listTransferHistory(),
  });
});

/**
 * GET /api/redistribution/history
 * Retrieves confirmed simulated transfer records.
 */
apiRouter.get('/redistribution/history', (_req, res) => {
  const history = listTransferHistory();
  res.json({
    isDemonstrationData: true,
    count: history.length,
    history,
  });
});

/**
 * STAGE 9: Procurement Planning & Order Workflow
 */
apiRouter.get('/procurement', (req, res) => {
  const locFilters = extractLocationQuery(req.query as Record<string, unknown>);
  const hospitalId = typeof req.query.hospitalId === 'string' ? req.query.hospitalId : undefined;
  const priority = typeof req.query.priority === 'string' ? req.query.priority : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const includeZeroNeed = req.query.includeZeroNeed === 'true';

  if (hospitalId && hospitalId !== 'all') {
    const knownHospitals = getAllHospitals();
    if (!knownHospitals.some((h) => h.id === hospitalId)) {
      res.status(400).json({ error: `Unknown hospitalId "${hospitalId}".` });
      return;
    }
  }

  if (priority && priority !== 'all' && !VALID_PROCUREMENT_PRIORITIES.includes(priority)) {
    res.status(400).json({
      error: `Invalid priority "${priority}". Expected Critical, High, Medium, or Low.`,
    });
    return;
  }

  if (status && status !== 'all' && !VALID_PROCUREMENT_STATUSES.includes(status)) {
    res.status(400).json({ error: `Invalid workflow status "${status}".` });
    return;
  }

  const analysis = getProcurementAnalysis({
    ...locFilters,
    hospitalId,
    priority,
    status,
    search,
    includeZeroNeed,
  });

  res.json({
    isDemonstrationData: true,
    dataMode: SYSTEM_NOTICE.dataMode,
    disclaimer: SYSTEM_NOTICE.disclaimer,
    summary: analysis.summary,
    recommendations: analysis.recommendations,
    orders: analysis.orders,
  });
});

apiRouter.post('/procurement/orders', (req, res) => {
  const body = (req.body ?? {}) as {
    itemId?: unknown;
    requestedQuantity?: unknown;
    notes?: unknown;
  };
  if (typeof body.itemId !== 'string' || !body.itemId.trim()) {
    res.status(400).json({ error: 'itemId is required to create a procurement request.' });
    return;
  }

  const requestedQuantity =
    body.requestedQuantity !== undefined ? Number(body.requestedQuantity) : undefined;
  if (
    requestedQuantity !== undefined &&
    (!Number.isFinite(requestedQuantity) || !Number.isInteger(requestedQuantity) || requestedQuantity <= 0)
  ) {
    res.status(400).json({ error: 'requestedQuantity must be a positive whole number.' });
    return;
  }

  const result = createProcurementRequest({
    itemId: body.itemId.trim(),
    requestedQuantity,
    notes: typeof body.notes === 'string' ? body.notes : undefined,
  });

  if (result.error || !result.order) {
    res.status(result.statusCode ?? 400).json({ error: result.error });
    return;
  }

  res.status(201).json({
    isDemonstrationData: true,
    message: `Procurement request ${result.order.id} created for ${result.order.requestedQuantity} ${result.order.unit} of ${result.order.medicineName}.`,
    order: result.order,
  });
});

apiRouter.patch('/procurement/orders/:id/approve', (req, res) => {
  const body = (req.body ?? {}) as { approvedQuantity?: unknown; notes?: unknown };
  const approvedQuantity =
    body.approvedQuantity !== undefined ? Number(body.approvedQuantity) : undefined;
  if (
    approvedQuantity !== undefined &&
    (!Number.isFinite(approvedQuantity) || !Number.isInteger(approvedQuantity) || approvedQuantity <= 0)
  ) {
    res.status(400).json({ error: 'approvedQuantity must be a positive whole number.' });
    return;
  }

  const result = transitionProcurementOrder(req.params.id, 'approve', {
    approvedQuantity,
    notes: typeof body.notes === 'string' ? body.notes : undefined,
  });
  if (result.error || !result.order) {
    res.status(result.statusCode ?? 400).json({ error: result.error });
    return;
  }

  res.json({
    isDemonstrationData: true,
    message: `Approved procurement order ${result.order.id} (${result.order.approvedQuantity} ${result.order.unit}).`,
    order: result.order,
  });
});

apiRouter.patch('/procurement/orders/:id/reject', (req, res) => {
  const body = (req.body ?? {}) as { notes?: unknown };
  const result = transitionProcurementOrder(req.params.id, 'reject', {
    notes: typeof body.notes === 'string' ? body.notes : undefined,
  });
  if (result.error || !result.order) {
    res.status(result.statusCode ?? 400).json({ error: result.error });
    return;
  }

  res.json({
    isDemonstrationData: true,
    message: `Rejected procurement order ${result.order.id}.`,
    order: result.order,
  });
});

apiRouter.patch('/procurement/orders/:id/place', (req, res) => {
  const result = transitionProcurementOrder(req.params.id, 'place');
  if (result.error || !result.order) {
    res.status(result.statusCode ?? 400).json({ error: result.error });
    return;
  }

  res.json({
    isDemonstrationData: true,
    message: `Supplier order placed for ${result.order.id} (${result.order.medicineName}). Inventory will update upon confirmed receipt.`,
    order: result.order,
  });
});

apiRouter.patch('/procurement/orders/:id/receive', (req, res) => {
  const body = (req.body ?? {}) as { receivedQuantity?: unknown };
  const receivedQuantity =
    body.receivedQuantity !== undefined ? Number(body.receivedQuantity) : undefined;
  if (
    receivedQuantity !== undefined &&
    (!Number.isFinite(receivedQuantity) || !Number.isInteger(receivedQuantity) || receivedQuantity <= 0)
  ) {
    res.status(400).json({ error: 'receivedQuantity must be a positive whole number.' });
    return;
  }

  const result = transitionProcurementOrder(req.params.id, 'receive', {
    receivedQuantity,
  });
  if (result.error || !result.order) {
    res.status(result.statusCode ?? 400).json({ error: result.error });
    return;
  }

  res.json({
    isDemonstrationData: true,
    message: `Received ${result.order.receivedQuantity} ${result.order.unit} of ${result.order.medicineName} at ${result.order.hospitalName}. Stock updated (${result.stockChange?.before} → ${result.stockChange?.after}).`,
    order: result.order,
    stockChange: result.stockChange,
    summary: getBasicNetworkSummary(),
  });
});

/**
 * STAGE 10: Server-Side Gemini AI Insights & Supply-Chain Q&A
 */
apiRouter.get('/ai/status', (_req, res) => {
  const status = getGeminiStatus();
  res.json({
    ...status,
    suggestedQuestions: SUGGESTED_AI_QUESTIONS,
  });
});

apiRouter.post('/ai/insights', async (req, res) => {
  const rawScope =
    req.body && typeof req.body === 'object' && 'scope' in req.body
      ? ((req.body as { scope?: Record<string, unknown> }).scope ?? {})
      : ((req.body ?? {}) as Record<string, unknown>);
  const loc = extractLocationQuery(rawScope);
  const hospitalId =
    typeof rawScope.hospitalId === 'string' ? rawScope.hospitalId : undefined;
  const result = await generateSupplyChainInsights({
    ...loc,
    hospitalId,
    countryName:
      typeof rawScope.countryName === 'string' ? rawScope.countryName : undefined,
    admin1Name:
      typeof rawScope.admin1Name === 'string' ? rawScope.admin1Name : undefined,
    admin2Name:
      typeof rawScope.admin2Name === 'string' ? rawScope.admin2Name : undefined,
  });
  if (result.error || !result.report) {
    res.status(result.error?.statusCode ?? 502).json({
      error: result.error?.message ?? 'Unable to generate Gemini AI insights.',
      errorCode: result.error?.errorCode ?? 'GEMINI_ERROR',
    });
    return;
  }
  res.json({ report: result.report });
});

apiRouter.post('/ai/ask', async (req, res) => {
  const body = (req.body ?? {}) as {
    question?: unknown;
    scope?: Record<string, unknown>;
  };
  const question = typeof body.question === 'string' ? body.question : '';
  const rawScope = body.scope ?? {};
  const loc = extractLocationQuery(rawScope);
  const hospitalId =
    typeof rawScope.hospitalId === 'string' ? rawScope.hospitalId : undefined;
  const result = await askSupplyChainQuestion(question, {
    ...loc,
    hospitalId,
    countryName:
      typeof rawScope.countryName === 'string' ? rawScope.countryName : undefined,
    admin1Name:
      typeof rawScope.admin1Name === 'string' ? rawScope.admin1Name : undefined,
    admin2Name:
      typeof rawScope.admin2Name === 'string' ? rawScope.admin2Name : undefined,
  });
  if (result.error || !result.answer) {
    res.status(result.error?.statusCode ?? 502).json({
      error: result.error?.message ?? 'Unable to answer question via Gemini AI.',
      errorCode: result.error?.errorCode ?? 'GEMINI_ERROR',
    });
    return;
  }
  res.json({ answer: result.answer });
});

/**
 * POST-DEVELOPMENT ENHANCEMENT: Global Emergency Medicine Discovery & Contact Automation
 */
const VALID_FACILITY_CATEGORIES: NearbyFacilityCategory[] = [
  'hospital',
  'clinic',
  'pharmacy',
  'wholesaler',
  'distributor',
  'warehouse',
];
const VALID_EMERGENCY_CHANNELS: EmergencyContactChannel[] = [
  'phone',
  'whatsapp',
  'email',
  'sms',
];

apiRouter.get('/emergency/shortages', (req, res) => {
  const locFilters = extractLocationQuery(req.query as Record<string, unknown>);
  const hospitalId = typeof req.query.hospitalId === 'string' ? req.query.hospitalId : undefined;
  const shortages = detectEmergencyShortages({ ...locFilters, hospitalId });
  res.json({
    isDemonstrationData: true,
    count: shortages.length,
    shortages,
  });
});

apiRouter.get('/emergency/providers', (_req, res) => {
  res.json(getEmergencyProviderStatus());
});

apiRouter.get('/emergency/config', (_req, res) => {
  res.json({ config: getEmergencyAutomationConfig() });
});

apiRouter.patch('/emergency/config', (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const updated = updateEmergencyAutomationConfig(body);
  if (updated.error || !updated.config) {
    res.status(400).json({ error: updated.error });
    return;
  }
  res.json({
    message: `Updated emergency automation policy (${updated.config.enabled ? 'Pre-authorization Enabled' : 'Manual Confirmation Only'}).`,
    config: updated.config,
  });
});

apiRouter.get('/emergency/requests', (req, res) => {
  const locFilters = extractLocationQuery(req.query as Record<string, unknown>);
  const hospitalId = typeof req.query.hospitalId === 'string' ? req.query.hospitalId : undefined;
  const requests = listEmergencyRequests({ ...locFilters, hospitalId });
  res.json({
    count: requests.length,
    requests,
  });
});

apiRouter.post('/emergency/requests', (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (typeof body.itemId !== 'string' || !body.itemId.trim()) {
    res.status(400).json({ error: 'itemId is required.' });
    return;
  }
  if (typeof body.targetFacilityId !== 'string' || !body.targetFacilityId.trim()) {
    res.status(400).json({ error: 'targetFacilityId is required.' });
    return;
  }
  if (typeof body.targetFacilityName !== 'string' || !body.targetFacilityName.trim()) {
    res.status(400).json({ error: 'targetFacilityName is required.' });
    return;
  }

  const facilityType =
    typeof body.targetFacilityType === 'string' &&
    VALID_FACILITY_CATEGORIES.includes(body.targetFacilityType as NearbyFacilityCategory)
      ? (body.targetFacilityType as NearbyFacilityCategory)
      : 'hospital';

  const recordType =
    body.targetFacilityRecordType === 'SmartMed Network Hospital'
      ? 'SmartMed Network Hospital'
      : 'External Facility';

  const contactMethod =
    typeof body.contactMethod === 'string' &&
    (VALID_EMERGENCY_CHANNELS.includes(body.contactMethod as EmergencyContactChannel) ||
      body.contactMethod === 'manual-review')
      ? (body.contactMethod as EmergencyContactChannel | 'manual-review')
      : 'manual-review';

  const requiredQuantity =
    body.requiredQuantity !== undefined ? Number(body.requiredQuantity) : undefined;
  const distanceKm = Number(body.targetFacilityDistanceKm ?? 0);

  const created = createEmergencyRequest({
    itemId: body.itemId.trim(),
    targetFacilityId: body.targetFacilityId.trim(),
    targetFacilityName: body.targetFacilityName.trim(),
    targetFacilityType: facilityType,
    targetFacilityRecordType: recordType,
    targetFacilityAddress:
      typeof body.targetFacilityAddress === 'string'
        ? body.targetFacilityAddress
        : 'Information unavailable',
    targetFacilityDistanceKm: Number.isFinite(distanceKm) ? distanceKm : 0,
    targetFacilityPhone:
      typeof body.targetFacilityPhone === 'string' ? body.targetFacilityPhone : undefined,
    targetFacilityEmail:
      typeof body.targetFacilityEmail === 'string' ? body.targetFacilityEmail : undefined,
    contactMethod,
    mode:
      body.mode === 'Pre-authorized Automatic'
        ? 'Pre-authorized Automatic'
        : 'Manual Confirmation',
    requiredQuantity,
    preparedMessage:
      typeof body.preparedMessage === 'string' ? body.preparedMessage : undefined,
    actor: typeof body.actor === 'string' ? body.actor : undefined,
  });

  if (created.error || !created.request) {
    res.status(created.statusCode ?? 400).json({ error: created.error });
    return;
  }

  res.status(201).json({
    message: `Emergency availability request ${created.request.id} prepared for ${created.request.targetFacilityName}.`,
    request: created.request,
  });
});

apiRouter.post('/emergency/requests/:id/manual-contact', (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const channel = body.channel;
  if (
    typeof channel !== 'string' ||
    !VALID_EMERGENCY_CHANNELS.includes(channel as EmergencyContactChannel)
  ) {
    res.status(400).json({
      error: 'channel must be one of phone, whatsapp, email, or sms.',
    });
    return;
  }

  const result = recordManualContactAttempt(
    req.params.id,
    channel as EmergencyContactChannel,
    typeof body.actor === 'string' ? body.actor : undefined,
    typeof body.note === 'string' ? body.note : undefined
  );

  if (result.error || !result.request) {
    res.status(result.statusCode ?? 400).json({ error: result.error });
    return;
  }

  res.json({
    message: `Logged manual ${channel} contact attempt for ${result.request.targetFacilityName}. Status: Awaiting Response.`,
    request: result.request,
  });
});

apiRouter.post('/emergency/requests/:id/send-auto', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const channel = body.channel;
  if (channel !== 'whatsapp' && channel !== 'email' && channel !== 'sms') {
    res.status(400).json({
      error: 'Automated dispatch channel must be whatsapp, email, or sms.',
    });
    return;
  }

  const result = await sendAutomatedEmergencyMessage(
    req.params.id,
    channel,
    typeof body.actor === 'string' ? body.actor : undefined
  );

  if (result.error) {
    res.status(result.statusCode ?? 400).json({
      error: result.error,
      errorCode: result.errorCode,
      requiredEnvVars: result.requiredEnvVars,
      manualFallbackSupported: result.manualFallbackSupported ?? true,
      request: result.request,
    });
    return;
  }

  res.json({
    message: `Automated ${channel} emergency request sent via configured server provider.`,
    request: result.request,
  });
});

apiRouter.patch('/emergency/requests/:id/response', (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (
    body.outcome !== 'Availability Confirmed' &&
    body.outcome !== 'Unavailable'
  ) {
    res.status(400).json({
      error: 'outcome must be either "Availability Confirmed" or "Unavailable".',
    });
    return;
  }

  const result = recordEmergencyFacilityResponse(req.params.id, {
    outcome: body.outcome,
    confirmedAvailableQuantity:
      body.confirmedAvailableQuantity !== undefined
        ? Number(body.confirmedAvailableQuantity)
        : undefined,
    confirmedExpiryDate:
      typeof body.confirmedExpiryDate === 'string' ? body.confirmedExpiryDate : undefined,
    confirmedUnitPrice:
      body.confirmedUnitPrice !== undefined && body.confirmedUnitPrice !== ''
        ? Number(body.confirmedUnitPrice)
        : undefined,
    note: typeof body.note === 'string' ? body.note : undefined,
    actor: typeof body.actor === 'string' ? body.actor : undefined,
  });

  if (result.error || !result.request) {
    res.status(result.statusCode ?? 400).json({ error: result.error });
    return;
  }

  res.json({
    message: `Recorded response "${result.request.status}" from ${result.request.targetFacilityName}.`,
    request: result.request,
  });
});

apiRouter.patch('/emergency/requests/:id/close', (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const status = body.status === 'Rejected' ? 'Rejected' : 'Completed';
  const result = closeOrRejectEmergencyRequest(
    req.params.id,
    status,
    typeof body.actor === 'string' ? body.actor : undefined,
    typeof body.note === 'string' ? body.note : undefined
  );

  if (result.error || !result.request) {
    res.status(result.statusCode ?? 400).json({ error: result.error });
    return;
  }

  res.json({
    message: `Emergency request ${result.request.id} marked as ${result.request.status}.`,
    request: result.request,
  });
});

apiRouter.post('/emergency/requests/:id/create-procurement', (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const requestedQuantity =
    body.requestedQuantity !== undefined ? Number(body.requestedQuantity) : undefined;
  const result = createProcurementFromEmergency(req.params.id, {
    requestedQuantity,
    notes: typeof body.notes === 'string' ? body.notes : undefined,
    actor: typeof body.actor === 'string' ? body.actor : undefined,
  });

  if (result.error || !result.order || !result.request) {
    res.status(result.statusCode ?? 400).json({ error: result.error });
    return;
  }

  res.status(201).json({
    message: `Created Stage 9 external supply procurement request ${result.order.id} for ${result.order.requestedQuantity} ${result.order.unit} from ${result.order.externalFacilityName}. Inventory updates only after Stage 9 receipt.`,
    order: result.order,
    request: result.request,
  });
});

