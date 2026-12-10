import type { CountryLocationLevel } from '../../src/types/inventory.ts';

/**
 * Country-specific administrative location schemas.
 * Maps ISO country codes to authentic administrative division hierarchies
 * instead of forcing fixed fields like State/District on every country.
 */

export interface CountryHierarchyTemplate {
  admin1Label: string;
  admin2Label: string | null;
  hasAdmin2Divisions: boolean;
  cityLabel: string;
  localityLabel: string;
  postalCodeLabel: string;
}

export const COUNTRY_ADMIN_TEMPLATES: Record<string, CountryHierarchyTemplate> = {
  IN: {
    admin1Label: 'State / Union Territory',
    admin2Label: 'District',
    hasAdmin2Divisions: true,
    cityLabel: 'City / Town',
    localityLabel: 'Locality',
    postalCodeLabel: 'PIN Code',
  },
  US: {
    admin1Label: 'State',
    admin2Label: 'County',
    hasAdmin2Divisions: true,
    cityLabel: 'City',
    localityLabel: 'Neighborhood / Locality',
    postalCodeLabel: 'ZIP Code',
  },
  JP: {
    admin1Label: 'Prefecture',
    admin2Label: null,
    hasAdmin2Divisions: false,
    cityLabel: 'City / Ward',
    localityLabel: 'District / Chome',
    postalCodeLabel: 'Postal Code',
  },
  SG: {
    admin1Label: 'Region',
    admin2Label: null,
    hasAdmin2Divisions: false,
    cityLabel: 'Planning Area',
    localityLabel: 'Precinct / Locality',
    postalCodeLabel: 'Postal Code',
  },
  GB: {
    admin1Label: 'Constituent Country / Council Area',
    admin2Label: null,
    hasAdmin2Divisions: false,
    cityLabel: 'City / Town',
    localityLabel: 'Locality / Borough',
    postalCodeLabel: 'Postcode',
  },
  CA: {
    admin1Label: 'Province / Territory',
    admin2Label: null,
    hasAdmin2Divisions: false,
    cityLabel: 'City / Town',
    localityLabel: 'Locality / Neighborhood',
    postalCodeLabel: 'Postal Code',
  },
  AU: {
    admin1Label: 'State / Territory',
    admin2Label: null,
    hasAdmin2Divisions: false,
    cityLabel: 'City / Suburb',
    localityLabel: 'Locality',
    postalCodeLabel: 'Postcode',
  },
  DE: {
    admin1Label: 'Federal State (Bundesland)',
    admin2Label: null,
    hasAdmin2Divisions: false,
    cityLabel: 'City / Municipality',
    localityLabel: 'Locality / Ortsteil',
    postalCodeLabel: 'Postal Code (PLZ)',
  },
  FR: {
    admin1Label: 'Region',
    admin2Label: null,
    hasAdmin2Divisions: false,
    cityLabel: 'Commune / City',
    localityLabel: 'Quartier / Locality',
    postalCodeLabel: 'Postal Code',
  },
  AE: {
    admin1Label: 'Emirate',
    admin2Label: null,
    hasAdmin2Divisions: false,
    cityLabel: 'City / District',
    localityLabel: 'Community / Locality',
    postalCodeLabel: 'Postal Code / PO Box',
  },
  BR: {
    admin1Label: 'State (UF)',
    admin2Label: null,
    hasAdmin2Divisions: false,
    cityLabel: 'City',
    localityLabel: 'Neighborhood (Bairro)',
    postalCodeLabel: 'CEP',
  },
  CN: {
    admin1Label: 'Province / Municipality',
    admin2Label: null,
    hasAdmin2Divisions: false,
    cityLabel: 'City',
    localityLabel: 'Subdistrict / Locality',
    postalCodeLabel: 'Postal Code',
  },
  KR: {
    admin1Label: 'Province / Special City',
    admin2Label: null,
    hasAdmin2Divisions: false,
    cityLabel: 'City / District (Si / Gu)',
    localityLabel: 'Neighborhood (Dong)',
    postalCodeLabel: 'Postal Code',
  },
  MY: {
    admin1Label: 'State / Federal Territory',
    admin2Label: null,
    hasAdmin2Divisions: false,
    cityLabel: 'City / Town',
    localityLabel: 'Locality',
    postalCodeLabel: 'Postcode',
  },
  ZA: {
    admin1Label: 'Province',
    admin2Label: null,
    hasAdmin2Divisions: false,
    cityLabel: 'City / Town',
    localityLabel: 'Suburb / Locality',
    postalCodeLabel: 'Postal Code',
  },
};

export function getCountryHierarchyTemplate(
  countryCode: string,
  hasAdmin1Divisions: boolean
): CountryHierarchyTemplate {
  const upper = countryCode.toUpperCase();
  if (COUNTRY_ADMIN_TEMPLATES[upper]) {
    return COUNTRY_ADMIN_TEMPLATES[upper];
  }

  if (!hasAdmin1Divisions) {
    return {
      admin1Label: 'Region / Territory',
      admin2Label: null,
      hasAdmin2Divisions: false,
      cityLabel: 'City / Locality',
      localityLabel: 'Locality / District',
      postalCodeLabel: 'Postal Code',
    };
  }

  return {
    admin1Label: 'Province / Administrative Area',
    admin2Label: null,
    hasAdmin2Divisions: false,
    cityLabel: 'City / Locality',
    localityLabel: 'Locality',
    postalCodeLabel: 'Postal Code',
  };
}

export function buildCountrySchemaLevels(
  template: CountryHierarchyTemplate,
  hasAdmin1Divisions: boolean
): CountryLocationLevel[] {
  const levels: CountryLocationLevel[] = [{ key: 'country', label: 'Country' }];

  if (hasAdmin1Divisions) {
    levels.push({ key: 'admin1', label: template.admin1Label });
  }

  if (template.hasAdmin2Divisions && template.admin2Label) {
    levels.push({ key: 'admin2', label: template.admin2Label });
  }

  levels.push({ key: 'city', label: template.cityLabel });
  return levels;
}
