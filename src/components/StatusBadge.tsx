import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { ValidationStatus } from '../types/invoice.ts';

interface StatusIndicatorProps {
  status: ValidationStatus | 'PENDING' | 'ERROR';
  compact?: boolean;
}

export function StatusIndicator({ status, compact = false }: StatusIndicatorProps) {
  if (status === 'VERIFIED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>{compact ? 'Verified' : 'VERIFIED'}</span>
      </span>
    );
  }

  if (status === 'FLAGGED' || status === 'ERROR') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 whitespace-nowrap shrink-0">
        <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0" />
        <span>{compact ? 'Flagged' : 'FLAGGED'}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
      <span>{compact ? 'Needs Review' : 'NEEDS REVIEW'}</span>
    </span>
  );
}
