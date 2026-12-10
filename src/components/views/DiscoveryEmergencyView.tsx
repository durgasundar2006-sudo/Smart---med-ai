import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Globe,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  XCircle,
} from 'lucide-react';
import { StatCard } from '../ui/StatCard';
import { EmptyDataState } from '../ui/EmptyDataState';
import {
  LocationCascadeSelector,
  type CascadingLocationSelection,
} from '../ui/LocationCascadeSelector';
import { FacilityDiscoveryMap } from '../map/FacilityDiscoveryMap';
import {
  closeEmergencyRequestApi,
  createEmergencyRequestApi,
  createProcurementFromEmergencyApi,
  fetchEmergencyConfig,
  fetchEmergencyProviders,
  fetchEmergencyRequests,
  fetchEmergencyShortages,
  fetchNearbyFacilities,
  logManualEmergencyContactApi,
  recordEmergencyResponseApi,
  sendAutomatedEmergencyMessageApi,
  updateEmergencyConfigApi,
  type EmergencyShortageSummaryItem,
  type HospitalWithStats,
} from '../../services/api';
import type {
  ActiveLocationContext,
  DiscoveredFacilityRecord,
  EmergencyAutomationConfig,
  EmergencyContactChannel,
  EmergencyProviderStatus,
  EmergencyRequestRecord,
  EmergencyRequestStatus,
  NearbyFacilitiesResult,
  RedistributionRecommendation,
} from '../../types/inventory';

interface DiscoveryEmergencyViewProps {
  isCompact: boolean;
  hospitals: HospitalWithStats[];
  locationContext: ActiveLocationContext;
  selectedHospital: string;
  preselectedShortageItemId: string | null;
  onClearPreselectedShortage: () => void;
  onSelectStage8Transfer: (rec: RedistributionRecommendation) => void;
  onProcurementCreated: (message: string) => Promise<void>;
  onNavigateToProcurement: () => void;
}

function getEmergencyStatusTextClass(status: EmergencyRequestStatus): string {
  if (status === 'Availability Confirmed' || status === 'Completed') return 'text-emerald-700';
  if (status === 'Sent' || status === 'Delivered') return 'text-teal-700';
  if (status === 'Awaiting Response' || status === 'Awaiting Approval') return 'text-amber-700';
  if (status === 'Unavailable' || status === 'Rejected') return 'text-red-700';
  return 'text-slate-600';
}

function sanitizeDigits(raw: string): string {
  return raw.replace(/[^\d]/g, '');
}

function sanitizeTelHref(raw: string): string {
  return raw.replace(/[^\d+]/g, '');
}

function buildStandardEmergencyDraft(
  shortage: EmergencyShortageSummaryItem,
  requiredQty: number
): string {
  return [
    'URGENT MEDICINE AVAILABILITY REQUEST',
    '',
    `Hospital: ${shortage.hospitalName}`,
    `Location: ${shortage.hospitalCity}, ${shortage.hospitalCountryName}`,
    `Medicine Required: ${shortage.medicineName}`,
    `Strength / Dosage: ${shortage.strength} (${shortage.dosageForm})`,
    `Quantity Needed: ${requiredQty} ${shortage.unit}`,
    `Urgency Priority: ${shortage.riskLevel}`,
    `Reference: SmartMed AI Emergency Supply Desk (${shortage.itemId})`,
    '',
    'Please confirm if your facility has usable, non-expired stock available for emergency transfer or supply, and reply with available quantity, expiry date, and unit pricing.',
  ].join('\n');
}

export function DiscoveryEmergencyView({
  isCompact,
  hospitals,
  locationContext,
  selectedHospital,
  preselectedShortageItemId,
  onClearPreselectedShortage,
  onSelectStage8Transfer,
  onProcurementCreated,
  onNavigateToProcurement,
}: DiscoveryEmergencyViewProps) {
  const sectionGap = isCompact ? 'space-y-4' : 'space-y-6';

  // Emergency backend state
  const [shortages, setShortages] = useState<EmergencyShortageSummaryItem[]>([]);
  const [requests, setRequests] = useState<EmergencyRequestRecord[]>([]);
  const [providers, setProviders] = useState<EmergencyProviderStatus | null>(null);
  const [config, setConfig] = useState<EmergencyAutomationConfig | null>(null);
  const [isLoadingEmergency, setIsLoadingEmergency] = useState(true);
  const [emergencyFeedback, setEmergencyFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
    requiredEnvVars?: string[];
  } | null>(null);

  // Discovery search controls
  const [searchMode, setSearchMode] = useState<'shortage' | 'global'>(
    locationContext.countryCode && locationContext.countryCode !== 'all' ? 'global' : 'shortage'
  );
  const [selectedShortageId, setSelectedShortageId] = useState<string>('');
  const [locationSelection, setLocationSelection] = useState<CascadingLocationSelection>({
    countryCode:
      locationContext.countryCode && locationContext.countryCode !== 'all'
        ? locationContext.countryCode
        : 'IN',
    countryName: locationContext.countryName || 'India',
    admin1Code: locationContext.admin1Code || '',
    admin1Name:
      locationContext.admin1Name && locationContext.admin1Name !== 'all'
        ? locationContext.admin1Name
        : '',
    admin2Name:
      locationContext.admin2Name && locationContext.admin2Name !== 'all'
        ? locationContext.admin2Name
        : '',
    city:
      locationContext.city && locationContext.city !== 'all'
        ? locationContext.city
        : 'Chennai',
    locality:
      locationContext.locality && locationContext.locality !== 'all'
        ? locationContext.locality
        : '',
    latitude: locationContext.latitude ?? 13.0827,
    longitude: locationContext.longitude ?? 80.2707,
    schema: null,
  });
  const [radiusKm, setRadiusKm] = useState<number>(10);
  const [customRadiusInput, setCustomRadiusInput] = useState<string>('10');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [recordFilterTab, setRecordFilterTab] = useState<'all' | 'network' | 'external'>('all');

  const [discoveryResult, setDiscoveryResult] = useState<NearbyFacilitiesResult | null>(null);
  const [isSearchingFacilities, setIsSearchingFacilities] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [selectedFacility, setSelectedFacility] = useState<DiscoveredFacilityRecord | null>(null);

  // Emergency outreach composer
  const [requiredQtyInput, setRequiredQtyInput] = useState<string>('');
  const [editableMessage, setEditableMessage] = useState<string>('');
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);

  // Policy modal/panel toggle
  const [showPolicyEditor, setShowPolicyEditor] = useState(false);

  // Response recording inline state
  const [respondingRequestId, setRespondingRequestId] = useState<string | null>(null);
  const [responseOutcome, setResponseOutcome] = useState<'Availability Confirmed' | 'Unavailable'>(
    'Availability Confirmed'
  );
  const [confirmedQtyInput, setConfirmedQtyInput] = useState<string>('');
  const [confirmedExpiryInput, setConfirmedExpiryInput] = useState<string>('');
  const [confirmedPriceInput, setConfirmedPriceInput] = useState<string>('');
  const [responseNoteInput, setResponseNoteInput] = useState<string>('');
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  const loadEmergencyState = useCallback(async () => {
    setIsLoadingEmergency(true);
    const scopeFilters = {
      countryCode: locationContext.countryCode,
      admin1: locationContext.admin1Name,
      admin2: locationContext.admin2Name,
      city: locationContext.city,
      locality: locationContext.locality,
      hospitalId: selectedHospital,
    };
    try {
      const [shortRes, reqRes, provRes, cfgRes] = await Promise.all([
        fetchEmergencyShortages(scopeFilters),
        fetchEmergencyRequests(scopeFilters),
        fetchEmergencyProviders(),
        fetchEmergencyConfig(),
      ]);
      setShortages(shortRes.shortages);
      setRequests(reqRes.requests);
      setProviders(provRes);
      setConfig(cfgRes.config);
    } catch (err) {
      setEmergencyFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load emergency state.',
      });
    } finally {
      setIsLoadingEmergency(false);
    }
  }, [
    locationContext.countryCode,
    locationContext.admin1Name,
    locationContext.admin2Name,
    locationContext.city,
    locationContext.locality,
    selectedHospital,
  ]);

  useEffect(() => {
    void loadEmergencyState();
  }, [loadEmergencyState, hospitals]);

  // Sync global location context updates into search-anywhere fields cleanly
  useEffect(() => {
    if (locationContext.countryCode && locationContext.countryCode !== 'all') {
      setLocationSelection((prev) => ({
        ...prev,
        countryCode: locationContext.countryCode,
        countryName: locationContext.countryName || prev.countryName,
        admin1Code: locationContext.admin1Code || '',
        admin1Name:
          locationContext.admin1Name && locationContext.admin1Name !== 'all'
            ? locationContext.admin1Name
            : '',
        admin2Name:
          locationContext.admin2Name && locationContext.admin2Name !== 'all'
            ? locationContext.admin2Name
            : '',
        city:
          locationContext.city && locationContext.city !== 'all'
            ? locationContext.city
            : '',
        locality:
          locationContext.locality && locationContext.locality !== 'all'
            ? locationContext.locality
            : '',
        latitude: locationContext.latitude ?? prev.latitude,
        longitude: locationContext.longitude ?? prev.longitude,
      }));
    }
  }, [locationContext]);

  const activeShortage = useMemo(() => {
    if (shortages.length === 0) return null;
    if (selectedShortageId) {
      const found = shortages.find((s) => s.itemId === selectedShortageId);
      if (found) return found;
    }
    return shortages[0];
  }, [shortages, selectedShortageId]);

  useEffect(() => {
    if (preselectedShortageItemId && shortages.some((s) => s.itemId === preselectedShortageItemId)) {
      setSelectedShortageId(preselectedShortageItemId);
      setSearchMode('shortage');
      onClearPreselectedShortage();
    } else if (!selectedShortageId && shortages.length > 0) {
      setSelectedShortageId(shortages[0].itemId);
    }
  }, [preselectedShortageItemId, shortages, selectedShortageId, onClearPreselectedShortage]);

  useEffect(() => {
    if (!activeShortage) return;
    const qty = activeShortage.recommendedEmergencyQuantity;
    setRequiredQtyInput(String(qty));
    setEditableMessage(buildStandardEmergencyDraft(activeShortage, qty));
  }, [activeShortage]);

  const runFacilitySearch = useCallback(
    async (opts?: {
      centerLat?: number;
      centerLng?: number;
      overrideRadius?: number;
      overrideCategory?: string;
      modeOverride?: 'shortage' | 'global';
    }) => {
      const r = opts?.overrideRadius ?? radiusKm;
      const cat = opts?.overrideCategory ?? categoryFilter;
      const mode = opts?.modeOverride ?? searchMode;

      setIsSearchingFacilities(true);
      setDiscoveryError(null);

      try {
        let res: NearbyFacilitiesResult;
        if (opts?.centerLat !== undefined && opts?.centerLng !== undefined) {
          res = await fetchNearbyFacilities({
            centerLat: opts.centerLat,
            centerLng: opts.centerLng,
            radiusKm: r,
            category: cat,
          });
        } else if (mode === 'shortage' && activeShortage) {
          res = await fetchNearbyFacilities({
            centerLat: activeShortage.latitude,
            centerLng: activeShortage.longitude,
            countryCode: activeShortage.hospitalCountryCode,
            radiusKm: r,
            category: cat,
          });
        } else {
          res = await fetchNearbyFacilities({
            countryCode: locationSelection.countryCode || 'IN',
            admin1: locationSelection.admin1Code || locationSelection.admin1Name || undefined,
            admin2: locationSelection.admin2Name || undefined,
            city: locationSelection.city || undefined,
            radiusKm: r,
            category: cat,
          });
        }

        setDiscoveryResult(res);
        setSelectedFacility((prev) => {
          if (prev && res.facilities.some((f) => f.id === prev.id)) {
            return res.facilities.find((f) => f.id === prev.id) ?? null;
          }
          return res.externalFacilities[0] ?? res.facilities[0] ?? null;
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'OpenStreetMap discovery request failed.';
        setDiscoveryError(msg);
      } finally {
        setIsSearchingFacilities(false);
      }
    },
    [radiusKm, categoryFilter, searchMode, activeShortage, locationSelection]
  );

  // Automatically trigger initial discovery when switching to active shortage or global scope
  useEffect(() => {
    if (searchMode === 'shortage' && activeShortage && !discoveryResult && !isSearchingFacilities) {
      void runFacilitySearch({ modeOverride: 'shortage' });
    } else if (
      searchMode === 'global' &&
      locationSelection.countryCode &&
      !discoveryResult &&
      !isSearchingFacilities
    ) {
      void runFacilitySearch({ modeOverride: 'global' });
    }
  }, [
    searchMode,
    activeShortage,
    locationSelection.countryCode,
    discoveryResult,
    isSearchingFacilities,
    runFacilitySearch,
  ]);

  const handleApplyCustomRadius = () => {
    const parsed = Number(customRadiusInput);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 100) {
      setDiscoveryError('Custom search radius must be between 1 and 100 km.');
      return;
    }
    const clamped = Math.round(parsed);
    setRadiusKm(clamped);
    setCustomRadiusInput(String(clamped));
    void runFacilitySearch({ overrideRadius: clamped });
  };

  const displayedFacilities = useMemo(() => {
    if (!discoveryResult) return [];
    if (recordFilterTab === 'network') return discoveryResult.networkHospitals;
    if (recordFilterTab === 'external') return discoveryResult.externalFacilities;
    return discoveryResult.facilities;
  }, [discoveryResult, recordFilterTab]);

  const mapCenter = useMemo(() => {
    if (
      discoveryResult?.centerLatitude !== null &&
      discoveryResult?.centerLatitude !== undefined &&
      discoveryResult?.centerLongitude !== null &&
      discoveryResult?.centerLongitude !== undefined
    ) {
      return {
        lat: discoveryResult.centerLatitude,
        lng: discoveryResult.centerLongitude,
      };
    }
    if (searchMode === 'shortage' && activeShortage) {
      return { lat: activeShortage.latitude, lng: activeShortage.longitude };
    }
    return {
      lat: locationSelection.latitude ?? 13.0827,
      lng: locationSelection.longitude ?? 80.2707,
    };
  }, [discoveryResult, searchMode, activeShortage, locationSelection]);

  const handlePrepareRequest = async (
    facility: DiscoveredFacilityRecord,
    mode: 'Manual Confirmation' | 'Pre-authorized Automatic',
    contactMethod: EmergencyContactChannel | 'manual-review'
  ): Promise<EmergencyRequestRecord | null> => {
    if (!activeShortage) {
      setEmergencyFeedback({
        type: 'error',
        text: 'Select a Critical or High Risk medicine shortage before creating an emergency request.',
      });
      return null;
    }
    const qty = Math.max(1, Math.round(Number(requiredQtyInput) || activeShortage.recommendedEmergencyQuantity));

    setIsSubmittingAction(true);
    setEmergencyFeedback(null);
    try {
      const res = await createEmergencyRequestApi({
        itemId: activeShortage.itemId,
        targetFacilityId: facility.externalProviderId,
        targetFacilityName: facility.name,
        targetFacilityType: facility.facilityType,
        targetFacilityRecordType: facility.recordType,
        targetFacilityAddress: facility.address,
        targetFacilityDistanceKm: facility.distanceKm,
        targetFacilityPhone: facility.phone,
        targetFacilityEmail: facility.email,
        contactMethod,
        mode,
        requiredQuantity: qty,
        preparedMessage: editableMessage,
      });
      setEmergencyFeedback({ type: 'success', text: res.message });
      await loadEmergencyState();
      return res.request;
    } catch (err) {
      setEmergencyFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to prepare emergency request.',
      });
      return null;
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleManualChannelClick = async (
    channel: EmergencyContactChannel,
    existingRequest?: EmergencyRequestRecord
  ) => {
    const targetFac = selectedFacility;
    const phone = existingRequest?.targetFacilityPhone ?? targetFac?.phone ?? 'Information unavailable';
    const email = existingRequest?.targetFacilityEmail ?? targetFac?.email ?? 'Information unavailable';
    const msgText = existingRequest?.preparedMessage ?? editableMessage;

    if (channel === 'phone' || channel === 'whatsapp') {
      if (phone === 'Information unavailable') {
        setEmergencyFeedback({
          type: 'error',
          text: 'Public phone number is unavailable for this facility in OpenStreetMap.',
        });
        return;
      }
    }
    if (channel === 'email' && email === 'Information unavailable') {
      setEmergencyFeedback({
        type: 'error',
        text: 'Public email address is unavailable for this facility in OpenStreetMap.',
      });
      return;
    }

    let reqRecord = existingRequest ?? null;
    if (!reqRecord && targetFac) {
      reqRecord = await handlePrepareRequest(targetFac, 'Manual Confirmation', channel);
    }
    if (!reqRecord) return;

    setIsSubmittingAction(true);
    try {
      const logged = await logManualEmergencyContactApi(reqRecord.id, channel);
      setEmergencyFeedback({
        type: 'info',
        text: `${logged.message} Record the facility's reply below once confirmed.`,
      });
      await loadEmergencyState();

      // Trigger standard browser tel:/wa.me/mailto link cleanly via hidden anchor (avoiding window.open)
      const a = document.createElement('a');
      if (channel === 'phone') {
        a.href = `tel:${sanitizeTelHref(phone)}`;
      } else if (channel === 'whatsapp') {
        a.href = `https://wa.me/${sanitizeDigits(phone)}?text=${encodeURIComponent(msgText)}`;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      } else if (channel === 'email') {
        const subject = `URGENT MEDICINE AVAILABILITY REQUEST: ${reqRecord.medicineName}`;
        a.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(
          subject
        )}&body=${encodeURIComponent(msgText)}`;
      }
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      setEmergencyFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to log manual contact attempt.',
      });
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleAutomatedSend = async (
    channel: 'whatsapp' | 'email' | 'sms',
    existingRequest?: EmergencyRequestRecord
  ) => {
    let reqRecord = existingRequest ?? null;
    if (!reqRecord && selectedFacility) {
      reqRecord = await handlePrepareRequest(
        selectedFacility,
        'Pre-authorized Automatic',
        channel
      );
    }
    if (!reqRecord) return;

    setIsSubmittingAction(true);
    setEmergencyFeedback(null);
    try {
      const res = await sendAutomatedEmergencyMessageApi(reqRecord.id, channel);
      if (!res.ok) {
        setEmergencyFeedback({
          type: 'error',
          text: res.error ?? 'Automated send could not be completed.',
          requiredEnvVars: res.requiredEnvVars,
        });
      } else {
        setEmergencyFeedback({
          type: 'success',
          text: res.message ?? 'Automated message sent.',
        });
      }
      await loadEmergencyState();
    } catch (err) {
      setEmergencyFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Automated emergency send failed.',
      });
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleToggleAutomationPolicy = async (patch: Partial<EmergencyAutomationConfig>) => {
    setIsSubmittingAction(true);
    try {
      const res = await updateEmergencyConfigApi(patch);
      setConfig(res.config);
      setEmergencyFeedback({ type: 'success', text: res.message });
    } catch (err) {
      setEmergencyFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update automation policy.',
      });
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(editableMessage);
      setEmergencyFeedback({
        type: 'info',
        text: 'Standardized emergency request message copied to clipboard.',
      });
    } catch {
      setEmergencyFeedback({
        type: 'error',
        text: 'Clipboard access blocked; copy the message text manually from the editor.',
      });
    }
  };

  const openResponseRecorder = (req: EmergencyRequestRecord) => {
    setRespondingRequestId(req.id);
    setResponseOutcome('Availability Confirmed');
    setConfirmedQtyInput(String(req.requiredQuantity));
    setConfirmedExpiryInput('');
    setConfirmedPriceInput('');
    setResponseNoteInput('');
  };

  const handleSaveFacilityResponse = async (req: EmergencyRequestRecord) => {
    setIsSubmittingAction(true);
    setEmergencyFeedback(null);
    try {
      const payload =
        responseOutcome === 'Availability Confirmed'
          ? {
              outcome: responseOutcome,
              confirmedAvailableQuantity: Number(confirmedQtyInput),
              confirmedExpiryDate: confirmedExpiryInput.trim() || undefined,
              confirmedUnitPrice: confirmedPriceInput.trim()
                ? Number(confirmedPriceInput)
                : undefined,
              note: responseNoteInput.trim() || undefined,
            }
          : {
              outcome: responseOutcome,
              note: responseNoteInput.trim() || undefined,
            };

      const res = await recordEmergencyResponseApi(req.id, payload);
      setRespondingRequestId(null);
      setEmergencyFeedback({ type: 'success', text: res.message });
      await loadEmergencyState();
    } catch (err) {
      setEmergencyFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save facility response.',
      });
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleEscalateNextFacility = (unavailableReq: EmergencyRequestRecord) => {
    if (!discoveryResult) return;
    const alreadyContactedIds = new Set(
      requests
        .filter((r) => r.itemId === unavailableReq.itemId)
        .map((r) => r.targetFacilityId)
    );
    const nextCandidate = discoveryResult.externalFacilities.find(
      (f) => !alreadyContactedIds.has(f.externalProviderId)
    );
    if (!nextCandidate) {
      setEmergencyFeedback({
        type: 'info',
        text: 'All discovered external facilities in the current radius have already been contacted. Expand search radius or search another map area.',
      });
      return;
    }
    setSelectedFacility(nextCandidate);
    setEmergencyFeedback({
      type: 'info',
      text: `Escalated to next nearest facility: ${nextCandidate.name} (${nextCandidate.distanceKm} km). Review contact channels below.`,
    });
  };

  const handleCreateProcurementFromConfirmed = async (req: EmergencyRequestRecord) => {
    setIsSubmittingAction(true);
    setEmergencyFeedback(null);
    try {
      const res = await createProcurementFromEmergencyApi(req.id);
      setEmergencyFeedback({ type: 'success', text: res.message });
      await Promise.all([loadEmergencyState(), onProcurementCreated(res.message)]);
    } catch (err) {
      setEmergencyFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to create Stage 9 procurement request.',
      });
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleCloseRequest = async (reqId: string, status: 'Completed' | 'Rejected') => {
    setIsSubmittingAction(true);
    try {
      const res = await closeEmergencyRequestApi(reqId, status);
      setEmergencyFeedback({ type: 'info', text: res.message });
      await loadEmergencyState();
    } catch (err) {
      setEmergencyFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update emergency request status.',
      });
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const confirmedCount = requests.filter((r) => r.status === 'Availability Confirmed').length;
  const awaitingCount = requests.filter(
    (r) => r.status === 'Awaiting Response' || r.status === 'Sent' || r.status === 'Delivered'
  ).length;

  return (
    <div className={sectionGap}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Global Hospital Discovery &amp; Emergency Supply Outreach
          </h2>
          <p className="text-sm text-slate-600">
            Discover real-world hospitals, clinics, pharmacies &amp; medical wholesalers worldwide via OpenStreetMap, strictly separated from SmartMed Network inventory.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowPolicyEditor((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap self-start sm:self-auto"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
          <span>{showPolicyEditor ? 'Hide Automation Policy' : 'Automation & Provider Policy'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Critical / High Risk Shortages"
          value={isLoadingEmergency ? '...' : String(shortages.length)}
          detail="Detected from Stage 6 forecast & expiry rules"
          tone={shortages.length > 0 ? 'critical' : 'positive'}
          isCompact={isCompact}
        />
        <StatCard
          label="Discovered Facilities in Radius"
          value={
            isSearchingFacilities
              ? '...'
              : String(discoveryResult?.facilities.length ?? 0)
          }
          detail={
            discoveryResult
              ? `${discoveryResult.networkHospitals.length} network · ${discoveryResult.externalFacilities.length} external OSM`
              : 'Run discovery search below'
          }
          tone="neutral"
          isCompact={isCompact}
        />
        <StatCard
          label="Emergency Outreach Queue"
          value={String(requests.length)}
          detail={`${awaitingCount} awaiting reply · ${confirmedCount} confirmed`}
          tone={confirmedCount > 0 ? 'positive' : 'neutral'}
          isCompact={isCompact}
        />
        <StatCard
          label="Outbound Messaging Mode"
          value={config?.enabled ? 'Pre-Authorized' : 'Manual Mode'}
          detail={
            providers?.anyAutomatedProviderConfigured
              ? 'Server provider credentials active'
              : 'Manual tel / WhatsApp / mailto active (no API keys)'
          }
          tone={config?.enabled ? 'warning' : 'neutral'}
          isCompact={isCompact}
        />
      </div>

      {emergencyFeedback && (
        <div
          role={emergencyFeedback.type === 'error' ? 'alert' : 'status'}
          className={`flex flex-col gap-2 rounded-lg border p-3.5 text-xs ${
            emergencyFeedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-900'
              : emergencyFeedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-sky-200 bg-sky-50 text-sky-900'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              {emergencyFeedback.type === 'error' ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
              )}
              <div>
                <p>{emergencyFeedback.text}</p>
                {emergencyFeedback.requiredEnvVars && emergencyFeedback.requiredEnvVars.length > 0 && (
                  <p className="mt-1 font-mono-tabular text-[11px]">
                    Required server env vars: {emergencyFeedback.requiredEnvVars.join(', ')}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEmergencyFeedback(null)}
              className="text-xs font-medium underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {showPolicyEditor && config && providers && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-col gap-1 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Pre-Authorized Emergency Automation &amp; Messaging Provider Status
              </h3>
              <p className="text-xs text-slate-500">
                Automated outbound messages never execute unless explicitly pre-authorized, contact info is verified, rate/cooldown limits pass, and server credentials are configured.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-900 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={config.enabled}
                disabled={isSubmittingAction}
                onChange={(e) => void handleToggleAutomationPolicy({ enabled: e.target.checked })}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>Enable Pre-Authorized Automation</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Max Auto Messages / Hour
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={config.maxMessagesPerHour}
                onChange={(e) =>
                  void handleToggleAutomationPolicy({
                    maxMessagesPerHour: Number(e.target.value),
                  })
                }
                className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono-tabular text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Cooldown Per Facility (min)
              </label>
              <input
                type="number"
                min={5}
                max={1440}
                value={config.cooldownMinutes}
                onChange={(e) =>
                  void handleToggleAutomationPolicy({
                    cooldownMinutes: Number(e.target.value),
                  })
                }
                className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono-tabular text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Max Facilities / Shortage
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={config.maxFacilitiesPerShortage}
                onChange={(e) =>
                  void handleToggleAutomationPolicy({
                    maxFacilitiesPerShortage: Number(e.target.value),
                  })
                }
                className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono-tabular text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Allowed Priority Scope
              </label>
              <select
                value={config.allowedPriorities.includes('High Risk') ? 'both' : 'critical'}
                onChange={(e) =>
                  void handleToggleAutomationPolicy({
                    allowedPriorities:
                      e.target.value === 'both' ? ['Critical', 'High Risk'] : ['Critical'],
                  })
                }
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="critical">Critical Only</option>
                <option value="both">Critical + High Risk</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 md:grid-cols-3">
            {providers.providers.map((p) => (
              <div
                key={p.channel}
                className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">{p.label}</span>
                  <span
                    className={`font-semibold ${
                      p.configured ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {p.configured ? 'Server Ready' : 'Not Configured'}
                  </span>
                </div>
                <p className="font-mono-tabular text-[11px] text-slate-500">
                  Env: {p.requiredEnvVars.join(', ')}
                </p>
                <p className="text-[11px] text-slate-600">
                  Manual Confirmation Fallback: {p.manualFallbackSupported ? 'Available' : 'Unavailable'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 1: Global OpenStreetMap Discovery Controls + Map */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex rounded-md bg-slate-100 p-1 self-start">
            <button
              type="button"
              onClick={() => setSearchMode('shortage')}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                searchMode === 'shortage'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Center on Active Shortage Hospital
            </button>
            <button
              type="button"
              onClick={() => setSearchMode('global')}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                searchMode === 'global'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Search Anywhere Worldwide
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-600 inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-teal-700" />
              Radius:
            </span>
            {[5, 10, 25].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setRadiusKm(r);
                  setCustomRadiusInput(String(r));
                  void runFacilitySearch({ overrideRadius: r });
                }}
                className={`rounded border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  radiusKm === r
                    ? 'border-teal-600 bg-teal-50 text-teal-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {r} km
              </button>
            ))}

            <div className="inline-flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={100}
                aria-label="Custom search radius in km"
                value={customRadiusInput}
                onChange={(e) => setCustomRadiusInput(e.target.value)}
                className="w-16 rounded-md border border-slate-200 px-2 py-1 font-mono-tabular text-xs text-slate-900"
              />
              <button
                type="button"
                onClick={handleApplyCustomRadius}
                className="rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Apply km
              </button>
            </div>

            <select
              aria-label="Facility category filter"
              value={categoryFilter}
              onChange={(e) => {
                const next = e.target.value;
                setCategoryFilter(next);
                void runFacilitySearch({ overrideCategory: next });
              }}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900"
            >
              <option value="all">All Facility Types</option>
              <option value="hospital">Hospitals</option>
              <option value="clinic">Clinics</option>
              <option value="pharmacy">Pharmacies</option>
              <option value="wholesaler">Medicine Wholesalers</option>
              <option value="distributor">Medical Distributors</option>
              <option value="warehouse">Medical Warehouses</option>
            </select>

            <button
              type="button"
              disabled={isSearchingFacilities}
              onClick={() => void runFacilitySearch()}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
            >
              <Search className="h-3.5 w-3.5" />
              <span>{isSearchingFacilities ? 'Searching...' : 'Discover Facilities'}</span>
            </button>
          </div>
        </div>

        {searchMode === 'shortage' ? (
          <div className="flex flex-col gap-2 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-slate-700">Active Shortage Target:</span>
              {shortages.length === 0 ? (
                <span className="text-slate-500">
                  No Critical or High Risk shortages detected. Switch to Search Anywhere Worldwide.
                </span>
              ) : (
                <select
                  aria-label="Select critical or high risk shortage"
                  value={activeShortage?.itemId ?? ''}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedShortageId(nextId);
                    const target = shortages.find((s) => s.itemId === nextId);
                    if (target) {
                      void runFacilitySearch({
                        centerLat: target.latitude,
                        centerLng: target.longitude,
                        modeOverride: 'shortage',
                      });
                    }
                  }}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
                >
                  {shortages.map((s) => (
                    <option key={s.itemId} value={s.itemId}>
                      [{s.riskLevel}] {s.medicineName} ({s.strength}) · {s.hospitalName} ({s.hospitalCity})
                    </option>
                  ))}
                </select>
              )}
            </div>
            {activeShortage && (
              <span className="font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                Usable: {activeShortage.usableStock} {activeShortage.unit} ·{' '}
                {activeShortage.estimatedDaysRemaining !== null
                  ? `${activeShortage.estimatedDaysRemaining}d left`
                  : 'Expired / 0 usable'}
              </span>
            )}
          </div>
        ) : (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 inline-flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-teal-700" />
                Global Country / Administrative Area / City Search
              </span>
              <span className="text-[11px] text-slate-500">
                Supports all 250 countries worldwide + pan/search on map
              </span>
            </div>
            <LocationCascadeSelector
              mode="hospital"
              countryCode={locationSelection.countryCode}
              admin1Code={locationSelection.admin1Code}
              admin1Name={locationSelection.admin1Name}
              admin2Name={locationSelection.admin2Name}
              city={locationSelection.city}
              onLocationChange={(next) => setLocationSelection(next)}
            />
          </div>
        )}

        {discoveryError && (
          <p className="text-xs text-red-700" role="alert">
            {discoveryError}
          </p>
        )}

        <FacilityDiscoveryMap
          centerLat={mapCenter.lat}
          centerLng={mapCenter.lng}
          radiusKm={radiusKm}
          facilities={displayedFacilities}
          selectedFacilityId={selectedFacility?.id ?? null}
          onSelectFacility={(fac) => setSelectedFacility(fac)}
          onSearchMapCenter={(lat, lng) => {
            void runFacilitySearch({ centerLat: lat, centerLng: lng });
          }}
        />

        {discoveryResult && (
          <div className="space-y-3 pt-1">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="inline-flex rounded-md bg-slate-100 p-1 self-start">
                {[
                  {
                    id: 'all' as const,
                    label: `All Discovered (${discoveryResult.facilities.length})`,
                  },
                  {
                    id: 'network' as const,
                    label: `SmartMed Network Hospitals (${discoveryResult.networkHospitals.length})`,
                  },
                  {
                    id: 'external' as const,
                    label: `External OSM Facilities (${discoveryResult.externalFacilities.length})`,
                  },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRecordFilterTab(tab.id)}
                    className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      recordFilterTab === tab.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">
                Provider: {discoveryResult.provider} · {discoveryResult.note}
              </p>
            </div>

            {displayedFacilities.length === 0 ? (
              <EmptyDataState
                icon={Building2}
                title={`No ${recordFilterTab === 'network' ? 'SmartMed Network Hospitals' : 'facilities'} found within ${radiusKm} km`}
                description={discoveryResult.note}
                nextStageNote="Expand the radius up to 100 km or pan the map to another city and click Search This Map Area."
                actionLabel={radiusKm < 50 ? 'Expand to 50 km' : undefined}
                onAction={
                  radiusKm < 50
                    ? () => {
                        setRadiusKm(50);
                        setCustomRadiusInput('50');
                        void runFacilitySearch({ overrideRadius: 50 });
                      }
                    : undefined
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5">Facility &amp; Record Type</th>
                      <th className="px-3 py-2.5">Type</th>
                      <th className="px-3 py-2.5">Location &amp; Address</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Distance</th>
                      <th className="px-3 py-2.5">Contact Information</th>
                      <th className="px-3 py-2.5">Availability Status</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {displayedFacilities.slice(0, 25).map((fac) => {
                      const isSelected = selectedFacility?.id === fac.id;
                      return (
                        <tr
                          key={fac.id}
                          className={`align-top transition-colors ${
                            isSelected ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-slate-900">{fac.name}</div>
                            <div
                              className={`text-[11px] font-medium ${
                                fac.recordType === 'SmartMed Network Hospital'
                                  ? 'text-teal-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {fac.recordType} · {fac.externalProviderId}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 capitalize text-slate-700 whitespace-nowrap">
                            {fac.facilityType}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 max-w-xs">
                            <div className="truncate">{fac.address}</div>
                            <div className="font-mono-tabular text-[11px] text-slate-400">
                              {fac.city}, {fac.country} ({fac.latitude}, {fac.longitude})
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold text-teal-700 whitespace-nowrap">
                            {fac.distanceKm} km
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">
                            <div className="font-mono-tabular text-[11px]">
                              Tel: {fac.phone}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                              Email: {fac.email}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {fac.contactAvailability}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`font-semibold ${
                                fac.availabilityStatus === 'Stock Confirmed'
                                  ? 'text-emerald-700'
                                  : 'text-slate-600'
                              }`}
                            >
                              {fac.availabilityStatus}
                            </span>
                            <div className="text-[11px] text-slate-400">{fac.dataSource}</div>
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedFacility(fac)}
                              className={`rounded border px-2.5 py-1 text-xs font-medium ${
                                isSelected
                                  ? 'border-teal-700 bg-teal-700 text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-teal-600 hover:text-teal-700'
                              }`}
                            >
                              {isSelected ? 'Selected' : 'Select'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* SECTION 2: Emergency Shortage Detection, Stage 8 Surplus Check & Contact Automation */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              1. Critical &amp; High-Risk Shortages + Stage 8 Network Surplus Check
            </h3>
            <p className="text-xs text-slate-500">
              Internal Stage 8 SmartMed surplus hospitals are checked first; external outreach applies when network surplus is absent or outside radius.
            </p>
          </div>

          {shortages.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No Critical or High Risk shortages currently exist in SmartMed AI inventory.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {shortages.map((s) => {
                const isSelected = activeShortage?.itemId === s.itemId;
                return (
                  <div
                    key={s.itemId}
                    onClick={() => {
                      setSelectedShortageId(s.itemId);
                      if (searchMode === 'shortage') {
                        void runFacilitySearch({
                          centerLat: s.latitude,
                          centerLng: s.longitude,
                          modeOverride: 'shortage',
                        });
                      }
                    }}
                    className={`cursor-pointer rounded-md border p-3 text-xs transition-colors space-y-2 ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {s.medicineName} ({s.strength})
                        </p>
                        <p className="text-slate-600">
                          {s.hospitalName} · {s.hospitalCity}, {s.hospitalCountryName}
                        </p>
                      </div>
                      <span
                        className={`font-semibold whitespace-nowrap ${
                          s.riskLevel === 'Critical' ? 'text-red-700' : 'text-orange-700'
                        }`}
                      >
                        {s.riskLevel}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-[11px] text-slate-600">
                      <span>
                        Usable: {s.usableStock} / Min {s.minimumStockLevel} {s.unit}
                      </span>
                      <span>Need: {s.recommendedEmergencyQuantity} {s.unit}</span>
                    </div>

                    {s.stage8SurplusMatches.length > 0 ? (
                      <div className="flex items-center justify-between gap-2 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1.5">
                        <span className="text-[11px] text-emerald-900">
                          Stage 8 Surplus Found: {s.stage8SurplusMatches[0].sourceHospitalName} (
                          {s.stage8SurplusMatches[0].recommendedQuantity} {s.unit},{' '}
                          {s.stage8SurplusMatches[0].distanceKm} km)
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectStage8Transfer(s.stage8SurplusMatches[0]);
                          }}
                          className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
                        >
                          <ArrowLeftRight className="h-3 w-3" />
                          Review Transfer
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-amber-700">
                        No eligible Stage 8 network surplus matched — use external facility discovery.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Outreach Composer & Channel Controls */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              2. Emergency Availability Request &amp; Contact Automation
            </h3>
            <p className="text-xs text-slate-500">
              Select a discovered facility from the map/table, verify contact info, and send via Manual Confirmation Mode or Pre-authorized Policy.
            </p>
          </div>

          {!activeShortage || !selectedFacility ? (
            <p className="text-xs text-slate-500 py-6">
              Select both an active Critical/High Risk shortage and a target facility from the discovery map/table above to prepare an outreach request.
            </p>
          ) : (
            <div className="space-y-3.5 text-xs">
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    Target: {selectedFacility.name}
                  </span>
                  <span className="font-mono-tabular text-teal-700 font-semibold">
                    {selectedFacility.distanceKm} km
                  </span>
                </div>
                <p className="text-slate-600">
                  {selectedFacility.recordType} · {selectedFacility.facilityType} ·{' '}
                  {selectedFacility.availabilityStatus}
                </p>
                <p className="font-mono-tabular text-[11px] text-slate-600">
                  Tel: {selectedFacility.phone} · Email: {selectedFacility.email}
                </p>
                {selectedFacility.website !== 'Information unavailable' && (
                  <p className="text-[11px] text-slate-500 truncate">
                    Web: {selectedFacility.website}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Required Quantity ({activeShortage.unit})
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={requiredQtyInput}
                    onChange={(e) => {
                      setRequiredQtyInput(e.target.value);
                      const num = Math.max(1, Number(e.target.value) || 1);
                      setEditableMessage(buildStandardEmergencyDraft(activeShortage, num));
                    }}
                    className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono-tabular text-xs text-slate-900"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => void handleCopyMessage()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Message Text</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Standardized Emergency Availability Request Message
                </label>
                <textarea
                  rows={7}
                  value={editableMessage}
                  onChange={(e) => setEditableMessage(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 p-2.5 font-mono-tabular text-[11px] text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <p className="font-semibold text-slate-800">
                  Manual Confirmation Mode (User-Approved Outreach)
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isSubmittingAction || !selectedFacility.hasPhone}
                    onClick={() => void handleManualChannelClick('phone')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700 disabled:opacity-45"
                  >
                    <Phone className="h-3.5 w-3.5" />
                    <span>Phone Call</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSubmittingAction || !selectedFacility.hasWhatsAppCandidate}
                    onClick={() => void handleManualChannelClick('whatsapp')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-45"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSubmittingAction || !selectedFacility.hasEmail}
                    onClick={() => void handleManualChannelClick('email')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-3 py-1.5 font-medium text-sky-800 hover:bg-sky-100 disabled:opacity-45"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    <span>Email</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSubmittingAction}
                    onClick={() =>
                      void handlePrepareRequest(
                        selectedFacility,
                        'Manual Confirmation',
                        'manual-review'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 font-medium text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    <span>Save Draft Request</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-slate-800">
                    Pre-Authorized Automatic Dispatch
                  </p>
                  <span className="text-[11px] text-slate-500">
                    Policy: {config?.enabled ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isSubmittingAction}
                    onClick={() => void handleAutomatedSend('whatsapp')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Auto-Send WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSubmittingAction}
                    onClick={() => void handleAutomatedSend('email')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Auto-Send Email</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSubmittingAction}
                    onClick={() => void handleAutomatedSend('sms')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Auto-Send SMS</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SECTION 3: Emergency Request History, Response Management & Stage 9 Procurement Integration */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col gap-1 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Emergency Request History, Availability Responses &amp; Stage 9 Escalation
            </h3>
            <p className="text-xs text-slate-500">
              Record confirmed availability or shortages, escalate to the next nearest facility, or create a Stage 9 External Supplier Procurement Request (stock never updates before Stage 9 delivery receipt).
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-slate-500 whitespace-nowrap">
            {requests.length} request(s)
          </span>
        </div>

        {requests.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            No emergency outreach requests created yet. Select a shortage and discovered facility above to prepare or initiate contact.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {requests.map((req) => {
              const isResponding = respondingRequestId === req.id;
              const isAuditExpanded = expandedAuditId === req.id;
              const canRecordResponse =
                req.status !== 'Rejected' &&
                req.status !== 'Completed' &&
                req.status !== 'Availability Confirmed';

              return (
                <div key={req.id} className="p-4 space-y-3 text-xs">
                  <div className="flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular font-semibold text-slate-900">
                          {req.id}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className={`font-semibold ${getEmergencyStatusTextClass(req.status)}`}>
                          {req.status}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-600">{req.availabilityStatus}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500">{req.mode}</span>
                      </div>

                      <p className="font-medium text-slate-900">
                        {req.medicineName} ({req.strength}) — Need{' '}
                        <span className="font-mono-tabular">
                          {req.requiredQuantity} {req.unit}
                        </span>{' '}
                        for {req.requestingHospitalName}
                      </p>

                      <p className="text-slate-600">
                        Target: <span className="font-medium">{req.targetFacilityName}</span> (
                        {req.targetFacilityRecordType} · {req.targetFacilityType} ·{' '}
                        {req.targetFacilityDistanceKm} km) · Tel: {req.targetFacilityPhone}
                      </p>

                      <p className="text-[11px] text-slate-500">{req.providerNote}</p>

                      {req.confirmedAvailableQuantity !== null &&
                        req.confirmedAvailableQuantity > 0 && (
                          <p className="font-mono-tabular font-medium text-emerald-700">
                            Confirmed Available: {req.confirmedAvailableQuantity} {req.unit}
                            {req.confirmedExpiryDate
                              ? ` · Expiry: ${req.confirmedExpiryDate}`
                              : ''}
                            {req.confirmedUnitPrice !== null
                              ? ` · Unit Quote: $${req.confirmedUnitPrice.toFixed(2)}`
                              : ''}
                          </p>
                        )}

                      {req.linkedProcurementOrderId && (
                        <p className="font-mono-tabular text-teal-700">
                          Linked Stage 9 Order: {req.linkedProcurementOrderId} ·{' '}
                          <button
                            type="button"
                            onClick={onNavigateToProcurement}
                            className="underline font-semibold"
                          >
                            Open Stage 9 Procurement
                          </button>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {canRecordResponse && (
                        <button
                          type="button"
                          onClick={() => openResponseRecorder(req)}
                          className="rounded border border-teal-700 bg-white px-2.5 py-1.5 font-medium text-teal-700 hover:bg-teal-50 whitespace-nowrap"
                        >
                          Record Facility Reply
                        </button>
                      )}

                      {req.status === 'Unavailable' && (
                        <button
                          type="button"
                          onClick={() => handleEscalateNextFacility(req)}
                          className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-medium text-amber-800 hover:bg-amber-100 whitespace-nowrap"
                        >
                          Escalate to Next Facility
                        </button>
                      )}

                      {req.status === 'Availability Confirmed' &&
                        req.targetFacilityRecordType === 'External Facility' &&
                        !req.linkedProcurementOrderId && (
                          <button
                            type="button"
                            disabled={isSubmittingAction}
                            onClick={() => void handleCreateProcurementFromConfirmed(req)}
                            className="inline-flex items-center gap-1 rounded bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
                          >
                            <ShoppingBag className="h-3.5 w-3.5" />
                            <span>Create Stage 9 Procurement Request</span>
                          </button>
                        )}

                      {req.status !== 'Rejected' && req.status !== 'Completed' && (
                        <button
                          type="button"
                          disabled={isSubmittingAction}
                          onClick={() => void handleCloseRequest(req.id, 'Rejected')}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedAuditId(isAuditExpanded ? null : req.id)
                        }
                        className="rounded border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                      >
                        {isAuditExpanded
                          ? 'Hide Audit Trail'
                          : `Audit Trail (${req.auditTrail.length})`}
                      </button>
                    </div>
                  </div>

                  {isResponding && (
                    <div className="rounded-md border border-teal-200 bg-teal-50/40 p-3 space-y-3">
                      <div className="flex flex-wrap items-center gap-4">
                        <label className="inline-flex items-center gap-1.5 font-medium text-slate-900 cursor-pointer">
                          <input
                            type="radio"
                            name={`outcome-${req.id}`}
                            checked={responseOutcome === 'Availability Confirmed'}
                            onChange={() => setResponseOutcome('Availability Confirmed')}
                          />
                          <span>Availability Confirmed</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 font-medium text-slate-900 cursor-pointer">
                          <input
                            type="radio"
                            name={`outcome-${req.id}`}
                            checked={responseOutcome === 'Unavailable'}
                            onChange={() => setResponseOutcome('Unavailable')}
                          />
                          <span>Stock Unavailable</span>
                        </label>
                      </div>

                      {responseOutcome === 'Availability Confirmed' && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div>
                            <label className="block font-medium text-slate-700 mb-1">
                              Confirmed Available Qty ({req.unit})
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={confirmedQtyInput}
                              onChange={(e) => setConfirmedQtyInput(e.target.value)}
                              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono-tabular text-xs"
                            />
                          </div>
                          <div>
                            <label className="block font-medium text-slate-700 mb-1">
                              Batch Expiry Date (Optional)
                            </label>
                            <input
                              type="date"
                              value={confirmedExpiryInput}
                              onChange={(e) => setConfirmedExpiryInput(e.target.value)}
                              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono-tabular text-xs"
                            />
                          </div>
                          <div>
                            <label className="block font-medium text-slate-700 mb-1">
                              Quoted Unit Price USD (Optional)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              placeholder="Leave blank if unavailable"
                              value={confirmedPriceInput}
                              onChange={(e) => setConfirmedPriceInput(e.target.value)}
                              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono-tabular text-xs"
                            />
                          </div>
                        </div>
                      )}

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Confirmation / Response Notes
                        </label>
                        <input
                          type="text"
                          value={responseNoteInput}
                          onChange={(e) => setResponseNoteInput(e.target.value)}
                          placeholder="Enter contact person name or supplier reply summary..."
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isSubmittingAction}
                          onClick={() => void handleSaveFacilityResponse(req)}
                          className="rounded bg-teal-700 px-3 py-1.5 font-medium text-white hover:bg-teal-800 disabled:opacity-60"
                        >
                          Save Reply
                        </button>
                        <button
                          type="button"
                          onClick={() => setRespondingRequestId(null)}
                          className="rounded border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {isAuditExpanded && (
                    <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                      <p className="font-semibold text-slate-800">Audit Trail</p>
                      {req.auditTrail.map((entry, idx) => (
                        <div
                          key={`${entry.timestamp}-${idx}`}
                          className="border-t border-slate-200 pt-1.5 text-[11px] text-slate-700"
                        >
                          <span className="font-mono-tabular text-slate-500">
                            {new Date(entry.timestamp).toLocaleString()}
                          </span>{' '}
                          · <span className="font-semibold">{entry.action}</span> ({entry.actor}
                          {entry.channel ? ` · ${entry.channel}` : ''}) — {entry.detail}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
