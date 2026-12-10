import { useEffect, useMemo, useState } from 'react';
import {
  fetchLocationCities,
  fetchLocationCountries,
  fetchLocationDivisions,
  type AdminDivisionOption,
  type CityOption,
  type CountryOption,
  type SubDivisionOption,
} from '../../services/api';
import type { CountryAdminSchema } from '../../types/inventory';
import { SearchableLocationSelect, type SearchableOption } from './SearchableLocationSelect';

export interface CascadingLocationSelection {
  countryCode: string;
  countryName: string;
  admin1Code: string;
  admin1Name: string;
  admin2Name: string;
  city: string;
  locality: string;
  latitude: number | null;
  longitude: number | null;
  schema: CountryAdminSchema | null;
}

interface LocationCascadeSelectorProps {
  mode: 'filter' | 'hospital';
  countryCode: string;
  admin1Name: string;
  admin1Code?: string;
  admin2Name: string;
  city: string;
  locality?: string;
  knownLocalities?: string[];
  showLocality?: boolean;
  onLocationChange: (next: CascadingLocationSelection) => void;
}

/**
 * Truly dynamic, country-specific searchable cascading location selector.
 * Loads all 250 countries worldwide from the global location API and adapts
 * administrative fields (State/District, State/County, Prefecture/Ward, Region/Planning Area, etc.)
 * based on the selected country's official schema.
 */
export function LocationCascadeSelector({
  mode,
  countryCode,
  admin1Name,
  admin1Code,
  admin2Name,
  city,
  locality = 'all',
  knownLocalities = [],
  showLocality = false,
  onLocationChange,
}: LocationCascadeSelectorProps) {
  const isFilterMode = mode === 'filter';
  const activeCountryCode = countryCode && countryCode !== 'all' ? countryCode : '';

  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [isLoadingCountries, setIsLoadingCountries] = useState(false);

  const [schema, setSchema] = useState<CountryAdminSchema | null>(null);
  const [divisions, setDivisions] = useState<AdminDivisionOption[]>([]);
  const [subDivisions, setSubDivisions] = useState<SubDivisionOption[]>([]);
  const [cities, setCities] = useState<CityOption[]>([]);
  const [totalCityCount, setTotalCityCount] = useState<number>(0);

  const [citySearchQuery, setCitySearchQuery] = useState('');
  const [isLoadingDivisions, setIsLoadingDivisions] = useState(false);
  const [isLoadingCities, setIsLoadingCities] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  // Load worldwide countries list once
  useEffect(() => {
    let active = true;
    setIsLoadingCountries(true);
    void fetchLocationCountries()
      .then((res) => {
        if (active) setCountries(res.countries);
      })
      .catch((err) => {
        if (active) {
          setLocationError(
            err instanceof Error
              ? `Location data unavailable: ${err.message}`
              : 'Location data unavailable: unable to load worldwide countries.'
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingCountries(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load country schema, Admin Level 1, Admin Level 2 (if applicable), and initial cities
  useEffect(() => {
    if (!activeCountryCode) {
      setSchema(null);
      setDivisions([]);
      setSubDivisions([]);
      setCities([]);
      setTotalCityCount(0);
      setLocationError(null);
      return;
    }

    let active = true;
    setIsLoadingDivisions(true);
    setLocationError(null);

    const activeAdmin1 = admin1Code || (admin1Name && admin1Name !== 'all' ? admin1Name : undefined);
    const activeAdmin2 = admin2Name && admin2Name !== 'all' ? admin2Name : undefined;

    void fetchLocationDivisions(activeCountryCode, activeAdmin1, activeAdmin2)
      .then((res) => {
        if (!active) return;
        setSchema(res.schema);
        setDivisions(res.divisions);
        setSubDivisions(res.subDivisions);
        setCities(res.cities);
        setTotalCityCount(res.totalCityCount);
      })
      .catch((err) => {
        if (!active) return;
        setLocationError(
          err instanceof Error
            ? `Location data unavailable: ${err.message}`
            : 'Location data unavailable: unable to load administrative divisions.'
        );
      })
      .finally(() => {
        if (active) setIsLoadingDivisions(false);
      });

    return () => {
      active = false;
    };
  }, [activeCountryCode, admin1Code, admin1Name, admin2Name]);

  // Debounced server-side city search so even 1,100+ city states remain 100% searchable
  useEffect(() => {
    if (!activeCountryCode) return;
    const trimmed = citySearchQuery.trim();
    if (!trimmed) return;

    let active = true;
    const timer = window.setTimeout(() => {
      setIsLoadingCities(true);
      const activeAdmin1 = admin1Code || (admin1Name && admin1Name !== 'all' ? admin1Name : undefined);
      const activeAdmin2 = admin2Name && admin2Name !== 'all' ? admin2Name : undefined;

      void fetchLocationCities({
        countryCode: activeCountryCode,
        admin1: activeAdmin1,
        admin2: activeAdmin2,
        search: trimmed,
        limit: 120,
      })
        .then((res) => {
          if (!active) return;
          setCities(res.cities);
          setTotalCityCount(res.totalCount);
        })
        .catch(() => {
          // Keep existing options if transient query fails
        })
        .finally(() => {
          if (active) setIsLoadingCities(false);
        });
    }, 150);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [activeCountryCode, admin1Code, admin1Name, admin2Name, citySearchQuery]);

  const countryOptions: SearchableOption[] = useMemo(
    () =>
      countries.map((c) => ({
        value: c.isoCode,
        label: c.name,
        sublabel: c.isoCode,
      })),
    [countries]
  );

  const admin1Options: SearchableOption[] = useMemo(
    () =>
      divisions.map((d) => ({
        value: d.name,
        label: d.name,
        sublabel: d.isoCode,
      })),
    [divisions]
  );

  const admin2Options: SearchableOption[] = useMemo(
    () =>
      subDivisions.map((s) => ({
        value: s.name,
        label: s.name,
      })),
    [subDivisions]
  );

  const cityOptions: SearchableOption[] = useMemo(() => {
    const showStateCode = !admin1Name || admin1Name === 'all';
    const seen = new Set<string>();
    const list: SearchableOption[] = [];

    for (const c of cities) {
      const uniqueKey = `${c.countryCode}-${c.stateCode}-${c.name}`;
      if (seen.has(uniqueKey)) continue;
      seen.add(uniqueKey);
      list.push({
        key: uniqueKey,
        value: c.name,
        label: c.name,
        sublabel: showStateCode && c.stateCode ? c.stateCode : undefined,
      });
    }
    return list;
  }, [cities, admin1Name]);

  const normalizeMatchToken = (val: string) =>
    val
      .trim()
      .toLowerCase()
      .replace(/\b(district|county|prefecture|ward|region|planning area)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  const resolvedAdmin1Value = useMemo(() => {
    if (!admin1Name || admin1Name === 'all') return admin1Name;
    const exact = admin1Options.find((o) => o.value === admin1Name);
    if (exact) return exact.value;
    const token = normalizeMatchToken(admin1Name);
    return admin1Options.find((o) => normalizeMatchToken(o.value) === token)?.value ?? admin1Name;
  }, [admin1Name, admin1Options]);

  const resolvedAdmin2Value = useMemo(() => {
    if (!admin2Name || admin2Name === 'all') return admin2Name;
    const exact = admin2Options.find((o) => o.value === admin2Name);
    if (exact) return exact.value;
    const token = normalizeMatchToken(admin2Name);
    return admin2Options.find((o) => normalizeMatchToken(o.value) === token)?.value ?? admin2Name;
  }, [admin2Name, admin2Options]);

  const resolvedCityValue = useMemo(() => {
    if (!city || city === 'all') return city;
    const exact = cityOptions.find((o) => o.value === city);
    if (exact) return exact.value;
    const token = normalizeMatchToken(city);
    return cityOptions.find((o) => normalizeMatchToken(o.value) === token)?.value ?? city;
  }, [city, cityOptions]);

  const localityOptions: SearchableOption[] = useMemo(() => {
    const seen = new Set<string>();
    const list: SearchableOption[] = [];
    for (const loc of knownLocalities) {
      const cleaned = loc.trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key: `loc-${key}`,
        value: cleaned,
        label: cleaned,
      });
    }
    return list;
  }, [knownLocalities]);

  const handleCountrySelect = (nextCode: string) => {
    setCitySearchQuery('');
    if (!nextCode || nextCode === 'all') {
      onLocationChange({
        countryCode: isFilterMode ? 'all' : '',
        countryName: '',
        admin1Code: '',
        admin1Name: isFilterMode ? 'all' : '',
        admin2Name: isFilterMode ? 'all' : '',
        city: isFilterMode ? 'all' : '',
        locality: isFilterMode ? 'all' : '',
        latitude: null,
        longitude: null,
        schema: null,
      });
      return;
    }

    const matchedCountry = countries.find((c) => c.isoCode === nextCode);
    onLocationChange({
      countryCode: nextCode,
      countryName: matchedCountry?.name ?? nextCode,
      admin1Code: '',
      admin1Name: isFilterMode ? 'all' : '',
      admin2Name: isFilterMode ? 'all' : '',
      city: isFilterMode ? 'all' : '',
      locality: isFilterMode ? 'all' : '',
      latitude: matchedCountry?.latitude ?? null,
      longitude: matchedCountry?.longitude ?? null,
      schema: matchedCountry?.schema ?? null,
    });
  };

  const handleAdmin1Select = (nextAdmin1Name: string) => {
    setCitySearchQuery('');
    const matchedCountry = countries.find((c) => c.isoCode === activeCountryCode);
    if (!nextAdmin1Name || nextAdmin1Name === 'all') {
      onLocationChange({
        countryCode: activeCountryCode,
        countryName: schema?.countryName ?? matchedCountry?.name ?? activeCountryCode,
        admin1Code: '',
        admin1Name: isFilterMode ? 'all' : '',
        admin2Name: isFilterMode ? 'all' : '',
        city: isFilterMode ? 'all' : '',
        locality: isFilterMode ? 'all' : '',
        latitude: matchedCountry?.latitude ?? null,
        longitude: matchedCountry?.longitude ?? null,
        schema,
      });
      return;
    }

    const matchedDiv = divisions.find(
      (d) => d.name === nextAdmin1Name || d.isoCode === nextAdmin1Name
    );
    onLocationChange({
      countryCode: activeCountryCode,
      countryName: schema?.countryName ?? matchedCountry?.name ?? activeCountryCode,
      admin1Code: matchedDiv?.isoCode ?? '',
      admin1Name: matchedDiv?.name ?? nextAdmin1Name,
      admin2Name: isFilterMode ? 'all' : '',
      city: isFilterMode ? 'all' : '',
      locality: isFilterMode ? 'all' : '',
      latitude: matchedDiv?.latitude ?? matchedCountry?.latitude ?? null,
      longitude: matchedDiv?.longitude ?? matchedCountry?.longitude ?? null,
      schema,
    });
  };

  const handleAdmin2Select = (nextAdmin2Name: string) => {
    setCitySearchQuery('');
    const matchedCountry = countries.find((c) => c.isoCode === activeCountryCode);
    const matchedDiv = divisions.find(
      (d) => d.name === admin1Name || d.isoCode === admin1Code
    );

    if (!nextAdmin2Name || nextAdmin2Name === 'all') {
      onLocationChange({
        countryCode: activeCountryCode,
        countryName: schema?.countryName ?? matchedCountry?.name ?? activeCountryCode,
        admin1Code: matchedDiv?.isoCode ?? admin1Code ?? '',
        admin1Name: matchedDiv?.name ?? admin1Name,
        admin2Name: isFilterMode ? 'all' : '',
        city: isFilterMode ? 'all' : '',
        locality: isFilterMode ? 'all' : '',
        latitude: matchedDiv?.latitude ?? matchedCountry?.latitude ?? null,
        longitude: matchedDiv?.longitude ?? matchedCountry?.longitude ?? null,
        schema,
      });
      return;
    }

    const matchedSub = subDivisions.find((s) => s.name === nextAdmin2Name);
    onLocationChange({
      countryCode: activeCountryCode,
      countryName: schema?.countryName ?? matchedCountry?.name ?? activeCountryCode,
      admin1Code: matchedDiv?.isoCode ?? admin1Code ?? '',
      admin1Name: matchedDiv?.name ?? admin1Name,
      admin2Name: matchedSub?.name ?? nextAdmin2Name,
      city: isFilterMode ? 'all' : '',
      locality: isFilterMode ? 'all' : '',
      latitude:
        matchedSub?.latitude ??
        matchedDiv?.latitude ??
        matchedCountry?.latitude ??
        null,
      longitude:
        matchedSub?.longitude ??
        matchedDiv?.longitude ??
        matchedCountry?.longitude ??
        null,
      schema,
    });
  };

  const handleCitySelect = (nextCity: string) => {
    const matchedCountry = countries.find((c) => c.isoCode === activeCountryCode);
    const matchedDiv = divisions.find(
      (d) => d.name === admin1Name || d.isoCode === admin1Code
    );
    const matchedSub = subDivisions.find((s) => s.name === admin2Name);

    if (!nextCity || nextCity === 'all') {
      onLocationChange({
        countryCode: activeCountryCode,
        countryName: schema?.countryName ?? matchedCountry?.name ?? activeCountryCode,
        admin1Code: matchedDiv?.isoCode ?? admin1Code ?? '',
        admin1Name: matchedDiv?.name ?? admin1Name,
        admin2Name,
        city: isFilterMode ? 'all' : '',
        locality: isFilterMode ? 'all' : '',
        latitude:
          matchedSub?.latitude ??
          matchedDiv?.latitude ??
          matchedCountry?.latitude ??
          null,
        longitude:
          matchedSub?.longitude ??
          matchedDiv?.longitude ??
          matchedCountry?.longitude ??
          null,
        schema,
      });
      return;
    }

    const matchedCity = cities.find((c) => c.name === nextCity);
    onLocationChange({
      countryCode: activeCountryCode,
      countryName: schema?.countryName ?? matchedCountry?.name ?? activeCountryCode,
      admin1Code: matchedDiv?.isoCode ?? admin1Code ?? '',
      admin1Name: matchedDiv?.name ?? admin1Name,
      admin2Name: matchedCity?.admin2Name ?? admin2Name,
      city: nextCity,
      locality: isFilterMode ? 'all' : '',
      latitude:
        matchedCity?.latitude ??
        matchedSub?.latitude ??
        matchedDiv?.latitude ??
        matchedCountry?.latitude ??
        null,
      longitude:
        matchedCity?.longitude ??
        matchedSub?.longitude ??
        matchedDiv?.longitude ??
        matchedCountry?.longitude ??
        null,
      schema,
    });
  };

  const handleLocalitySelect = (nextLocality: string) => {
    const matchedCountry = countries.find((c) => c.isoCode === activeCountryCode);
    const matchedDiv = divisions.find(
      (d) => d.name === admin1Name || d.isoCode === admin1Code
    );
    const matchedSub = subDivisions.find((s) => s.name === admin2Name);
    const matchedCity = cities.find((c) => c.name === city);

    onLocationChange({
      countryCode: activeCountryCode,
      countryName: schema?.countryName ?? matchedCountry?.name ?? activeCountryCode,
      admin1Code: matchedDiv?.isoCode ?? admin1Code ?? '',
      admin1Name: matchedDiv?.name ?? admin1Name,
      admin2Name,
      city,
      locality: nextLocality || (isFilterMode ? 'all' : ''),
      latitude:
        matchedCity?.latitude ??
        matchedSub?.latitude ??
        matchedDiv?.latitude ??
        matchedCountry?.latitude ??
        null,
      longitude:
        matchedCity?.longitude ??
        matchedSub?.longitude ??
        matchedDiv?.longitude ??
        matchedCountry?.longitude ??
        null,
      schema,
    });
  };

  const showAdmin1 = Boolean(activeCountryCode && schema?.hasAdmin1Divisions && divisions.length > 0);
  const showAdmin2 = Boolean(
    showAdmin1 &&
      schema?.hasAdmin2Divisions &&
      admin1Name &&
      admin1Name !== 'all'
  );
  const showCity = Boolean(activeCountryCode);
  const showLocalityField = Boolean(
    showLocality && isFilterMode && activeCountryCode && localityOptions.length > 0
  );

  return (
    <div className="space-y-2.5">
      <div
        className={`grid grid-cols-1 gap-3 ${
          isFilterMode
            ? showLocalityField
              ? 'sm:grid-cols-2 lg:grid-cols-5'
              : 'sm:grid-cols-2 lg:grid-cols-4'
            : 'sm:grid-cols-2'
        }`}
      >
        <SearchableLocationSelect
          label="Country"
          value={countryCode || (isFilterMode ? 'all' : '')}
          options={countryOptions}
          placeholder="Search 250 countries..."
          emptyOptionLabel={isFilterMode ? 'All Countries (Global)' : undefined}
          isLoading={isLoadingCountries}
          totalCountHint={countries.length || undefined}
          onChange={handleCountrySelect}
        />

        {showAdmin1 && (
          <SearchableLocationSelect
            label={schema?.admin1Label ?? 'Administrative Area'}
            value={resolvedAdmin1Value || (isFilterMode ? 'all' : '')}
            options={admin1Options}
            placeholder={`Search ${schema?.admin1Label ?? 'division'}...`}
            emptyOptionLabel={
              isFilterMode ? `All ${schema?.admin1Label ?? 'Divisions'}` : undefined
            }
            isLoading={isLoadingDivisions}
            totalCountHint={divisions.length || undefined}
            onChange={handleAdmin1Select}
          />
        )}

        {showAdmin2 && (
          <SearchableLocationSelect
            label={schema?.admin2Label ?? 'Sub-Division'}
            value={resolvedAdmin2Value || (isFilterMode ? 'all' : '')}
            options={admin2Options}
            placeholder={`Search ${schema?.admin2Label ?? 'sub-division'}...`}
            emptyOptionLabel={
              isFilterMode ? `All ${schema?.admin2Label ?? 'Areas'}` : undefined
            }
            isLoading={isLoadingDivisions}
            totalCountHint={subDivisions.length || undefined}
            onChange={handleAdmin2Select}
          />
        )}

        {showCity && (
          <SearchableLocationSelect
            label={schema?.cityLabel ?? 'City / Locality'}
            value={resolvedCityValue || (isFilterMode ? 'all' : '')}
            options={cityOptions}
            placeholder={`Type to search ${schema?.cityLabel?.toLowerCase() ?? 'city'}...`}
            emptyOptionLabel={
              isFilterMode ? `All ${schema?.cityLabel ?? 'Cities'}` : undefined
            }
            isLoading={isLoadingDivisions || isLoadingCities}
            totalCountHint={totalCityCount || undefined}
            onChange={handleCitySelect}
            onQueryChange={setCitySearchQuery}
          />
        )}

        {showLocalityField && (
          <SearchableLocationSelect
            label={schema?.localityLabel ?? 'Locality / Area'}
            value={locality || 'all'}
            options={localityOptions}
            placeholder={`Select ${schema?.localityLabel?.toLowerCase() ?? 'locality'}...`}
            emptyOptionLabel={`All ${schema?.localityLabel ?? 'Localities'}`}
            totalCountHint={localityOptions.length}
            onChange={handleLocalitySelect}
          />
        )}
      </div>

      {schema && (
        <p className="text-[11px] text-slate-500">
          Hierarchy for <span className="font-medium text-slate-700">{schema.countryName}</span>:{' '}
          <span className="text-teal-800 font-medium">
            {schema.levels.map((l) => l.label).join(' → ')} → {schema.localityLabel}
          </span>
        </p>
      )}

      {locationError && (
        <p className="text-xs text-red-700" role="alert">
          {locationError}
        </p>
      )}
    </div>
  );
}
