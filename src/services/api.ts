import type {
  AiInsightsReport,
  AiQuestionAnswer,
  CityAvailabilityResult,
  CountryAdminSchema,
  EmergencyAutomationConfig,
  EmergencyContactChannel,
  EmergencyProviderStatus,
  EmergencyRequestRecord,
  ExpiryAssessment,
  ExpiryStatus,
  HospitalDataStatus,
  HospitalSummary,
  HospitalType,
  LocationFilterParams,
  MedicineInventoryItem,
  NearbyFacilitiesResult,
  NearbyFacilityCategory,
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
} from '../types/inventory';

export interface AiAnalysisScopePayload extends LocationFilterParams {
  hospitalId?: string;
  countryName?: string;
  admin1Name?: string;
  admin2Name?: string;
}

export interface HospitalWithStats extends HospitalSummary {
  medicineRecordCount: number;
  totalUnits: number;
  lowStockCount: number;
}

export interface HospitalsApiResponse {
  isDemonstrationData: boolean;
  dataMode: string;
  disclaimer: string;
  count: number;
  totalRegisteredCount?: number;
  hospitals: HospitalWithStats[];
}

export interface NetworkSummary {
  totalHospitals: number;
  totalRecords: number;
  totalUnitsInStock: number;
  belowMinimumCount: number;
  lowStockCount: number;
  normalStockCount: number;
  surplusStockCount: number;
}

export interface InventoryApiResponse {
  isDemonstrationData: boolean;
  dataMode: string;
  disclaimer: string;
  count: number;
  summary: NetworkSummary;
  items: MedicineInventoryItem[];
}

export interface UpdateStockApiResponse {
  isDemonstrationData: boolean;
  dataMode: string;
  message: string;
  item: MedicineInventoryItem;
  summary: NetworkSummary;
}

export interface StockoutSummary {
  totalEvaluated: number;
  criticalCount: number;
  highRiskCount: number;
  warningCount: number;
  safeCount: number;
  atRiskCount: number;
}

export interface StockoutApiResponse {
  isDemonstrationData: boolean;
  dataMode: string;
  disclaimer: string;
  count: number;
  summary: StockoutSummary;
  predictions: StockoutPrediction[];
}

export interface ExpirySummary {
  totalEvaluated: number;
  expiredCount: number;
  criticalCount: number;
  highRiskCount: number;
  warningCount: number;
  safeCount: number;
  invalidDateCount: number;
  atRiskBatchCount: number;
  expiredUnits: number;
  atRiskUnits: number;
  safeUnits: number;
}

export interface ExpiryApiResponse {
  isDemonstrationData: boolean;
  dataMode: string;
  disclaimer: string;
  evaluatedDate: string;
  count: number;
  summary: ExpirySummary;
  assessments: ExpiryAssessment[];
}

export interface CountryOption {
  isoCode: string;
  name: string;
  latitude: number;
  longitude: number;
  schema: CountryAdminSchema;
}

export interface AdminDivisionOption {
  isoCode: string;
  name: string;
  rawName: string;
  countryCode: string;
  latitude: number | null;
  longitude: number | null;
}

export interface SubDivisionOption {
  code: string;
  name: string;
  rawName: string;
  countryCode: string;
  admin1Code: string;
  admin1Name: string;
  latitude: number | null;
  longitude: number | null;
}

export interface CityOption {
  name: string;
  rawName: string;
  countryCode: string;
  stateCode: string;
  admin2Name?: string;
  latitude: number | null;
  longitude: number | null;
}

export interface MedicineCatalogItem {
  medicineName: string;
  strength: string;
  dosageForm: string;
  category: string;
  unit: string;
}

export interface RedistributionSummary {
  radiusKm: number | null;
  isGlobalRadius: boolean;
  totalSurplusHospitals: number;
  totalShortageHospitals: number;
  recommendedTransfers: number;
  totalTransferableUnits: number;
  unresolvedShortageCount: number;
}

export interface RedistributionDataSources {
  globalLocationDataset: string;
  registeredHospitalsCount: number;
  nearbyRealFacilitySearchConnected: boolean;
  nearbyRealFacilitySearchNote: string;
}

export interface RedistributionApiResponse {
  isDemonstrationData: boolean;
  dataMode: string;
  disclaimer: string;
  summary: RedistributionSummary;
  medicineCatalog: string[];
  dataSources: RedistributionDataSources;
  recommendations: RedistributionRecommendation[];
  unresolvedShortages: UnresolvedShortage[];
  transferHistory: TransferHistoryRecord[];
}

export interface ConfirmTransferApiResponse {
  isDemonstrationData: boolean;
  message: string;
  transferRecord: TransferHistoryRecord;
  recommendation: RedistributionRecommendation;
  transferHistory: TransferHistoryRecord[];
}

export interface ProcurementSummary {
  totalRecommendations: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  totalRequiredUnits: number;
  estimatedBudget: number | null;
  budgetStatus: string;
  pendingRequestsCount: number;
  orderedItemsCount: number;
  receivedItemsCount: number;
}

export interface ProcurementApiResponse {
  isDemonstrationData: boolean;
  dataMode: string;
  disclaimer: string;
  summary: ProcurementSummary;
  recommendations: ProcurementPlanItem[];
  orders: ProcurementOrderRecord[];
}

export interface AiStatusResponse {
  configured: boolean;
  model: string;
  suggestedQuestions: string[];
}

async function handleApiResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const errData = (await response.json()) as { error?: string };
      if (errData.error) {
        message = errData.error;
      }
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

function appendLocationQuery(
  query: URLSearchParams,
  loc?: LocationFilterParams
): void {
  if (!loc) return;
  if (loc.countryCode && loc.countryCode !== 'all') {
    query.set('countryCode', loc.countryCode);
  }
  if (loc.admin1 && loc.admin1 !== 'all') {
    query.set('admin1', loc.admin1);
  }
  if (loc.admin2 && loc.admin2 !== 'all') {
    query.set('admin2', loc.admin2);
  }
  if (loc.city && loc.city !== 'all') {
    query.set('city', loc.city);
  }
  if (loc.locality && loc.locality !== 'all') {
    query.set('locality', loc.locality);
  }
}

export async function fetchHospitals(
  params?: LocationFilterParams
): Promise<HospitalsApiResponse> {
  const query = new URLSearchParams();
  appendLocationQuery(query, params);
  const qs = query.toString();
  const response = await fetch(qs ? `/api/hospitals?${qs}` : '/api/hospitals');
  return handleApiResponse<HospitalsApiResponse>(response);
}

export async function fetchInventory(
  params?: LocationFilterParams & {
    hospitalId?: string;
    search?: string;
    status?: 'all' | StockStatus;
  }
): Promise<InventoryApiResponse> {
  const query = new URLSearchParams();
  appendLocationQuery(query, params);
  if (params?.hospitalId && params.hospitalId !== 'all') {
    query.set('hospitalId', params.hospitalId);
  }
  if (params?.search && params.search.trim().length > 0) {
    query.set('search', params.search.trim());
  }
  if (params?.status && params.status !== 'all') {
    query.set('status', params.status);
  }

  const queryString = query.toString();
  const url = queryString ? `/api/inventory?${queryString}` : '/api/inventory';

  const response = await fetch(url);
  return handleApiResponse<InventoryApiResponse>(response);
}

export async function createInventoryBatchApi(payload: {
  hospitalId: string;
  medicineName: string;
  strength?: string;
  dosageForm?: string;
  category?: string;
  unit?: string;
  batchNumber?: string;
  availableStock: number;
  minimumStockLevel: number;
  dailyConsumption?: number;
  expiryDate?: string;
  unitCost?: number;
  supplier?: string;
}): Promise<{
  isDemonstrationData: boolean;
  message: string;
  item: MedicineInventoryItem;
  summary: NetworkSummary;
}> {
  const response = await fetch('/api/inventory', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleApiResponse<{
    isDemonstrationData: boolean;
    message: string;
    item: MedicineInventoryItem;
    summary: NetworkSummary;
  }>(response);
}

export async function updateMedicineStock(
  id: string,
  availableStock: number
): Promise<UpdateStockApiResponse> {
  const response = await fetch(`/api/inventory/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ availableStock }),
  });
  return handleApiResponse<UpdateStockApiResponse>(response);
}

export async function fetchStockoutPredictions(
  params?: LocationFilterParams & {
    hospitalId?: string;
    riskLevel?: 'all' | StockRiskLevel;
    search?: string;
  }
): Promise<StockoutApiResponse> {
  const query = new URLSearchParams();
  appendLocationQuery(query, params);
  if (params?.hospitalId && params.hospitalId !== 'all') {
    query.set('hospitalId', params.hospitalId);
  }
  if (params?.riskLevel && params.riskLevel !== 'all') {
    query.set('riskLevel', params.riskLevel);
  }
  if (params?.search && params.search.trim().length > 0) {
    query.set('search', params.search.trim());
  }

  const queryString = query.toString();
  const url = queryString
    ? `/api/predictions/stockout?${queryString}`
    : '/api/predictions/stockout';

  const response = await fetch(url);
  return handleApiResponse<StockoutApiResponse>(response);
}

export async function fetchExpiryAnalysis(
  params?: LocationFilterParams & {
    hospitalId?: string;
    status?: 'all' | ExpiryStatus;
    search?: string;
  }
): Promise<ExpiryApiResponse> {
  const query = new URLSearchParams();
  appendLocationQuery(query, params);
  if (params?.hospitalId && params.hospitalId !== 'all') {
    query.set('hospitalId', params.hospitalId);
  }
  if (params?.status && params.status !== 'all') {
    query.set('status', params.status);
  }
  if (params?.search && params.search.trim().length > 0) {
    query.set('search', params.search.trim());
  }

  const queryString = query.toString();
  const url = queryString ? `/api/expiry?${queryString}` : '/api/expiry';

  const response = await fetch(url);
  return handleApiResponse<ExpiryApiResponse>(response);
}

export async function fetchLocationCountries(search?: string): Promise<{
  isGlobalDataset: boolean;
  datasetSource: string;
  count: number;
  countries: CountryOption[];
}> {
  const query = new URLSearchParams();
  if (search && search.trim()) query.set('search', search.trim());
  const qs = query.toString();
  const response = await fetch(qs ? `/api/locations/countries?${qs}` : '/api/locations/countries');
  return handleApiResponse<{
    isGlobalDataset: boolean;
    datasetSource: string;
    count: number;
    countries: CountryOption[];
  }>(response);
}

export async function fetchLocationDivisions(
  countryCode: string,
  admin1?: string,
  admin2?: string,
  search?: string
): Promise<{
  isGlobalDataset: boolean;
  schema: CountryAdminSchema;
  divisions: AdminDivisionOption[];
  subDivisions: SubDivisionOption[];
  cities: CityOption[];
  totalCityCount: number;
}> {
  const query = new URLSearchParams({ countryCode });
  if (admin1) query.set('admin1', admin1);
  if (admin2) query.set('admin2', admin2);
  if (search && search.trim()) query.set('search', search.trim());

  const response = await fetch(`/api/locations/divisions?${query.toString()}`);
  return handleApiResponse<{
    isGlobalDataset: boolean;
    schema: CountryAdminSchema;
    divisions: AdminDivisionOption[];
    subDivisions: SubDivisionOption[];
    cities: CityOption[];
    totalCityCount: number;
  }>(response);
}

export async function fetchLocationSubDivisions(
  countryCode: string,
  admin1: string,
  search?: string
): Promise<{
  isGlobalDataset: boolean;
  countryCode: string;
  admin1: AdminDivisionOption;
  count: number;
  subDivisions: SubDivisionOption[];
}> {
  const query = new URLSearchParams({ countryCode, admin1 });
  if (search && search.trim()) query.set('search', search.trim());
  const response = await fetch(`/api/locations/subdivisions?${query.toString()}`);
  return handleApiResponse<{
    isGlobalDataset: boolean;
    countryCode: string;
    admin1: AdminDivisionOption;
    count: number;
    subDivisions: SubDivisionOption[];
  }>(response);
}

export async function fetchLocationCities(params: {
  countryCode: string;
  admin1?: string;
  admin2?: string;
  search?: string;
  limit?: number;
}): Promise<{
  isGlobalDataset: boolean;
  schema: CountryAdminSchema;
  totalCount: number;
  count: number;
  cities: CityOption[];
}> {
  const query = new URLSearchParams({ countryCode: params.countryCode });
  if (params.admin1) query.set('admin1', params.admin1);
  if (params.admin2) query.set('admin2', params.admin2);
  if (params.search && params.search.trim()) query.set('search', params.search.trim());
  if (params.limit) query.set('limit', String(params.limit));

  const response = await fetch(`/api/locations/cities?${query.toString()}`);
  return handleApiResponse<{
    isGlobalDataset: boolean;
    schema: CountryAdminSchema;
    totalCount: number;
    count: number;
    cities: CityOption[];
  }>(response);
}

export async function fetchLocationLocalities(
  params?: LocationFilterParams
): Promise<{
  isGlobalDataset: boolean;
  count: number;
  localities: string[];
}> {
  const query = new URLSearchParams();
  appendLocationQuery(query, params);
  const qs = query.toString();
  const response = await fetch(
    qs ? `/api/locations/localities?${qs}` : '/api/locations/localities'
  );
  return handleApiResponse<{
    isGlobalDataset: boolean;
    count: number;
    localities: string[];
  }>(response);
}

export async function fetchMedicineCatalog(
  params?: LocationFilterParams & { hospitalId?: string }
): Promise<{
  count: number;
  medicines: MedicineCatalogItem[];
}> {
  const query = new URLSearchParams();
  appendLocationQuery(query, params);
  if (params?.hospitalId && params.hospitalId !== 'all') {
    query.set('hospitalId', params.hospitalId);
  }
  const qs = query.toString();
  const response = await fetch(qs ? `/api/medicines?${qs}` : '/api/medicines');
  return handleApiResponse<{ count: number; medicines: MedicineCatalogItem[] }>(response);
}

export async function updateHospitalLocation(
  hospitalId: string,
  payload: {
    countryCode: string;
    admin1Code?: string;
    admin1Name: string;
    admin2Name: string;
    city: string;
    locality: string;
    postalCode: string;
    fullAddress?: string;
    latitude: number;
    longitude: number;
    locationSource: 'Simulated Demonstration Location' | 'Dataset Coordinates';
  }
): Promise<{ message: string; hospital: HospitalSummary }> {
  const response = await fetch(
    `/api/hospitals/${encodeURIComponent(hospitalId)}/location`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return handleApiResponse<{ message: string; hospital: HospitalSummary }>(response);
}

export async function fetchRedistributionAnalysis(params?: {
  radiusKm?: string;
  country?: string;
  adminArea?: string;
  subAdminArea?: string;
  city?: string;
  locality?: string;
  medicine?: string;
  riskLevel?: 'all' | StockRiskLevel;
  hospitalId?: string;
  search?: string;
}): Promise<RedistributionApiResponse> {
  const query = new URLSearchParams();
  if (params?.radiusKm) query.set('radiusKm', params.radiusKm);
  if (params?.country && params.country !== 'all') query.set('country', params.country);
  if (params?.adminArea && params.adminArea !== 'all') query.set('adminArea', params.adminArea);
  if (params?.subAdminArea && params.subAdminArea !== 'all') {
    query.set('subAdminArea', params.subAdminArea);
  }
  if (params?.city && params.city !== 'all') query.set('city', params.city);
  if (params?.locality && params.locality !== 'all') query.set('locality', params.locality);
  if (params?.medicine && params.medicine !== 'all') query.set('medicine', params.medicine);
  if (params?.riskLevel && params.riskLevel !== 'all') query.set('riskLevel', params.riskLevel);
  if (params?.hospitalId && params.hospitalId !== 'all') query.set('hospitalId', params.hospitalId);
  if (params?.search && params.search.trim().length > 0) {
    query.set('search', params.search.trim());
  }

  const queryString = query.toString();
  const url = queryString ? `/api/redistribution?${queryString}` : '/api/redistribution';
  const response = await fetch(url);
  return handleApiResponse<RedistributionApiResponse>(response);
}

export async function confirmRedistributionTransfer(
  recommendationId: string,
  radiusKm: string
): Promise<ConfirmTransferApiResponse> {
  const response = await fetch('/api/redistribution/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recommendationId, radiusKm }),
  });
  return handleApiResponse<ConfirmTransferApiResponse>(response);
}

export async function registerHospitalApi(payload: {
  name: string;
  bedCapacity: number;
  hospitalType: HospitalType;
  dataStatus: HospitalDataStatus;
  countryCode: string;
  admin1Code?: string;
  admin1Name: string;
  admin2Name: string;
  city: string;
  locality: string;
  postalCode: string;
  fullAddress?: string;
  latitude: number;
  longitude: number;
  locationSource: 'Simulated Demonstration Location' | 'Dataset Coordinates';
}): Promise<{ message: string; hospital: HospitalSummary }> {
  const response = await fetch('/api/hospitals', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleApiResponse<{ message: string; hospital: HospitalSummary }>(response);
}

export async function updateHospitalDetailsApi(
  hospitalId: string,
  payload: {
    name?: string;
    bedCapacity?: number;
    hospitalType?: HospitalType;
    dataStatus?: HospitalDataStatus;
    countryCode?: string;
    admin1Code?: string;
    admin1Name?: string;
    admin2Name?: string;
    city?: string;
    locality?: string;
    postalCode?: string;
    fullAddress?: string;
    latitude?: number;
    longitude?: number;
    locationSource?: 'Simulated Demonstration Location' | 'Dataset Coordinates';
  }
): Promise<{ message: string; hospital: HospitalSummary }> {
  const response = await fetch(`/api/hospitals/${encodeURIComponent(hospitalId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleApiResponse<{ message: string; hospital: HospitalSummary }>(response);
}

export async function fetchCityAvailability(params: {
  countryCode: string;
  admin1?: string;
  admin2?: string;
  city?: string;
}): Promise<{ availability: CityAvailabilityResult }> {
  const query = new URLSearchParams({ countryCode: params.countryCode });
  if (params.admin1 && params.admin1 !== 'all') query.set('admin1', params.admin1);
  if (params.admin2 && params.admin2 !== 'all') query.set('admin2', params.admin2);
  if (params.city && params.city !== 'all') query.set('city', params.city);
  const response = await fetch(`/api/locations/availability?${query.toString()}`);
  return handleApiResponse<{ availability: CityAvailabilityResult }>(response);
}

export async function fetchNearbyFacilities(params: {
  countryCode?: string;
  admin1?: string;
  admin2?: string;
  city?: string;
  centerLat?: number;
  centerLng?: number;
  radiusKm?: number;
  category?: string;
}): Promise<NearbyFacilitiesResult> {
  const query = new URLSearchParams();
  if (params.countryCode && params.countryCode !== 'all') {
    query.set('countryCode', params.countryCode);
  }
  if (params.admin1 && params.admin1 !== 'all') query.set('admin1', params.admin1);
  if (params.admin2 && params.admin2 !== 'all') query.set('admin2', params.admin2);
  if (params.city && params.city !== 'all') query.set('city', params.city);
  if (typeof params.centerLat === 'number' && Number.isFinite(params.centerLat)) {
    query.set('centerLat', String(params.centerLat));
  }
  if (typeof params.centerLng === 'number' && Number.isFinite(params.centerLng)) {
    query.set('centerLng', String(params.centerLng));
  }
  if (params.radiusKm) query.set('radiusKm', String(params.radiusKm));
  if (params.category && params.category !== 'all') query.set('category', params.category);
  const response = await fetch(`/api/facilities/nearby?${query.toString()}`);
  return handleApiResponse<NearbyFacilitiesResult>(response);
}

export async function fetchProcurementPlan(
  params?: LocationFilterParams & {
    hospitalId?: string;
    priority?: 'all' | ProcurementPriority;
    status?: 'all' | ProcurementWorkflowStatus;
    search?: string;
    includeZeroNeed?: boolean;
  }
): Promise<ProcurementApiResponse> {
  const query = new URLSearchParams();
  appendLocationQuery(query, params);
  if (params?.hospitalId && params.hospitalId !== 'all') {
    query.set('hospitalId', params.hospitalId);
  }
  if (params?.priority && params.priority !== 'all') {
    query.set('priority', params.priority);
  }
  if (params?.status && params.status !== 'all') {
    query.set('status', params.status);
  }
  if (params?.search && params.search.trim().length > 0) {
    query.set('search', params.search.trim());
  }
  if (params?.includeZeroNeed) {
    query.set('includeZeroNeed', 'true');
  }
  const qs = query.toString();
  const response = await fetch(qs ? `/api/procurement?${qs}` : '/api/procurement');
  return handleApiResponse<ProcurementApiResponse>(response);
}

export async function createProcurementRequestApi(payload: {
  itemId: string;
  requestedQuantity?: number;
  notes?: string;
}): Promise<{ message: string; order: ProcurementOrderRecord }> {
  const response = await fetch('/api/procurement/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleApiResponse<{ message: string; order: ProcurementOrderRecord }>(response);
}

export async function approveProcurementOrderApi(
  orderId: string,
  payload?: { approvedQuantity?: number; notes?: string }
): Promise<{ message: string; order: ProcurementOrderRecord }> {
  const response = await fetch(`/api/procurement/orders/${encodeURIComponent(orderId)}/approve`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload ?? {}),
  });
  return handleApiResponse<{ message: string; order: ProcurementOrderRecord }>(response);
}

export async function rejectProcurementOrderApi(
  orderId: string,
  notes?: string
): Promise<{ message: string; order: ProcurementOrderRecord }> {
  const response = await fetch(`/api/procurement/orders/${encodeURIComponent(orderId)}/reject`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ notes }),
  });
  return handleApiResponse<{ message: string; order: ProcurementOrderRecord }>(response);
}

export async function placeProcurementOrderApi(
  orderId: string
): Promise<{ message: string; order: ProcurementOrderRecord }> {
  const response = await fetch(`/api/procurement/orders/${encodeURIComponent(orderId)}/place`, {
    method: 'PATCH',
  });
  return handleApiResponse<{ message: string; order: ProcurementOrderRecord }>(response);
}

export async function receiveProcurementOrderApi(
  orderId: string,
  receivedQuantity?: number
): Promise<{
  message: string;
  order: ProcurementOrderRecord;
  stockChange?: { before: number; after: number };
}> {
  const response = await fetch(`/api/procurement/orders/${encodeURIComponent(orderId)}/receive`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ receivedQuantity }),
  });
  return handleApiResponse<{
    message: string;
    order: ProcurementOrderRecord;
    stockChange?: { before: number; after: number };
  }>(response);
}

export async function fetchAiStatus(): Promise<AiStatusResponse> {
  const response = await fetch('/api/ai/status');
  return handleApiResponse<AiStatusResponse>(response);
}

export async function generateAiInsightsApi(
  scope?: AiAnalysisScopePayload
): Promise<{ report: AiInsightsReport }> {
  const response = await fetch('/api/ai/insights', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope: scope ?? {} }),
  });
  return handleApiResponse<{ report: AiInsightsReport }>(response);
}

export async function askAiQuestionApi(
  question: string,
  scope?: AiAnalysisScopePayload
): Promise<{ answer: AiQuestionAnswer }> {
  const response = await fetch('/api/ai/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, scope: scope ?? {} }),
  });
  return handleApiResponse<{ answer: AiQuestionAnswer }>(response);
}

export interface EmergencyShortageSummaryItem {
  itemId: string;
  hospitalId: string;
  hospitalName: string;
  hospitalCity: string;
  hospitalCountryCode: string;
  hospitalCountryName: string;
  latitude: number;
  longitude: number;
  medicineName: string;
  strength: string;
  dosageForm: string;
  unit: string;
  availableStock: number;
  usableStock: number;
  minimumStockLevel: number;
  calculatedDailyAvg: number;
  estimatedDaysRemaining: number | null;
  riskLevel: 'Critical' | 'High Risk';
  recommendedEmergencyQuantity: number;
  stage8SurplusMatches: RedistributionRecommendation[];
  activeEmergencyRequestCount: number;
}

export async function fetchEmergencyShortages(
  params?: LocationFilterParams & { hospitalId?: string }
): Promise<{
  isDemonstrationData: boolean;
  count: number;
  shortages: EmergencyShortageSummaryItem[];
}> {
  const query = new URLSearchParams();
  appendLocationQuery(query, params);
  if (params?.hospitalId && params.hospitalId !== 'all') {
    query.set('hospitalId', params.hospitalId);
  }
  const qs = query.toString();
  const response = await fetch(
    qs ? `/api/emergency/shortages?${qs}` : '/api/emergency/shortages'
  );
  return handleApiResponse<{
    isDemonstrationData: boolean;
    count: number;
    shortages: EmergencyShortageSummaryItem[];
  }>(response);
}

export async function fetchEmergencyProviders(): Promise<EmergencyProviderStatus> {
  const response = await fetch('/api/emergency/providers');
  return handleApiResponse<EmergencyProviderStatus>(response);
}

export async function fetchEmergencyConfig(): Promise<{
  config: EmergencyAutomationConfig;
}> {
  const response = await fetch('/api/emergency/config');
  return handleApiResponse<{ config: EmergencyAutomationConfig }>(response);
}

export async function updateEmergencyConfigApi(
  patch: Partial<EmergencyAutomationConfig>
): Promise<{ message: string; config: EmergencyAutomationConfig }> {
  const response = await fetch('/api/emergency/config', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return handleApiResponse<{ message: string; config: EmergencyAutomationConfig }>(response);
}

export async function fetchEmergencyRequests(
  params?: LocationFilterParams & { hospitalId?: string }
): Promise<{
  count: number;
  requests: EmergencyRequestRecord[];
}> {
  const query = new URLSearchParams();
  appendLocationQuery(query, params);
  if (params?.hospitalId && params.hospitalId !== 'all') {
    query.set('hospitalId', params.hospitalId);
  }
  const qs = query.toString();
  const response = await fetch(
    qs ? `/api/emergency/requests?${qs}` : '/api/emergency/requests'
  );
  return handleApiResponse<{ count: number; requests: EmergencyRequestRecord[] }>(
    response
  );
}

export async function createEmergencyRequestApi(payload: {
  itemId: string;
  targetFacilityId: string;
  targetFacilityName: string;
  targetFacilityType: NearbyFacilityCategory;
  targetFacilityRecordType: 'SmartMed Network Hospital' | 'External Facility';
  targetFacilityAddress: string;
  targetFacilityDistanceKm: number;
  targetFacilityPhone?: string;
  targetFacilityEmail?: string;
  contactMethod?: EmergencyContactChannel | 'manual-review';
  mode?: 'Manual Confirmation' | 'Pre-authorized Automatic';
  requiredQuantity?: number;
  preparedMessage?: string;
}): Promise<{ message: string; request: EmergencyRequestRecord }> {
  const response = await fetch('/api/emergency/requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleApiResponse<{ message: string; request: EmergencyRequestRecord }>(
    response
  );
}

export async function logManualEmergencyContactApi(
  requestId: string,
  channel: EmergencyContactChannel,
  note?: string
): Promise<{ message: string; request: EmergencyRequestRecord }> {
  const response = await fetch(
    `/api/emergency/requests/${encodeURIComponent(requestId)}/manual-contact`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel, note }),
    }
  );
  return handleApiResponse<{ message: string; request: EmergencyRequestRecord }>(
    response
  );
}

export async function sendAutomatedEmergencyMessageApi(
  requestId: string,
  channel: 'whatsapp' | 'email' | 'sms'
): Promise<{
  ok: boolean;
  message?: string;
  error?: string;
  errorCode?: string;
  requiredEnvVars?: string[];
  manualFallbackSupported?: boolean;
  request?: EmergencyRequestRecord;
}> {
  const response = await fetch(
    `/api/emergency/requests/${encodeURIComponent(requestId)}/send-auto`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel }),
    }
  );
  const data = (await response.json()) as {
    message?: string;
    error?: string;
    errorCode?: string;
    requiredEnvVars?: string[];
    manualFallbackSupported?: boolean;
    request?: EmergencyRequestRecord;
  };
  return {
    ok: response.ok,
    ...data,
  };
}

export async function recordEmergencyResponseApi(
  requestId: string,
  payload: {
    outcome: 'Availability Confirmed' | 'Unavailable';
    confirmedAvailableQuantity?: number;
    confirmedExpiryDate?: string;
    confirmedUnitPrice?: number;
    note?: string;
  }
): Promise<{ message: string; request: EmergencyRequestRecord }> {
  const response = await fetch(
    `/api/emergency/requests/${encodeURIComponent(requestId)}/response`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return handleApiResponse<{ message: string; request: EmergencyRequestRecord }>(
    response
  );
}

export async function closeEmergencyRequestApi(
  requestId: string,
  status: 'Completed' | 'Rejected',
  note?: string
): Promise<{ message: string; request: EmergencyRequestRecord }> {
  const response = await fetch(
    `/api/emergency/requests/${encodeURIComponent(requestId)}/close`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, note }),
    }
  );
  return handleApiResponse<{ message: string; request: EmergencyRequestRecord }>(
    response
  );
}

export async function createProcurementFromEmergencyApi(
  requestId: string,
  payload?: { requestedQuantity?: number; notes?: string }
): Promise<{
  message: string;
  order: ProcurementOrderRecord;
  request: EmergencyRequestRecord;
}> {
  const response = await fetch(
    `/api/emergency/requests/${encodeURIComponent(requestId)}/create-procurement`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload ?? {}),
    }
  );
  return handleApiResponse<{
    message: string;
    order: ProcurementOrderRecord;
    request: EmergencyRequestRecord;
  }>(response);
}

