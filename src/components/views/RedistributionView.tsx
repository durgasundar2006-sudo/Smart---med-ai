import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Building2,
  Compass,
  Globe,
  History,
  Info,
  MapPin,
  Plus,
  Search,
} from 'lucide-react';
import { StatCard } from '../ui/StatCard';
import { EmptyDataState } from '../ui/EmptyDataState';
import {
  LocationCascadeSelector,
  type CascadingLocationSelection,
} from '../ui/LocationCascadeSelector';
import {
  fetchCityAvailability,
  fetchNearbyFacilities,
  type HospitalWithStats,
  type RedistributionDataSources,
  type RedistributionSummary,
} from '../../services/api';
import type {
  CityAvailabilityResult,
  NearbyFacilitiesResult,
  RedistributionRecommendation,
  StockRiskLevel,
  TransferHistoryRecord,
  UnresolvedShortage,
} from '../../types/inventory';

interface RedistributionViewProps {
  isCompact: boolean;
  isLoading: boolean;
  hospitals: HospitalWithStats[];
  knownLocalities: string[];
  recommendations: RedistributionRecommendation[];
  unresolvedShortages: UnresolvedShortage[];
  transferHistory: TransferHistoryRecord[];
  summary: RedistributionSummary;
  medicineCatalog: string[];
  dataSources: RedistributionDataSources | null;
  radiusFilter: string;
  onRadiusChange: (radius: string) => void;
  countryFilter: string;
  onCountryChange: (country: string) => void;
  adminAreaFilter: string;
  onAdminAreaChange: (adminArea: string) => void;
  subAdminAreaFilter: string;
  onSubAdminAreaChange: (subAdminArea: string) => void;
  cityFilter: string;
  onCityChange: (city: string) => void;
  localityFilter: string;
  onLocalityChange: (locality: string) => void;
  medicineFilter: string;
  onMedicineChange: (medicine: string) => void;
  riskFilter: 'all' | StockRiskLevel;
  onRiskChange: (risk: 'all' | StockRiskLevel) => void;
  hospitalFilter: string;
  onHospitalChange: (hospitalId: string) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSelectTransfer: (rec: RedistributionRecommendation) => void;
  onEditHospitalLocation: (hospital: HospitalWithStats) => void;
  onRegisterHospital: () => void;
  onTriggerEmergencyDiscovery?: (itemId: string) => void;
  onBackToDashboard: () => void;
}

const RADIUS_OPTIONS = [
  { value: '5', label: '5 km' },
  { value: '10', label: '10 km' },
  { value: '25', label: '25 km (Default)' },
  { value: '50', label: '50 km' },
  { value: '100', label: '100 km' },
  { value: 'global', label: 'Global (All)' },
];

function getPriorityTextClass(priority: 'Critical' | 'High' | 'Medium'): string {
  if (priority === 'Critical') return 'text-red-700';
  if (priority === 'High') return 'text-orange-700';
  return 'text-amber-700';
}

export function RedistributionView({
  isCompact,
  isLoading,
  hospitals,
  knownLocalities,
  recommendations,
  unresolvedShortages,
  transferHistory,
  summary,
  medicineCatalog,
  dataSources,
  radiusFilter,
  onRadiusChange,
  countryFilter,
  onCountryChange,
  adminAreaFilter,
  onAdminAreaChange,
  subAdminAreaFilter,
  onSubAdminAreaChange,
  cityFilter,
  onCityChange,
  localityFilter,
  onLocalityChange,
  medicineFilter,
  onMedicineChange,
  riskFilter,
  onRiskChange,
  hospitalFilter,
  onHospitalChange,
  searchQuery,
  onSearchChange,
  onSelectTransfer,
  onEditHospitalLocation,
  onRegisterHospital,
  onTriggerEmergencyDiscovery,
  onBackToDashboard,
}: RedistributionViewProps) {
  const [showLocationsPanel, setShowLocationsPanel] = useState(false);
  const [cityAvailability, setCityAvailability] = useState<CityAvailabilityResult | null>(null);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [isCheckingAvailability, setIsCheckingAvailability] = useState(false);

  const [nearbyRadiusKm, setNearbyRadiusKm] = useState<number>(25);
  const [nearbyCategory, setNearbyCategory] = useState<string>('all');
  const [nearbyResult, setNearbyResult] = useState<NearbyFacilitiesResult | null>(null);
  const [isLoadingNearby, setIsLoadingNearby] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);

  const sectionGap = isCompact ? 'space-y-4' : 'space-y-6';

  useEffect(() => {
    setNearbyResult(null);
    setNearbyError(null);
    if (!countryFilter || countryFilter === 'all') {
      setCityAvailability(null);
      setAvailabilityError(null);
      return;
    }

    let active = true;
    setIsCheckingAvailability(true);
    setAvailabilityError(null);
    void fetchCityAvailability({
      countryCode: countryFilter,
      admin1: adminAreaFilter !== 'all' ? adminAreaFilter : undefined,
      admin2: subAdminAreaFilter !== 'all' ? subAdminAreaFilter : undefined,
      city: cityFilter !== 'all' ? cityFilter : undefined,
    })
      .then((res) => {
        if (active) setCityAvailability(res.availability);
      })
      .catch((err) => {
        if (active) {
          setCityAvailability(null);
          setAvailabilityError(
            err instanceof Error ? err.message : 'Unable to verify city availability.'
          );
        }
      })
      .finally(() => {
        if (active) setIsCheckingAvailability(false);
      });

    return () => {
      active = false;
    };
  }, [countryFilter, adminAreaFilter, subAdminAreaFilter, cityFilter, hospitals]);

  const handleSearchNearbyFacilities = async (overrideRadius?: number, overrideCategory?: string) => {
    if (!countryFilter || countryFilter === 'all') return;
    const radiusToUse = overrideRadius ?? nearbyRadiusKm;
    const catToUse = overrideCategory ?? nearbyCategory;

    setIsLoadingNearby(true);
    setNearbyError(null);
    try {
      const res = await fetchNearbyFacilities({
        countryCode: countryFilter,
        admin1: adminAreaFilter !== 'all' ? adminAreaFilter : undefined,
        admin2: subAdminAreaFilter !== 'all' ? subAdminAreaFilter : undefined,
        city: cityFilter !== 'all' ? cityFilter : undefined,
        radiusKm: radiusToUse,
        category: catToUse,
      });
      setNearbyResult(res);
    } catch (err) {
      setNearbyError(
        err instanceof Error ? err.message : 'Nearby facility lookup failed.'
      );
      setNearbyResult({
        status: 'DATA UNAVAILABLE',
        radiusKm: radiusToUse,
        provider: 'OpenStreetMap Overpass API + Nominatim',
        searchMode: 'location',
        centerLatitude: null,
        centerLongitude: null,
        note: 'Unable to reach external facility lookup service. No facilities were fabricated.',
        networkHospitals: [],
        externalFacilities: [],
        facilities: [],
      });
    } finally {
      setIsLoadingNearby(false);
    }
  };

  const hasLocationFilter =
    countryFilter !== 'all' ||
    adminAreaFilter !== 'all' ||
    subAdminAreaFilter !== 'all' ||
    cityFilter !== 'all' ||
    localityFilter !== 'all';

  const hasFilters =
    hasLocationFilter ||
    medicineFilter !== 'all' ||
    riskFilter !== 'all' ||
    hospitalFilter !== 'all' ||
    searchQuery.trim() !== '';

  const handleCascadingLocationChange = (next: CascadingLocationSelection) => {
    onCountryChange(next.countryCode || 'all');
    onAdminAreaChange(next.admin1Name || 'all');
    onSubAdminAreaChange(next.admin2Name || 'all');
    onCityChange(next.city || 'all');
    onLocalityChange(next.locality || 'all');
  };

  const clearAllFilters = () => {
    onCountryChange('all');
    onAdminAreaChange('all');
    onSubAdminAreaChange('all');
    onCityChange('all');
    onLocalityChange('all');
    onMedicineChange('all');
    onRiskChange('all');
    onHospitalChange('all');
    onSearchChange('');
  };

  const expandRadius = () => {
    if (radiusFilter === '5' || radiusFilter === '10') onRadiusChange('25');
    else if (radiusFilter === '25') onRadiusChange('50');
    else if (radiusFilter === '50') onRadiusChange('100');
    else onRadiusChange('global');
  };

  const selectedLocationSummary = [
    localityFilter !== 'all' ? localityFilter : null,
    cityFilter !== 'all' ? cityFilter : null,
    subAdminAreaFilter !== 'all' ? subAdminAreaFilter : null,
    adminAreaFilter !== 'all' ? adminAreaFilter : null,
    countryFilter !== 'all' ? countryFilter : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div className={sectionGap}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Hospital-to-Hospital Medicine Redistribution
          </h2>
          <p className="text-sm text-slate-600">
            Proximity-aware donor matching across country-specific demonstration hospital locations. Stock updates only after explicit confirmation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRegisterHospital}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Register Hospital</span>
          </button>

          <button
            type="button"
            onClick={() => setShowLocationsPanel((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5 text-teal-700" />
            <span>{showLocationsPanel ? 'Hide Hospital Network' : 'Manage Hospitals & Locations'}</span>
          </button>

          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Dashboard</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Surplus Hospitals"
          value={isLoading ? '...' : String(summary.totalSurplusHospitals)}
          detail="Hospitals holding safe transferable stock"
          tone="positive"
          isCompact={isCompact}
        />
        <StatCard
          label="Total Shortage Hospitals"
          value={isLoading ? '...' : String(summary.totalShortageHospitals)}
          detail="Hospitals with low or high-risk stock"
          tone={summary.totalShortageHospitals > 0 ? 'warning' : 'positive'}
          isCompact={isCompact}
        />
        <StatCard
          label="Recommended Transfers"
          value={isLoading ? '...' : String(summary.recommendedTransfers)}
          detail={
            summary.isGlobalRadius
              ? 'Matched across global radius'
              : `Matched within ${summary.radiusKm ?? 25} km radius`
          }
          tone="neutral"
          isCompact={isCompact}
        />
        <StatCard
          label="Total Transferable Units"
          value={isLoading ? '...' : summary.totalTransferableUnits.toLocaleString()}
          detail={`${summary.unresolvedShortageCount} unresolved shortage(s) in radius`}
          tone="neutral"
          isCompact={isCompact}
        />
      </div>

      {showLocationsPanel && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-col gap-1 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Registered Hospital Network &amp; Locations (Global Schema)
              </h3>
              <p className="text-xs text-slate-500">
                Register new hospitals or edit any hospital&apos;s name, type, capacity, data status, and country-specific location. Updates sync across all modules.
              </p>
            </div>
            <button
              type="button"
              onClick={onRegisterHospital}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap self-start sm:self-center"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Register Hospital</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Hospital &amp; Classification</th>
                  <th className="px-4 py-3">Country</th>
                  <th className="px-4 py-3">Administrative Divisions</th>
                  <th className="px-4 py-3">City &amp; Locality</th>
                  <th className="px-4 py-3">Coordinates</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {hospitals.map((hospital) => (
                  <tr key={hospital.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 whitespace-nowrap">
                        {hospital.name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {hospital.hospitalType} · {hospital.bedCapacity} beds · {hospital.dataStatus}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {hospital.location.countryName}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>
                        <span className="text-slate-400">{hospital.location.admin1Label}:</span>{' '}
                        {hospital.location.admin1Name || '—'}
                      </div>
                      {hospital.location.admin2Label && (
                        <div>
                          <span className="text-slate-400">{hospital.location.admin2Label}:</span>{' '}
                          {hospital.location.admin2Name || '—'}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {hospital.location.city}
                      {hospital.location.locality ? `, ${hospital.location.locality}` : ''}
                    </td>
                    <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                      {hospital.location.latitude}, {hospital.location.longitude}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onEditHospitalLocation(hospital)}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700"
                      >
                        Edit Hospital
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 mr-1">
              <MapPin className="h-3.5 w-3.5 text-teal-700" />
              Search Radius:
            </span>
            <div className="inline-flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1">
              {RADIUS_OPTIONS.map((opt) => {
                const isActive = radiusFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onRadiusChange(opt.value)}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search medicine, hospital, or city..."
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="border-t border-slate-100 pt-3 space-y-3">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs font-medium text-slate-700">
              Global Location Filter (Country-Specific Administrative Hierarchy)
            </span>
            <span className="text-[11px] text-slate-500">
              Global dataset independent of the {hospitals.length} registered demonstration hospitals
            </span>
          </div>

          <LocationCascadeSelector
            mode="filter"
            countryCode={countryFilter}
            admin1Name={adminAreaFilter}
            admin2Name={subAdminAreaFilter}
            city={cityFilter}
            locality={localityFilter}
            knownLocalities={knownLocalities}
            showLocality={true}
            onLocationChange={handleCascadingLocationChange}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Medicine Catalogue ({medicineCatalog.length} medicines)
            </label>
            <select
              value={medicineFilter}
              onChange={(e) => onMedicineChange(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            >
              <option value="all">All Medicines</option>
              {medicineCatalog.map((med) => (
                <option key={med} value={med}>
                  {med}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Shortage Risk
            </label>
            <select
              value={riskFilter}
              onChange={(e) => onRiskChange(e.target.value as 'all' | StockRiskLevel)}
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            >
              <option value="all">All Risk Levels</option>
              <option value="Critical">Critical</option>
              <option value="High Risk">High Risk</option>
              <option value="Warning">Warning</option>
              <option value="Safe">Safe</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Filter by Hospital
            </label>
            <select
              value={hospitalFilter}
              onChange={(e) => onHospitalChange(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            >
              <option value="all">All Registered Hospitals ({hospitals.length})</option>
              {hospitals.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} ({h.location.city})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-slate-100 pt-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-[11px] text-slate-500">
            <Info className="h-3.5 w-3.5 shrink-0 text-slate-400 mt-0.5" />
            <span>
              {dataSources?.nearbyRealFacilitySearchNote ??
                'Real-world nearby facilities from OpenStreetMap Nominatim remain strictly separate from SmartMed AI hospital stock transfers.'}
            </span>
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap self-end sm:self-center"
            >
              Reset All Filters
            </button>
          )}
        </div>
      </div>

      {countryFilter !== 'all' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-teal-700" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Global Location Availability &amp; Real-World Nearby Facilities
                </h3>
                <p className="text-xs text-slate-500">
                  SmartMed AI hospital registry status for{' '}
                  <span className="font-medium text-slate-700">{selectedLocationSummary}</span>{' '}
                  vs verified external facility search (OpenStreetMap).
                </p>
              </div>
            </div>

            {cityAvailability && (
              <span
                className={`inline-flex items-center rounded border px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                  cityAvailability.status === 'AVAILABLE'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : cityAvailability.status === 'NOT AVAILABLE'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-slate-200 bg-slate-100 text-slate-700'
                }`}
              >
                SmartMed Registry: {cityAvailability.status}
              </span>
            )}
          </div>

          {isCheckingAvailability ? (
            <p className="text-xs text-slate-500">Checking registered hospital availability...</p>
          ) : availabilityError ? (
            <p className="text-xs text-red-700" role="alert">
              DATA UNAVAILABLE — {availabilityError}
            </p>
          ) : cityAvailability ? (
            <div className="space-y-2">
              <p className="text-xs text-slate-700 leading-relaxed">
                {cityAvailability.statusReason}
              </p>
              {cityAvailability.registeredHospitals.length > 0 && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 pt-1">
                  {cityAvailability.registeredHospitals.map((rh) => (
                    <div
                      key={rh.id}
                      className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <Building2 className="h-3.5 w-3.5 text-teal-700 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">{rh.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {rh.city}
                          {rh.locality ? `, ${rh.locality}` : ''} · {rh.dataStatus}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          <div className="border-t border-slate-100 pt-3 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-700">
                  Real Nearby Facilities Radius:
                </span>
                {[5, 10, 25].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setNearbyRadiusKm(r);
                      if (nearbyResult) void handleSearchNearbyFacilities(r, nearbyCategory);
                    }}
                    className={`rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                      nearbyRadiusKm === r
                        ? 'border-teal-600 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {r} km
                  </button>
                ))}
                <select
                  aria-label="Filter nearby real facility type"
                  value={nearbyCategory}
                  onChange={(e) => {
                    const nextCat = e.target.value;
                    setNearbyCategory(nextCat);
                    if (nearbyResult) void handleSearchNearbyFacilities(nearbyRadiusKm, nextCat);
                  }}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                >
                  <option value="all">All Types (Hospitals, Pharmacies, Wholesalers)</option>
                  <option value="hospital">Hospitals</option>
                  <option value="pharmacy">Pharmacies</option>
                  <option value="wholesaler">Medical Wholesalers</option>
                  <option value="distributor">Medical Distributors</option>
                  <option value="warehouse">Medical Warehouses</option>
                </select>
              </div>

              <button
                type="button"
                disabled={isLoadingNearby}
                onClick={() => void handleSearchNearbyFacilities()}
                className="rounded-md border border-teal-700 bg-white px-3 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 disabled:opacity-60 whitespace-nowrap self-start sm:self-auto"
              >
                {isLoadingNearby
                  ? 'Searching OpenStreetMap...'
                  : 'Find Real Nearby Facilities'}
              </button>
            </div>

            {nearbyError && (
              <p className="text-xs text-red-700" role="alert">
                {nearbyError}
              </p>
            )}

            {nearbyResult && (
              <div className="space-y-2">
                <p className="text-[11px] text-slate-600">
                  <span className="font-semibold">Status: {nearbyResult.status}</span> ·{' '}
                  {nearbyResult.note}
                </p>

                {nearbyResult.facilities.length > 0 && (
                  <div className="overflow-x-auto rounded-md border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Facility Name &amp; Type</th>
                          <th className="px-3 py-2">Record Type</th>
                          <th className="px-3 py-2">Contact &amp; Availability</th>
                          <th className="px-3 py-2">Address</th>
                          <th className="px-3 py-2 text-right">Distance</th>
                          <th className="px-3 py-2">Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {nearbyResult.facilities.slice(0, 12).map((fac) => (
                          <tr key={fac.id} className="hover:bg-slate-50 align-top">
                            <td className="px-3 py-2">
                              <div className="font-medium text-slate-900">{fac.name}</div>
                              <div className="capitalize text-[11px] text-slate-500">
                                {fac.facilityType}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                              <span
                                className={
                                  fac.recordType === 'SmartMed Network Hospital'
                                    ? 'font-medium text-teal-700'
                                    : 'text-slate-600'
                                }
                              >
                                {fac.recordType}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              <div className="font-mono-tabular text-[11px]">
                                {fac.phone !== 'Information unavailable'
                                  ? fac.phone
                                  : 'Phone unavailable'}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {fac.availabilityStatus}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-slate-600 max-w-xs truncate">
                              {fac.address}
                            </td>
                            <td className="px-3 py-2 text-right font-mono-tabular font-medium text-teal-700 whitespace-nowrap">
                              {fac.distanceKm} km
                            </td>
                            <td className="px-3 py-2 text-slate-500 whitespace-nowrap">
                              {fac.dataSource}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col gap-1 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Recommended Medicine Transfers
            </h3>
            <p className="text-xs text-slate-500">
              Matched by medicine name, strength, dosage form, non-expired shelf life, donor safety stock, and distance
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-slate-500 whitespace-nowrap">
            {recommendations.length} recommendation(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="px-4 py-3">Medicine &amp; Strength</th>
                <th className="px-4 py-3">Donor Hospital</th>
                <th className="px-4 py-3">Receiving Hospital</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Distance</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Donor Surplus</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Required</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Transfer Qty</th>
                <th className="px-4 py-3">Expiry Suitability</th>
                <th className="px-4 py-3 whitespace-nowrap">Priority</th>
                <th className="px-4 py-3 whitespace-nowrap">Status</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {isLoading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-4" colSpan={11}>
                      <div className="h-4 w-full rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : recommendations.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-6">
                    <EmptyDataState
                      icon={ArrowLeftRight}
                      title={
                        hasLocationFilter
                          ? `No registered hospitals or transfers found for ${selectedLocationSummary}`
                          : 'No suitable nearby donor hospital found'
                      }
                      description={
                        hasLocationFilter
                          ? `The global location "${selectedLocationSummary}" has no matching registered demonstration hospitals with active transfers. You can relocate a demonstration hospital via "Hospital Locations" or clear location filters.`
                          : radiusFilter === 'global'
                          ? 'No matching non-expired surplus exists across any hospital for your current filters.'
                          : `No eligible donor hospital with safe surplus exists within ${radiusFilter} km for the current filters.`
                      }
                      nextStageNote="Try clearing location filters, relocating a demonstration hospital, or expanding the search radius."
                      actionLabel={
                        hasLocationFilter
                          ? 'Clear Location Filters'
                          : radiusFilter !== 'global'
                          ? 'Expand Search Radius'
                          : hasFilters
                          ? 'Clear Filters'
                          : undefined
                      }
                      onAction={
                        hasLocationFilter
                          ? clearAllFilters
                          : radiusFilter !== 'global'
                          ? expandRadius
                          : hasFilters
                          ? clearAllFilters
                          : undefined
                      }
                    />
                  </td>
                </tr>
              ) : (
                recommendations.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50 transition-colors align-top">
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-900">{rec.medicineName}</div>
                      <div className="text-xs text-slate-500">
                        {rec.medicineStrength} · {rec.dosageForm}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-800">{rec.sourceHospitalName}</div>
                      <div className="text-xs text-slate-500">{rec.sourceLocationLabel}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-800">{rec.targetHospitalName}</div>
                      <div className="text-xs text-slate-500">{rec.targetLocationLabel}</div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                      <div>{rec.distanceKm} km</div>
                      <div className="text-[11px] text-slate-400">{rec.distanceSource}</div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                      {rec.donorTransferableSurplus} {rec.unit}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                      {rec.receivingRequiredQuantity} {rec.unit}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-tabular font-semibold text-teal-700 whitespace-nowrap">
                      {rec.recommendedQuantity} {rec.unit}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 max-w-[200px]">
                      {rec.expirySuitability}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span className={`text-xs font-semibold ${getPriorityTextClass(rec.priority)}`}>
                        {rec.priority}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-xs font-medium text-slate-600">
                      {rec.status}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectTransfer(rec)}
                        className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 transition-colors"
                      >
                        Review &amp; Confirm
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {unresolvedShortages.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-col gap-2 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Unresolved Shortages (No Suitable Nearby Donor Found)
              </h3>
              <p className="text-xs text-slate-500">
                Shortages outside the {radiusFilter === 'global' ? 'global' : `${radiusFilter} km`} radius, lacking safe surplus, or blocked by expired donor batches (feeds Stage 9 Procurement Planning)
              </p>
            </div>
            {radiusFilter !== 'global' && (
              <button
                type="button"
                onClick={expandRadius}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-teal-700 hover:bg-slate-50 whitespace-nowrap self-start sm:self-center"
              >
                Expand Search Radius
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-200">
            {unresolvedShortages.map((item) => (
              <div
                key={item.itemId}
                className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between text-sm"
              >
                <div>
                  <p className="font-medium text-slate-900">
                    {item.medicineName} ({item.medicineStrength}) ·{' '}
                    <span className="font-normal text-slate-600">{item.hospitalName}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {item.locationLabel} · {item.reason}
                  </p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                  <div className="text-left sm:text-right font-mono-tabular text-xs whitespace-nowrap">
                    <span className="font-semibold text-red-700">
                      Need {item.requiredQuantity} {item.unit}
                    </span>
                    <span className="block text-slate-500">
                      Current: {item.availableStock} / Min {item.minimumStockLevel}
                    </span>
                  </div>
                  {onTriggerEmergencyDiscovery && (
                    <button
                      type="button"
                      onClick={() => onTriggerEmergencyDiscovery(item.itemId)}
                      className="rounded-md border border-teal-700 bg-white px-2.5 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 whitespace-nowrap self-start sm:self-auto"
                    >
                      Discover Nearby Supply
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-slate-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Simulated Transfer History
              </h3>
              <p className="text-xs text-slate-500">
                Confirmed transfers recorded after authorized review
              </p>
            </div>
          </div>
          <span className="font-mono-tabular text-xs text-slate-500">
            {transferHistory.length} transfer(s)
          </span>
        </div>

        {transferHistory.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            No simulated transfers have been confirmed yet. Select any recommended transfer above to review and confirm.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Date / Time</th>
                  <th className="px-4 py-3">Medicine</th>
                  <th className="px-4 py-3">From Donor</th>
                  <th className="px-4 py-3">To Receiver</th>
                  <th className="px-4 py-3 text-right">Quantity</th>
                  <th className="px-4 py-3 text-right">Distance</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {transferHistory.map((record) => (
                  <tr key={record.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono-tabular text-slate-600 whitespace-nowrap">
                      {new Date(record.transferredAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {record.medicineName} ({record.medicineStrength})
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {record.sourceHospitalName}
                      <span className="block text-slate-400 font-mono-tabular">
                        {record.donorStockBefore} → {record.donorStockAfter} {record.unit}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {record.targetHospitalName}
                      <span className="block text-slate-400 font-mono-tabular">
                        {record.receivingStockBefore} → {record.receivingStockAfter} {record.unit}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-teal-700 whitespace-nowrap">
                      {record.quantity} {record.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                      {record.distanceKm} km
                    </td>
                    <td className="px-4 py-3 font-medium text-emerald-700 whitespace-nowrap">
                      {record.status}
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
