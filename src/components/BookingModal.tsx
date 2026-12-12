import React, { useState } from 'react';
import { X, ShieldCheck, Calendar, Clock, AlertCircle, CheckCircle2, Car } from 'lucide-react';
import { Garage, ServicePrice, Vehicle } from '../lib/types';
import { TIME_SLOTS } from '../lib/constants';
import { calculateEstimateBreakdown, formatINR } from '../lib/validation';
import { useAuth } from '../context/AuthContext';
import { createBookingWithLock } from '../services/firestoreService';

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  garage: Garage | null;
  servicePrice: ServicePrice | null;
  vehicles: Vehicle[];
  commissionRate: number;
  onGoToVehicles: () => void;
  onOpenAuth: () => void;
  onBookingCreated: () => void;
}

export function BookingModal({
  isOpen,
  onClose,
  garage,
  servicePrice,
  vehicles,
  commissionRate,
  onGoToVehicles,
  onOpenAuth,
  onBookingCreated,
}: BookingModalProps) {
  const { account, firebaseUser, sendVerificationEmail } = useAuth();
  const [selectedVehicleId, setSelectedVehicleId] = useState(vehicles[0]?.vehicleId || '');
  const [appointmentDate, setAppointmentDate] = useState(() => {
    const tomorrow = new Date(Date.now() + 86_400_000);
    return tomorrow.toISOString().slice(0, 10);
  });
  const [timeSlot, setTimeSlot] = useState<string>(garage?.availableSlots[0] || TIME_SLOTS[0]);
  const [customerNotes, setCustomerNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successId, setSuccessId] = useState('');

  if (!isOpen || !garage || !servicePrice) return null;

  const activeVehicle = vehicles.find((v) => v.vehicleId === selectedVehicleId) || vehicles[0];
  const { subtotal, taxAmount } = calculateEstimateBreakdown(
    servicePrice.labourCharge,
    servicePrice.partsEstimate,
    servicePrice.additionalCharges,
    servicePrice.taxPercent
  );

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!account || !firebaseUser) {
      onOpenAuth();
      return;
    }
    if (!firebaseUser.emailVerified) {
      setError('Please verify your email address before confirming a booking.');
      return;
    }
    if (!activeVehicle) {
      setError('Please add a vehicle to your account before booking.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await createBookingWithLock({
        customer: account,
        vehicle: activeVehicle,
        garage,
        servicePrice,
        appointmentDate,
        timeSlot,
        customerNotes,
        commissionRate,
      });
      setSuccessId(created.bookingId);
      onBookingCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create booking.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-xl relative my-8">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close booking dialog"
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 rounded-lg"
        >
          <X className="w-5 h-5" />
        </button>

        {successId ? (
          <div className="py-6 text-center space-y-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-700 mx-auto" />
            <h3 className="text-xl font-bold text-slate-900">Booking Request Submitted</h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Reference <span className="font-mono font-semibold text-slate-900">{successId}</span> has been sent to{' '}
              <span className="font-semibold text-slate-900">{garage.name}</span>. You will receive an in-app update once the workshop accepts your slot.
            </p>
            <button
              type="button"
              onClick={() => {
                setSuccessId('');
                onClose();
              }}
              className="px-5 py-2.5 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="mb-6">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 mb-1">
                <ShieldCheck className="w-4 h-4" />
                <span>Verified Workshop · {garage.locality}, {garage.city}</span>
              </div>
              <h2 className="text-xl font-bold text-slate-900">{servicePrice.serviceName} at {garage.name}</h2>
              <p className="text-sm text-slate-600 mt-1">
                Segment: {servicePrice.vehicleSegment} · Est. Duration: {servicePrice.durationMinutes} mins
                {servicePrice.warrantyText ? ` · Warranty: ${servicePrice.warrantyText}` : ''}
              </p>
            </div>

            {/* Transparent Itemized Estimate Box */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 mb-6">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-slate-700">Estimated Cost Breakdown (Estimate Only)</span>
                <span className="text-xs text-slate-500">Pay at garage after completion</span>
              </div>
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Estimated Labour Charge</span>
                  <span className="tabular-nums font-mono">{formatINR(servicePrice.labourCharge)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Estimated Spare Parts</span>
                  <span className="tabular-nums font-mono">{formatINR(servicePrice.partsEstimate)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Additional / Consumables</span>
                  <span className="tabular-nums font-mono">{formatINR(servicePrice.additionalCharges)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal &amp; Tax ({servicePrice.taxPercent}%)</span>
                  <span className="tabular-nums font-mono">{formatINR(subtotal)} + {formatINR(taxAmount)}</span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-slate-900">
                  <span>Total Estimated Cost</span>
                  <span className="tabular-nums font-mono text-base">{formatINR(servicePrice.totalEstimate)}</span>
                </div>
              </div>
              <p className="text-xs text-slate-500 mt-3">
                Actual final bill requires physical workshop inspection. Any additional repair cost requires your explicit in-app approval before work proceeds.
              </p>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-sm text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p>{error}</p>
                  {firebaseUser && !firebaseUser.emailVerified && (
                    <button
                      type="button"
                      onClick={() => void sendVerificationEmail()}
                      className="mt-1 text-xs font-semibold underline text-red-900 cursor-pointer"
                    >
                      Resend verification email
                    </button>
                  )}
                </div>
              </div>
            )}

            {!account ? (
              <div className="p-4 border border-slate-200 rounded-lg bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-sm text-slate-700">Sign in to select your vehicle and reserve an appointment slot.</p>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-4 py-2 bg-blue-700 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign In to Book
                </button>
              </div>
            ) : vehicles.length === 0 ? (
              <div className="p-4 border border-slate-200 rounded-lg bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Car className="w-5 h-5 text-slate-500 shrink-0" />
                  <p className="text-sm text-slate-700">Add a vehicle to your garage profile before booking an appointment.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToVehicles();
                  }}
                  className="px-4 py-2 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Add Vehicle
                </button>
              </div>
            ) : (
              <form onSubmit={handleConfirm} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Select Vehicle</label>
                  <select
                    value={activeVehicle?.vehicleId || ''}
                    onChange={(e) => setSelectedVehicleId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-700"
                  >
                    {vehicles.map((v) => (
                      <option key={v.vehicleId} value={v.vehicleId}>
                        {v.make} {v.model} ({v.year} · {v.fuelType}) — {v.registrationNumber}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      <span className="inline-flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" /> Appointment Date</span>
                    </label>
                    <input
                      type="date"
                      required
                      min={new Date().toISOString().slice(0, 10)}
                      value={appointmentDate}
                      onChange={(e) => setAppointmentDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      <span className="inline-flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> Preferred Slot</span>
                    </label>
                    <select
                      value={timeSlot}
                      onChange={(e) => setTimeSlot(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-700"
                    >
                      {(garage.availableSlots.length > 0 ? garage.availableSlots : TIME_SLOTS).map((slot) => (
                        <option key={slot} value={slot}>{slot}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Issues / Symptoms Notes (Optional)</label>
                  <textarea
                    rows={2}
                    maxLength={450}
                    value={customerNotes}
                    onChange={(e) => setCustomerNotes(e.target.value)}
                    placeholder="E.g., vibration above 60 km/h, AC cooling weak in afternoon traffic..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? 'Confirming...' : 'Confirm Booking Request'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
