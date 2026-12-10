export type StatTone = 'neutral' | 'positive' | 'warning' | 'critical';

interface StatCardProps {
  label: string;
  value: string;
  detail: string;
  tone?: StatTone;
  isCompact?: boolean;
}

const TONE_TEXT_STYLES: Record<StatTone, string> = {
  neutral: 'text-slate-600',
  positive: 'text-emerald-700',
  warning: 'text-amber-700',
  critical: 'text-red-700',
};

export function StatCard({
  label,
  value,
  detail,
  tone = 'neutral',
  isCompact = false,
}: StatCardProps) {
  return (
    <div
      className={`rounded-lg border border-slate-200 bg-white ${
        isCompact ? 'p-4' : 'p-5'
      } space-y-2`}
    >
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="font-mono-tabular text-2xl font-semibold tracking-tight text-slate-900">
        {value}
      </p>
      <p className={`text-xs ${TONE_TEXT_STYLES[tone]}`}>{detail}</p>
    </div>
  );
}
