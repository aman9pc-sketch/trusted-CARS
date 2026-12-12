import React, { useEffect, useMemo, useState } from 'react';
import {
  Wrench,
  Calendar,
  IndianRupee,
  Users,
  Star,
  CheckCircle2,
  AlertCircle,
  Plus,
  Building2,
} from 'lucide-react';
import {
  Booking,
  Garage,
  GaragePrivateCompliance,
  GarageStaff,
  PlatformSettings,
  Review,
  ServiceItem,
  ServicePrice,
  Settlement,
} from '../lib/types';
import { calculateEstimateBreakdown, formatINR } from '../lib/validation';
import { useAuth } from '../context/AuthContext';
import {
  addGarageStaffMember,
  advanceBookingStatus,
  completeServiceAndGenerateInvoice,
  fetchMyGarageData,
  respondToReviewAsPartner,
  saveServicePrice,
  submitRevisedEstimate,
} from '../services/firestoreService';

interface PartnerDashboardProps {
  bookings: Booking[];
  services: ServiceItem[];
  settings: PlatformSettings;
  onRefresh: () => void;
  onGoApply: () => void;
}

export function PartnerDashboard({ bookings, services, settings, onRefresh, onGoApply }: PartnerDashboardProps) {
  const { account } = useAuth();
  const [tab, setTab] = useState<'overview' | 'bookings' | 'pricing' | 'staff' | 'ledger' | 'reviews' | 'profile'>('overview');
  const [garage, setGarage] = useState<Garage | null>(null);
  const [compliance, setCompliance] = useState<GaragePrivateCompliance | null>(null);
  const [prices, setPrices] = useState<ServicePrice[]>([]);
  const [staff, setStaff] = useState<GarageStaff[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Service price form
  const [selectedServiceId, setSelectedServiceId] = useState(services[0]?.serviceId || '');
  const [vehicleSegment, setVehicleSegment] = useState<ServicePrice['vehicleSegment']>('All');
  const [labourCharge, setLabourCharge] = useState(1200);
  const [partsEstimate, setPartsEstimate] = useState(1400);
  const [additionalCharges, setAdditionalCharges] = useState(100);
  const [taxPercent, setTaxPercent] = useState(18);
  const [durationMinutes, setDurationMinutes] = useState(150);
  const [warrantyText, setWarrantyText] = useState('30 days / 1,000 km workmanship');

  // Staff form
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<GarageStaff['role']>('Senior Mechanic');
  const [staffSpec, setStaffSpec] = useState('Engine & Periodic Maintenance');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffEmail, setStaffEmail] = useState('');

  // Active booking modal (revised estimate / completion)
  const [activeBooking, setActiveBooking] = useState<Booking | null>(null);
  const [modalMode, setModalMode] = useState<'estimate' | 'complete' | 'assign'>('assign');
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [estLabour, setEstLabour] = useState(0);
  const [estParts, setEstParts] = useState(0);
  const [estAddl, setEstAddl] = useState(0);
  const [estTax, setEstTax] = useState(18);
  const [estNotes, setEstNotes] = useState('');
  const [servicesDone, setServicesDone] = useState('');
  const [partsReplaced, setPartsReplaced] = useState('');
  const [nextServiceDate, setNextServiceDate] = useState(() =>
    new Date(Date.now() + 180 * 86_400_000).toISOString().slice(0, 10)
  );
  const [paymentMethod, setPaymentMethod] = useState<Booking['paymentMethod']>('Pay at Garage');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const loadPartner = async () => {
    if (!account) return;
    setLoading(true);
    try {
      const data = await fetchMyGarageData(account.uid);
      setGarage(data.garage);
      setCompliance(data.compliance);
      setPrices(data.prices);
      setStaff(data.staff);
      setSettlements(data.settlements);
      setReviews(data.reviews);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load garage dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPartner();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.uid]);

  useEffect(() => {
    if (!selectedServiceId && services.length > 0) {
      setSelectedServiceId(services[0].serviceId);
    }
  }, [services, selectedServiceId]);

  const kpis = useMemo(() => {
    const pending = bookings.filter((b) => b.status === 'Pending').length;
    const active = bookings.filter((b) =>
      ['Accepted', 'Confirmed', 'Vehicle Received', 'Inspection', 'Estimate Awaiting Approval', 'Service In Progress', 'Ready for Collection'].includes(b.status)
    ).length;
    const completed = bookings.filter((b) => b.status === 'Completed').length;
    const gross = settlements.reduce((s, r) => s + r.grossAmount, 0);
    const payable = settlements.reduce((s, r) => s + r.garagePayable, 0);
    const settled = settlements.filter((r) => r.settlementStatus === 'Settled').reduce((s, r) => s + r.garagePayable, 0);
    return { pending, active, completed, gross, payable, settled };
  }, [bookings, settlements]);

  if (!account) return null;

  if (loading) {
    return <div className="max-w-7xl mx-auto px-4 py-12 text-sm text-slate-500">Loading Partner Hub...</div>;
  }

  if (!garage) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <Building2 className="w-10 h-10 text-slate-400 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-slate-900 mb-2">No Workshop Linked to This Account</h2>
        <p className="text-sm text-slate-600 mb-6">Submit your workshop details to access the Garage Partner Dashboard.</p>
        <button type="button" onClick={onGoApply} className="px-5 py-2.5 bg-blue-700 text-white text-sm font-semibold rounded-lg cursor-pointer">
          Register Workshop
        </button>
      </div>
    );
  }

  const handleTransition = async (bk: Booking, nextStatus: Booking['status'], note: string, assigned?: GarageStaff | null) => {
    setError('');
    try {
      await advanceBookingStatus({
        booking: bk,
        nextStatus,
        actorUid: account.uid,
        actorRole: account.role,
        note,
        assignedStaff: assigned,
        notifyUserId: bk.customerId,
        notifyTitle: `Service Update: ${nextStatus}`,
        notifyMessage: `${garage.name} updated ${bk.vehicleReg} (${bk.serviceName}) to ${nextStatus}.`,
        notifyType: nextStatus === 'Inspection' ? 'inspection' : 'booking',
      });
      setStatusMsg(`Booking ${bk.bookingId} updated to ${nextStatus}.`);
      setActiveBooking(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const openModal = (bk: Booking, mode: 'estimate' | 'complete' | 'assign') => {
    setActiveBooking(bk);
    setModalMode(mode);
    setSelectedStaffId(bk.assignedStaffId || staff[0]?.staffId || '');
    const base = bk.revisedEstimateTotal || bk.originalEstimateTotal;
    setEstLabour(Math.round(base * 0.4));
    setEstParts(Math.round(base * 0.45));
    setEstAddl(0);
    setEstTax(18);
    setEstNotes('');
    setServicesDone(bk.serviceName);
    setPartsReplaced('');
  };

  const handleSubmitRevisedEstimate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBooking) return;
    setError('');
    try {
      await submitRevisedEstimate({
        booking: activeBooking,
        actorUid: account.uid,
        actorRole: account.role,
        labourCharge: estLabour,
        partsCost: estParts,
        additionalCharges: estAddl,
        taxPercent: estTax,
        inspectionNotes: estNotes,
      });
      setStatusMsg('Revised estimate sent to customer for mandatory approval.');
      setActiveBooking(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send revised estimate.');
    }
  };

  const handleCompleteBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBooking) return;
    setError('');
    try {
      await completeServiceAndGenerateInvoice({
        booking: activeBooking,
        actorUid: account.uid,
        actorRole: account.role,
        labourCharge: estLabour,
        partsCost: estParts,
        additionalCharges: estAddl,
        taxPercent: estTax,
        servicesPerformed: servicesDone,
        partsReplaced,
        mechanicNotes: estNotes,
        nextRecommendedServiceDate: nextServiceDate,
        paymentMethod,
        variableCostPerTx: settings.variableCostPerTx,
      });
      setStatusMsg('Service completed, server-validated invoice issued, and customer notified for collection.');
      setActiveBooking(null);
      await loadPartner();
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invoice generation failed.');
    }
  };

  const handleAddPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    const svc = services.find((s) => s.serviceId === selectedServiceId);
    if (!svc) {
      setError('Select a service category from the master catalogue.');
      return;
    }
    setError('');
    try {
      await saveServicePrice({
        garage,
        service: svc,
        vehicleSegment,
        labourCharge,
        partsEstimate: partsEstimate,
        additionalCharges,
        taxPercent,
        durationMinutes,
        warrantyText,
      });
      setStatusMsg(`Published estimate for ${svc.name}.`);
      await loadPartner();
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save service price.');
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await addGarageStaffMember({
        garage,
        name: staffName,
        role: staffRole,
        specialization: staffSpec,
        phone: staffPhone,
        staffEmail,
      });
      setStaffName('');
      setStaffPhone('');
      setStaffEmail('');
      setStatusMsg('Mechanic / staff member added. Email invite is ready if email was provided.');
      await loadPartner();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add staff member.');
    }
  };

  const { totalEstimate: previewPriceTotal } = calculateEstimateBreakdown(
    labourCharge,
    partsEstimate,
    additionalCharges,
    taxPercent
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="text-xs font-semibold text-blue-700">
            Workshop Verification: {garage.verificationStatus} · Commission Rate: {settings.defaultCommissionRate}% (Super Admin Managed)
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">{garage.name} — Partner Hub</h1>
          <p className="text-xs text-slate-600 mt-0.5">{garage.locality}, {garage.city} · Daily Capacity: {garage.dailyCapacity} bays</p>
        </div>
      </div>

      {garage.verificationStatus !== 'Approved' && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
          Your workshop status is <strong>{garage.verificationStatus}</strong>. Configure your service pricing and staff now; public customer bookings activate automatically once Super Admin approves your verification.
        </div>
      )}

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

      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl w-fit">
        {[
          { id: 'overview', label: 'Overview', icon: Wrench },
          { id: 'bookings', label: `Bookings (${bookings.length})`, icon: Calendar },
          { id: 'pricing', label: `Catalogue & Pricing (${prices.length})`, icon: IndianRupee },
          { id: 'staff', label: `Mechanics (${staff.length})`, icon: Users },
          { id: 'ledger', label: 'Earnings & Settlements', icon: IndianRupee },
          { id: 'reviews', label: `Reviews (${reviews.length})`, icon: Star },
          { id: 'profile', label: 'Workshop Profile', icon: Building2 },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Overview KPIs */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500">New Booking Requests</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">{kpis.pending}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500">Active Jobs in Bay</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">{kpis.active}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500">Completed Services</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">{kpis.completed}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500">Net Garage Payable</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">{formatINR(kpis.payable)}</div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-3">Appointment Schedule</h2>
            {bookings.length === 0 ? (
              <p className="text-sm text-slate-500">No bookings assigned yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {bookings.slice(0, 8).map((b) => (
                  <div key={b.bookingId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                    <div>
                      <span className="font-semibold text-slate-900">{b.appointmentDate} · {b.timeSlot}</span>
                      <span className="text-slate-500"> — {b.serviceName} ({b.vehicleReg}) · {b.customerName}</span>
                    </div>
                    <span className="text-xs font-semibold text-blue-700">{b.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bookings Workflow Management */}
      {tab === 'bookings' && (
        <div className="space-y-4">
          {bookings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-600 text-center">
              No booking requests received yet.
            </div>
          ) : (
            bookings.map((bk) => (
              <div key={bk.bookingId} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500 flex flex-wrap gap-2">
                      <span className="font-mono text-slate-800">{bk.bookingId}</span>
                      <span>·</span>
                      <span className="font-semibold text-blue-700">{bk.status}</span>
                      <span>·</span>
                      <span>{bk.appointmentDate} ({bk.timeSlot})</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-1">
                      {bk.serviceName} — {bk.customerName}
                    </h3>
                    <p className="text-xs text-slate-600">
                      Vehicle: {bk.vehicleLabel} · Reg: <span className="font-mono">{bk.vehicleReg}</span>
                      {bk.assignedStaffName ? ` · Mechanic: ${bk.assignedStaffName}` : ''}
                    </p>
                    {bk.customerNotes && <p className="text-xs text-slate-500 mt-1">Customer Note: {bk.customerNotes}</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {bk.status === 'Pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleTransition(bk, 'Confirmed', 'Booking accepted and slot confirmed by workshop.')}
                          className="px-3.5 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Accept &amp; Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTransition(bk, 'Rejected', 'Workshop bay unavailable for requested slot.')}
                          className="px-3.5 py-2 bg-red-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    )}

                    {(bk.status === 'Accepted' || bk.status === 'Confirmed') && (
                      <button
                        type="button"
                        onClick={() => openModal(bk, 'assign')}
                        className="px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Check-In Vehicle &amp; Assign Mechanic
                      </button>
                    )}

                    {bk.status === 'Vehicle Received' && (
                      <button
                        type="button"
                        onClick={() => void handleTransition(bk, 'Inspection', 'Diagnostic inspection started at workshop bay.')}
                        className="px-3.5 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Start Inspection
                      </button>
                    )}

                    {bk.status === 'Inspection' && (
                      <>
                        <button
                          type="button"
                          onClick={() => openModal(bk, 'estimate')}
                          className="px-3.5 py-2 bg-amber-600 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Submit Revised Estimate
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTransition(bk, 'Service In Progress', 'Inspection matches original estimate; work started.')}
                          className="px-3.5 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Start Work (Original Estimate)
                        </button>
                      </>
                    )}

                    {bk.status === 'Service In Progress' && (
                      <button
                        type="button"
                        onClick={() => openModal(bk, 'complete')}
                        className="px-3.5 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Complete Service &amp; Issue Final Bill
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Catalogue & Pricing */}
      {tab === 'pricing' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-700" /> Publish Service Estimate
            </h2>
            {services.length === 0 ? (
              <p className="text-sm text-amber-800 bg-amber-50 p-3 rounded-lg border border-amber-200">
                Master service categories have not been initialized by Super Admin yet.
              </p>
            ) : (
              <form onSubmit={handleAddPrice} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Service Category</label>
                  <select value={selectedServiceId} onChange={(e) => setSelectedServiceId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    {services.map((s) => (
                      <option key={s.serviceId} value={s.serviceId}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Segment</label>
                    <select value={vehicleSegment} onChange={(e) => setVehicleSegment(e.target.value as ServicePrice['vehicleSegment'])} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                      {['All', 'Hatchback', 'Sedan', 'SUV'].map((seg) => <option key={seg} value={seg}>{seg}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Duration (mins)</label>
                    <input type="number" min={15} value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Labour Charge (INR)</label>
                    <input type="number" min={0} value={labourCharge} onChange={(e) => setLabourCharge(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Spare Parts Est. (INR)</label>
                    <input type="number" min={0} value={partsEstimate} onChange={(e) => setPartsEstimate(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Additional (INR)</label>
                    <input type="number" min={0} value={additionalCharges} onChange={(e) => setAdditionalCharges(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">GST / Tax (%)</label>
                    <input type="number" min={0} max={40} value={taxPercent} onChange={(e) => setTaxPercent(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Warranty Terms</label>
                  <input type="text" value={warrantyText} onChange={(e) => setWarrantyText(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex justify-between text-sm font-bold">
                  <span>Calculated Total Estimate</span>
                  <span className="font-mono tabular-nums">{formatINR(previewPriceTotal)}</span>
                </div>
                <button type="submit" className="w-full py-2.5 bg-slate-900 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg cursor-pointer">
                  Publish Price Estimate
                </button>
              </form>
            )}
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 font-bold text-slate-900">Your Published Rate Card</div>
            {prices.length === 0 ? (
              <div className="p-8 text-sm text-slate-500 text-center">No service estimates published yet.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {prices.map((p) => (
                  <div key={p.priceId} className="p-4 flex items-center justify-between gap-4 text-sm">
                    <div>
                      <div className="font-semibold text-slate-900">{p.serviceName} ({p.vehicleSegment})</div>
                      <div className="text-xs text-slate-500">
                        Labour {formatINR(p.labourCharge)} · Parts {formatINR(p.partsEstimate)} · Tax {p.taxPercent}% · {p.durationMinutes}m
                      </div>
                    </div>
                    <span className="font-mono tabular-nums font-bold text-slate-900">{formatINR(p.totalEstimate)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mechanics & Staff Management */}
      {tab === 'staff' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-lg font-bold text-slate-900 mb-4">Add Mechanic / Service Advisor</h2>
            <form onSubmit={handleAddStaff} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input type="text" required value={staffName} onChange={(e) => setStaffName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                <select value={staffRole} onChange={(e) => setStaffRole(e.target.value as GarageStaff['role'])} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                  {['Senior Mechanic', 'Service Advisor', 'Technician', 'Detailing Specialist'].map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Specialization</label>
                <input type="text" value={staffSpec} onChange={(e) => setStaffSpec(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                <input type="tel" required minLength={10} value={staffPhone} onChange={(e) => setStaffPhone(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Staff Account Email (Enables Staff Workbench Login)</label>
                <input type="email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} placeholder="mechanic@gmail.com" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <button type="submit" className="w-full py-2.5 bg-slate-900 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg cursor-pointer">
                Add Staff Member
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            <div className="p-5 font-bold text-slate-900">Workshop Team</div>
            {staff.length === 0 ? (
              <div className="p-8 text-sm text-slate-500 text-center">No staff members added yet.</div>
            ) : (
              staff.map((st) => (
                <div key={st.staffId} className="p-4 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-semibold text-slate-900">{st.name} · {st.role}</div>
                    <div className="text-xs text-slate-500">{st.specialization} · {st.phone} {st.staffEmail ? `· ${st.staffEmail}` : ''}</div>
                  </div>
                  <span className="text-xs font-medium text-emerald-700">{st.staffUid ? 'Linked' : 'Invited / Unlinked'}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Earnings & Commission Ledger */}
      {tab === 'ledger' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Earnings, Commission &amp; Settlement Ledger</h2>
              <p className="text-xs text-slate-600">Platform commission rate ({settings.defaultCommissionRate}%) is governed by Super Admin policy.</p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-700">
              Gross: {formatINR(kpis.gross)} · Settled: {formatINR(kpis.settled)}
            </div>
          </div>
          {settlements.length === 0 ? (
            <div className="p-8 text-sm text-slate-500 text-center">No invoices or settlements recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Booking</th>
                    <th className="py-3 px-4 text-right">Gross Bill</th>
                    <th className="py-3 px-4 text-right">Commission</th>
                    <th className="py-3 px-4 text-right">Garage Payable</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {settlements.map((s) => (
                    <tr key={s.settlementId}>
                      <td className="py-3 px-4 font-mono text-xs">{s.bookingId}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(s.grossAmount)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                        {formatINR(s.commissionAmount)} ({s.commissionRate}%)
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatINR(s.garagePayable)}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-blue-700">{s.settlementStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Customer Reviews & Responses */}
      {tab === 'reviews' && (
        <div className="space-y-4">
          {reviews.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500 text-center">No customer reviews yet.</div>
          ) : (
            reviews.map((rev) => (
              <div key={rev.reviewId} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex justify-between text-xs text-slate-500">
                  <span className="font-semibold text-slate-900">{rev.customerName} · Booking {rev.bookingId}</span>
                  <span className="font-mono font-bold text-slate-900">★ {rev.rating}/5</span>
                </div>
                <p className="text-sm text-slate-700">{rev.comment}</p>
                {rev.garageResponse ? (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
                    <strong>Your Response:</strong> {rev.garageResponse}
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={replyDrafts[rev.reviewId] || ''}
                      onChange={(e) => setReplyDrafts({ ...replyDrafts, [rev.reviewId]: e.target.value })}
                      placeholder="Write a public workshop reply..."
                      className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => void respondToReviewAsPartner(rev.reviewId, replyDrafts[rev.reviewId] || '').then(loadPartner)}
                      className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Reply
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Workshop Profile & Compliance */}
      {tab === 'profile' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-sm">
          <h2 className="text-lg font-bold text-slate-900">Workshop &amp; Compliance Details</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><span className="text-slate-500 block text-xs">Workshop Name</span><strong>{garage.name}</strong></div>
            <div><span className="text-slate-500 block text-xs">Location</span><strong>{garage.address}, {garage.locality}, {garage.city}</strong></div>
            <div><span className="text-slate-500 block text-xs">Operating Hours</span><strong>{garage.operatingHours}</strong></div>
            <div><span className="text-slate-500 block text-xs">Verification Status</span><strong>{garage.verificationStatus}</strong></div>
            {compliance && (
              <>
                <div><span className="text-slate-500 block text-xs">Private Contact</span><strong>{compliance.ownerName} · {compliance.contactPhone}</strong></div>
                <div><span className="text-slate-500 block text-xs">GST / Reg / Payout UPI</span><strong className="font-mono">{compliance.gstNumber || 'N/A'} · {compliance.payoutUpi || 'N/A'}</strong></div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Operational Modal for Assign / Revised Estimate / Complete */}
      {activeBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 my-8">
            <h3 className="text-lg font-bold text-slate-900 mb-1">
              {modalMode === 'assign' && 'Check-In Vehicle & Assign Mechanic'}
              {modalMode === 'estimate' && 'Submit Revised Inspection Estimate'}
              {modalMode === 'complete' && 'Complete Service & Issue Final Bill'}
            </h3>
            <p className="text-xs text-slate-600 mb-4">{activeBooking.bookingId} · {activeBooking.vehicleReg}</p>

            {modalMode === 'assign' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Assign Mechanic / Advisor (Optional)</label>
                  <select value={selectedStaffId} onChange={(e) => setSelectedStaffId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    <option value="">Unassigned (Workshop Owner Handles)</option>
                    {staff.map((st) => (
                      <option key={st.staffId} value={st.staffId}>{st.name} ({st.role})</option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setActiveBooking(null)} className="px-4 py-2 text-xs text-slate-600">Cancel</button>
                  <button
                    type="button"
                    onClick={() => {
                      const chosen = staff.find((s) => s.staffId === selectedStaffId) || null;
                      void handleTransition(activeBooking, 'Vehicle Received', `Vehicle checked in.${chosen ? ` Assigned to ${chosen.name}.` : ''}`, chosen);
                    }}
                    className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Confirm Vehicle Received
                  </button>
                </div>
              </div>
            )}

            {modalMode === 'estimate' && (
              <form onSubmit={handleSubmitRevisedEstimate} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Labour (INR)</label>
                    <input type="number" min={0} required value={estLabour} onChange={(e) => setEstLabour(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Spare Parts (INR)</label>
                    <input type="number" min={0} required value={estParts} onChange={(e) => setEstParts(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Additional (INR)</label>
                    <input type="number" min={0} required value={estAddl} onChange={(e) => setEstAddl(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Tax (%)</label>
                    <input type="number" min={0} max={40} required value={estTax} onChange={(e) => setEstTax(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Inspection Findings (Shown to Customer)</label>
                  <textarea rows={3} required value={estNotes} onChange={(e) => setEstNotes(e.target.value)} placeholder="Explain extra parts or labour identified during inspection..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setActiveBooking(null)} className="px-4 py-2 text-xs text-slate-600">Cancel</button>
                  <button type="submit" className="px-4 py-2 bg-amber-600 text-white text-xs font-semibold rounded-lg cursor-pointer">Send for Customer Approval</button>
                </div>
              </form>
            )}

            {modalMode === 'complete' && (
              <form onSubmit={handleCompleteBooking} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Final Labour (INR)</label>
                    <input type="number" min={0} required value={estLabour} onChange={(e) => setEstLabour(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Final Parts (INR)</label>
                    <input type="number" min={0} required value={estParts} onChange={(e) => setEstParts(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Additional (INR)</label>
                    <input type="number" min={0} required value={estAddl} onChange={(e) => setEstAddl(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Tax (%)</label>
                    <input type="number" min={0} max={40} required value={estTax} onChange={(e) => setEstTax(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Services Performed</label>
                  <input type="text" required value={servicesDone} onChange={(e) => setServicesDone(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Parts Replaced</label>
                  <input type="text" value={partsReplaced} onChange={(e) => setPartsReplaced(e.target.value)} placeholder="OEM oil filter, synthetic 5W-30 oil" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Next Service Date</label>
                    <input type="date" required value={nextServiceDate} onChange={(e) => setNextServiceDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Settlement</label>
                    <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as Booking['paymentMethod'])} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                      <option value="Pay at Garage">Pay at Garage</option>
                      <option value="Cash">Cash Collected</option>
                      <option value="UPI Recorded">UPI Recorded</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mechanic Notes</label>
                  <textarea rows={2} value={estNotes} onChange={(e) => setEstNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setActiveBooking(null)} className="px-4 py-2 text-xs text-slate-600">Cancel</button>
                  <button type="submit" className="px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer">
                    Issue Invoice &amp; Mark Ready
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
