import type { ComponentType } from 'react';

interface EmptyDataStateProps {
  icon: ComponentType<{ className?: string }>;
  title: string;
  description: string;
  nextStageNote: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyDataState({
  icon: Icon,
  title,
  description,
  nextStageNote,
  actionLabel,
  onAction,
}: EmptyDataStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-white px-6 py-12 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-teal-700">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-slate-600 leading-relaxed">
        {description}
      </p>
      <p className="mt-2 text-xs text-slate-500">{nextStageNote}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
