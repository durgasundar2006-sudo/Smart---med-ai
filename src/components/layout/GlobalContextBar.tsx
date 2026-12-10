import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  Compass,
  Globe,
  MapPin,
  PackagePlus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  fetchNearbyFacilities,
  type HospitalWithStats,
  type NetworkSummary,
} from '../../services/api';
import type {
  ActiveLocationContext,
  NearbyFacilitiesResult,
} from '../../types/inventory';
import {
  LocationCascadeSelector,
  type CascadingLocationSelection,
} from '../ui/LocationCascadeSelector';

interface GlobalContextBarProps {
  location: ActiveLocationContext;
  knownLocalities: string[];
  hospitals: HospitalWithStats[];
  totalRegisteredCount: number;
  selectedHospital: string;
  summary: NetworkSummary;
  isLoading: boolean;
  onLocationChange: (next: CascadingLocationSelection) => void;
  onResetGlobalLocation: () => void;
  onHospitalChange: (hospitalId: string) => void;
  onRegisterHospitalInLocation: () => void;
  onAddBatch: () => void;
}

export function GlobalContextBar({
  location,
  knownLocalities,
  hospitals,
  totalRegisteredCount,
  selectedHospital,
  summary,
  isLoading,
  onLocationChange,
  onResetGlobalLocation,
  onHospitalChange,
  onRegisterHospitalInLocation,
  onAddBatch,
}: GlobalContextBarProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [externalDiscovery, setExternalDiscovery] =
    useState<NearbyFacilitiesResult | null>(null);
  const [isLoadingExternal, setIsLoadingExternal] = useState(false);
  const [externalError, setExternalError] = useState<string | null>(null);

  const hasCountryFilter = Boolean(location.countryCode && location.countryCode !== 'all');
  const hasAnyLocationFilter =
    hasCountryFilter ||
    (location.admin1Name && location.admin1Name !== 'all') ||
    (location.admin2Name && location.admin2Name !== 'all') ||
    (location.city && location.city !== 'all') ||
    (location.locality && location.locality !== 'all');

  const activeHospitalObj =
    selectedHospital !== 'all'
      ? hospitals.find((h) => h.id === selectedHospital) ?? null
      : null;

  const locationBreadcrumbParts = [
    location.locality && location.locality !== 'all' ? location.locality : null,
    location.city && location.city !== 'all' ? location.city : null,
    location.admin2Name && location.admin2Name !== 'all' ? location.admin2Name : null,
    location.admin1Name && location.admin1Name !== 'all' ? location.admin1Name : null,
    hasCountryFilter ? location.countryName || location.countryCode : null,
  ].filter(Boolean) as string[];

  const locationLabel =
    locationBreadcrumbParts.length > 0
      ? locationBreadcrumbParts.join(' · ')
      : 'Global Network (All Countries)';

  const loadExternalFallbackFacilities = useCallback(async () => {
    if (!hasCountryFilter) return;
    setIsLoadingExternal(true);
    setExternalError(null);
    try {
      const res = await fetchNearbyFacilities({
        countryCode: location.countryCode,
        admin1:
          location.admin1Code ||
          (location.admin1Name && location.admin1Name !== 'all'
            ? location.admin1Name
            : undefined),
        admin2:
          location.admin2Name && location.admin2Name !== 'all'
            ? location.admin2Name
            : undefined,
        city:
          location.city && location.city !== 'all' ? location.city : undefined,
        radiusKm: 25,
        category: 'all',
      });
      setExternalDiscovery(res);
    } catch (err) {
      setExternalError(
        err instanceof Error
          ? err.message
          : 'Unable to query external OpenStreetMap facilities.'
      );
      setExternalDiscovery(null);
    } finally {
      setIsLoadingExternal(false);
    }
  }, [
    hasCountryFilter,
    location.countryCode,
    location.admin1Code,
    location.admin1Name,
    location.admin2Name,
    location.city,
  ]);

  // Automatically check OpenStreetMap facilities ONLY when a city/country has 0 registered SmartMed hospitals
  useEffect(() => {
    setExternalDiscovery(null);
    setExternalError(null);
    if (!isLoading && hasCountryFilter && hospitals.length === 0) {
      void loadExternalFallbackFacilities();
    }
  }, [
    isLoading,
    hasCountryFilter,
    hospitals.length,
    loadExternalFallbackFacilities,
  ]);

  return (
    <section
      aria-label="Global Location and Hospital Scope"
      className="mb-6 rounded-lg border border-slate-200 bg-white overflow-hidden"
    >
      {/* Top Active Context Strip */}
      <div className="flex flex-col gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
            <Globe className="h-3.5 w-3.5 text-teal-700" />
            <span>Active Supply-Chain Scope:</span>
          </span>
          <span className="font-medium text-teal-800">{locationLabel}</span>
          <span className="text-slate-400" aria-hidden="true">
            →
          </span>
          <span className="font-medium text-slate-900">
            {activeHospitalObj
              ? activeHospitalObj.name
              : hospitals.length === 0
              ? 'No Registered Hospital'
              : `All ${hospitals.length} Registered Hospital${hospitals.length === 1 ? '' : 's'}`}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            |
          </span>
          <span className="font-mono-tabular text-slate-600">
            {summary.totalUnitsInStock.toLocaleString()} units · {summary.totalRecords}{' '}
            batch{summary.totalRecords === 1 ? '' : 'es'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hospitals.length > 0 && (
            <button
              type="button"
              onClick={onAddBatch}
              className="inline-flex items-center gap-1 rounded-md border border-teal-700 bg-white px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50 whitespace-nowrap"
            >
              <PackagePlus className="h-3.5 w-3.5" />
              <span>Add Medicine Batch</span>
            </button>
          )}
          {(hasAnyLocationFilter || selectedHospital !== 'all') && (
            <button
              type="button"
              onClick={onResetGlobalLocation}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset to Global View</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
          >
            {isExpanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>Hide Location Controls</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Change Location / Hospital</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="p-4 space-y-4">
          {/* Step 1: Global Country-Specific Cascading Location Selection */}
          <div className="space-y-2">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <MapPin className="h-3.5 w-3.5 text-teal-700" />
                <span>
                  1. Global Location Selection (Country → Administrative Divisions → City / Locality)
                </span>
              </div>
              <span className="text-[11px] text-slate-500">
                Updates hospitals, inventory, expiry, stockout, redistribution, procurement &amp; AI scope
              </span>
            </div>

            <LocationCascadeSelector
              mode="filter"
              countryCode={location.countryCode || 'all'}
              admin1Code={location.admin1Code}
              admin1Name={location.admin1Name || 'all'}
              admin2Name={location.admin2Name || 'all'}
              city={location.city || 'all'}
              locality={location.locality || 'all'}
              knownLocalities={knownLocalities}
              showLocality={true}
              onLocationChange={onLocationChange}
            />
          </div>

          {/* Step 2: Location-Specific Registered SmartMed Hospitals */}
          <div className="border-t border-slate-100 pt-3 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Building2 className="h-3.5 w-3.5 text-teal-700" />
                <span>
                  2. Registered SmartMed Network Hospitals in Scope ({hospitals.length}
                  {hasAnyLocationFilter
                    ? ` of ${totalRegisteredCount} total`
                    : ''}
                  )
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="global-hospital-select"
                  className="text-xs font-medium text-slate-600 whitespace-nowrap"
                >
                  Active Hospital:
                </label>
                <select
                  id="global-hospital-select"
                  value={selectedHospital}
                  disabled={hospitals.length === 0}
                  onChange={(e) => onHospitalChange(e.target.value)}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {hospitals.length === 0 ? (
                    <option value="all">No SmartMed Hospital Registered Here</option>
                  ) : (
                    <>
                      <option value="all">
                        All {hospitals.length} Hospital{hospitals.length === 1 ? '' : 's'} in{' '}
                        {hasAnyLocationFilter ? 'Location' : 'Network'}
                      </option>
                      {hospitals.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name} — {h.location.city}
                          {h.location.locality ? ` (${h.location.locality})` : ''} · {h.totalUnits} units
                        </option>
                      ))}
                    </>
                  )}
                </select>

                <button
                  type="button"
                  onClick={onRegisterHospitalInLocation}
                  className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Register Hospital</span>
                </button>
              </div>
            </div>

            {/* Hospital quick selector cards when hospitals exist */}
            {hospitals.length > 0 ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {hospitals.map((h) => {
                  const isSelected = selectedHospital === h.id;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() =>
                        onHospitalChange(isSelected ? 'all' : h.id)
                      }
                      className={`rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                        isSelected
                          ? 'border-teal-700 bg-teal-50/70'
                          : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-slate-900 truncate">
                          {h.name}
                        </span>
                        <span
                          className={`font-mono-tabular text-[11px] font-semibold shrink-0 ${
                            isSelected ? 'text-teal-800' : 'text-slate-600'
                          }`}
                        >
                          {h.totalUnits}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {h.location.locality ? `${h.location.locality}, ` : ''}
                        {h.location.city} · {h.medicineRecordCount} batch
                        {h.medicineRecordCount === 1 ? '' : 'es'}
                      </p>
                    </button>
                  );
                })}
              </div>
            ) : !isLoading && hasCountryFilter ? (
              /* Strict Empty-Location State + Separate External OpenStreetMap Panel */
              <div className="space-y-3">
                <div className="flex flex-col gap-3 rounded-md border border-amber-200 bg-amber-50/80 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-amber-950">
                      No SmartMed Network Hospital is currently registered in this location.
                    </p>
                    <p className="text-xs text-amber-900">
                      Selected scope: <span className="font-medium">{locationLabel}</span>. Inventory, stockout, expiry, and procurement metrics reflect 0 registered hospitals until a hospital is registered here.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onRegisterHospitalInLocation}
                    className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Register Hospital Here</span>
                  </button>
                </div>

                {/* Strictly Separated External OpenStreetMap Facilities Panel */}
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2">
                      <Compass className="h-4 w-4 text-teal-700 shrink-0" />
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          External OpenStreetMap Facilities Discovered (Stock Data Unavailable)
                        </p>
                        <p className="text-[11px] text-slate-600">
                          External real-world facilities are shown strictly for emergency discovery and are never added to your SmartMed Network Hospital selector or inventory totals.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isLoadingExternal}
                      onClick={() => void loadExternalFallbackFacilities()}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap self-start sm:self-center"
                    >
                      {isLoadingExternal ? 'Searching OSM...' : 'Refresh External Facilities'}
                    </button>
                  </div>

                  {isLoadingExternal ? (
                    <p className="text-xs text-slate-500">
                      Searching OpenStreetMap for real-world hospitals &amp; pharmacies near {locationLabel}...
                    </p>
                  ) : externalError ? (
                    <p className="text-xs text-red-700" role="alert">
                      {externalError}
                    </p>
                  ) : externalDiscovery && externalDiscovery.externalFacilities.length > 0 ? (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {externalDiscovery.externalFacilities.slice(0, 6).map((fac) => (
                        <div
                          key={fac.id}
                          className="rounded border border-slate-200 bg-white px-3 py-2 text-xs space-y-0.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-medium text-slate-900 truncate">
                              {fac.name}
                            </span>
                            <span className="font-mono-tabular text-[11px] text-teal-700 shrink-0">
                              {fac.distanceKm} km
                            </span>
                          </div>
                          <p className="text-[11px] capitalize text-slate-500">
                            {fac.facilityType} · {fac.availabilityStatus}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {fac.phone !== 'Information unavailable'
                              ? fac.phone
                              : 'Phone unavailable'}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : externalDiscovery ? (
                    <p className="text-xs text-slate-500">{externalDiscovery.note}</p>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
