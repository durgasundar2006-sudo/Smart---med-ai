import fs from 'node:fs';
import path from 'node:path';
import { City, Country, State } from 'country-state-city';
import type { CountryAdminSchema } from '../../src/types/inventory.ts';
import {
  buildCountrySchemaLevels,
  getCountryHierarchyTemplate,
} from '../data/countryLocationSchemas.ts';
import {
  SINGAPORE_PLANNING_AREAS,
  SINGAPORE_REGIONS,
} from '../data/singaporeLocations.ts';

/**
 * Global geographical dataset service.
 * Powered by country-state-city (250 countries, 4,900+ admin1 regions, 148,000+ cities/counties/wards),
 * India official States->Districts mapping, and Singapore URA Regions->Planning Areas.
 * Strictly independent of the 5 simulated demonstration hospitals.
 */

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

interface IndiaStateDistrictsEntry {
  state: string;
  districts: string[];
}

const INDIA_DISTRICTS_PATH = path.resolve(
  process.cwd(),
  'server/data/indiaDistricts.json'
);

let cachedIndiaDistricts: IndiaStateDistrictsEntry[] | null = null;

function loadIndiaDistrictsData(): IndiaStateDistrictsEntry[] {
  if (cachedIndiaDistricts) return cachedIndiaDistricts;
  try {
    const raw = fs.readFileSync(INDIA_DISTRICTS_PATH, 'utf8');
    const parsed = JSON.parse(raw) as { states?: IndiaStateDistrictsEntry[] };
    cachedIndiaDistricts = Array.isArray(parsed.states) ? parsed.states : [];
  } catch {
    cachedIndiaDistricts = [];
  }
  return cachedIndiaDistricts;
}

const INDIA_ISO_TO_DISTRICT_STATE_NAMES: Record<string, string[]> = {
  AN: ['Andaman and Nicobar Islands'],
  CH: ['Chandigarh (UT)', 'Chandigarh'],
  DH: [
    'Dadra and Nagar Haveli and Daman and Diu',
    'Dadra and Nagar Haveli (UT)',
    'Daman and Diu (UT)',
  ],
  DL: ['Delhi (NCT)', 'Delhi'],
  LA: ['Ladakh'],
  LD: ['Lakshadweep (UT)', 'Lakshadweep'],
  PY: ['Puducherry (UT)', 'Puducherry'],
};

function normalizeIndiaDistrictDisplay(rawDistrict: string): {
  displayName: string;
  rawName: string;
  searchAliases: string[];
} {
  const cleaned = rawDistrict
    .replace(/\s*\(Bangalore\)\s*/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const displayName = /district$/i.test(cleaned) ? cleaned : `${cleaned} District`;
  const aliases = [rawDistrict.toLowerCase(), cleaned.toLowerCase(), displayName.toLowerCase()];
  if (/bengaluru/i.test(cleaned)) {
    aliases.push(cleaned.toLowerCase().replace(/bengaluru/g, 'bangalore'));
  }
  return { displayName, rawName: cleaned, searchAliases: aliases };
}

function normalizeJapanPrefectureName(rawName: string): string {
  if (/prefecture$/i.test(rawName)) return rawName;
  return `${rawName} Prefecture`;
}

function normalizeJapanCityName(rawName: string): {
  displayName: string;
  rawName: string;
  aliases: string[];
} {
  if (/-ku$/i.test(rawName)) {
    const base = rawName.replace(/-ku$/i, '').trim();
    const displayName = `${base} Ward`;
    return {
      displayName,
      rawName,
      aliases: [rawName.toLowerCase(), displayName.toLowerCase(), base.toLowerCase()],
    };
  }
  if (/\s+Ku$/i.test(rawName)) {
    const base = rawName.replace(/\s+Ku$/i, '').trim();
    const displayName = `${base} Ward`;
    return {
      displayName,
      rawName,
      aliases: [rawName.toLowerCase(), displayName.toLowerCase(), base.toLowerCase()],
    };
  }
  return {
    displayName: rawName,
    rawName,
    aliases: [rawName.toLowerCase()],
  };
}

export function normalizeLocationComparisonToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\(bangalore\)/g, '')
    .replace(/\b(district|county|prefecture|ward|region|planning area)\b/g, '')
    .replace(/-ku$/i, '')
    .replace(/-shi$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRadians = (deg: number) => (deg * Math.PI) / 180;
  const EARTH_RADIUS_KM = 6371;

  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(1));
}

export function isValidCountryCode(countryCode: string): boolean {
  const upper = countryCode.trim().toUpperCase();
  return Boolean(Country.getCountryByCode(upper));
}

export function getCountrySchema(countryCode: string): CountryAdminSchema | null {
  const upper = countryCode.trim().toUpperCase();
  const country = Country.getCountryByCode(upper);
  if (!country) return null;

  const hasAdmin1Divisions =
    upper === 'SG' ? true : State.getStatesOfCountry(upper).length > 0;
  const template = getCountryHierarchyTemplate(upper, hasAdmin1Divisions);
  const levels = buildCountrySchemaLevels(template, hasAdmin1Divisions);

  return {
    countryCode: upper,
    countryName: country.name,
    hasAdmin1Divisions,
    hasAdmin2Divisions: template.hasAdmin2Divisions,
    admin1Label: template.admin1Label,
    admin2Label: template.admin2Label,
    cityLabel: template.cityLabel,
    localityLabel: template.localityLabel,
    postalCodeLabel: template.postalCodeLabel,
    levels,
  };
}

let cachedCountries: CountryOption[] | null = null;

export function getAllCountries(search?: string): CountryOption[] {
  if (!cachedCountries) {
    cachedCountries = Country.getAllCountries()
      .map((c) => {
        const hasAdmin1Divisions =
          c.isoCode === 'SG' ? true : State.getStatesOfCountry(c.isoCode).length > 0;
        const template = getCountryHierarchyTemplate(c.isoCode, hasAdmin1Divisions);
        const levels = buildCountrySchemaLevels(template, hasAdmin1Divisions);

        return {
          isoCode: c.isoCode,
          name: c.name,
          latitude: Number(c.latitude) || 0,
          longitude: Number(c.longitude) || 0,
          schema: {
            countryCode: c.isoCode,
            countryName: c.name,
            hasAdmin1Divisions,
            hasAdmin2Divisions: template.hasAdmin2Divisions,
            admin1Label: template.admin1Label,
            admin2Label: template.admin2Label,
            cityLabel: template.cityLabel,
            localityLabel: template.localityLabel,
            postalCodeLabel: template.postalCodeLabel,
            levels,
          },
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  const term = search?.trim().toLowerCase() ?? '';
  if (!term) return cachedCountries;

  return cachedCountries.filter(
    (c) => c.name.toLowerCase().includes(term) || c.isoCode.toLowerCase().includes(term)
  );
}

export function getAdminDivisionsForCountry(
  countryCode: string,
  search?: string
): AdminDivisionOption[] {
  const upper = countryCode.trim().toUpperCase();
  let list: AdminDivisionOption[];

  if (upper === 'SG') {
    list = SINGAPORE_REGIONS.map((r) => ({
      isoCode: r.isoCode,
      name: r.name,
      rawName: r.name,
      countryCode: 'SG',
      latitude: r.latitude,
      longitude: r.longitude,
    }));
  } else {
    list = State.getStatesOfCountry(upper).map((s) => ({
      isoCode: s.isoCode,
      name: upper === 'JP' ? normalizeJapanPrefectureName(s.name) : s.name,
      rawName: s.name,
      countryCode: s.countryCode,
      latitude: s.latitude ? Number(s.latitude) : null,
      longitude: s.longitude ? Number(s.longitude) : null,
    }));
  }

  list.sort((a, b) => a.name.localeCompare(b.name));

  const term = search?.trim().toLowerCase() ?? '';
  if (!term) return list;

  return list.filter(
    (d) =>
      d.name.toLowerCase().includes(term) ||
      d.rawName.toLowerCase().includes(term) ||
      d.isoCode.toLowerCase() === term
  );
}

export function resolveAdmin1Division(
  countryCode: string,
  admin1Input: string
): AdminDivisionOption | null {
  const divisions = getAdminDivisionsForCountry(countryCode);
  const cleaned = admin1Input.trim();
  if (!cleaned) return null;

  const exactCode = divisions.find(
    (d) => d.isoCode.toLowerCase() === cleaned.toLowerCase()
  );
  if (exactCode) return exactCode;

  const exactName = divisions.find(
    (d) =>
      d.name.toLowerCase() === cleaned.toLowerCase() ||
      d.rawName.toLowerCase() === cleaned.toLowerCase()
  );
  if (exactName) return exactName;

  const token = normalizeLocationComparisonToken(cleaned);
  return (
    divisions.find(
      (d) => normalizeLocationComparisonToken(d.name) === token
    ) ?? null
  );
}

const indiaDistrictCentroidCache = new Map<
  string,
  Array<SubDivisionOption & { searchAliases: string[] }>
>();

function getIndiaDistrictsForState(
  stateDivision: AdminDivisionOption
): Array<SubDivisionOption & { searchAliases: string[] }> {
  const cacheKey = `IN-${stateDivision.isoCode}`;
  const cached = indiaDistrictCentroidCache.get(cacheKey);
  if (cached) return cached;

  const entries = loadIndiaDistrictsData();
  const mappedNames = INDIA_ISO_TO_DISTRICT_STATE_NAMES[stateDivision.isoCode] ?? [];
  const matchingEntries = entries.filter(
    (entry) =>
      entry.state.toLowerCase() === stateDivision.rawName.toLowerCase() ||
      mappedNames.some((m) => m.toLowerCase() === entry.state.toLowerCase())
  );

  const rawDistricts = Array.from(
    new Set(matchingEntries.flatMap((entry) => entry.districts))
  );

  const stateCities = City.getCitiesOfState('IN', stateDivision.isoCode);

  const built = rawDistricts
    .map((rawDistrict) => {
      const normalized = normalizeIndiaDistrictDisplay(rawDistrict);
      const token = normalizeLocationComparisonToken(normalized.rawName);

      // Find matching city centroid inside this state for Voronoi district clustering
      const directCityMatch = stateCities.find((c) => {
        const cityNorm = c.name.toLowerCase();
        const cityToken = normalizeLocationComparisonToken(c.name);
        return (
          cityNorm === normalized.rawName.toLowerCase() ||
          cityToken === token ||
          normalized.searchAliases.some((a) => cityNorm === a) ||
          (token === 'bengaluru urban' &&
            (cityNorm === 'bengaluru' || cityNorm === 'bangalore urban')) ||
          (token === 'bengaluru rural' && cityNorm === 'bangalore rural')
        );
      });

      return {
        code: normalized.rawName,
        name: normalized.displayName,
        rawName: normalized.rawName,
        countryCode: 'IN',
        admin1Code: stateDivision.isoCode,
        admin1Name: stateDivision.name,
        latitude: directCityMatch?.latitude ? Number(directCityMatch.latitude) : null,
        longitude: directCityMatch?.longitude ? Number(directCityMatch.longitude) : null,
        searchAliases: normalized.searchAliases,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  indiaDistrictCentroidCache.set(cacheKey, built);
  return built;
}

function getUsCountiesForState(
  stateDivision: AdminDivisionOption
): Array<SubDivisionOption & { searchAliases: string[] }> {
  const rawCities = City.getCitiesOfState('US', stateDivision.isoCode);
  return rawCities
    .filter(
      (c) =>
        /\bcounty\b/i.test(c.name) ||
        /\bparish\b/i.test(c.name) ||
        /\bborough\b/i.test(c.name)
    )
    .map((c) => ({
      code: c.name,
      name: c.name,
      rawName: c.name,
      countryCode: 'US',
      admin1Code: stateDivision.isoCode,
      admin1Name: stateDivision.name,
      latitude: c.latitude ? Number(c.latitude) : null,
      longitude: c.longitude ? Number(c.longitude) : null,
      searchAliases: [c.name.toLowerCase(), normalizeLocationComparisonToken(c.name)],
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getSubDivisionsForAdmin1(
  countryCode: string,
  admin1CodeOrName: string,
  search?: string
): {
  valid: boolean;
  error?: string;
  admin1?: AdminDivisionOption;
  subDivisions: SubDivisionOption[];
} {
  const upper = countryCode.trim().toUpperCase();
  const schema = getCountrySchema(upper);
  if (!schema) {
    return {
      valid: false,
      error: `Invalid or unrecognized country code "${countryCode}".`,
      subDivisions: [],
    };
  }

  const admin1 = resolveAdmin1Division(upper, admin1CodeOrName);
  if (!admin1) {
    return {
      valid: false,
      error: `"${admin1CodeOrName}" is not a valid ${schema.admin1Label} in ${schema.countryName}.`,
      subDivisions: [],
    };
  }

  if (!schema.hasAdmin2Divisions) {
    return {
      valid: true,
      admin1,
      subDivisions: [],
    };
  }

  const rawList =
    upper === 'IN'
      ? getIndiaDistrictsForState(admin1)
      : upper === 'US'
      ? getUsCountiesForState(admin1)
      : [];

  const term = search?.trim().toLowerCase() ?? '';
  const filtered = term
    ? rawList.filter(
        (d) =>
          d.name.toLowerCase().includes(term) ||
          d.rawName.toLowerCase().includes(term) ||
          d.searchAliases.some((a) => a.includes(term))
      )
    : rawList;

  return {
    valid: true,
    admin1,
    subDivisions: filtered.map(({ searchAliases: _ignored, ...rest }) => rest),
  };
}

export function resolveSubDivision(
  countryCode: string,
  admin1: AdminDivisionOption,
  admin2Input: string
): SubDivisionOption | null {
  const res = getSubDivisionsForAdmin1(countryCode, admin1.isoCode);
  if (!res.valid) return null;

  const cleaned = admin2Input.trim();
  if (!cleaned) return null;

  const exact = res.subDivisions.find(
    (s) =>
      s.name.toLowerCase() === cleaned.toLowerCase() ||
      s.rawName.toLowerCase() === cleaned.toLowerCase() ||
      s.code.toLowerCase() === cleaned.toLowerCase()
  );
  if (exact) return exact;

  const token = normalizeLocationComparisonToken(cleaned);
  return (
    res.subDivisions.find(
      (s) => normalizeLocationComparisonToken(s.name) === token
    ) ?? null
  );
}

export function getCitiesForHierarchy(params: {
  countryCode: string;
  admin1?: string;
  admin2?: string;
  search?: string;
  limit?: number;
}): {
  valid: boolean;
  error?: string;
  schema: CountryAdminSchema | null;
  cities: CityOption[];
  totalCount: number;
} {
  const upper = params.countryCode.trim().toUpperCase();
  const schema = getCountrySchema(upper);
  if (!schema) {
    return {
      valid: false,
      error: `Invalid or unrecognized country code "${params.countryCode}".`,
      schema: null,
      cities: [],
      totalCount: 0,
    };
  }

  let resolvedAdmin1: AdminDivisionOption | null = null;
  if (params.admin1 && params.admin1.trim().length > 0) {
    if (!schema.hasAdmin1Divisions) {
      return {
        valid: false,
        error: `${schema.countryName} does not use ${schema.admin1Label} sub-divisions.`,
        schema,
        cities: [],
        totalCount: 0,
      };
    }
    resolvedAdmin1 = resolveAdmin1Division(upper, params.admin1);
    if (!resolvedAdmin1) {
      return {
        valid: false,
        error: `"${params.admin1}" does not belong to ${schema.countryName}.`,
        schema,
        cities: [],
        totalCount: 0,
      };
    }
  }

  let resolvedAdmin2: SubDivisionOption | null = null;
  if (params.admin2 && params.admin2.trim().length > 0) {
    if (!resolvedAdmin1) {
      return {
        valid: false,
        error: `Please select a valid ${schema.admin1Label} before selecting a ${schema.admin2Label ?? 'sub-division'}.`,
        schema,
        cities: [],
        totalCount: 0,
      };
    }
    resolvedAdmin2 = resolveSubDivision(upper, resolvedAdmin1, params.admin2);
    if (!resolvedAdmin2) {
      return {
        valid: false,
        error: `"${params.admin2}" does not belong to ${resolvedAdmin1.name}, ${schema.countryName}.`,
        schema,
        cities: [],
        totalCount: 0,
      };
    }
  }

  const term = params.search?.trim().toLowerCase() ?? '';
  const limit =
    typeof params.limit === 'number' && params.limit > 0
      ? Math.min(params.limit, 500)
      : 120;

  let results: Array<CityOption & { aliases?: string[] }> = [];

  if (upper === 'SG') {
    const areas = resolvedAdmin1
      ? SINGAPORE_PLANNING_AREAS.filter(
          (a) => a.regionCode === resolvedAdmin1.isoCode
        )
      : SINGAPORE_PLANNING_AREAS;

    results = areas.map((a) => ({
      name: a.name,
      rawName: a.name,
      countryCode: 'SG',
      stateCode: a.regionCode,
      admin2Name: a.name,
      latitude: a.latitude,
      longitude: a.longitude,
      aliases: [a.name.toLowerCase(), a.regionName.toLowerCase()],
    }));
  } else {
    const rawCities = resolvedAdmin1
      ? City.getCitiesOfState(upper, resolvedAdmin1.isoCode)
      : City.getCitiesOfCountry(upper) ?? [];

    if (upper === 'JP') {
      results = rawCities.map((c) => {
        const norm = normalizeJapanCityName(c.name);
        return {
          name: norm.displayName,
          rawName: norm.rawName,
          countryCode: c.countryCode,
          stateCode: c.stateCode,
          latitude: c.latitude ? Number(c.latitude) : null,
          longitude: c.longitude ? Number(c.longitude) : null,
          aliases: norm.aliases,
        };
      });
    } else if (upper === 'US' && resolvedAdmin1) {
      const nonCountyCities = rawCities.filter(
        (c) =>
          !/\bcounty\b/i.test(c.name) &&
          !/\bparish\b/i.test(c.name) &&
          !/\bborough\b/i.test(c.name)
      );

      if (resolvedAdmin2) {
        const allCounties = getUsCountiesForState(resolvedAdmin1).filter(
          (c) => c.latitude !== null && c.longitude !== null
        );
        const targetToken = normalizeLocationComparisonToken(resolvedAdmin2.rawName);

        results = nonCountyCities
          .filter((cityItem) => {
            const cityToken = normalizeLocationComparisonToken(cityItem.name);
            if (cityToken === targetToken) return true;
            if (!cityItem.latitude || !cityItem.longitude || allCounties.length === 0) {
              return false;
            }
            const cLat = Number(cityItem.latitude);
            const cLng = Number(cityItem.longitude);
            let nearestCounty = allCounties[0];
            let minDist = Infinity;
            for (const county of allCounties) {
              const d = calculateDistanceKm(
                cLat,
                cLng,
                county.latitude!,
                county.longitude!
              );
              if (d < minDist) {
                minDist = d;
                nearestCounty = county;
              }
            }
            return nearestCounty.code === resolvedAdmin2!.code;
          })
          .map((c) => ({
            name: c.name,
            rawName: c.name,
            countryCode: c.countryCode,
            stateCode: c.stateCode,
            admin2Name: resolvedAdmin2!.name,
            latitude: c.latitude ? Number(c.latitude) : null,
            longitude: c.longitude ? Number(c.longitude) : null,
          }));
      } else {
        results = nonCountyCities.map((c) => ({
          name: c.name,
          rawName: c.name,
          countryCode: c.countryCode,
          stateCode: c.stateCode,
          latitude: c.latitude ? Number(c.latitude) : null,
          longitude: c.longitude ? Number(c.longitude) : null,
        }));
      }
    } else if (upper === 'IN' && resolvedAdmin1) {
      const filteredIndiaCities = rawCities.filter((c) => {
        const lower = c.name.toLowerCase();
        // Exclude redundant CSC district meta-rows when the city row itself exists
        if (lower === 'bangalore urban' || lower === 'bangalore rural') return false;
        return true;
      });

      if (resolvedAdmin2) {
        const allDistricts = getIndiaDistrictsForState(resolvedAdmin1).filter(
          (d) => d.latitude !== null && d.longitude !== null
        );
        const targetToken = normalizeLocationComparisonToken(resolvedAdmin2.rawName);

        results = filteredIndiaCities
          .filter((cityItem) => {
            const cityToken = normalizeLocationComparisonToken(cityItem.name);
            if (
              cityToken === targetToken ||
              (targetToken === 'bengaluru urban' && cityToken === 'bengaluru')
            ) {
              return true;
            }
            if (!cityItem.latitude || !cityItem.longitude || allDistricts.length === 0) {
              return false;
            }
            const cLat = Number(cityItem.latitude);
            const cLng = Number(cityItem.longitude);
            let nearest = allDistricts[0];
            let minDist = Infinity;
            for (const d of allDistricts) {
              const dist = calculateDistanceKm(cLat, cLng, d.latitude!, d.longitude!);
              if (dist < minDist) {
                minDist = dist;
                nearest = d;
              }
            }
            return nearest.code === resolvedAdmin2!.code;
          })
          .map((c) => ({
            name: c.name,
            rawName: c.name,
            countryCode: c.countryCode,
            stateCode: c.stateCode,
            admin2Name: resolvedAdmin2!.name,
            latitude: c.latitude ? Number(c.latitude) : null,
            longitude: c.longitude ? Number(c.longitude) : null,
          }));

        // If a district has no direct CSC city match via Voronoi (rare small/new district), include the district town itself
        if (results.length === 0 && resolvedAdmin2.latitude !== null) {
          results.push({
            name: resolvedAdmin2.rawName,
            rawName: resolvedAdmin2.rawName,
            countryCode: 'IN',
            stateCode: resolvedAdmin1.isoCode,
            admin2Name: resolvedAdmin2.name,
            latitude: resolvedAdmin2.latitude,
            longitude: resolvedAdmin2.longitude,
          });
        }
      } else {
        results = filteredIndiaCities.map((c) => ({
          name: c.name,
          rawName: c.name,
          countryCode: c.countryCode,
          stateCode: c.stateCode,
          latitude: c.latitude ? Number(c.latitude) : null,
          longitude: c.longitude ? Number(c.longitude) : null,
        }));
      }
    } else {
      results = rawCities.map((c) => ({
        name: c.name,
        rawName: c.name,
        countryCode: c.countryCode,
        stateCode: c.stateCode,
        latitude: c.latitude ? Number(c.latitude) : null,
        longitude: c.longitude ? Number(c.longitude) : null,
      }));
    }
  }

  const dedupedMap = new Map<string, CityOption & { aliases?: string[] }>();
  for (const item of results) {
    const key = `${item.name.toLowerCase()}::${item.stateCode}`;
    if (!dedupedMap.has(key)) {
      dedupedMap.set(key, item);
    }
  }
  const uniqueResults = Array.from(dedupedMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  const searched = term
    ? uniqueResults.filter(
        (c) =>
          c.name.toLowerCase().includes(term) ||
          c.rawName.toLowerCase().includes(term) ||
          Boolean(c.aliases?.some((a) => a.includes(term)))
      )
    : uniqueResults;

  // Put exact / prefix matches first when searching
  if (term) {
    searched.sort((a, b) => {
      const aExact = a.name.toLowerCase() === term ? 0 : a.name.toLowerCase().startsWith(term) ? 1 : 2;
      const bExact = b.name.toLowerCase() === term ? 0 : b.name.toLowerCase().startsWith(term) ? 1 : 2;
      if (aExact !== bExact) return aExact - bExact;
      return a.name.localeCompare(b.name);
    });
  }

  return {
    valid: true,
    schema,
    totalCount: searched.length,
    cities: searched.slice(0, limit).map(({ aliases: _ignored, ...rest }) => rest),
  };
}
