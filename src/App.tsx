import { useCallback, useEffect, useMemo, useState } from 'react';
import { Sidebar, type NavSectionId } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { GlobalContextBar } from './components/layout/GlobalContextBar';
import { WorkspaceViews } from './components/views/WorkspaceViews';
import { UpdateStockModal } from './components/modals/UpdateStockModal';
import { TransferDetailsModal } from './components/modals/TransferDetailsModal';
import { HospitalFormModal } from './components/modals/HospitalFormModal';
import { AddInventoryBatchModal } from './components/modals/AddInventoryBatchModal';
import type { CascadingLocationSelection } from './components/ui/LocationCascadeSelector';
import {
  confirmRedistributionTransfer,
  fetchExpiryAnalysis,
  fetchHospitals,
  fetchInventory,
  fetchLocationLocalities,
  fetchProcurementPlan,
  fetchRedistributionAnalysis,
  fetchStockoutPredictions,
  updateMedicineStock,
  type AiAnalysisScopePayload,
  type ExpirySummary,
  type HospitalWithStats,
  type NetworkSummary,
  type ProcurementSummary,
  type RedistributionDataSources,
  type RedistributionSummary,
  type StockoutSummary,
} from './services/api';
import type {
  ActiveLocationContext,
  ExpiryAssessment,
  ExpiryStatus,
  HospitalSummary,
  LocationFilterParams,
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
} from './types/inventory';

const GLOBAL_CONTEXT_STORAGE_KEY = 'smartmed.globalContext.v1';

const VALID_NAV_SECTIONS: NavSectionId[] = [
  'overview',
  'inventory',
  'stockout',
  'expiry',
  'redistribution',
  'emergency',
  'procurement',
  'ai-insights',
];

const DEFAULT_LOCATION_CONTEXT: ActiveLocationContext = {
  countryCode: 'all',
  countryName: '',
  admin1Code: '',
  admin1Name: 'all',
  admin2Name: 'all',
  city: 'all',
  locality: 'all',
  latitude: null,
  longitude: null,
};

interface PersistedGlobalContext {
  activeSection?: NavSectionId;
  hospitalId?: string;
  location?: Partial<ActiveLocationContext>;
}

function readPersistedGlobalContext(): {
  activeSection: NavSectionId;
  hospitalId: string;
  location: ActiveLocationContext;
} {
  try {
    const raw = window.localStorage.getItem(GLOBAL_CONTEXT_STORAGE_KEY);
    if (!raw) {
      return {
        activeSection: 'overview',
        hospitalId: 'all',
        location: DEFAULT_LOCATION_CONTEXT,
      };
    }
    const parsed = JSON.parse(raw) as PersistedGlobalContext;
    const validSection =
      parsed.activeSection && VALID_NAV_SECTIONS.includes(parsed.activeSection)
        ? parsed.activeSection
        : 'overview';
    const hospitalId =
      typeof parsed.hospitalId === 'string' && parsed.hospitalId.trim()
        ? parsed.hospitalId.trim()
        : 'all';
    const loc = parsed.location ?? {};
    return {
      activeSection: validSection,
      hospitalId,
      location: {
        countryCode:
          typeof loc.countryCode === 'string' && loc.countryCode.trim()
            ? loc.countryCode.trim()
            : 'all',
        countryName: typeof loc.countryName === 'string' ? loc.countryName : '',
        admin1Code: typeof loc.admin1Code === 'string' ? loc.admin1Code : '',
        admin1Name:
          typeof loc.admin1Name === 'string' && loc.admin1Name.trim()
            ? loc.admin1Name.trim()
            : 'all',
        admin2Name:
          typeof loc.admin2Name === 'string' && loc.admin2Name.trim()
            ? loc.admin2Name.trim()
            : 'all',
        city:
          typeof loc.city === 'string' && loc.city.trim() ? loc.city.trim() : 'all',
        locality:
          typeof loc.locality === 'string' && loc.locality.trim()
            ? loc.locality.trim()
            : 'all',
        latitude: typeof loc.latitude === 'number' ? loc.latitude : null,
        longitude: typeof loc.longitude === 'number' ? loc.longitude : null,
      },
    };
  } catch {
    return {
      activeSection: 'overview',
      hospitalId: 'all',
      location: DEFAULT_LOCATION_CONTEXT,
    };
  }
}

const DEFAULT_SUMMARY: NetworkSummary = {
  totalHospitals: 0,
  totalRecords: 0,
  totalUnitsInStock: 0,
  belowMinimumCount: 0,
  lowStockCount: 0,
  normalStockCount: 0,
  surplusStockCount: 0,
};

const DEFAULT_STOCKOUT_SUMMARY: StockoutSummary = {
  totalEvaluated: 0,
  criticalCount: 0,
  highRiskCount: 0,
  warningCount: 0,
  safeCount: 0,
  atRiskCount: 0,
};

const DEFAULT_EXPIRY_SUMMARY: ExpirySummary = {
  totalEvaluated: 0,
  expiredCount: 0,
  criticalCount: 0,
  highRiskCount: 0,
  warningCount: 0,
  safeCount: 0,
  invalidDateCount: 0,
  atRiskBatchCount: 0,
  expiredUnits: 0,
  atRiskUnits: 0,
  safeUnits: 0,
};

const DEFAULT_REDISTRIBUTION_SUMMARY: RedistributionSummary = {
  radiusKm: 25,
  isGlobalRadius: false,
  totalSurplusHospitals: 0,
  totalShortageHospitals: 0,
  recommendedTransfers: 0,
  totalTransferableUnits: 0,
  unresolvedShortageCount: 0,
};

const DEFAULT_PROCUREMENT_SUMMARY: ProcurementSummary = {
  totalRecommendations: 0,
  criticalCount: 0,
  highCount: 0,
  mediumCount: 0,
  lowCount: 0,
  totalRequiredUnits: 0,
  estimatedBudget: null,
  budgetStatus: 'Price data unavailable.',
  pendingRequestsCount: 0,
  orderedItemsCount: 0,
  receivedItemsCount: 0,
};

export default function App() {
  const initialPersisted = useMemo(() => readPersistedGlobalContext(), []);

  const [activeSection, setActiveSection] = useState<NavSectionId>(
    initialPersisted.activeSection
  );
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isCompact, setIsCompact] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHospital, setSelectedHospital] = useState(initialPersisted.hospitalId);
  const [selectedStatus, setSelectedStatus] = useState<'all' | StockStatus>('all');
  const [selectedRiskLevel, setSelectedRiskLevel] = useState<'all' | StockRiskLevel>('all');
  const [selectedExpiryStatus, setSelectedExpiryStatus] = useState<'all' | ExpiryStatus>('all');

  const [radiusFilter, setRadiusFilter] = useState('25');
  const [countryFilter, setCountryFilter] = useState(
    initialPersisted.location.countryCode
  );
  const [countryName, setCountryName] = useState(initialPersisted.location.countryName);
  const [admin1Code, setAdmin1Code] = useState(initialPersisted.location.admin1Code);
  const [adminAreaFilter, setAdminAreaFilter] = useState(
    initialPersisted.location.admin1Name
  );
  const [subAdminAreaFilter, setSubAdminAreaFilter] = useState(
    initialPersisted.location.admin2Name
  );
  const [cityFilter, setCityFilter] = useState(initialPersisted.location.city);
  const [localityFilter, setLocalityFilter] = useState(
    initialPersisted.location.locality
  );
  const [locationLat, setLocationLat] = useState<number | null>(
    initialPersisted.location.latitude
  );
  const [locationLng, setLocationLng] = useState<number | null>(
    initialPersisted.location.longitude
  );
  const [knownLocalities, setKnownLocalities] = useState<string[]>([]);
  const [medicineFilter, setMedicineFilter] = useState('all');

  const [selectedProcurementPriority, setSelectedProcurementPriority] =
    useState<'all' | ProcurementPriority>('all');
  const [selectedProcurementStatus, setSelectedProcurementStatus] =
    useState<'all' | ProcurementWorkflowStatus>('all');
  const [includeZeroProcurement, setIncludeZeroProcurement] = useState(false);

  const [hospitals, setHospitals] = useState<HospitalWithStats[]>([]);
  const [totalRegisteredCount, setTotalRegisteredCount] = useState(0);
  const [inventoryItems, setInventoryItems] = useState<MedicineInventoryItem[]>([]);
  const [summary, setSummary] = useState<NetworkSummary>(DEFAULT_SUMMARY);
  const [stockoutPredictions, setStockoutPredictions] = useState<StockoutPrediction[]>([]);
  const [stockoutSummary, setStockoutSummary] =
    useState<StockoutSummary>(DEFAULT_STOCKOUT_SUMMARY);
  const [expiryAssessments, setExpiryAssessments] = useState<ExpiryAssessment[]>([]);
  const [expirySummary, setExpirySummary] = useState<ExpirySummary>(DEFAULT_EXPIRY_SUMMARY);
  const [expiryEvaluatedDate, setExpiryEvaluatedDate] = useState('');

  const [redistributionRecommendations, setRedistributionRecommendations] = useState<
    RedistributionRecommendation[]
  >([]);
  const [unresolvedShortages, setUnresolvedShortages] = useState<UnresolvedShortage[]>([]);
  const [transferHistory, setTransferHistory] = useState<TransferHistoryRecord[]>([]);
  const [redistributionSummary, setRedistributionSummary] = useState<RedistributionSummary>(
    DEFAULT_REDISTRIBUTION_SUMMARY
  );
  const [medicineCatalog, setMedicineCatalog] = useState<string[]>([]);
  const [redistributionDataSources, setRedistributionDataSources] =
    useState<RedistributionDataSources | null>(null);

  const [procurementRecommendations, setProcurementRecommendations] = useState<
    ProcurementPlanItem[]
  >([]);
  const [procurementOrders, setProcurementOrders] = useState<ProcurementOrderRecord[]>([]);
  const [procurementSummary, setProcurementSummary] = useState<ProcurementSummary>(
    DEFAULT_PROCUREMENT_SUMMARY
  );

  const [disclaimer, setDisclaimer] = useState(
    'Simulated hospital inventory records for demonstration only.'
  );
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [editingItem, setEditingItem] = useState<MedicineInventoryItem | null>(null);
  const [selectedTransfer, setSelectedTransfer] =
    useState<RedistributionRecommendation | null>(null);
  const [isHospitalModalOpen, setIsHospitalModalOpen] = useState(false);
  const [editingHospital, setEditingHospital] = useState<HospitalWithStats | null>(null);
  const [isAddBatchModalOpen, setIsAddBatchModalOpen] = useState(false);
  const [preselectedShortageItemId, setPreselectedShortageItemId] = useState<string | null>(null);
  const [updateSuccessMessage, setUpdateSuccessMessage] = useState<string | null>(null);

  const activeLocationContext: ActiveLocationContext = useMemo(
    () => ({
      countryCode: countryFilter,
      countryName,
      admin1Code,
      admin1Name: adminAreaFilter,
      admin2Name: subAdminAreaFilter,
      city: cityFilter,
      locality: localityFilter,
      latitude: locationLat,
      longitude: locationLng,
    }),
    [
      countryFilter,
      countryName,
      admin1Code,
      adminAreaFilter,
      subAdminAreaFilter,
      cityFilter,
      localityFilter,
      locationLat,
      locationLng,
    ]
  );

  // Persist active location, hospital selection, and section across page refresh
  useEffect(() => {
    try {
      window.localStorage.setItem(
        GLOBAL_CONTEXT_STORAGE_KEY,
        JSON.stringify({
          activeSection,
          hospitalId: selectedHospital,
          location: activeLocationContext,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [activeSection, selectedHospital, activeLocationContext]);

  const loadDashboardData = useCallback(
    async (params: {
      hospitalFilter: string;
      search: string;
      statusFilter: 'all' | StockStatus;
      riskFilter: 'all' | StockRiskLevel;
      expiryFilter: 'all' | ExpiryStatus;
      radiusKm: string;
      country: string;
      adminArea: string;
      subAdminArea: string;
      city: string;
      locality: string;
      medicine: string;
      procurementPriority: 'all' | ProcurementPriority;
      procurementStatus: 'all' | ProcurementWorkflowStatus;
      includeZeroProcurement: boolean;
    }) => {
      setIsLoading(true);
      setErrorMessage(null);

      const locParams: LocationFilterParams = {
        countryCode: params.country,
        admin1: params.adminArea,
        admin2: params.subAdminArea,
        city: params.city,
        locality: params.locality,
      };

      try {
        // First query registered SmartMed hospitals matching the global location
        // and known localities (excluding locality filter so locality dropdown stays populated)
        const [hospitalsRes, localitiesRes] = await Promise.all([
          fetchHospitals(locParams),
          fetchLocationLocalities({
            countryCode: params.country,
            admin1: params.adminArea,
            admin2: params.subAdminArea,
            city: params.city,
          }),
        ]);

        setKnownLocalities(localitiesRes.localities);
        setTotalRegisteredCount(
          hospitalsRes.totalRegisteredCount ?? hospitalsRes.hospitals.length
        );

        // Auto-clear stale hospital selection if hospital doesn't exist in active location
        let effectiveHospitalId = params.hospitalFilter;
        if (
          effectiveHospitalId !== 'all' &&
          !hospitalsRes.hospitals.some((h) => h.id === effectiveHospitalId)
        ) {
          effectiveHospitalId = 'all';
          setSelectedHospital('all');
        }

        const [
          inventoryRes,
          stockoutRes,
          expiryRes,
          redistributionRes,
          procurementRes,
        ] = await Promise.all([
          fetchInventory({
            ...locParams,
            hospitalId: effectiveHospitalId,
            search: params.search,
            status: params.statusFilter,
          }),
          fetchStockoutPredictions({
            ...locParams,
            hospitalId: effectiveHospitalId,
            search: params.search,
            riskLevel: params.riskFilter,
          }),
          fetchExpiryAnalysis({
            ...locParams,
            hospitalId: effectiveHospitalId,
            search: params.search,
            status: params.expiryFilter,
          }),
          fetchRedistributionAnalysis({
            radiusKm: params.radiusKm,
            country: params.country,
            adminArea: params.adminArea,
            subAdminArea: params.subAdminArea,
            city: params.city,
            locality: params.locality,
            medicine: params.medicine,
            riskLevel: params.riskFilter,
            hospitalId: effectiveHospitalId,
            search: params.search,
          }),
          fetchProcurementPlan({
            ...locParams,
            hospitalId: effectiveHospitalId,
            priority: params.procurementPriority,
            status: params.procurementStatus,
            search: params.search,
            includeZeroNeed: params.includeZeroProcurement,
          }),
        ]);

        setHospitals(hospitalsRes.hospitals);
        setInventoryItems(inventoryRes.items);
        setSummary(inventoryRes.summary);
        setStockoutPredictions(stockoutRes.predictions);
        setStockoutSummary(stockoutRes.summary);
        setExpiryAssessments(expiryRes.assessments);
        setExpirySummary(expiryRes.summary);
        setExpiryEvaluatedDate(expiryRes.evaluatedDate);
        setRedistributionRecommendations(redistributionRes.recommendations);
        setUnresolvedShortages(redistributionRes.unresolvedShortages);
        setTransferHistory(redistributionRes.transferHistory);
        setRedistributionSummary(redistributionRes.summary);
        setMedicineCatalog(redistributionRes.medicineCatalog ?? []);
        setRedistributionDataSources(redistributionRes.dataSources ?? null);
        setProcurementRecommendations(procurementRes.recommendations);
        setProcurementOrders(procurementRes.orders);
        setProcurementSummary(procurementRes.summary);
        setDisclaimer(inventoryRes.disclaimer);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to connect to the SmartMed AI backend.';
        setErrorMessage(message);
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const currentQueryParams = useCallback(
    () => ({
      hospitalFilter: selectedHospital,
      search: searchQuery,
      statusFilter: selectedStatus,
      riskFilter: selectedRiskLevel,
      expiryFilter: selectedExpiryStatus,
      radiusKm: radiusFilter,
      country: countryFilter,
      adminArea: adminAreaFilter,
      subAdminArea: subAdminAreaFilter,
      city: cityFilter,
      locality: localityFilter,
      medicine: medicineFilter,
      procurementPriority: selectedProcurementPriority,
      procurementStatus: selectedProcurementStatus,
      includeZeroProcurement,
    }),
    [
      selectedHospital,
      searchQuery,
      selectedStatus,
      selectedRiskLevel,
      selectedExpiryStatus,
      radiusFilter,
      countryFilter,
      adminAreaFilter,
      subAdminAreaFilter,
      cityFilter,
      localityFilter,
      medicineFilter,
      selectedProcurementPriority,
      selectedProcurementStatus,
      includeZeroProcurement,
    ]
  );

  useEffect(() => {
    void loadDashboardData(currentQueryParams());
  }, [currentQueryParams, loadDashboardData]);

  const handleGlobalLocationChange = (next: CascadingLocationSelection) => {
    setCountryFilter(next.countryCode || 'all');
    setCountryName(next.countryName || '');
    setAdmin1Code(next.admin1Code || '');
    setAdminAreaFilter(next.admin1Name || 'all');
    setSubAdminAreaFilter(next.admin2Name || 'all');
    setCityFilter(next.city || 'all');
    setLocalityFilter(next.locality || 'all');
    setLocationLat(next.latitude);
    setLocationLng(next.longitude);
  };

  const handleResetGlobalLocation = () => {
    setCountryFilter('all');
    setCountryName('');
    setAdmin1Code('');
    setAdminAreaFilter('all');
    setSubAdminAreaFilter('all');
    setCityFilter('all');
    setLocalityFilter('all');
    setLocationLat(null);
    setLocationLng(null);
    setSelectedHospital('all');
  };

  const handleSaveStock = async (id: string, newAvailableStock: number) => {
    const response = await updateMedicineStock(id, newAvailableStock);
    setUpdateSuccessMessage(response.message);
    await loadDashboardData(currentQueryParams());
  };

  const handleConfirmTransfer = async (recommendationId: string) => {
    const response = await confirmRedistributionTransfer(recommendationId, radiusFilter);
    setUpdateSuccessMessage(response.message);
    await loadDashboardData(currentQueryParams());
  };

  const handleHospitalSaved = async (
    message: string,
    savedHospital?: HospitalSummary
  ) => {
    setUpdateSuccessMessage(message);
    if (savedHospital && !editingHospital) {
      // Align global scope to the newly registered hospital and select it automatically
      setCountryFilter(savedHospital.location.countryCode);
      setCountryName(savedHospital.location.countryName);
      setAdmin1Code(savedHospital.location.admin1Code ?? '');
      setAdminAreaFilter(savedHospital.location.admin1Name || 'all');
      setSubAdminAreaFilter(savedHospital.location.admin2Name || 'all');
      setCityFilter(savedHospital.location.city || 'all');
      setLocalityFilter(savedHospital.location.locality || 'all');
      setLocationLat(savedHospital.location.latitude);
      setLocationLng(savedHospital.location.longitude);
      setSelectedHospital(savedHospital.id);
      return;
    }
    await loadDashboardData(currentQueryParams());
  };

  const handleBatchAdded = async (message: string) => {
    setUpdateSuccessMessage(message);
    await loadDashboardData(currentQueryParams());
  };

  const handleProcurementWorkflowSuccess = async (message: string) => {
    setUpdateSuccessMessage(message);
    await loadDashboardData(currentQueryParams());
  };

  const handleEditById = async (itemId: string) => {
    const existing = inventoryItems.find((item) => item.id === itemId);
    if (existing) {
      setEditingItem(existing);
      return;
    }
    const allRes = await fetchInventory();
    const match = allRes.items.find((item) => item.id === itemId);
    if (match) {
      setEditingItem(match);
    }
  };

  const aiScopePayload: AiAnalysisScopePayload = useMemo(
    () => ({
      countryCode: countryFilter !== 'all' ? countryFilter : undefined,
      countryName: countryName || undefined,
      admin1: adminAreaFilter !== 'all' ? adminAreaFilter : undefined,
      admin1Name: adminAreaFilter !== 'all' ? adminAreaFilter : undefined,
      admin2: subAdminAreaFilter !== 'all' ? subAdminAreaFilter : undefined,
      admin2Name: subAdminAreaFilter !== 'all' ? subAdminAreaFilter : undefined,
      city: cityFilter !== 'all' ? cityFilter : undefined,
      locality: localityFilter !== 'all' ? localityFilter : undefined,
      hospitalId: selectedHospital !== 'all' ? selectedHospital : undefined,
    }),
    [
      countryFilter,
      countryName,
      adminAreaFilter,
      subAdminAreaFilter,
      cityFilter,
      localityFilter,
      selectedHospital,
    ]
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeSection={activeSection}
          onOpenMobileMenu={() => setIsMobileSidebarOpen(true)}
          isCompact={isCompact}
          onToggleDensity={() => setIsCompact((prev) => !prev)}
          isLoading={isLoading}
          onRefresh={() => void loadDashboardData(currentQueryParams())}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            <GlobalContextBar
              location={activeLocationContext}
              knownLocalities={knownLocalities}
              hospitals={hospitals}
              totalRegisteredCount={totalRegisteredCount}
              selectedHospital={selectedHospital}
              summary={summary}
              isLoading={isLoading}
              onLocationChange={handleGlobalLocationChange}
              onResetGlobalLocation={handleResetGlobalLocation}
              onHospitalChange={setSelectedHospital}
              onRegisterHospitalInLocation={() => {
                setEditingHospital(null);
                setIsHospitalModalOpen(true);
              }}
              onAddBatch={() => setIsAddBatchModalOpen(true)}
            />

            <WorkspaceViews
              activeSection={activeSection}
              onNavigate={setActiveSection}
              isCompact={isCompact}
              isLoading={isLoading}
              errorMessage={errorMessage}
              onRetry={() => void loadDashboardData(currentQueryParams())}
              locationContext={activeLocationContext}
              knownLocalities={knownLocalities}
              aiScopePayload={aiScopePayload}
              hospitals={hospitals}
              inventoryItems={inventoryItems}
              summary={summary}
              stockoutPredictions={stockoutPredictions}
              stockoutSummary={stockoutSummary}
              expiryAssessments={expiryAssessments}
              expirySummary={expirySummary}
              expiryEvaluatedDate={expiryEvaluatedDate}
              redistributionRecommendations={redistributionRecommendations}
              unresolvedShortages={unresolvedShortages}
              transferHistory={transferHistory}
              redistributionSummary={redistributionSummary}
              medicineCatalog={medicineCatalog}
              redistributionDataSources={redistributionDataSources}
              disclaimer={disclaimer}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              selectedHospital={selectedHospital}
              onHospitalChange={setSelectedHospital}
              selectedStatus={selectedStatus}
              onStatusChange={setSelectedStatus}
              selectedRiskLevel={selectedRiskLevel}
              onRiskLevelChange={setSelectedRiskLevel}
              selectedExpiryStatus={selectedExpiryStatus}
              onExpiryStatusChange={setSelectedExpiryStatus}
              radiusFilter={radiusFilter}
              onRadiusChange={setRadiusFilter}
              countryFilter={countryFilter}
              onCountryChange={setCountryFilter}
              adminAreaFilter={adminAreaFilter}
              onAdminAreaChange={setAdminAreaFilter}
              subAdminAreaFilter={subAdminAreaFilter}
              onSubAdminAreaChange={setSubAdminAreaFilter}
              cityFilter={cityFilter}
              onCityChange={setCityFilter}
              localityFilter={localityFilter}
              onLocalityChange={setLocalityFilter}
              medicineFilter={medicineFilter}
              onMedicineChange={setMedicineFilter}
              onEditStock={setEditingItem}
              onEditStockById={(id) => void handleEditById(id)}
              onAddBatch={() => setIsAddBatchModalOpen(true)}
              onSelectTransfer={setSelectedTransfer}
              onEditHospitalLocation={(hospital) => {
                setEditingHospital(hospital);
                setIsHospitalModalOpen(true);
              }}
              onRegisterHospital={() => {
                setEditingHospital(null);
                setIsHospitalModalOpen(true);
              }}
              procurementRecommendations={procurementRecommendations}
              procurementOrders={procurementOrders}
              procurementSummary={procurementSummary}
              selectedProcurementPriority={selectedProcurementPriority}
              onProcurementPriorityChange={setSelectedProcurementPriority}
              selectedProcurementStatus={selectedProcurementStatus}
              onProcurementStatusChange={setSelectedProcurementStatus}
              includeZeroProcurement={includeZeroProcurement}
              onToggleIncludeZeroProcurement={setIncludeZeroProcurement}
              onProcurementWorkflowSuccess={handleProcurementWorkflowSuccess}
              preselectedShortageItemId={preselectedShortageItemId}
              onClearPreselectedShortage={() => setPreselectedShortageItemId(null)}
              onTriggerEmergencyDiscovery={(itemId) => {
                setPreselectedShortageItemId(itemId);
                setActiveSection('emergency');
              }}
              updateSuccessMessage={updateSuccessMessage}
              onDismissSuccess={() => setUpdateSuccessMessage(null)}
            />
          </div>
        </main>
      </div>

      <UpdateStockModal
        item={editingItem}
        onClose={() => setEditingItem(null)}
        onSave={handleSaveStock}
      />

      <AddInventoryBatchModal
        isOpen={isAddBatchModalOpen}
        hospitals={hospitals}
        selectedHospitalId={selectedHospital}
        onClose={() => setIsAddBatchModalOpen(false)}
        onSaved={handleBatchAdded}
      />

      <TransferDetailsModal
        recommendation={selectedTransfer}
        onClose={() => setSelectedTransfer(null)}
        onConfirm={handleConfirmTransfer}
      />

      <HospitalFormModal
        isOpen={isHospitalModalOpen}
        hospital={editingHospital}
        initialLocation={activeLocationContext}
        onClose={() => {
          setIsHospitalModalOpen(false);
          setEditingHospital(null);
        }}
        onSaved={handleHospitalSaved}
      />
    </div>
  );
}
