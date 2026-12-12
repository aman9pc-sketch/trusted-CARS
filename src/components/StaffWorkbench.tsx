import React, { useState } from 'react';
import { Wrench, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Booking } from '../lib/types';
import { formatINR } from '../lib/validation';
import { useAuth } from '../context/AuthContext';
import { advanceBookingStatus, submitRevisedEstimate } from '../services/firestoreService';

interface StaffWorkbenchProps {
  bookings: Booking[];
  onRefresh: () => void;
}

export function StaffWorkbench({ bookings, onRefresh }: StaffWorkbenchProps) {
  const { account } = useAuth();
  const [selected, setSelected] = useState<Booking | null>(null);
  const [labour, setLabour] = useState(0);
  const [parts, setParts] = useState(0);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  if (!account) return null;

  const handleStage = async (bk: Booking, nextStatus: Booking['status'], note: string) => {
    setError('');
    try {
      await advanceBookingStatus({
        booking: bk,
        nextStatus,
        actorUid: account.uid,
        actorRole: account.role,
        note,
        notifyUserId: bk.customerId,
        notifyTitle: `Workshop Progress: ${nextStatus}`,
        notifyMessage: `Technician updated ${bk.vehicleReg} (${bk.serviceName}) to ${nextStatus}.`,
        notifyType: 'inspection',
      });
      setStatusMsg(`Job ${bk.bookingId} moved to ${nextStatus}.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update job.');
    }
  };

  const handleSendEstimate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setError('');
    try {
      await submitRevisedEstimate({
        booking: selected,
        actorUid: account.uid,
        actorRole: account.role,
        labourCharge: labour,
        partsCost: parts,
        additionalCharges: 0,
        taxPercent: 18,
        inspectionNotes: notes,
      });
      setSelected(null);
      setStatusMsg('Revised inspection estimate submitted for customer approval.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Estimate submission failed.');
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <div className="text-xs font-semibold text-blue-700">Assigned Garage ID: {account.garageId || 'Unlinked'}</div>
        <h1 className="text-2xl font-bold text-slate-900 mt-1">Mechanic &amp; Service Staff Workbench</h1>
        <p className="text-xs text-slate-600">Scoped strictly to jobs assigned to you at your workshop.</p>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {statusMsg && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {bookings.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Wrench className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-900">No jobs assigned to you yet</h3>
          <p className="text-sm text-slate-600 mt-1">Your garage owner will assign vehicles to your workbench upon check-in.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((bk) => (
            <div key={bk.bookingId} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs text-slate-500">
                  <span className="font-mono">{bk.bookingId}</span> · <span className="font-semibold text-blue-700">{bk.status}</span> · {bk.appointmentDate}
                </div>
                <h3 className="text-base font-bold text-slate-900 mt-1">{bk.serviceName} — {bk.vehicleReg}</h3>
                <p className="text-xs text-slate-600">{bk.vehicleLabel} · Est: {formatINR(bk.revisedEstimateTotal || bk.originalEstimateTotal)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {bk.status === 'Vehicle Received' && (
                  <button type="button" onClick={() => void handleStage(bk, 'Inspection', 'Mechanic started diagnostic inspection.')} className="px-3.5 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer">
                    Start Inspection
                  </button>
                )}
                {bk.status === 'Inspection' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(bk);
                        setLabour(Math.round(bk.originalEstimateTotal * 0.4));
                        setParts(Math.round(bk.originalEstimateTotal * 0.5));
                        setNotes('');
                      }}
                      className="px-3.5 py-2 bg-amber-600 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Submit Revised Estimate
                    </button>
                    <button type="button" onClick={() => void handleStage(bk, 'Service In Progress', 'Inspection clean; service started.')} className="px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer">
                      Begin Service
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-lg font-bold text-slate-900 mb-3">Revised Estimate — {selected.vehicleReg}</h3>
            <form onSubmit={handleSendEstimate} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Labour (INR)</label>
                  <input type="number" min={0} required value={labour} onChange={(e) => setLabour(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Parts (INR)</label>
                  <input type="number" min={0} required value={parts} onChange={(e) => setParts(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Diagnostic Notes</label>
                <textarea rows={3} required value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSelected(null)} className="px-4 py-2 text-xs text-slate-600">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-amber-600 text-white text-xs font-semibold rounded-lg cursor-pointer">Send to Customer</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
