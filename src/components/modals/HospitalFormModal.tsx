import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Building2, X } from 'lucide-react';
import {
  registerHospitalApi,
  updateHospitalDetailsApi,
  type HospitalWithStats,
} from '../../services/api';
import type {
  ActiveLocationContext,
  CountryAdminSchema,
  HospitalDataStatus,
  HospitalSummary,
  HospitalType,
} from '../../types/inventory';
import {
  LocationCascadeSelector,
  type CascadingLocationSelection,
} from '../ui/LocationCascadeSelector';

interface HospitalFormModalProps {
  isOpen: boolean;
  hospital: HospitalWithStats | null;
  initialLocation?: Partial<ActiveLocationContext> | null;
  onClose: () => void;
  onSaved: (message: string, savedHospital?: HospitalSummary) => Promise<void>;
}

const HOSPITAL_TYPES: HospitalType[] = [
  'General Hospital',
  'Regional Medical Center',
  'Community Hospital',
  'Memorial Clinic',
  'Specialty Care Center',
  'Teaching Hospital',
  'Emergency & Trauma Center',
];

const DATA_STATUSES: HospitalDataStatus[] = [
  'Simulated Demo Data',
  'Verified Real Data',
];

const DISALLOWED_GENERIC_NAMES = new Set([
  'registered demonstration hospital',
  'demo hospital',
  'sample hospital',
  'unknown hospital',
  'test hospital',
  'hospital',
  'default hospital',
  'placeholder hospital',
]);

export function HospitalFormModal({
  isOpen,
  hospital,
  initialLocation,
  onClose,
  onSaved,
}: HospitalFormModalProps) {
  const isEditing = hospital !== null;

  const [name, setName] = useState('');
  const [hospitalType, setHospitalType] = useState<HospitalType>('General Hospital');
  const [bedCapacity, setBedCapacity] = useState('250');
  const [dataStatus, setDataStatus] = useState<HospitalDataStatus>('Simulated Demo Data');

  const [selectedCountryCode, setSelectedCountryCode] = useState('IN');
  const [schema, setSchema] = useState<CountryAdminSchema | null>(null);
  const [admin1Code, setAdmin1Code] = useState('');
  const [admin1Name, setAdmin1Name] = useState('');
  const [admin2Name, setAdmin2Name] = useState('');
  const [city, setCity] = useState('');
  const [locality, setLocality] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [latitude, setLatitude] = useState('13.0827');
  const [longitude, setLongitude] = useState('80.2707');
  const [locationSource, setLocationSource] = useState<
    'Simulated Demonstration Location' | 'Dataset Coordinates'
  >('Simulated Demonstration Location');

  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    if (hospital) {
      setName(hospital.name);
      setHospitalType(hospital.hospitalType ?? 'General Hospital');
      setBedCapacity(String(hospital.bedCapacity));
      setDataStatus(hospital.dataStatus ?? 'Simulated Demo Data');
      setSelectedCountryCode(hospital.location.countryCode);
      setAdmin1Code(hospital.location.admin1Code ?? '');
      setAdmin1Name(hospital.location.admin1Name);
      setAdmin2Name(hospital.location.admin2Name);
      setCity(hospital.location.city);
      setLocality(hospital.location.locality);
      setPostalCode(hospital.location.postalCode);
      setFullAddress(hospital.location.fullAddress);
      setLatitude(String(hospital.location.latitude));
      setLongitude(String(hospital.location.longitude));
      setLocationSource(hospital.location.locationSource);
    } else if (initialLocation?.countryCode && initialLocation.countryCode !== 'all') {
      setName('');
      setHospitalType('General Hospital');
      setBedCapacity('250');
      setDataStatus('Simulated Demo Data');
      setSelectedCountryCode(initialLocation.countryCode);
      setAdmin1Code(initialLocation.admin1Code ?? '');
      setAdmin1Name(
        initialLocation.admin1Name && initialLocation.admin1Name !== 'all'
          ? initialLocation.admin1Name
          : ''
      );
      setAdmin2Name(
        initialLocation.admin2Name && initialLocation.admin2Name !== 'all'
          ? initialLocation.admin2Name
          : ''
      );
      setCity(
        initialLocation.city && initialLocation.city !== 'all'
          ? initialLocation.city
          : ''
      );
      setLocality(
        initialLocation.locality && initialLocation.locality !== 'all'
          ? initialLocation.locality
          : ''
      );
      setPostalCode('');
      setFullAddress('');
      setLatitude(
        typeof initialLocation.latitude === 'number'
          ? String(initialLocation.latitude)
          : '13.0827'
      );
      setLongitude(
        typeof initialLocation.longitude === 'number'
          ? String(initialLocation.longitude)
          : '80.2707'
      );
      setLocationSource('Dataset Coordinates');
    } else {
      setName('');
      setHospitalType('General Hospital');
      setBedCapacity('250');
      setDataStatus('Simulated Demo Data');
      setSelectedCountryCode('IN');
      setAdmin1Code('TN');
      setAdmin1Name('Tamil Nadu');
      setAdmin2Name('Chennai District');
      setCity('Chennai');
      setLocality('');
      setPostalCode('');
      setFullAddress('');
      setLatitude('13.0827');
      setLongitude('80.2707');
      setLocationSource('Dataset Coordinates');
    }
    setSchema(null);
    setError(null);
  }, [isOpen, hospital, initialLocation]);

  if (!isOpen) return null;

  const handleCascadeChange = (next: CascadingLocationSelection) => {
    setSelectedCountryCode(next.countryCode);
    setAdmin1Code(next.admin1Code);
    setAdmin1Name(next.admin1Name);
    setAdmin2Name(next.admin2Name);
    setCity(next.city);
    setSchema(next.schema);

    if (next.countryCode !== selectedCountryCode) {
      setLocality('');
      setPostalCode('');
      setFullAddress('');
    }

    if (next.latitude !== null && next.longitude !== null) {
      setLatitude(String(next.latitude));
      setLongitude(String(next.longitude));
      setLocationSource('Dataset Coordinates');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedName = name.trim().replace(/\s+/g, ' ');
    if (cleanedName.length < 3) {
      setError('Hospital name is required (at least 3 characters).');
      return;
    }
    if (DISALLOWED_GENERIC_NAMES.has(cleanedName.toLowerCase())) {
      setError(
        `"${cleanedName}" is a generic placeholder name. Please enter a specific, real or distinct hospital name.`
      );
      return;
    }

    const bedNum = Number(bedCapacity);
    if (!Number.isFinite(bedNum) || !Number.isInteger(bedNum) || bedNum < 1 || bedNum > 50000) {
      setError('Bed capacity must be a whole number between 1 and 50,000.');
      return;
    }

    const latNum = Number(latitude);
    const lngNum = Number(longitude);

    if (!selectedCountryCode) {
      setError('Please select a country.');
      return;
    }
    if (!city.trim()) {
      setError(`Please select a ${schema?.cityLabel ?? 'City / Locality'}.`);
      return;
    }
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      setError('Valid latitude and longitude coordinates are required.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const payload = {
        name: cleanedName,
        hospitalType,
        bedCapacity: bedNum,
        dataStatus,
        countryCode: selectedCountryCode,
        admin1Code: admin1Code || undefined,
        admin1Name: admin1Name.trim(),
        admin2Name: admin2Name.trim(),
        city: city.trim(),
        locality: locality.trim(),
        postalCode: postalCode.trim(),
        fullAddress: fullAddress.trim() || undefined,
        latitude: latNum,
        longitude: lngNum,
        locationSource,
      };

      const res = isEditing
        ? await updateHospitalDetailsApi(hospital.id, payload)
        : await registerHospitalApi(payload);

      await onSaved(res.message, res.hospital);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save hospital record.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hospital-form-title"
    >
      <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white my-8">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Building2 className="h-4 w-4 text-teal-700" />
            <div>
              <h2 id="hospital-form-title" className="text-base font-semibold text-slate-900">
                {isEditing ? 'Edit Hospital Details & Location' : 'Register New Hospital'}
              </h2>
              <p className="text-xs text-slate-500">
                {isEditing
                  ? `Changes to ${hospital.name} synchronize automatically across inventory, redistribution, procurement, and AI modules.`
                  : 'Add a hospital to SmartMed AI with country-specific administrative hierarchy and clear data provenance.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="hospital-name-input"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Hospital Name <span className="text-red-600">*</span>
              </label>
              <input
                id="hospital-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Apollo Speciality Hospital or Cedar Ridge Medical Center"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                required
              />
            </div>

            <div>
              <label
                htmlFor="hospital-type-select"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Hospital Type
              </label>
              <select
                id="hospital-type-select"
                value={hospitalType}
                onChange={(e) => setHospitalType(e.target.value as HospitalType)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                {HOSPITAL_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="hospital-beds-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Bed Capacity
                </label>
                <input
                  id="hospital-beds-input"
                  type="number"
                  min={1}
                  max={50000}
                  value={bedCapacity}
                  onChange={(e) => setBedCapacity(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="hospital-status-select"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Data Classification
                </label>
                <select
                  id="hospital-status-select"
                  value={dataStatus}
                  onChange={(e) => setDataStatus(e.target.value as HospitalDataStatus)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                >
                  {DATA_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold text-slate-800 mb-2">
              Country-Specific Administrative Location
            </p>
            <LocationCascadeSelector
              mode="hospital"
              countryCode={selectedCountryCode}
              admin1Code={admin1Code}
              admin1Name={admin1Name}
              admin2Name={admin2Name}
              city={city}
              onLocationChange={handleCascadeChange}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {schema?.localityLabel ?? 'Locality'}
              </label>
              <input
                type="text"
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                placeholder={`Enter ${schema?.localityLabel?.toLowerCase() ?? 'locality'}...`}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {schema?.postalCodeLabel ?? 'Postal Code'}
              </label>
              <input
                type="text"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                placeholder="Postal / ZIP code"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono-tabular text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Full Address
              </label>
              <input
                type="text"
                value={fullAddress}
                onChange={(e) => setFullAddress(e.target.value)}
                placeholder="Optional street address (auto-formatted from hierarchy if left blank)"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Latitude
              </label>
              <input
                type="number"
                step="0.0001"
                value={latitude}
                onChange={(e) => {
                  setLatitude(e.target.value);
                  setLocationSource('Simulated Demonstration Location');
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono-tabular text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Longitude
              </label>
              <input
                type="number"
                step="0.0001"
                value={longitude}
                onChange={(e) => {
                  setLongitude(e.target.value);
                  setLocationSource('Simulated Demonstration Location');
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono-tabular text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs text-slate-500">
              Coordinate source: {locationSource}
            </span>
            <div className="flex items-center gap-3 self-end sm:self-auto">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
              >
                {isSaving
                  ? 'Saving...'
                  : isEditing
                  ? 'Save Hospital Changes'
                  : 'Register Hospital'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
