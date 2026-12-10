import { useState } from 'react';
import { AlertTriangle, ArrowRight, X } from 'lucide-react';
import type { RedistributionRecommendation } from '../../types/inventory';

interface TransferDetailsModalProps {
  recommendation: RedistributionRecommendation | null;
  onClose: () => void;
  onConfirm: (recommendationId: string) => Promise<void>;
}

export function TransferDetailsModal({
  recommendation,
  onClose,
  onConfirm,
}: TransferDetailsModalProps) {
  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!recommendation) return null;

  const handleConfirm = async () => {
    setIsConfirming(true);
    setError(null);
    try {
      await onConfirm(recommendation.id);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to confirm simulated transfer.'
      );
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="transfer-detail-title"
    >
      <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white my-8">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <p className="text-xs font-medium text-teal-700">
              System Recommendation · Pending Authorized Confirmation
            </p>
            <h2 id="transfer-detail-title" className="text-base font-semibold text-slate-900">
              {recommendation.medicineName} ({recommendation.medicineStrength})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isConfirming}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-sm">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 items-center rounded-md border border-slate-200 bg-slate-50 p-4">
            <div>
              <p className="text-xs text-slate-500">Donor Hospital</p>
              <p className="font-semibold text-slate-900">{recommendation.sourceHospitalName}</p>
              <p className="text-xs text-slate-600">{recommendation.sourceLocationLabel}</p>
            </div>

            <div className="flex flex-col items-start sm:items-center justify-center">
              <div className="flex items-center gap-1.5 font-mono-tabular text-xs font-semibold text-teal-700">
                <span>{recommendation.recommendedQuantity} {recommendation.unit}</span>
                <ArrowRight className="h-4 w-4" />
              </div>
              <p className="font-mono-tabular text-xs text-slate-500 mt-0.5">
                {recommendation.distanceKm} km distance
                {recommendation.isSameCity ? ' · Same City' : ''}
              </p>
              <p className="text-[11px] text-slate-400">
                {recommendation.distanceSource}
              </p>
            </div>

            <div className="sm:text-right">
              <p className="text-xs text-slate-500">Receiving Hospital</p>
              <p className="font-semibold text-slate-900">{recommendation.targetHospitalName}</p>
              <p className="text-xs text-slate-600">{recommendation.targetLocationLabel}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-slate-200 p-4 space-y-2">
              <p className="text-xs font-semibold text-slate-900">
                Why Donor Was Selected
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                {recommendation.donorSelectionReason}
              </p>
              <div className="border-t border-slate-100 pt-2 space-y-1 text-xs font-mono-tabular">
                <div className="flex justify-between">
                  <span className="text-slate-500">Available Donor Stock:</span>
                  <span className="text-slate-900 font-medium">
                    {recommendation.donorAvailableStock} {recommendation.unit}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Protected Safety Stock:</span>
                  <span className="text-slate-900 font-medium">
                    {recommendation.donorSafetyStock} {recommendation.unit}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Donor Stock After Transfer:</span>
                  <span className="text-emerald-700 font-semibold">
                    {recommendation.donorStockAfterTransfer} {recommendation.unit}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-md border border-slate-200 p-4 space-y-2">
              <p className="text-xs font-semibold text-slate-900">
                Why Receiving Hospital Needs Stock
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                {recommendation.receivingNeedReason}
              </p>
              <div className="border-t border-slate-100 pt-2 space-y-1 text-xs font-mono-tabular">
                <div className="flex justify-between">
                  <span className="text-slate-500">Current Receiving Stock:</span>
                  <span className="text-red-700 font-medium">
                    {recommendation.receivingCurrentStock} {recommendation.unit}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Required Replenishment:</span>
                  <span className="text-slate-900 font-medium">
                    {recommendation.receivingRequiredQuantity} {recommendation.unit}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Expected Stock After Transfer:</span>
                  <span className="text-emerald-700 font-semibold">
                    {recommendation.receivingStockAfterTransfer} {recommendation.unit}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between text-xs">
            <span>
              <strong>Expiry &amp; Batch Check:</strong> {recommendation.sourceExpiryDate} ·{' '}
              {recommendation.expirySuitability}
            </span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              Priority: {recommendation.priority}
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-t border-slate-200 pt-4">
            <span className="text-xs text-slate-500">
              Simulated transfer only · Inventory updates only after you confirm.
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={isConfirming}
                className="rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirm()}
                disabled={isConfirming}
                className="rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
              >
                {isConfirming ? 'Confirming Transfer...' : 'Confirm Simulated Transfer'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
