import { useEffect, useState, type FormEvent } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import type { MedicineInventoryItem, StockStatus } from '../../types/inventory';

interface UpdateStockModalProps {
  item: MedicineInventoryItem | null;
  onClose: () => void;
  onSave: (id: string, newAvailableStock: number) => Promise<void>;
}

function previewStatus(stock: number, minLevel: number): StockStatus {
  if (stock < minLevel) return 'Low Stock';
  if (stock >= minLevel * 2) return 'Surplus Stock';
  return 'Normal Stock';
}

export function UpdateStockModal({ item, onClose, onSave }: UpdateStockModalProps) {
  const [stockInput, setStockInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (item) {
      setStockInput(String(item.availableStock));
      setError(null);
      setIsSaving(false);
    }
  }, [item]);

  if (!item) {
    return null;
  }

  const parsedValue = Number(stockInput);
  const isValidNumber =
    stockInput.trim() !== '' &&
    Number.isFinite(parsedValue) &&
    Number.isInteger(parsedValue) &&
    parsedValue >= 0 &&
    parsedValue <= 1000000;

  const nextStatus = isValidNumber
    ? previewStatus(parsedValue, item.minimumStockLevel)
    : null;

  const adjustBy = (delta: number) => {
    const base = Number.isFinite(parsedValue) ? parsedValue : item.availableStock;
    const next = Math.max(0, Math.min(1000000, Math.round(base + delta)));
    setStockInput(String(next));
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isValidNumber) {
      setError('Please enter a valid whole number between 0 and 1,000,000.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      await onSave(item.id, parsedValue);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update stock quantity.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-stock-title"
    >
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="update-stock-title" className="text-base font-semibold text-slate-900">
              Update Medicine Stock
            </h2>
            <p className="text-xs text-slate-500 font-mono-tabular">
              {item.id} · {item.hospitalName}
            </p>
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
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 text-sm">
            <p className="font-medium text-slate-900">{item.medicineName}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
              <span>
                Current:{' '}
                <strong className="font-mono-tabular text-slate-900">
                  {item.availableStock} {item.unit}
                </strong>
              </span>
              <span>
                Min Level:{' '}
                <strong className="font-mono-tabular text-slate-900">
                  {item.minimumStockLevel} {item.unit}
                </strong>
              </span>
              <span>
                Surplus Threshold:{' '}
                <strong className="font-mono-tabular text-slate-900">
                  {item.minimumStockLevel * 2} {item.unit}
                </strong>
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="new-stock-quantity"
              className="block text-xs font-medium text-slate-700"
            >
              New Available Stock ({item.unit})
            </label>
            <input
              id="new-stock-quantity"
              type="number"
              min={0}
              max={1000000}
              step={1}
              value={stockInput}
              onChange={(e) => {
                setStockInput(e.target.value);
                setError(null);
              }}
              disabled={isSaving}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />

            <div className="flex items-center gap-2 pt-1">
              {[-50, -10, 10, 50].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  disabled={isSaving}
                  onClick={() => adjustBy(delta)}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono-tabular text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {delta > 0 ? `+${delta}` : delta}
                </button>
              ))}
            </div>
          </div>

          {nextStatus && (
            <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
              <span className="text-slate-600">Resulting Stock Status:</span>
              <span
                className={`font-semibold ${
                  nextStatus === 'Low Stock'
                    ? 'text-red-700'
                    : nextStatus === 'Surplus Stock'
                    ? 'text-sky-700'
                    : 'text-emerald-700'
                }`}
              >
                {nextStatus}
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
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
              disabled={isSaving || !isValidNumber}
              className="rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
            >
              {isSaving ? 'Saving...' : 'Save Stock Quantity'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
