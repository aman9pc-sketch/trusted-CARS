import { auth } from '../lib/firebase';

async function getIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required for this operation.');
  }
  return user.getIdToken();
}

export async function verifySessionWithServer(): Promise<{
  uid: string;
  email: string;
  emailVerified: boolean;
  isBootstrappedAdmin: boolean;
}> {
  const token = await getIdToken();
  const res = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to verify session.');
  }
  return res.json();
}

export async function validateInvoiceWithServer(payload: {
  labourCharge: number;
  partsCost: number;
  additionalCharges: number;
  taxPercent: number;
  commissionRate: number;
}): Promise<{
  validatedByUid: string;
  subtotal: number;
  taxAmount: number;
  finalTotal: number;
  commissionRate: number;
  commissionAmount: number;
  garagePayable: number;
}> {
  const token = await getIdToken();
  const res = await fetch('/api/finance/validate-invoice', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Server-side invoice validation failed.');
  }
  return res.json();
}

export async function downloadFinancialCsvFromServer(rows: Array<Record<string, unknown>>): Promise<void> {
  const token = await getIdToken();
  const res = await fetch('/api/reports/financial-csv', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ rows }),
  });
  if (!res.ok) {
    throw new Error('Failed to generate financial CSV export.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `autocare-financial-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
