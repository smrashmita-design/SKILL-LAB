export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatMoney(
  amount: number | null | undefined,
  currency: string | null | undefined
): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return '—';
  }
  const curr = (currency || '').trim();
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return curr ? `${curr} ${formatted}` : formatted;
}

export function formatShortDate(isoOrRaw: string | null | undefined): string {
  if (!isoOrRaw) return '—';
  const parsed = new Date(isoOrRaw);
  if (!Number.isNaN(parsed.getTime()) && isoOrRaw.includes('T')) {
    return parsed.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
  return isoOrRaw;
}

export function formatConfidence(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score)) return '0%';
  return `${Math.round(score * 100)}%`;
}
