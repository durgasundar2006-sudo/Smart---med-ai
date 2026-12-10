import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, PackagePlus, X } from 'lucide-react';
import { createInventoryBatchApi, type HospitalWithStats } from '../../services/api';

interface AddInventoryBatchModalProps {
  isOpen: boolean;
  hospitals: HospitalWithStats[];
  selectedHospitalId: string;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}

const CATEGORIES = [
  'Antibiotic',
  'Analgesic / Antipyretic',
  'Diabetes',
  'Cardiovascular',
  'Emergency Care',
  'Respiratory',
  'IV Fluids',
  'Antiseptic',
  'General Essential',
];

const DOSAGE_FORMS = ['Tablet', 'Capsule', 'Injection Vial', 'Infusion Bag', 'Inhaler', 'Syrup', 'Ointment'];
const UNITS = ['tablets', 'capsules', 'vials', 'bottles', 'inhalers', 'boxes', 'units'];

export function AddInventoryBatchModal({
  isOpen,
  hospitals,
  selectedHospitalId,
  onClose,
  onSaved,
}: AddInventoryBatchModalProps) {
  const [hospitalId, setHospitalId] = useState('');
  const [medicineName, setMedicineName] = useState('');
  const [strength, setStrength] = useState('');
  const [dosageForm, setDosageForm] = useState('Tablet');
  const [category, setCategory] = useState('Antibiotic');
  const [unit, setUnit] = useState('tablets');
  const [batchNumber, setBatchNumber] = useState('');
  const [availableStock, setAvailableStock] = useState('120');
  const [minimumStockLevel, setMinimumStockLevel] = useState('60');
  const [dailyConsumption, setDailyConsumption] = useState('10');
  const [expiryDate, setExpiryDate] = useState('');
  const [supplier, setSupplier] = useState('');
  const [unitCost, setUnitCost] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const defaultHospital =
      selectedHospitalId &&
      selectedHospitalId !== 'all' &&
      hospitals.some((h) => h.id === selectedHospitalId)
        ? selectedHospitalId
        : hospitals[0]?.id ?? '';
    setHospitalId(defaultHospital);
    setMedicineName('');
    setStrength('');
    setDosageForm('Tablet');
    setCategory('Antibiotic');
    setUnit('tablets');
    setBatchNumber('');
    setAvailableStock('120');
    setMinimumStockLevel('60');
    setDailyConsumption('10');
    const defaultFuture = new Date();
    defaultFuture.setDate(defaultFuture.getDate() + 180);
    setExpiryDate(defaultFuture.toISOString().split('T')[0]);
    setSupplier('');
    setUnitCost('');
    setError(null);
  }, [isOpen, selectedHospitalId, hospitals]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!hospitalId) {
      setError('Select a registered SmartMed hospital first.');
      return;
    }
    if (medicineName.trim().length < 2) {
      setError('Medicine name must be at least 2 characters.');
      return;
    }

    const availNum = Number(availableStock);
    const minNum = Number(minimumStockLevel);
    const dailyNum = dailyConsumption.trim() === '' ? 0 : Number(dailyConsumption);
    const costNum = unitCost.trim() === '' ? 0 : Number(unitCost);

    if (!Number.isFinite(availNum) || !Number.isInteger(availNum) || availNum < 0) {
      setError('Available stock must be a whole number >= 0.');
      return;
    }
    if (!Number.isFinite(minNum) || !Number.isInteger(minNum) || minNum < 0) {
      setError('Minimum stock level must be a whole number >= 0.');
      return;
    }
    if (!Number.isFinite(dailyNum) || dailyNum < 0) {
      setError('Daily consumption must be a non-negative number (enter 0 if unavailable).');
      return;
    }
    if (!Number.isFinite(costNum) || costNum < 0) {
      setError('Unit cost must be non-negative.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const res = await createInventoryBatchApi({
        hospitalId,
        medicineName: medicineName.trim(),
        strength: strength.trim() || undefined,
        dosageForm,
        category,
        unit,
        batchNumber: batchNumber.trim() || undefined,
        availableStock: availNum,
        minimumStockLevel: minNum,
        dailyConsumption: dailyNum,
        expiryDate: expiryDate.trim() || undefined,
        supplier: supplier.trim() || undefined,
        unitCost: costNum,
      });
      await onSaved(res.message);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add medicine batch.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-batch-title"
    >
      <div className="w-full max-w-xl rounded-lg border border-slate-200 bg-white my-8">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <PackagePlus className="h-4 w-4 text-teal-700" />
            <div>
              <h2 id="add-batch-title" className="text-base font-semibold text-slate-900">
                Add Medicine Batch to Hospital Inventory
              </h2>
              <p className="text-xs text-slate-500">
                Adds a live batch record for the selected registered hospital and updates stockout, expiry, redistribution, and procurement views.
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
          {hospitals.length === 0 ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              No SmartMed Network Hospital is currently registered in the selected location. Register a hospital first before adding inventory batches.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Target Registered Hospital <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={hospitalId}
                    onChange={(e) => setHospitalId(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    required
                  >
                    {hospitals.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name} ({h.location.city}, {h.location.countryName})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Medicine Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={medicineName}
                    onChange={(e) => setMedicineName(e.target.value)}
                    placeholder="e.g., Amoxicillin or Insulin Glargine"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Strength
                  </label>
                  <input
                    type="text"
                    value={strength}
                    onChange={(e) => setStrength(e.target.value)}
                    placeholder="e.g., 500mg, 100 IU/mL"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Dosage Form
                  </label>
                  <select
                    value={dosageForm}
                    onChange={(e) => setDosageForm(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    {DOSAGE_FORMS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Batch Number
                  </label>
                  <input
                    type="text"
                    value={batchNumber}
                    onChange={(e) => setBatchNumber(e.target.value)}
                    placeholder="Auto-generated if left blank"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono-tabular text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Unit
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Available Stock <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={availableStock}
                    onChange={(e) => setAvailableStock(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono-tabular text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Minimum Stock Level <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={minimumStockLevel}
                    onChange={(e) => setMinimumStockLevel(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono-tabular text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Daily Consumption Rate (0 if unknown)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={dailyConsumption}
                    onChange={(e) => setDailyConsumption(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono-tabular text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono-tabular text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Supplier
                  </label>
                  <input
                    type="text"
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    placeholder="Optional supplier name"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Unit Cost USD (0 if unavailable)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    placeholder="Optional"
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
            </>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            {hospitals.length > 0 && (
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {isSaving ? 'Adding Batch...' : 'Add Medicine Batch'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
