export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function isValidFirestoreId(id: string): boolean {
  return id.length >= 3 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function isValidRegistrationNumber(reg: string): boolean {
  const normalized = reg.trim().toUpperCase();
  return normalized.length >= 4 && normalized.length <= 20 && /^[A-Z0-9\-\s]+$/.test(normalized);
}

export function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/[\s\-+()]/g, '');
  return digits.length >= 10 && digits.length <= 15 && /^\d+$/.test(digits);
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return '—';
  if (typeof ts === 'string') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? ts : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  }
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  }
  return '—';
}

export function calculateEstimateBreakdown(
  labourCharge: number,
  partsEstimate: number,
  additionalCharges: number,
  taxPercent: number
) {
  const l = Math.max(0, Number(labourCharge) || 0);
  const p = Math.max(0, Number(partsEstimate) || 0);
  const a = Math.max(0, Number(additionalCharges) || 0);
  const t = Math.min(40, Math.max(0, Number(taxPercent) || 0));
  const subtotal = Math.round((l + p + a) * 100) / 100;
  const taxAmount = Math.round(subtotal * (t / 100) * 100) / 100;
  const totalEstimate = Math.round((subtotal + taxAmount) * 100) / 100;
  return { subtotal, taxAmount, totalEstimate };
}
