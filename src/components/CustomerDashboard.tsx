import React, { useEffect, useState } from 'react';
import {
  Car,
  CalendarCheck,
  FileText,
  Bell,
  LifeBuoy,
  Plus,
  Trash2,
  Download,
  CheckCircle2,
  AlertCircle,
  Star,
  Clock,
} from 'lucide-react';
import {
  Booking,
  BookingStatusHistory,
  CustomerProfile,
  Estimate,
  Invoice,
  NotificationItem,
  SupportMessage,
  SupportTicket,
  Vehicle,
  VehicleServiceHistoryRecord,
} from '../lib/types';
import { CITY_LOCALITIES, SUPPORTED_CITIES, VEHICLE_MAKES_MODELS } from '../lib/constants';
import { formatINR, formatTimestamp, isValidPhone, isValidRegistrationNumber } from '../lib/validation';
import { useAuth } from '../context/AuthContext';
import {
  addCustomerVehicle,
  advanceBookingStatus,
  confirmVehicleCollection,
  createSupportTicket,
  fetchBookingDetails,
  fetchCustomerProfile,
  fetchCustomerTickets,
  fetchCustomerVehicles,
  fetchInvoicesForCustomer,
  fetchTicketMessages,
  fetchVehicleServiceHistoryForCustomer,
  markNotificationRead,
  postSupportMessage,
  rateSupportTicket,
  respondToRevisedEstimate,
  saveCustomerProfile,
  softDeleteVehicle,
  submitVerifiedReview,
} from '../services/firestoreService';

interface CustomerDashboardProps {
  bookings: Booking[];
  notifications: NotificationItem[];
  onRefresh: () => void;
  onGoHome: () => void;
}

export function CustomerDashboard({ bookings, notifications, onRefresh, onGoHome }: CustomerDashboardProps) {
  const { account, firebaseUser, sendVerificationEmail, refreshAccount, pendingStaffInvite, acceptStaffInvite } = useAuth();
  const [tab, setTab] = useState<'bookings' | 'vehicles' | 'history' | 'notifications' | 'support'>('bookings');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [historyRecords, setHistoryRecords] = useState<VehicleServiceHistoryRecord[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Vehicle form state
  const [regNo, setRegNo] = useState('');
  const [make, setMake] = useState('Maruti Suzuki');
  const [model, setModel] = useState('Swift');
  const [fuelType, setFuelType] = useState<Vehicle['fuelType']>('Petrol');
  const [year, setYear] = useState(2022);
  const [odometerKm, setOdometerKm] = useState(24000);

  // Selected booking inspection modal
  const [inspectedBooking, setInspectedBooking] = useState<Booking | null>(null);
  const [bookingDetail, setBookingDetail] = useState<{
    history: BookingStatusHistory[];
    estimates: Estimate[];
    invoice: Invoice | null;
  } | null>(null);
  const [estimateRemark, setEstimateRemark] = useState('');
  const [cancelReason, setCancelReason] = useState('');

  // Review state
  const [reviewBooking, setReviewBooking] = useState<Booking | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  // Support ticket state
  const [tktCategory, setTktCategory] = useState<SupportTicket['category']>('Booking Issue');
  const [tktPriority, setTktPriority] = useState<SupportTicket['priority']>('Medium');
  const [tktBookingId, setTktBookingId] = useState('');
  const [tktSubject, setTktSubject] = useState('');
  const [tktDesc, setTktDesc] = useState('');
  const [tktRefund, setTktRefund] = useState(false);
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [ticketMessages, setTicketMessages] = useState<SupportMessage[]>([]);
  const [replyBody, setReplyBody] = useState('');

  // Profile form state
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profCity, setProfCity] = useState('Sambalpur');
  const [profLocality, setProfLocality] = useState('Ainthapali');
  const [profAddress, setProfAddress] = useState('');

  const loadCustomerData = async () => {
    if (!account) return;
    setLoading(true);
    try {
      const [vehs, hist, invs, tkts, prof] = await Promise.all([
        fetchCustomerVehicles(account.uid),
        fetchVehicleServiceHistoryForCustomer(account.uid),
        fetchInvoicesForCustomer(account.uid),
        fetchCustomerTickets(account.uid),
        fetchCustomerProfile(account.uid),
      ]);
      setVehicles(vehs);
      setHistoryRecords(hist);
      setInvoices(invs);
      setTickets(tkts);
      setProfile(prof);
      if (prof) {
        setProfName(prof.fullName);
        setProfPhone(prof.phone);
        setProfCity(prof.city);
        setProfLocality(prof.locality);
        setProfAddress(prof.address);
      } else {
        setProfName(account.displayName);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load customer records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCustomerData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.uid]);

  if (!account || !firebaseUser) return null;

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMsg('');
    if (!firebaseUser.emailVerified) {
      setError('Verify your email address first to register a vehicle.');
      return;
    }
    if (!isValidRegistrationNumber(regNo)) {
      setError('Enter a valid registration number (e.g., OD15AB1234).');
      return;
    }
    try {
      await addCustomerVehicle(account.uid, {
        registrationNumber: regNo,
        make,
        model,
        fuelType,
        year,
        odometerKm,
      });
      setRegNo('');
      setStatusMsg('Vehicle added to your account.');
      await loadCustomerData();
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add vehicle.');
    }
  };

  const openBookingDetails = async (bk: Booking) => {
    setInspectedBooking(bk);
    setBookingDetail(null);
    const details = await fetchBookingDetails(bk.bookingId);
    setBookingDetail(details);
  };

  const handleCancelBooking = async (bk: Booking) => {
    setError('');
    try {
      await advanceBookingStatus({
        booking: bk,
        nextStatus: 'Cancelled',
        actorUid: account.uid,
        actorRole: 'customer',
        note: cancelReason.trim() || 'Cancelled by customer prior to service execution.',
        cancellationReason: cancelReason.trim() || 'Cancelled by customer.',
        notifyUserId: bk.garageOwnerId,
        notifyTitle: 'Booking Cancelled by Customer',
        notifyMessage: `${bk.customerName} cancelled booking ${bk.bookingId} (${bk.vehicleReg}).`,
        notifyType: 'booking',
      });
      setInspectedBooking(null);
      setCancelReason('');
      setStatusMsg('Booking cancelled.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel booking.');
    }
  };

  const handleEstimateDecision = async (bk: Booking, est: Estimate, decision: 'Approved' | 'Declined') => {
    setError('');
    try {
      await respondToRevisedEstimate({
        booking: bk,
        estimate: est,
        decision,
        customerRemark: estimateRemark,
      });
      setInspectedBooking(null);
      setEstimateRemark('');
      setStatusMsg(`Revised estimate ${decision.toLowerCase()}.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit estimate decision.');
    }
  };

  const handleConfirmCollection = async (bk: Booking) => {
    setError('');
    try {
      await confirmVehicleCollection(bk);
      setStatusMsg('Collection confirmed! Your vehicle service history is updated and you can now submit a verified review.');
      await loadCustomerData();
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm collection.');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewBooking) return;
    setError('');
    try {
      await submitVerifiedReview({
        booking: reviewBooking,
        rating: reviewRating,
        comment: reviewComment,
      });
      setReviewBooking(null);
      setReviewComment('');
      setStatusMsg('Thank you! Your verified review is now published.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit review.');
    }
  };

  const downloadInvoiceReceipt = (inv: Invoice) => {
    const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Invoice ${inv.invoiceNumber}</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:24px;color:#0f172a}
table{width:100%;border-collapse:collapse;margin-top:20px}th,td{padding:10px;border-bottom:1px solid #e2e8f0;text-align:left}
.right{text-align:right}.total{font-weight:700;font-size:18px}</style></head>
<body>
<h1>AutoCare Connect — Service Invoice</h1>
<p><strong>Invoice No:</strong> ${inv.invoiceNumber} &nbsp;|&nbsp; <strong>Booking ID:</strong> ${inv.bookingId}</p>
<p><strong>Workshop:</strong> ${inv.garageName}<br><strong>Customer:</strong> ${inv.customerName}<br><strong>Vehicle:</strong> ${inv.vehicleLabel}</p>
<p><strong>Services Performed:</strong> ${inv.servicesSummary}</p>
<table>
<tr><th>Item</th><th class="right">Amount (INR)</th></tr>
<tr><td>Labour Charges</td><td class="right">${inv.labourCharge.toFixed(2)}</td></tr>
<tr><td>Spare Parts</td><td class="right">${inv.partsCost.toFixed(2)}</td></tr>
<tr><td>Additional / Consumables</td><td class="right">${inv.additionalCharges.toFixed(2)}</td></tr>
<tr><td>GST / Tax</td><td class="right">${inv.taxAmount.toFixed(2)}</td></tr>
<tr class="total"><td>Final Total</td><td class="right">INR ${inv.finalTotal.toFixed(2)}</td></tr>
</table>
<p style="margin-top:24px;font-size:12px;color:#475569">Payment Status: ${inv.paymentStatus} · Generated via AutoCare Connect</p>
</body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${inv.invoiceNumber}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isValidPhone(profPhone)) {
      setError('Enter a valid 10+ digit phone number.');
      return;
    }
    try {
      await saveCustomerProfile({
        userId: account.uid,
        fullName: profName,
        phone: profPhone,
        city: profCity,
        locality: profLocality,
        address: profAddress,
      });
      setStatusMsg('Profile saved.');
      await loadCustomerData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await createSupportTicket({
        user: account,
        bookingId: tktBookingId,
        category: tktCategory,
        priority: tktPriority,
        subject: tktSubject,
        description: tktDesc,
        refundRequested: tktRefund,
      });
      setTktSubject('');
      setTktDesc('');
      setTktRefund(false);
      setStatusMsg('Support ticket submitted.');
      await loadCustomerData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create ticket.');
    }
  };

  const openTicketThread = async (tkt: SupportTicket) => {
    setActiveTicket(tkt);
    const msgs = await fetchTicketMessages(tkt.ticketId, false);
    setTicketMessages(msgs);
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyBody.trim()) return;
    await postSupportMessage({
      ticket: activeTicket,
      senderUid: account.uid,
      senderRole: 'customer',
      senderName: account.displayName,
      body: replyBody.trim(),
      isInternalNote: false,
    });
    setReplyBody('');
    await openTicketThread(activeTicket);
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const dueReminders = vehicles.filter((v) => v.nextRecommendedServiceDate);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Customer Account Dashboard</h1>
          <p className="text-sm text-slate-600 mt-1">
            {account.displayName} · {account.email} · {profile ? `${profile.locality}, ${profile.city}` : 'Complete your contact profile'}
          </p>
        </div>
        <button
          type="button"
          onClick={onGoHome}
          className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          Book New Service
        </button>
      </div>

      {/* Email verification notice if unverified */}
      {!firebaseUser.emailVerified && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-900">
          <span>Please verify your email address to add vehicles, confirm bookings, and submit reviews.</span>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void sendVerificationEmail()}
              className="px-3 py-1.5 bg-amber-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Resend Email
            </button>
            <button
              type="button"
              onClick={() => void refreshAccount()}
              className="px-3 py-1.5 border border-amber-900 text-amber-900 text-xs font-semibold rounded-lg cursor-pointer"
            >
              I Verified It
            </button>
          </div>
        </div>
      )}

      {/* Pending Mechanic/Staff Invitation */}
      {pendingStaffInvite && (
        <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-blue-950">
          <span>
            You have been invited as <strong>{pendingStaffInvite.role}</strong> at <strong>{pendingStaffInvite.garageName}</strong>.
          </span>
          <button
            type="button"
            onClick={() => void acceptStaffInvite()}
            className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            Activate Staff Workbench
          </button>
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

      {/* Segmented Navigation Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl w-fit">
        {[
          { id: 'bookings', label: `Bookings (${bookings.length})`, icon: CalendarCheck },
          { id: 'vehicles', label: `My Vehicles (${vehicles.length})`, icon: Car },
          { id: 'history', label: `Service History & Invoices (${historyRecords.length})`, icon: FileText },
          { id: 'notifications', label: `Notifications (${unreadCount})`, icon: Bell },
          { id: 'support', label: `Support & Profile`, icon: LifeBuoy },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Bookings */}
      {tab === 'bookings' && (
        <div className="space-y-4">
          {bookings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <CalendarCheck className="w-10 h-10 text-slate-400 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-slate-900 mb-1">No service bookings yet</h3>
              <p className="text-sm text-slate-600 mb-4">Compare estimates from verified Sambalpur workshops and book your first slot.</p>
              <button type="button" onClick={onGoHome} className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer">
                Browse Verified Garages
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {bookings.map((bk) => (
                <div key={bk.bookingId} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono text-slate-700">{bk.bookingId}</span>
                      <span>·</span>
                      <span className="font-semibold text-blue-700">{bk.status}</span>
                      <span>·</span>
                      <span>{bk.appointmentDate} ({bk.timeSlot})</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900">{bk.serviceName} — {bk.garageName}</h3>
                    <p className="text-xs text-slate-600">
                      {bk.vehicleLabel} · Reg: <span className="font-mono font-medium">{bk.vehicleReg}</span>
                      {bk.assignedStaffName ? ` · Assigned Mechanic: ${bk.assignedStaffName}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-right mr-2">
                      <div className="text-xs text-slate-500">
                        {bk.finalBillAmount > 0 ? 'Final Bill' : bk.revisedEstimateTotal > 0 ? 'Revised Estimate' : 'Original Estimate'}
                      </div>
                      <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                        {formatINR(bk.finalBillAmount || bk.revisedEstimateTotal || bk.originalEstimateTotal)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void openBookingDetails(bk)}
                      className="px-3.5 py-2 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                    >
                      {bk.status === 'Estimate Awaiting Approval' ? 'Review Estimate' : 'Track Status'}
                    </button>

                    {bk.status === 'Ready for Collection' && (
                      <button
                        type="button"
                        onClick={() => void handleConfirmCollection(bk)}
                        className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Confirm Collection
                      </button>
                    )}

                    {bk.status === 'Completed' && !bk.reviewSubmitted && (
                      <button
                        type="button"
                        onClick={() => setReviewBooking(bk)}
                        className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Write Review
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Vehicles */}
      {tab === 'vehicles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-700" /> Add Vehicle
            </h2>
            <form onSubmit={handleAddVehicle} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Registration Number</label>
                <input
                  type="text"
                  required
                  value={regNo}
                  onChange={(e) => setRegNo(e.target.value.toUpperCase())}
                  placeholder="OD15AB1234"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Make</label>
                  <select
                    value={make}
                    onChange={(e) => {
                      const nextMake = e.target.value;
                      setMake(nextMake);
                      setModel(VEHICLE_MAKES_MODELS[nextMake]?.[0] || '');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.keys(VEHICLE_MAKES_MODELS).map((mk) => (
                      <option key={mk} value={mk}>{mk}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Model</label>
                  <select
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {(VEHICLE_MAKES_MODELS[make] || []).map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Fuel</label>
                  <select
                    value={fuelType}
                    onChange={(e) => setFuelType(e.target.value as Vehicle['fuelType'])}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {['Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid'].map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Year</label>
                  <input
                    type="number"
                    min={1990}
                    max={2027}
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Odometer (km)</label>
                  <input
                    type="number"
                    min={0}
                    value={odometerKm}
                    onChange={(e) => setOdometerKm(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 px-4 bg-slate-900 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Save Vehicle
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 space-y-4">
            {loading ? (
              <div className="p-8 bg-white border border-slate-200 rounded-xl text-sm text-slate-500">Loading vehicles...</div>
            ) : vehicles.length === 0 ? (
              <div className="p-8 bg-white border border-slate-200 rounded-xl text-sm text-slate-600">
                No vehicles saved yet. Add your car on the left to start booking appointments and tracking service history.
              </div>
            ) : (
              vehicles.map((v) => {
                const vehRecords = historyRecords.filter((r) => r.vehicleId === v.vehicleId);
                return (
                  <div key={v.vehicleId} className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
                    <div>
                      <div className="text-xs font-mono text-blue-700 font-semibold">{v.registrationNumber}</div>
                      <h3 className="text-lg font-bold text-slate-900">{v.make} {v.model}</h3>
                      <p className="text-xs text-slate-600 mt-1">
                        {v.year} · {v.fuelType} · Odometer: <span className="font-mono tabular-nums">{v.odometerKm.toLocaleString('en-IN')} km</span>
                      </p>
                      <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
                        <span>Last Service: {v.lastServiceDate || 'No completed record yet'}</span>
                        <span>Next Recommended: {v.nextRecommendedServiceDate || 'Pending first service'}</span>
                        <span>Records: {vehRecords.length}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void softDeleteVehicle(v.vehicleId).then(loadCustomerData)}
                      aria-label={`Remove ${v.registrationNumber}`}
                      className="p-2 text-slate-400 hover:text-red-700 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Service History & Invoices */}
      {tab === 'history' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">Permanent Digital Service Records</h2>
              <p className="text-xs text-slate-600 mt-1">Every completed booking writes an immutable maintenance log for your vehicle.</p>
            </div>
            {historyRecords.length === 0 ? (
              <div className="p-8 text-sm text-slate-600 text-center">No completed vehicle service records yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Workshop</th>
                      <th className="py-3 px-4">Services &amp; Parts Replaced</th>
                      <th className="py-3 px-4">Mechanic Notes</th>
                      <th className="py-3 px-4 text-right">Final Bill</th>
                      <th className="py-3 px-4 text-right">Invoice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {historyRecords.map((rec) => {
                      const inv = invoices.find((i) => i.invoiceId === rec.invoiceId);
                      return (
                        <tr key={rec.recordId}>
                          <td className="py-3 px-4 font-mono text-xs text-slate-700">
                            <div>{rec.serviceDate}</div>
                            {rec.nextRecommendedServiceDate && (
                              <div className="text-slate-400 mt-0.5">Next: {rec.nextRecommendedServiceDate}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-900">{rec.garageName}</td>
                          <td className="py-3 px-4 text-xs text-slate-700">
                            <div className="font-semibold text-slate-900">{rec.servicesPerformed}</div>
                            <div className="text-slate-500 mt-0.5">Parts: {rec.partsReplaced}</div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">{rec.mechanicNotes || '—'}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {formatINR(rec.finalBill)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {inv ? (
                              <button
                                type="button"
                                onClick={() => downloadInvoiceReceipt(inv)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" /> {inv.invoiceNumber}
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Notifications & Reminders */}
      {tab === 'notifications' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            <div className="p-5 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">In-App Notification Centre</h2>
              <span className="text-xs text-slate-500">SMS / WhatsApp / Email channels ready for provider integration</span>
            </div>
            {notifications.length === 0 ? (
              <div className="p-8 text-sm text-slate-600 text-center">No notifications yet.</div>
            ) : (
              notifications.map((n) => (
                <div key={n.notificationId} className={`p-4 flex items-start justify-between gap-4 ${n.isRead ? 'bg-white' : 'bg-blue-50/40'}`}>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{n.title}</div>
                    <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                    <div className="text-xs text-slate-400 mt-1">{formatTimestamp(n.createdAt)}</div>
                  </div>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => void markNotificationRead(n.notificationId).then(onRefresh)}
                      className="px-2.5 py-1 text-xs font-semibold text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-50 shrink-0 cursor-pointer"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 h-fit">
            <h3 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-700" /> Maintenance Reminders
            </h3>
            {dueReminders.length === 0 ? (
              <p className="text-xs text-slate-500">
                Service reminders appear automatically after a workshop logs your next recommended service date.
              </p>
            ) : (
              <div className="space-y-3">
                {dueReminders.map((v) => (
                  <div key={v.vehicleId} className="p-3 border border-slate-200 rounded-lg text-xs">
                    <div className="font-semibold text-slate-900">{v.make} {v.model} ({v.registrationNumber})</div>
                    <div className="text-slate-600 mt-1">Next Service Due: <span className="font-mono font-semibold">{v.nextRecommendedServiceDate}</span></div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 5: Support & Profile */}
      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-lg font-bold text-slate-900 mb-4">Personal Contact Profile</h2>
              <form onSubmit={handleSaveProfile} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                  <input type="text" required value={profName} onChange={(e) => setProfName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
                  <input type="tel" required value={profPhone} onChange={(e) => setProfPhone(e.target.value)} placeholder="+91 98XXXXXXXX" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                    <select
                      value={profCity}
                      onChange={(e) => {
                        setProfCity(e.target.value);
                        setProfLocality(CITY_LOCALITIES[e.target.value]?.[0] || '');
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {SUPPORTED_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Locality</label>
                    <select
                      value={profLocality}
                      onChange={(e) => setProfLocality(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {(CITY_LOCALITIES[profCity] || []).map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
                  <input type="text" value={profAddress} onChange={(e) => setProfAddress(e.target.value)} placeholder="Street / Landmark" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <button type="submit" className="w-full py-2.5 bg-slate-900 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg cursor-pointer">
                  Save Profile
                </button>
              </form>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-lg font-bold text-slate-900 mb-4">Create Support Ticket</h2>
              <form onSubmit={handleCreateTicket} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                    <select value={tktCategory} onChange={(e) => setTktCategory(e.target.value as SupportTicket['category'])} className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                      {['Booking Issue', 'Billing & Estimate', 'Service Quality', 'Refund Request', 'General Enquiry'].map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
                    <select value={tktPriority} onChange={(e) => setTktPriority(e.target.value as SupportTicket['priority'])} className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                      {['Low', 'Medium', 'High'].map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Related Booking (Optional)</label>
                  <select value={tktBookingId} onChange={(e) => setTktBookingId(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                    <option value="">General Enquiry (No Booking)</option>
                    {bookings.map((b) => <option key={b.bookingId} value={b.bookingId}>{b.bookingId} — {b.garageName}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
                  <input type="text" required minLength={3} value={tktSubject} onChange={(e) => setTktSubject(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                  <textarea rows={3} required minLength={5} value={tktDesc} onChange={(e) => setTktDesc(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={tktRefund} onChange={(e) => setTktRefund(e.target.checked)} />
                  Request a refund review (requires Super Admin settlement verification)
                </label>
                <button type="submit" className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg cursor-pointer">
                  Submit Support Ticket
                </button>
              </form>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-lg font-bold text-slate-900 mb-4">Your Support Tickets</h2>
            {tickets.length === 0 ? (
              <p className="text-sm text-slate-600">No support tickets opened.</p>
            ) : (
              <div className="space-y-3">
                {tickets.map((t) => (
                  <div key={t.ticketId} className="p-4 border border-slate-200 rounded-lg">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">{t.subject}</span>
                      <span className="text-xs font-semibold text-blue-700">{t.status}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {t.category} · Priority: {t.priority} {t.refundRequested ? `· Refund: ${t.refundStatus}` : ''}
                    </div>
                    <p className="text-xs text-slate-700 mt-2">{t.description}</p>
                    <div className="mt-3 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => void openTicketThread(t)}
                        className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        View Conversation
                      </button>
                      {(t.status === 'Resolved' || t.status === 'Closed') && t.satisfactionRating === 0 && (
                        <div className="flex items-center gap-1 text-xs">
                          <span>Rate support:</span>
                          {[1, 2, 3, 4, 5].map((r) => (
                            <button
                              key={r}
                              type="button"
                              onClick={() => void rateSupportTicket(t.ticketId, r).then(loadCustomerData)}
                              className="p-1 text-amber-500 hover:scale-110 cursor-pointer"
                            >
                              <Star className="w-3.5 h-3.5 fill-amber-500" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeTicket && (
              <div className="mt-6 pt-6 border-t border-slate-200">
                <h3 className="text-sm font-bold text-slate-900 mb-3">Conversation: {activeTicket.subject}</h3>
                <div className="space-y-2 max-h-56 overflow-y-auto mb-3">
                  {ticketMessages.map((m) => (
                    <div key={m.messageId} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                      <div className="font-semibold text-slate-900">{m.senderName} ({m.senderRole === 'super_admin' ? 'Support Team' : 'You'})</div>
                      <p className="text-slate-700 mt-1">{m.body}</p>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleSendReply} className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Write a reply..."
                    className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <button type="submit" className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer">
                    Send
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Booking Lifecycle & Estimate Approval Modal */}
      {inspectedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8 my-8">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <div className="text-xs font-mono text-slate-500">{inspectedBooking.bookingId}</div>
                <h3 className="text-xl font-bold text-slate-900">{inspectedBooking.serviceName} at {inspectedBooking.garageName}</h3>
                <p className="text-xs text-slate-600 mt-1">Current Stage: <span className="font-semibold text-blue-700">{inspectedBooking.status}</span></p>
              </div>
              <button type="button" onClick={() => setInspectedBooking(null)} className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer">
                Close
              </button>
            </div>

            {!bookingDetail ? (
              <p className="text-sm text-slate-500 py-6">Loading status history and estimates...</p>
            ) : (
              <div className="space-y-6">
                {/* Estimates comparison */}
                <div>
                  <h4 className="text-sm font-bold text-slate-900 mb-2">Estimates &amp; Approvals</h4>
                  <div className="space-y-3">
                    {bookingDetail.estimates.map((est) => (
                      <div key={est.estimateId} className="p-4 border border-slate-200 rounded-lg bg-slate-50 text-xs space-y-1.5">
                        <div className="flex justify-between font-bold text-slate-900">
                          <span>{est.version === 'original' ? 'Original Booking Estimate' : 'Revised Inspection Estimate'}</span>
                          <span className="font-mono">{formatINR(est.totalAmount)} ({est.status})</span>
                        </div>
                        <div className="text-slate-600">
                          Labour: {formatINR(est.labourCharge)} · Parts: {formatINR(est.partsCost)} · Additional: {formatINR(est.additionalCharges)} · Tax: {formatINR(est.taxAmount)}
                        </div>
                        {est.inspectionNotes && <div className="text-slate-700">Notes: {est.inspectionNotes}</div>}
                        {est.version === 'revised' && est.status === 'Submitted' && inspectedBooking.status === 'Estimate Awaiting Approval' && (
                          <div className="pt-3 border-t border-slate-200 space-y-2">
                            <input
                              type="text"
                              value={estimateRemark}
                              onChange={(e) => setEstimateRemark(e.target.value)}
                              placeholder="Optional remark for workshop..."
                              className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded text-xs"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => void handleEstimateDecision(inspectedBooking, est, 'Approved')}
                                className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg cursor-pointer"
                              >
                                Approve &amp; Start Service
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleEstimateDecision(inspectedBooking, est, 'Declined')}
                                className="px-3.5 py-2 bg-red-700 hover:bg-red-800 text-white font-semibold rounded-lg cursor-pointer"
                              >
                                Decline &amp; Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Final Invoice if generated */}
                {bookingDetail.invoice && (
                  <div className="p-4 border border-emerald-200 bg-emerald-50/50 rounded-lg flex items-center justify-between">
                    <div className="text-xs">
                      <div className="font-bold text-slate-900">Invoice {bookingDetail.invoice.invoiceNumber}</div>
                      <div className="text-slate-600">Final Total: <span className="font-mono font-bold">{formatINR(bookingDetail.invoice.finalTotal)}</span> ({bookingDetail.invoice.paymentStatus})</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadInvoiceReceipt(bookingDetail.invoice!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> Download Invoice
                    </button>
                  </div>
                )}

                {/* Immutable Status Audit Trail */}
                <div>
                  <h4 className="text-sm font-bold text-slate-900 mb-2">Timestamped Booking Timeline</h4>
                  <div className="space-y-2 max-h-52 overflow-y-auto border border-slate-200 rounded-lg p-3">
                    {bookingDetail.history.map((h) => (
                      <div key={h.historyId} className="text-xs flex items-start justify-between gap-4 border-b border-slate-100 last:border-0 pb-2 last:pb-0">
                        <div>
                          <span className="font-semibold text-slate-900">{h.fromStatus} → {h.toStatus}</span>
                          <p className="text-slate-600">{h.note}</p>
                        </div>
                        <span className="text-slate-400 shrink-0 font-mono">{formatTimestamp(h.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Customer Cancellation Rule */}
                {['Pending', 'Accepted', 'Confirmed'].includes(inspectedBooking.status) && (
                  <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Reason for cancellation..."
                      className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCancelBooking(inspectedBooking)}
                      className="px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      Cancel Booking
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Submit Verified Review Modal */}
      {reviewBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-lg font-bold text-slate-900 mb-1">Review {reviewBooking.garageName}</h3>
            <p className="text-xs text-slate-600 mb-4">Verified Booking: {reviewBooking.bookingId} · {reviewBooking.serviceName}</p>
            <form onSubmit={handleSubmitReview} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Rating (1–5 Stars)</label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                        reviewRating >= star ? 'bg-amber-50 border-amber-400 text-amber-900' : 'bg-white border-slate-200 text-slate-500'
                      }`}
                    >
                      ★ {star}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Your Review</label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share pricing transparency, workshop cleanliness, and repair quality..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReviewBooking(null)} className="px-4 py-2 text-xs text-slate-600">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer">
                  Publish Verified Review
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
