/**
 * Shared TypeScript interfaces defining the core data structures
 * used across the SmartMed AI frontend and backend.
 */

export interface ConsumptionRecord {
  date: string;
  unitsUsed: number;
}

export type StockStatus = 'Low Stock' | 'Normal Stock' | 'Surplus Stock';

export interface CountryLocationLevel {
  key: 'country' | 'admin1' | 'admin2' | 'city';
  label: string;
}

export interface CountryAdminSchema {
  countryCode: string;
  countryName: string;
  hasAdmin1Divisions: boolean;
  hasAdmin2Divisions: boolean;
  admin1Label: string;
  admin2Label: string | null;
  cityLabel: string;
  localityLabel: string;
  postalCodeLabel: string;
  levels: CountryLocationLevel[];
}

export interface HospitalLocation {
  countryCode: string;
  countryName: string;
  admin1Code?: string;
  admin1Label: string;
  admin1Name: string;
  admin2Label: string | null;
  admin2Name: string;
  city: string;
  locality: string;
  postalCode: string;
  fullAddress: string;
  latitude: number;
  longitude: number;
  locationSource: 'Simulated Demonstration Location' | 'Dataset Coordinates';
}

export interface LocationFilterParams {
  countryCode?: string;
  admin1?: string;
  admin2?: string;
  city?: string;
  locality?: string;
}

export interface ActiveLocationContext {
  countryCode: string;
  countryName: string;
  admin1Code: string;
  admin1Name: string;
  admin2Name: string;
  city: string;
  locality: string;
  latitude: number | null;
  longitude: number | null;
}

export interface MedicineInventoryItem {
  id: string;
  batchNumber: string;
  hospitalId: string;
  hospitalName: string;
  medicineName: string;
  strength: string;
  dosageForm: string;
  category: string;
  unit: string;
  availableStock: number;
  minimumStockLevel: number;
  dailyConsumption: number;
  expiryDate: string;
  unitCost: number;
  supplier: string;
  lastUpdated: string;
  stockStatus?: StockStatus;
  historicalConsumption: ConsumptionRecord[];
}

export type HospitalType =
  | 'General Hospital'
  | 'Regional Medical Center'
  | 'Community Hospital'
  | 'Memorial Clinic'
  | 'Specialty Care Center'
  | 'Teaching Hospital'
  | 'Emergency & Trauma Center';

export type HospitalDataStatus = 'Simulated Demo Data' | 'Verified Real Data';

export interface HospitalSummary {
  id: string;
  name: string;
  city: string;
  bedCapacity: number;
  hospitalType: HospitalType;
  dataStatus: HospitalDataStatus;
  location: HospitalLocation;
}

export type CityHospitalAvailabilityStatus =
  | 'AVAILABLE'
  | 'NOT AVAILABLE'
  | 'DATA UNAVAILABLE';

export interface CityAvailabilityResult {
  city: string;
  countryCode: string;
  countryName: string;
  admin1Name: string;
  admin2Name: string;
  status: CityHospitalAvailabilityStatus;
  statusReason: string;
  registeredHospitalCount: number;
  registeredHospitals: Array<{
    id: string;
    name: string;
    hospitalType: HospitalType;
    dataStatus: HospitalDataStatus;
    city: string;
    locality: string;
  }>;
}

export type NearbyFacilityCategory =
  | 'hospital'
  | 'clinic'
  | 'pharmacy'
  | 'wholesaler'
  | 'distributor'
  | 'warehouse';

export type MedicineAvailabilityStatus =
  | 'Stock Confirmed'
  | 'Awaiting Confirmation'
  | 'Stock Unavailable'
  | 'Stock Data Unavailable';

export type ContactAvailabilityLevel =
  | 'Verified Contact Info'
  | 'Partial Contact Info'
  | 'Contact Info Unavailable';

export interface DiscoveredFacilityRecord {
  id: string;
  externalProviderId: string;
  recordType: 'SmartMed Network Hospital' | 'External Facility';
  name: string;
  facilityType: NearbyFacilityCategory;
  country: string;
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  distanceKm: number;
  phone: string;
  email: string;
  website: string;
  hasPhone: boolean;
  hasEmail: boolean;
  hasWhatsAppCandidate: boolean;
  contactAvailability: ContactAvailabilityLevel;
  availabilityStatus: MedicineAvailabilityStatus;
  dataSource: string;
  hospitalId?: string;
  hospitalDataStatus?: HospitalDataStatus;
}

export type NearbyRealFacility = DiscoveredFacilityRecord;

export interface NearbyFacilitiesResult {
  status: 'AVAILABLE' | 'NOT_FOUND' | 'DATA UNAVAILABLE';
  radiusKm: number;
  provider: string;
  searchMode: 'location' | 'map-area';
  centerLatitude: number | null;
  centerLongitude: number | null;
  note: string;
  networkHospitals: DiscoveredFacilityRecord[];
  externalFacilities: DiscoveredFacilityRecord[];
  facilities: DiscoveredFacilityRecord[];
}

export type StockRiskLevel = 'Critical' | 'High Risk' | 'Warning' | 'Safe';

export interface StockoutPrediction {
  itemId: string;
  batchNumber: string;
  hospitalId: string;
  hospitalName: string;
  medicineName: string;
  strength: string;
  dosageForm: string;
  category: string;
  unit: string;
  availableStock: number;
  minimumStockLevel: number;
  calculatedDailyAvg: number;
  consumptionDataSource:
    | '7-Day Historical Consumption'
    | 'Estimated Daily Rate'
    | 'Data Unavailable';
  estimatedDaysRemaining: number | null;
  riskLevel: StockRiskLevel;
  lastUpdated: string;
  explanation: string;
}

export type ExpiryStatus =
  | 'Expired'
  | 'Critical'
  | 'High Risk'
  | 'Warning'
  | 'Safe'
  | 'Invalid Date';

export interface ExpiryAssessment {
  itemId: string;
  batchNumber: string;
  hospitalId: string;
  hospitalName: string;
  medicineName: string;
  strength: string;
  dosageForm: string;
  category: string;
  unit: string;
  availableStock: number;
  dailyConsumption: number;
  expiryDate: string;
  daysUntilExpiry: number | null;
  status: ExpiryStatus;
  supplier: string;
  lastUpdated: string;
  estimatedUnusedBeforeExpiry: number;
  recommendedAction: string;
}

export interface RedistributionRecommendation {
  id: string;
  medicineName: string;
  medicineStrength: string;
  dosageForm: string;
  unit: string;
  sourceItemId: string;
  sourceHospitalId: string;
  sourceHospitalName: string;
  sourceLocationLabel: string;
  sourceCountryCode: string;
  sourceCountryName: string;
  sourceAdminArea: string;
  sourceCity: string;
  sourceLocality: string;
  targetItemId: string;
  targetHospitalId: string;
  targetHospitalName: string;
  targetLocationLabel: string;
  targetCountryCode: string;
  targetCountryName: string;
  targetAdminArea: string;
  targetCity: string;
  targetLocality: string;
  distanceKm: number;
  distanceSource: 'Simulated Coordinates' | 'Dataset Coordinates';
  isSameCity: boolean;
  isSameCountry: boolean;
  donorAvailableStock: number;
  donorSafetyStock: number;
  donorTransferableSurplus: number;
  donorStockAfterTransfer: number;
  receivingCurrentStock: number;
  receivingMinimumLevel: number;
  receivingRequiredQuantity: number;
  receivingStockAfterTransfer: number;
  receivingRiskLevel: StockRiskLevel;
  recommendedQuantity: number;
  sourceExpiryDate: string;
  sourceDaysUntilExpiry: number | null;
  expirySuitability: string;
  priority: 'Critical' | 'High' | 'Medium';
  status: 'Recommended' | 'Confirmed';
  donorSelectionReason: string;
  receivingNeedReason: string;
  reason: string;
}

export interface UnresolvedShortage {
  itemId: string;
  hospitalId: string;
  hospitalName: string;
  locationLabel: string;
  medicineName: string;
  medicineStrength: string;
  unit: string;
  availableStock: number;
  minimumStockLevel: number;
  requiredQuantity: number;
  riskLevel: StockRiskLevel;
  nearestExcludedDonorDistanceKm: number | null;
  reason: string;
}

export interface TransferHistoryRecord {
  id: string;
  recommendationId: string;
  medicineName: string;
  medicineStrength: string;
  unit: string;
  sourceHospitalId: string;
  sourceHospitalName: string;
  sourceLocationLabel: string;
  targetHospitalId: string;
  targetHospitalName: string;
  targetLocationLabel: string;
  quantity: number;
  distanceKm: number;
  donorStockBefore: number;
  donorStockAfter: number;
  receivingStockBefore: number;
  receivingStockAfter: number;
  transferredAt: string;
  status: 'Confirmed (Simulated)';
}

export type ProcurementPriority = 'Critical' | 'High' | 'Medium' | 'Low';

export type ProcurementWorkflowStatus =
  | 'Recommendation Generated'
  | 'Request Created'
  | 'Approved'
  | 'Rejected'
  | 'Order Placed'
  | 'Received';

export interface ProcurementPlanItem {
  itemId: string;
  hospitalId: string;
  hospitalName: string;
  hospitalDataStatus: HospitalDataStatus;
  countryCode: string;
  countryName: string;
  city: string;
  medicineName: string;
  strength: string;
  dosageForm: string;
  category: string;
  unit: string;
  rawAvailableStock: number;
  currentUsableStock: number;
  minimumStockLevel: number;
  calculatedDailyAvg: number;
  expectedDemand: number;
  safetyStock: number;
  requiredStock: number;
  confirmedIncomingTransfers: number;
  inTransitProcurementQty: number;
  confirmedIncomingQuantity: number;
  recommendedOrderQuantity: number;
  priority: ProcurementPriority;
  expiryConsiderations: string;
  redistributionCoverageNote: string;
  unitCost: number | null;
  estimatedCost: number | null;
  priceStatus: 'Simulated Demonstration Price' | 'Price Data Unavailable';
  priceLabel: string;
  workflowStatus: ProcurementWorkflowStatus;
  activeOrderId: string | null;
  reason: string;
}

export interface ProcurementOrderRecord {
  id: string;
  itemId: string;
  hospitalId: string;
  hospitalName: string;
  countryName: string;
  city: string;
  medicineName: string;
  strength: string;
  dosageForm: string;
  unit: string;
  requestedQuantity: number;
  approvedQuantity: number | null;
  receivedQuantity: number | null;
  priority: ProcurementPriority;
  unitCost: number | null;
  estimatedCost: number | null;
  priceStatus: 'Simulated Demonstration Price' | 'External Supplier Quote' | 'Price Data Unavailable';
  sourceType?: 'Standard Replenishment' | 'External Supplier Opportunity';
  externalFacilityId?: string;
  externalFacilityName?: string;
  emergencyRequestId?: string;
  status: ProcurementWorkflowStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
  orderedAt?: string;
  receivedAt?: string;
}

export interface AiInsightsReport {
  model: string;
  generatedAt: string;
  dataBasisNote: string;
  overallSummary: string;
  criticalAlerts: string[];
  inventoryInsights: string[];
  stockoutInsights: string[];
  expiryInsights: string[];
  redistributionInsights: string[];
  procurementInsights: string[];
  operationalObservations: string[];
  suggestedActions: string[];
}

export interface AiQuestionAnswer {
  model: string;
  generatedAt: string;
  question: string;
  answer: string;
  groundedFacts: string[];
  dataLimitations: string[];
}

export type EmergencyContactChannel = 'phone' | 'whatsapp' | 'email' | 'sms';

export type EmergencyRequestStatus =
  | 'Draft'
  | 'Awaiting Approval'
  | 'Sent'
  | 'Delivered'
  | 'Awaiting Response'
  | 'Availability Confirmed'
  | 'Unavailable'
  | 'Rejected'
  | 'Completed';

export interface EmergencyAutomationConfig {
  enabled: boolean;
  allowedPriorities: Array<'Critical' | 'High Risk'>;
  maxMessagesPerHour: number;
  maxFacilitiesPerShortage: number;
  cooldownMinutes: number;
  requireVerifiedContact: boolean;
  authorizedRoleLabel: string;
  updatedAt: string;
}

export interface EmergencyProviderStatus {
  whatsappConfigured: boolean;
  emailConfigured: boolean;
  smsConfigured: boolean;
  anyAutomatedProviderConfigured: boolean;
  providers: Array<{
    channel: 'whatsapp' | 'email' | 'sms';
    label: string;
    configured: boolean;
    requiredEnvVars: string[];
    manualFallbackSupported: boolean;
  }>;
}

export interface EmergencyContactAuditEntry {
  timestamp: string;
  actor: string;
  action: string;
  channel?: EmergencyContactChannel;
  detail: string;
}

export interface EmergencyRequestRecord {
  id: string;
  itemId: string;
  requestingHospitalId: string;
  requestingHospitalName: string;
  requestingHospitalCity: string;
  medicineName: string;
  strength: string;
  dosageForm: string;
  unit: string;
  requiredQuantity: number;
  priority: 'Critical' | 'High Risk';
  targetFacilityId: string;
  targetFacilityName: string;
  targetFacilityType: NearbyFacilityCategory;
  targetFacilityRecordType: 'SmartMed Network Hospital' | 'External Facility';
  targetFacilityAddress: string;
  targetFacilityDistanceKm: number;
  targetFacilityPhone: string;
  targetFacilityEmail: string;
  contactMethod: EmergencyContactChannel | 'manual-review';
  mode: 'Manual Confirmation' | 'Pre-authorized Automatic';
  preparedMessage: string;
  status: EmergencyRequestStatus;
  availabilityStatus: MedicineAvailabilityStatus;
  confirmedAvailableQuantity: number | null;
  confirmedExpiryDate: string | null;
  confirmedUnitPrice: number | null;
  providerMessageId: string | null;
  providerDeliveryConfirmed: boolean;
  providerNote: string;
  linkedProcurementOrderId: string | null;
  createdAt: string;
  updatedAt: string;
  sentAt?: string;
  respondedAt?: string;
  auditTrail: EmergencyContactAuditEntry[];
}
