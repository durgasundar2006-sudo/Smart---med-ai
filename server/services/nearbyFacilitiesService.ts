import type {
  CityAvailabilityResult,
  ContactAvailabilityLevel,
  DiscoveredFacilityRecord,
  NearbyFacilitiesResult,
  NearbyFacilityCategory,
} from '../../src/types/inventory.ts';
import { getAllHospitals } from './inventoryStore.ts';
import {
  calculateDistanceKm,
  getCitiesForHierarchy,
  getCountrySchema,
  normalizeLocationComparisonToken,
  resolveAdmin1Division,
} from './locationService.ts';

/**
 * Global Hospital, Pharmacy & Medical Supply Discovery Service.
 * Combines OpenStreetMap Overpass API (for rich hospital/clinic/pharmacy/contact tags)
 * with OpenStreetMap Nominatim (for city geocoding fallback and medical wholesale/warehouse discovery).
 *
 * Strictly distinguishes:
 * 1) SmartMed Network Hospitals (registered in SmartMed AI)
 * 2) Automatically Discovered External Facilities (OpenStreetMap; inventory status = Stock Data Unavailable)
 */

const CACHE_TTL_MS = 5 * 60 * 1000;
const nearbyCache = new Map<
  string,
  { expiresAt: number; result: NearbyFacilitiesResult }
>();
const inFlightRequests = new Map<string, Promise<NearbyFacilitiesResult>>();

const OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter';
const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/search';

export function checkCityHospitalAvailability(params: {
  countryCode: string;
  admin1?: string;
  admin2?: string;
  city?: string;
}): { valid: boolean; error?: string; result?: CityAvailabilityResult } {
  const upper = params.countryCode.trim().toUpperCase();
  const schema = getCountrySchema(upper);
  if (!schema) {
    return {
      valid: false,
      error: `Invalid or unrecognized countryCode "${params.countryCode}".`,
    };
  }

  let resolvedAdmin1Name = '';
  if (params.admin1 && params.admin1.trim() && params.admin1 !== 'all') {
    const resolved = resolveAdmin1Division(upper, params.admin1);
    if (!resolved) {
      return {
        valid: false,
        error: `"${params.admin1}" is not a valid ${schema.admin1Label} in ${schema.countryName}.`,
      };
    }
    resolvedAdmin1Name = resolved.name;
  }

  const targetCity = params.city && params.city !== 'all' ? params.city.trim() : '';
  const targetAdmin2 =
    params.admin2 && params.admin2 !== 'all' ? params.admin2.trim() : '';

  const allHospitals = getAllHospitals();
  const matching = allHospitals.filter((h) => {
    if (h.location.countryCode.toUpperCase() !== upper) return false;
    if (resolvedAdmin1Name) {
      const hAdmin1 = normalizeLocationComparisonToken(h.location.admin1Name || '');
      const tAdmin1 = normalizeLocationComparisonToken(resolvedAdmin1Name);
      if (hAdmin1 !== tAdmin1) return false;
    }
    if (targetAdmin2) {
      const hAdmin2 = normalizeLocationComparisonToken(h.location.admin2Name || '');
      const tAdmin2 = normalizeLocationComparisonToken(targetAdmin2);
      if (hAdmin2 !== tAdmin2) return false;
    }
    if (targetCity) {
      const targetToken = normalizeLocationComparisonToken(targetCity);
      const cityToken = normalizeLocationComparisonToken(h.location.city || '');
      const admin2Token = normalizeLocationComparisonToken(h.location.admin2Name || '');
      if (cityToken !== targetToken && admin2Token !== targetToken) return false;
    }
    return true;
  });

  const displayTarget =
    targetCity || targetAdmin2 || resolvedAdmin1Name || schema.countryName;

  if (matching.length > 0) {
    return {
      valid: true,
      result: {
        city: targetCity,
        countryCode: upper,
        countryName: schema.countryName,
        admin1Name: resolvedAdmin1Name,
        admin2Name: targetAdmin2,
        status: 'AVAILABLE',
        statusReason: `${matching.length} registered SmartMed network hospital(s) found for ${displayTarget}.`,
        registeredHospitalCount: matching.length,
        registeredHospitals: matching.map((h) => ({
          id: h.id,
          name: h.name,
          hospitalType: h.hospitalType,
          dataStatus: h.dataStatus,
          city: h.location.city,
          locality: h.location.locality,
        })),
      },
    };
  }

  return {
    valid: true,
    result: {
      city: targetCity,
      countryCode: upper,
      countryName: schema.countryName,
      admin1Name: resolvedAdmin1Name,
      admin2Name: targetAdmin2,
      status: 'NOT AVAILABLE',
      statusReason: `No hospital is currently registered in SmartMed AI for ${displayTarget}. Note: "Not Available" means no hospital is registered inside the SmartMed network — external real-world hospitals & pharmacies can still be discovered via OpenStreetMap.`,
      registeredHospitalCount: 0,
      registeredHospitals: [],
    },
  };
}

function classifyOverpassTags(tags: Record<string, string | undefined>): NearbyFacilityCategory {
  const amenity = (tags.amenity ?? '').toLowerCase();
  const healthcare = (tags.healthcare ?? '').toLowerCase();
  const shop = (tags.shop ?? '').toLowerCase();
  const wholesale = (tags.wholesale ?? '').toLowerCase();
  const industrial = (tags.industrial ?? '').toLowerCase();
  const nameLower = (tags.name ?? '').toLowerCase();

  if (amenity === 'pharmacy' || shop === 'chemist' || healthcare === 'pharmacy') {
    return 'pharmacy';
  }
  if (
    wholesale.includes('medical') ||
    wholesale.includes('pharma') ||
    nameLower.includes('wholesal')
  ) {
    return 'wholesaler';
  }
  if (nameLower.includes('distributor') || healthcare === 'distributor') {
    return 'distributor';
  }
  if (industrial === 'warehouse' || tags.building === 'warehouse' || nameLower.includes('warehouse')) {
    return 'warehouse';
  }
  if (
    amenity === 'clinic' ||
    amenity === 'doctors' ||
    healthcare === 'clinic' ||
    healthcare === 'doctor' ||
    healthcare === 'centre'
  ) {
    return 'clinic';
  }
  return 'hospital';
}

function classifyNominatimFacility(
  categoryQuery: string,
  osmType: string | undefined,
  osmClass: string | undefined,
  displayName: string
): NearbyFacilityCategory {
  const lower = `${osmType ?? ''} ${osmClass ?? ''} ${displayName}`.toLowerCase();
  if (categoryQuery === 'pharmacy' || lower.includes('pharmacy') || lower.includes('chemist')) {
    return 'pharmacy';
  }
  if (lower.includes('warehouse') || categoryQuery === 'warehouse') {
    return 'warehouse';
  }
  if (lower.includes('distributor') || categoryQuery === 'distributor') {
    return 'distributor';
  }
  if (lower.includes('wholesaler') || lower.includes('wholesale') || categoryQuery === 'wholesaler') {
    return 'wholesaler';
  }
  if (categoryQuery === 'clinic' || lower.includes('clinic')) {
    return 'clinic';
  }
  return 'hospital';
}

function computeContactAvailability(phone: string, email: string, website: string): {
  hasPhone: boolean;
  hasEmail: boolean;
  hasWhatsAppCandidate: boolean;
  contactAvailability: ContactAvailabilityLevel;
} {
  const hasPhone = phone !== 'Information unavailable';
  const hasEmail = email !== 'Information unavailable';
  const hasWebsite = website !== 'Information unavailable';
  const digits = phone.replace(/[^\d]/g, '');
  const hasWhatsAppCandidate = hasPhone && digits.length >= 7;

  let contactAvailability: ContactAvailabilityLevel = 'Contact Info Unavailable';
  if (hasPhone && hasEmail) {
    contactAvailability = 'Verified Contact Info';
  } else if (hasPhone || hasEmail || hasWebsite) {
    contactAvailability = 'Partial Contact Info';
  }

  return { hasPhone, hasEmail, hasWhatsAppCandidate, contactAvailability };
}

function formatOsmTagsAddress(
  tags: Record<string, string | undefined>,
  fallbackCity: string,
  fallbackCountry: string
): string {
  if (tags['addr:full'] && tags['addr:full']!.trim()) {
    return tags['addr:full']!.trim();
  }
  const streetPart = [tags['addr:housenumber'], tags['addr:street']]
    .filter(Boolean)
    .join(' ')
    .trim();
  const parts = [
    streetPart,
    tags['addr:suburb'] || tags['addr:district'] || tags['addr:neighbourhood'],
    tags['addr:city'] || tags['addr:town'] || fallbackCity,
    tags['addr:state'],
    tags['addr:postcode'],
    tags['addr:country'] || fallbackCountry,
  ].filter((p): p is string => Boolean(p && p.trim()));

  const unique = Array.from(new Set(parts));
  return unique.length > 0 ? unique.join(', ') : 'Information unavailable';
}

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string | undefined>;
}

async function queryOverpassApi(params: {
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  countryName: string;
  cityName: string;
}): Promise<DiscoveredFacilityRecord[]> {
  const radiusMeters = Math.min(Math.max(Math.round(params.radiusKm * 1000), 1000), 50000);
  const { centerLat, centerLng } = params;

  const ql = `
[out:json][timeout:10];
(
  nwr["amenity"~"^(hospital|clinic|pharmacy|doctors)$"](around:${radiusMeters},${centerLat},${centerLng});
  nwr["healthcare"~"^(hospital|clinic|pharmacy|centre)$"](around:${radiusMeters},${centerLat},${centerLng});
  nwr["shop"="chemist"](around:${radiusMeters},${centerLat},${centerLng});
  nwr["wholesale"~"medical|pharmaceutical",i](around:${radiusMeters},${centerLat},${centerLng});
);
out center 80;
`.trim();

  const response = await fetch(OVERPASS_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'User-Agent': 'SmartMedAI-HospitalSupply/1.0',
    },
    body: `data=${encodeURIComponent(ql)}`,
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`Overpass API returned HTTP ${response.status}`);
  }

  const data = (await response.json()) as { elements?: OverpassElement[] };
  const elements = Array.isArray(data.elements) ? data.elements : [];

  const records: DiscoveredFacilityRecord[] = [];
  const seenNamesCoords = new Set<string>();

  for (const el of elements) {
    const tags = el.tags ?? {};
    const rawName = (tags.name || tags['name:en'] || '').trim();
    if (!rawName) continue;

    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;

    const distanceKm = calculateDistanceKm(centerLat, centerLng, lat, lon);
    if (distanceKm > params.radiusKm + 0.5) continue;

    const dedupeKey = `${rawName.toLowerCase()}::${lat.toFixed(3)}::${lon.toFixed(3)}`;
    if (seenNamesCoords.has(dedupeKey)) continue;
    seenNamesCoords.add(dedupeKey);

    const phone =
      (tags.phone || tags['contact:phone'] || tags['phone:mobile'] || '').trim() ||
      'Information unavailable';
    const email =
      (tags.email || tags['contact:email'] || '').trim() || 'Information unavailable';
    const website =
      (tags.website || tags['contact:website'] || tags.url || '').trim() ||
      'Information unavailable';

    const contactFlags = computeContactAvailability(phone, email, website);
    const cityVal =
      (tags['addr:city'] || tags['addr:town'] || params.cityName || '').trim() ||
      'Information unavailable';
    const countryVal =
      (tags['addr:country'] || params.countryName || '').trim() ||
      'Information unavailable';

    const externalProviderId = `osm-${el.type}-${el.id}`;

    records.push({
      id: externalProviderId,
      externalProviderId,
      recordType: 'External Facility',
      name: rawName,
      facilityType: classifyOverpassTags(tags),
      country: countryVal,
      city: cityVal,
      address: formatOsmTagsAddress(tags, params.cityName, params.countryName),
      latitude: Number(lat.toFixed(5)),
      longitude: Number(lon.toFixed(5)),
      distanceKm,
      phone,
      email,
      website,
      ...contactFlags,
      availabilityStatus: 'Stock Data Unavailable',
      dataSource: 'OpenStreetMap Overpass API',
    });
  }

  return records;
}

async function queryNominatimFacilities(params: {
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  countryName: string;
  cityName: string;
  queries: Array<{ term: string; cat: string }>;
}): Promise<DiscoveredFacilityRecord[]> {
  const { centerLat, centerLng, radiusKm } = params;
  const latDelta = radiusKm / 111.0;
  const cosLat = Math.max(0.2, Math.cos((centerLat * Math.PI) / 180));
  const lonDelta = radiusKm / (111.0 * cosLat);
  const viewbox = [
    (centerLng - lonDelta).toFixed(4),
    (centerLat + latDelta).toFixed(4),
    (centerLng + lonDelta).toFixed(4),
    (centerLat - latDelta).toFixed(4),
  ].join(',');

  const collected: DiscoveredFacilityRecord[] = [];
  const seen = new Set<string>();

  for (const q of params.queries) {
    const url =
      `${NOMINATIM_ENDPOINT}?format=jsonv2&addressdetails=1&extratags=1&limit=12&bounded=1` +
      `&accept-language=en&viewbox=${encodeURIComponent(viewbox)}&q=${encodeURIComponent(q.term)}`;

    const response = await fetch(url, {
      headers: { 'User-Agent': 'SmartMedAI-HospitalSupply/1.0' },
      signal: AbortSignal.timeout(4500),
    });

    if (!response.ok) {
      throw new Error(`Nominatim responded with HTTP ${response.status}`);
    }

    const rows = (await response.json()) as Array<{
      place_id: number;
      osm_type?: string;
      osm_id?: number;
      name?: string;
      display_name?: string;
      type?: string;
      class?: string;
      lat: string;
      lon: string;
      address?: Record<string, string | undefined>;
      extratags?: Record<string, string | undefined>;
    }>;

    for (const row of rows) {
      const fLat = Number(row.lat);
      const fLng = Number(row.lon);
      if (!Number.isFinite(fLat) || !Number.isFinite(fLng)) continue;

      const distanceKm = calculateDistanceKm(centerLat, centerLng, fLat, fLng);
      if (distanceKm > radiusKm) continue;

      const displayTitle =
        (row.name && row.name.trim()) ||
        (row.display_name ? row.display_name.split(',')[0].trim() : '');
      if (!displayTitle) continue;

      const externalId =
        row.osm_type && row.osm_id
          ? `osm-${row.osm_type}-${row.osm_id}`
          : `osm-place-${row.place_id}`;

      const dedupeKey = `${displayTitle.toLowerCase()}::${fLat.toFixed(3)}::${fLng.toFixed(3)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const extra = row.extratags ?? {};
      const phone =
        (extra.phone || extra['contact:phone'] || '').trim() || 'Information unavailable';
      const email =
        (extra.email || extra['contact:email'] || '').trim() || 'Information unavailable';
      const website =
        (extra.website || extra['contact:website'] || extra.url || '').trim() ||
        'Information unavailable';
      const contactFlags = computeContactAvailability(phone, email, website);

      const addr = row.address ?? {};
      collected.push({
        id: externalId,
        externalProviderId: externalId,
        recordType: 'External Facility',
        name: displayTitle,
        facilityType: classifyNominatimFacility(
          q.cat,
          row.type,
          row.class,
          row.display_name ?? displayTitle
        ),
        country:
          (addr.country || params.countryName || '').trim() || 'Information unavailable',
        city:
          (addr.city || addr.town || addr.village || params.cityName || '').trim() ||
          'Information unavailable',
        address: (row.display_name || '').trim() || 'Information unavailable',
        latitude: Number(fLat.toFixed(5)),
        longitude: Number(fLng.toFixed(5)),
        distanceKm,
        phone,
        email,
        website,
        ...contactFlags,
        availabilityStatus: 'Stock Data Unavailable',
        dataSource: 'OpenStreetMap Nominatim',
      });
    }
  }

  return collected;
}

function getNetworkHospitalsWithinRadius(
  centerLat: number,
  centerLng: number,
  radiusKm: number
): DiscoveredFacilityRecord[] {
  return getAllHospitals()
    .map((h): DiscoveredFacilityRecord | null => {
      const distanceKm = calculateDistanceKm(
        centerLat,
        centerLng,
        h.location.latitude,
        h.location.longitude
      );
      if (distanceKm > radiusKm) return null;

      return {
        id: `network-${h.id}`,
        externalProviderId: h.id,
        recordType: 'SmartMed Network Hospital',
        name: h.name,
        facilityType: 'hospital',
        country: h.location.countryName,
        city: h.location.city,
        address: h.location.fullAddress || `${h.location.city}, ${h.location.countryName}`,
        latitude: h.location.latitude,
        longitude: h.location.longitude,
        distanceKm,
        phone: 'Information unavailable',
        email: 'Information unavailable',
        website: 'Information unavailable',
        hasPhone: false,
        hasEmail: false,
        hasWhatsAppCandidate: false,
        contactAvailability: 'Contact Info Unavailable',
        availabilityStatus: 'Stock Confirmed',
        dataSource: `SmartMed Registry (${h.dataStatus})`,
        hospitalId: h.id,
        hospitalDataStatus: h.dataStatus,
      };
    })
    .filter((x): x is DiscoveredFacilityRecord => x !== null)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

export async function searchNearbyRealFacilities(params: {
  countryCode?: string;
  admin1?: string;
  admin2?: string;
  city?: string;
  centerLat?: number;
  centerLng?: number;
  radiusKm?: number;
  category?: string;
}): Promise<{ valid: boolean; error?: string; result?: NearbyFacilitiesResult }> {
  const parsedRadius =
    typeof params.radiusKm === 'number' && Number.isFinite(params.radiusKm) && params.radiusKm > 0
      ? Math.min(Math.max(Math.round(params.radiusKm), 1), 100)
      : 25;

  const hasMapCoordinates =
    typeof params.centerLat === 'number' &&
    typeof params.centerLng === 'number' &&
    Number.isFinite(params.centerLat) &&
    Number.isFinite(params.centerLng) &&
    params.centerLat >= -90 &&
    params.centerLat <= 90 &&
    params.centerLng >= -180 &&
    params.centerLng <= 180;

  let centerLat: number | null = hasMapCoordinates ? params.centerLat! : null;
  let centerLng: number | null = hasMapCoordinates ? params.centerLng! : null;
  let countryName = '';
  let cityName = params.city && params.city !== 'all' ? params.city.trim() : '';

  if (!hasMapCoordinates) {
    if (!params.countryCode || !params.countryCode.trim()) {
      return {
        valid: false,
        error: 'Provide either a countryCode location or valid centerLat/centerLng map coordinates.',
      };
    }

    const upper = params.countryCode.trim().toUpperCase();
    const cityLookup = getCitiesForHierarchy({
      countryCode: upper,
      admin1: params.admin1 && params.admin1 !== 'all' ? params.admin1 : undefined,
      admin2: params.admin2 && params.admin2 !== 'all' ? params.admin2 : undefined,
      search: cityName || undefined,
      limit: 20,
    });

    if (!cityLookup.valid || !cityLookup.schema) {
      return { valid: false, error: cityLookup.error ?? 'Invalid location parameters.' };
    }

    countryName = cityLookup.schema.countryName;

    if (cityName) {
      const token = normalizeLocationComparisonToken(cityName);
      const exact =
        cityLookup.cities.find((c) => normalizeLocationComparisonToken(c.name) === token) ??
        cityLookup.cities[0];
      if (exact && exact.latitude !== null && exact.longitude !== null) {
        centerLat = exact.latitude;
        centerLng = exact.longitude;
      }
    }

    if (centerLat === null && params.admin1 && params.admin1 !== 'all') {
      const div = resolveAdmin1Division(upper, params.admin1);
      if (div && div.latitude !== null && div.longitude !== null) {
        centerLat = div.latitude;
        centerLng = div.longitude;
      }
    }

    if (centerLat === null) {
      const firstWithCoords = cityLookup.cities.find(
        (c) => c.latitude !== null && c.longitude !== null
      );
      if (firstWithCoords) {
        centerLat = firstWithCoords.latitude;
        centerLng = firstWithCoords.longitude;
      }
    }
  } else if (params.countryCode && params.countryCode !== 'all') {
    countryName = getCountrySchema(params.countryCode)?.countryName ?? '';
  }

  if (centerLat === null || centerLng === null) {
    return {
      valid: true,
      result: {
        status: 'DATA UNAVAILABLE',
        radiusKm: parsedRadius,
        provider: 'OpenStreetMap Overpass API + Nominatim',
        searchMode: hasMapCoordinates ? 'map-area' : 'location',
        centerLatitude: null,
        centerLongitude: null,
        note: 'Reliable coordinates for the selected location were not found to query nearby facilities.',
        networkHospitals: [],
        externalFacilities: [],
        facilities: [],
      },
    };
  }

  const requestedCategory =
    params.category && params.category !== 'all' ? params.category.toLowerCase() : 'all';

  const networkHospitals = getNetworkHospitalsWithinRadius(
    centerLat,
    centerLng,
    parsedRadius
  );

  const cacheKey = `${centerLat.toFixed(3)}|${centerLng.toFixed(3)}|${parsedRadius}|${requestedCategory}`;
  const cached = nearbyCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    const merged = [...networkHospitals, ...cached.result.externalFacilities].sort(
      (a, b) => a.distanceKm - b.distanceKm
    );
    return {
      valid: true,
      result: {
        ...cached.result,
        searchMode: hasMapCoordinates ? 'map-area' : 'location',
        networkHospitals,
        facilities: merged,
      },
    };
  }

  const existingFlight = inFlightRequests.get(cacheKey);
  if (existingFlight) {
    const flightRes = await existingFlight;
    return { valid: true, result: flightRes };
  }

  const executeDiscovery = async (): Promise<NearbyFacilitiesResult> => {
    const collected = new Map<string, DiscoveredFacilityRecord>();
    const providersUsed: string[] = [];
    let overpassFailed = false;
    let nominatimFailed = false;

    const needsSupplyKeywords =
      requestedCategory === 'all' ||
      requestedCategory === 'wholesaler' ||
      requestedCategory === 'distributor' ||
      requestedCategory === 'warehouse';

    // 1. Primary discovery via OpenStreetMap Overpass API
    if (
      requestedCategory === 'all' ||
      requestedCategory === 'hospital' ||
      requestedCategory === 'clinic' ||
      requestedCategory === 'pharmacy' ||
      requestedCategory === 'wholesaler'
    ) {
      try {
        const overpassRows = await queryOverpassApi({
          centerLat: centerLat!,
          centerLng: centerLng!,
          radiusKm: parsedRadius,
          countryName,
          cityName,
        });
        providersUsed.push('OpenStreetMap Overpass API');
        for (const r of overpassRows) {
          if (requestedCategory !== 'all' && r.facilityType !== requestedCategory) continue;
          collected.set(r.externalProviderId, r);
        }
      } catch {
        overpassFailed = true;
      }
    }

    // 2. Fallback / Supplement with Nominatim for supply warehouses, wholesalers, distributors or if Overpass unavailable
    if (overpassFailed || needsSupplyKeywords || collected.size === 0) {
      const queries = overpassFailed
        ? requestedCategory === 'all'
          ? [
              { term: 'hospital', cat: 'hospital' },
              { term: 'clinic', cat: 'clinic' },
              { term: 'pharmacy', cat: 'pharmacy' },
              { term: 'medical wholesale', cat: 'wholesaler' },
            ]
          : [{ term: requestedCategory, cat: requestedCategory }]
        : requestedCategory === 'all'
        ? [
            { term: 'medical wholesale', cat: 'wholesaler' },
            { term: 'medical distributor', cat: 'distributor' },
            { term: 'medical warehouse', cat: 'warehouse' },
          ]
        : [
            {
              term:
                requestedCategory === 'wholesaler'
                  ? 'medical wholesale'
                  : requestedCategory === 'distributor'
                  ? 'medical distributor'
                  : requestedCategory === 'warehouse'
                  ? 'medical warehouse'
                  : requestedCategory,
              cat: requestedCategory,
            },
          ];

      try {
        const nomRows = await queryNominatimFacilities({
          centerLat: centerLat!,
          centerLng: centerLng!,
          radiusKm: parsedRadius,
          countryName,
          cityName,
          queries,
        });
        if (!providersUsed.includes('OpenStreetMap Nominatim')) {
          providersUsed.push('OpenStreetMap Nominatim');
        }
        for (const r of nomRows) {
          if (requestedCategory !== 'all' && r.facilityType !== requestedCategory) continue;
          const existing = collected.get(r.externalProviderId);
          if (!existing) {
            // Also guard against same-name/coordinate duplicates between Overpass & Nominatim
            const nearDup = Array.from(collected.values()).some(
              (e) =>
                e.name.toLowerCase() === r.name.toLowerCase() &&
                Math.abs(e.latitude - r.latitude) < 0.002 &&
                Math.abs(e.longitude - r.longitude) < 0.002
            );
            if (!nearDup) {
              collected.set(r.externalProviderId, r);
            }
          }
        }
      } catch {
        nominatimFailed = true;
      }
    }

    if (overpassFailed && nominatimFailed) {
      return {
        status: 'DATA UNAVAILABLE',
        radiusKm: parsedRadius,
        provider: 'OpenStreetMap Overpass API + Nominatim',
        searchMode: hasMapCoordinates ? 'map-area' : 'location',
        centerLatitude: Number(centerLat!.toFixed(5)),
        centerLongitude: Number(centerLng!.toFixed(5)),
        note: 'OpenStreetMap Overpass API and Nominatim are temporarily unavailable or rate-limited. No facilities, addresses, contacts, or distances were fabricated.',
        networkHospitals,
        externalFacilities: [],
        facilities: networkHospitals,
      };
    }

    const externalFacilities = Array.from(collected.values()).sort(
      (a, b) => a.distanceKm - b.distanceKm
    );

    const combined = [...networkHospitals, ...externalFacilities].sort(
      (a, b) => a.distanceKm - b.distanceKm
    );

    const result: NearbyFacilitiesResult = {
      status: combined.length > 0 ? 'AVAILABLE' : 'NOT_FOUND',
      radiusKm: parsedRadius,
      provider: providersUsed.join(' + ') || 'OpenStreetMap',
      searchMode: hasMapCoordinates ? 'map-area' : 'location',
      centerLatitude: Number(centerLat!.toFixed(5)),
      centerLongitude: Number(centerLng!.toFixed(5)),
      note:
        externalFacilities.length > 0
          ? `Discovered ${externalFacilities.length} external facility(ies) via ${providersUsed.join(' + ')} and ${networkHospitals.length} SmartMed network hospital(s) within ${parsedRadius} km, sorted nearest-first. External inventory is NOT accessible via OpenStreetMap (Stock Data Unavailable until confirmed).`
          : `No external facilities matched within ${parsedRadius} km via ${providersUsed.join(' + ') || 'OpenStreetMap'}.`,
      networkHospitals,
      externalFacilities,
      facilities: combined,
    };

    nearbyCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, result });
    return result;
  };

  const promise = executeDiscovery().finally(() => {
    inFlightRequests.delete(cacheKey);
  });
  inFlightRequests.set(cacheKey, promise);

  const result = await promise;
  return { valid: true, result };
}
