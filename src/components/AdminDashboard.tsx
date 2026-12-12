import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Building2,
  ShieldCheck,
  Calendar,
  Wrench,
  IndianRupee,
  BarChart3,
  MessageSquare,
  ScrollText,
  Settings,
  Download,
  CheckCircle2,
  AlertCircle,
  Lock,
} from 'lucide-react';
import {
  AuditLog,
  Booking,
  Garage,
  PlatformSettings,
  Review,
  ServiceItem,
  Settlement,
  SupportMessage,
  SupportTicket,
  UserAccount,
  UserRole,
  Vehicle,
  VerificationStatus,
} from '../lib/types';
import { SERVICE_CATEGORIES, SUPPORTED_CITIES } from '../lib/constants';
import { formatINR, formatTimestamp, makeSafeId } from '../lib/validation';
import { useAuth } from '../context/AuthContext';
import {
  adminBootstrapPlatformCatalogue,
  adminCreateOrUpdateServiceItem,
  adminModerateReview,
  adminSavePlatformSettings,
  adminUpdateGarageStatus,
  adminUpdateSettlementStatus,
  adminUpdateSupportTicket,
  adminUpdateUserRole,
  fetchAdminDashboardSnapshot,
  fetchTicketMessages,
  postSupportMessage,
} from '../services/firestoreService';
import { downloadFinancialCsvFromServer } from '../services/apiService';

type AdminSection =
  | 'overview'
  | 'customers'
  | 'garages'
  | 'verification'
  | 'bookings'
  | 'services'
  | 'finance'
  | 'settlements'
  | 'reviews'
  | 'support'
  | 'audit'
  | 'settings';

export function AdminDashboard({ onRefreshPublic }: { onRefreshPublic: () => void }) {
  const { account } = useAuth();
  const [section, setSection] = useState<AdminSection>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [garages, setGarages] = useState<Garage[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);

  // Financial report filters
  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'all'>('monthly');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Service creation form
  const [svcName, setSvcName] = useState('');
  const [svcCat, setSvcCat] = useState<string>(SERVICE_CATEGORIES[0]);
  const [svcDesc, setSvcDesc] = useState('');
  const [svcPrice, setSvcPrice] = useState(2500);
  const [svcMins, setSvcMins] = useState(120);

  // Support drawer
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [ticketMsgs, setTicketMsgs] = useState<SupportMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);

  const loadSnapshot = async () => {
    setLoading(true);
    setError('');
    try {
      const snap = await fetchAdminDashboardSnapshot();
      setUsers(snap.users);
      setVehicles(snap.vehicles);
      setGarages(snap.garages);
      setServices(snap.services);
      setBookings(snap.bookings);
      setSettlements(snap.settlements);
      setReviews(snap.reviews);
      setTickets(snap.tickets);
      setAuditLogs(snap.auditLogs);
      setSettings(snap.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Super Admin snapshot.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSnapshot();
  }, []);

  const kpis = useMemo(() => {
    const customers = users.filter((u) => u.role === 'customer').length;
    const verifiedGarages = garages.filter((g) => g.verificationStatus === 'Approved').length;
    const pendingApps = garages.filter((g) => g.verificationStatus === 'Pending' || g.verificationStatus === 'Under Review').length;
    const completedBookings = bookings.filter((b) => b.status === 'Completed').length;
    const cancelledBookings = bookings.filter((b) => b.status === 'Cancelled').length;
    const grossBookingValue = settlements.reduce((s, r) => s + r.grossAmount, 0);
    const platformCommissionRevenue = settlements
      .filter((r) => r.settlementStatus !== 'Refunded')
      .reduce((s, r) => s + r.commissionAmount, 0);
    const refundsTotal = settlements
      .filter((r) => r.settlementStatus === 'Refunded')
      .reduce((s, r) => s + r.grossAmount, 0);
    const outstandingSettlements = settlements
      .filter((r) => r.settlementStatus === 'Pending')
      .reduce((s, r) => s + r.garagePayable, 0);
    const totalGaragePayable = settlements.reduce((s, r) => s + r.garagePayable, 0);
    const totalVariableCosts = settlements.reduce((s, r) => s + r.variableCostEstimate, 0);
    const fixedCost = settings?.monthlyFixedCost ?? 30000;
    const netOperatingSurplus = platformCommissionRevenue - totalVariableCosts - fixedCost;

    return {
      customers,
      vehicles: vehicles.length,
      totalGarages: garages.length,
      verifiedGarages,
      pendingApps,
      totalBookings: bookings.length,
      completedBookings,
      cancelledBookings,
      grossBookingValue,
      platformCommissionRevenue,
      refundsTotal,
      outstandingSettlements,
      totalGaragePayable,
      totalVariableCosts,
      fixedCost,
      netOperatingSurplus,
    };
  }, [users, vehicles, garages, bookings, settlements, settings]);

  const filteredSettlements = useMemo(() => {
    const now = Date.now();
    return settlements.filter((s) => {
      const createdMs =
        s.createdAt && typeof s.createdAt === 'object' && 'toDate' in s.createdAt
          ? (s.createdAt as { toDate: () => Date }).toDate().getTime()
          : now;
      if (reportPeriod === 'daily' && now - createdMs > 86_400_000) return false;
      if (reportPeriod === 'weekly' && now - createdMs > 7 * 86_400_000) return false;
      if (reportPeriod === 'monthly' && now - createdMs > 30 * 86_400_000) return false;
      if (dateFrom && createdMs < new Date(dateFrom).getTime()) return false;
      if (dateTo && createdMs > new Date(`${dateTo}T23:59:59`).getTime()) return false;
      return true;
    });
  }, [settlements, reportPeriod, dateFrom, dateTo]);

  if (!account || account.role !== 'super_admin') {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <Lock className="w-10 h-10 text-red-700 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-slate-900">Restricted Super Admin Command Centre</h2>
        <p className="text-sm text-slate-600 mt-2">Verified Super Admin authorization is required.</p>
      </div>
    );
  }

  const handleGarageStatus = async (garage: Garage, status: VerificationStatus) => {
    setError('');
    try {
      await adminUpdateGarageStatus({ garage, status, adminUid: account.uid });
      setStatusMsg(`${garage.name} updated to ${status}.`);
      await loadSnapshot();
      onRefreshPublic();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update garage status.');
    }
  };

  const handleBootstrapCatalogue = async () => {
    setError('');
    try {
      await adminBootstrapPlatformCatalogue(account.uid);
      setStatusMsg('Initialized 12 master service categories and default financial parameters.');
      await loadSnapshot();
      onRefreshPublic();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bootstrap failed.');
    }
  };

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await adminCreateOrUpdateServiceItem(
        {
          serviceId: makeSafeId('svc'),
          name: svcName,
          category: svcCat,
          description: svcDesc,
          baseBenchmarkPrice: svcPrice,
          estimatedDurationMinutes: svcMins,
          isActive: true,
        },
        true,
        account.uid
      );
      setSvcName('');
      setSvcDesc('');
      setStatusMsg('Service added to master catalogue.');
      await loadSnapshot();
      onRefreshPublic();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create service.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setError('');
    try {
      await adminSavePlatformSettings(
        {
          defaultCommissionRate: settings.defaultCommissionRate,
          avgTransactionAssumption: settings.avgTransactionAssumption,
          expectedRevenuePerTx: Math.round(settings.avgTransactionAssumption * (settings.defaultCommissionRate / 100)),
          variableCostPerTx: settings.variableCostPerTx,
          monthlyFixedCost: settings.monthlyFixedCost,
          pilotCity: settings.pilotCity,
          cancellationWindowHours: settings.cancellationWindowHours,
          updatedBy: account.uid,
        },
        account.uid
      );
      setStatusMsg('Platform financial & operational settings saved.');
      await loadSnapshot();
      onRefreshPublic();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  const openSupportDrawer = async (tkt: SupportTicket) => {
    setActiveTicket(tkt);
    const msgs = await fetchTicketMessages(tkt.ticketId, true);
    setTicketMsgs(msgs);
  };

  const handleAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyText.trim()) return;
    await postSupportMessage({
      ticket: activeTicket,
      senderUid: account.uid,
      senderRole: 'super_admin',
      senderName: account.displayName,
      body: replyText.trim(),
      isInternalNote,
    });
    setReplyText('');
    await openSupportDrawer(activeTicket);
  };

  const navItems: Array<{ id: AdminSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'verification', label: `Partner Verification (${kpis.pendingApps})`, icon: ShieldCheck },
    { id: 'garages', label: 'Garage Management', icon: Building2 },
    { id: 'customers', label: 'Users & Roles', icon: Users },
    { id: 'bookings', label: 'Bookings', icon: Calendar },
    { id: 'services', label: 'Service Catalogue', icon: Wrench },
    { id: 'finance', label: 'Revenue & Financials', icon: BarChart3 },
    { id: 'settlements', label: 'Partner Settlements', icon: IndianRupee },
    { id: 'reviews', label: 'Reviews Moderation', icon: ShieldCheck },
    { id: 'support', label: 'Customer Support', icon: MessageSquare },
    { id: 'audit', label: 'Audit Logs', icon: ScrollText },
    { id: 'settings', label: 'Commission & Settings', icon: Settings },
  ];

  // Simple SVG bar ratio for Gross vs Commission vs Surplus
  const maxBar = Math.max(kpis.grossBookingValue, kpis.fixedCost, 1);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar */}
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-3 h-fit space-y-1">
          <div className="px-3 py-2 text-xs font-bold text-slate-500">Super Admin Command Centre</div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Main Workspace */}
        <main className="lg:col-span-9 space-y-6 min-w-0">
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

          {loading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">Loading live Firestore metrics...</div>
          ) : (
            <>
              {/* 1. Overview */}
              {section === 'overview' && (
                <div className="space-y-6">
                  {services.length === 0 && (
                    <div className="p-5 bg-blue-50 border border-blue-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="text-sm text-blue-950">
                        <strong>First-Run Setup:</strong> Initialize the 12 official automotive service categories and venture financial defaults in Firestore.
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleBootstrapCatalogue()}
                        className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Initialize Master Catalogue
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                    {[
                      { label: 'Total Customers', value: String(kpis.customers) },
                      { label: 'Registered Vehicles', value: String(kpis.vehicles) },
                      { label: 'Verified / Total Garages', value: `${kpis.verifiedGarages} / ${kpis.totalGarages}` },
                      { label: 'Pending Partner Apps', value: String(kpis.pendingApps) },
                      { label: 'Total Bookings', value: String(kpis.totalBookings) },
                      { label: 'Completed / Cancelled', value: `${kpis.completedBookings} / ${kpis.cancelledBookings}` },
                      { label: 'Gross Booking Value', value: formatINR(kpis.grossBookingValue) },
                      { label: 'Platform Commission Rev', value: formatINR(kpis.platformCommissionRevenue) },
                      { label: 'Outstanding Settlements', value: formatINR(kpis.outstandingSettlements) },
                      { label: 'Monthly Fixed Cost', value: formatINR(kpis.fixedCost) },
                      { label: 'Variable Costs (Est.)', value: formatINR(kpis.totalVariableCosts) },
                      { label: 'Net Operating Surplus', value: formatINR(kpis.netOperatingSurplus) },
                    ].map((card) => (
                      <div key={card.label} className="bg-white border border-slate-200 rounded-xl p-4">
                        <div className="text-xs text-slate-500">{card.label}</div>
                        <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">{card.value}</div>
                      </div>
                    ))}
                  </div>

                  {/* Clean SVG Financial Breakdown Chart */}
                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h2 className="text-base font-bold text-slate-900 mb-1">Unit Economics &amp; Revenue Separation</h2>
                    <p className="text-xs text-slate-500 mb-4">
                      Calculated strictly from real Firestore settlements. Gross Booking Value is tracked separately from Platform Commission Revenue ({settings?.defaultCommissionRate ?? 10}%).
                    </p>
                    <svg viewBox="0 0 600 150" className="w-full h-36" role="img" aria-label="Financial breakdown bar chart">
                      {[
                        { label: 'Gross Booking Value', val: kpis.grossBookingValue, color: '#0F172A', y: 12 },
                        { label: 'Garage Payable', val: kpis.totalGaragePayable, color: '#334155', y: 46 },
                        { label: 'Platform Commission', val: kpis.platformCommissionRevenue, color: '#1D4ED8', y: 80 },
                        { label: 'Monthly Fixed Cost', val: kpis.fixedCost, color: '#D97706', y: 114 },
                      ].map((bar) => {
                        const width = Math.max(4, Math.round((bar.val / maxBar) * 340));
                        return (
                          <g key={bar.label}>
                            <text x="0" y={bar.y + 15} className="fill-slate-600 text-[11px] font-sans">{bar.label}</text>
                            <rect x="160" y={bar.y} width={width} height="20" rx="4" fill={bar.color} />
                            <text x={170 + width} y={bar.y + 15} className="fill-slate-900 text-[11px] font-mono">
                              {formatINR(bar.val)}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>
              )}

              {/* 2 & 3. Partner Verification & Garage Management */}
              {(section === 'verification' || section === 'garages') && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="p-5 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-lg font-bold text-slate-900">
                      {section === 'verification' ? 'Partner Verification Queue' : 'All Registered Garages'}
                    </h2>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {garages
                      .filter((g) => section === 'garages' || g.verificationStatus !== 'Approved')
                      .map((g) => (
                        <div key={g.garageId} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <div className="text-xs font-semibold text-blue-700">{g.verificationStatus}</div>
                            <h3 className="text-base font-bold text-slate-900">{g.name}</h3>
                            <p className="text-xs text-slate-600">{g.address}, {g.locality}, {g.city} · Capacity: {g.dailyCapacity}</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {(['Under Review', 'Approved', 'Rejected', 'Suspended'] as VerificationStatus[]).map((st) => (
                              <button
                                key={st}
                                type="button"
                                disabled={g.verificationStatus === st}
                                onClick={() => void handleGarageStatus(g, st)}
                                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer disabled:opacity-40 ${
                                  st === 'Approved'
                                    ? 'bg-emerald-700 text-white border-emerald-700'
                                    : st === 'Rejected' || st === 'Suspended'
                                      ? 'bg-white text-red-700 border-red-300'
                                      : 'bg-white text-slate-700 border-slate-300'
                                }`}
                              >
                                {st}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    {garages.filter((g) => section === 'garages' || g.verificationStatus !== 'Approved').length === 0 && (
                      <div className="p-8 text-sm text-slate-500 text-center">No garages in this view.</div>
                    )}
                  </div>
                </div>
              )}

              {/* 4. Customers & Roles */}
              {section === 'customers' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="p-5 border-b border-slate-200 font-bold text-slate-900">User &amp; Role Management</div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">User</th>
                          <th className="py-3 px-4">Role</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {users.map((u) => (
                          <tr key={u.uid}>
                            <td className="py-3 px-4">
                              <div className="font-semibold text-slate-900">{u.displayName}</div>
                              <div className="text-xs text-slate-500">{u.email}</div>
                            </td>
                            <td className="py-3 px-4 font-mono text-xs">{u.role}</td>
                            <td className="py-3 px-4 text-xs">{u.status}</td>
                            <td className="py-3 px-4 text-right">
                              <select
                                value={u.role}
                                onChange={(e) =>
                                  void adminUpdateUserRole({
                                    targetUser: u,
                                    newRole: e.target.value as UserRole,
                                    garageId: u.garageId,
                                    status: u.status,
                                    adminUid: account.uid,
                                  }).then(loadSnapshot)
                                }
                                className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              >
                                <option value="customer">customer</option>
                                <option value="garage_partner">garage_partner</option>
                                <option value="mechanic_staff">mechanic_staff</option>
                                <option value="super_admin">super_admin</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 5. Bookings */}
              {section === 'bookings' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="p-5 border-b border-slate-200 font-bold text-slate-900">Platform Booking Ledger</div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Booking</th>
                          <th className="py-3 px-4">Customer &amp; Vehicle</th>
                          <th className="py-3 px-4">Workshop</th>
                          <th className="py-3 px-4">Stage</th>
                          <th className="py-3 px-4 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bookings.map((b) => (
                          <tr key={b.bookingId}>
                            <td className="py-3 px-4 font-mono text-xs">{b.bookingId}</td>
                            <td className="py-3 px-4 text-xs">{b.customerName} · {b.vehicleReg}</td>
                            <td className="py-3 px-4 text-xs">{b.garageName}</td>
                            <td className="py-3 px-4 text-xs font-semibold text-blue-700">{b.status}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums">
                              {formatINR(b.finalBillAmount || b.revisedEstimateTotal || b.originalEstimateTotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 6. Service Catalogue */}
              {section === 'services' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
                    <h2 className="text-base font-bold text-slate-900 mb-4">Add Master Service</h2>
                    <form onSubmit={handleCreateService} className="space-y-3">
                      <input type="text" required value={svcName} onChange={(e) => setSvcName(e.target.value)} placeholder="Service Name" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                      <select value={svcCat} onChange={(e) => setSvcCat(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                        {SERVICE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                      <textarea rows={2} required value={svcDesc} onChange={(e) => setSvcDesc(e.target.value)} placeholder="Scope description" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                      <div className="grid grid-cols-2 gap-3">
                        <input type="number" min={0} value={svcPrice} onChange={(e) => setSvcPrice(Number(e.target.value))} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                        <input type="number" min={15} value={svcMins} onChange={(e) => setSvcMins(Number(e.target.value))} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                      </div>
                      <button type="submit" className="w-full py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer">Save Service</button>
                    </form>
                  </div>
                  <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                    <div className="p-5 flex items-center justify-between">
                      <span className="font-bold text-slate-900">Active Catalogue ({services.length})</span>
                      <button type="button" onClick={() => void handleBootstrapCatalogue()} className="text-xs font-semibold text-blue-700 cursor-pointer">
                        Sync 12 Standard Categories
                      </button>
                    </div>
                    {services.map((s) => (
                      <div key={s.serviceId} className="p-4 flex items-center justify-between text-sm">
                        <div>
                          <div className="font-semibold text-slate-900">{s.name}</div>
                          <div className="text-xs text-slate-500">{s.description}</div>
                        </div>
                        <span className="font-mono tabular-nums text-xs font-bold">{formatINR(s.baseBenchmarkPrice)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 7. Revenue & Financial Reports */}
              {section === 'finance' && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">Revenue &amp; Financial Reports</h2>
                      <p className="text-xs text-slate-500">Filter settlements by Daily / Weekly / Monthly window or export authenticated CSV.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void downloadFinancialCsvFromServer(filteredSettlements as unknown as Array<Record<string, unknown>>)}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> Export CSV
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {(['daily', 'weekly', 'monthly', 'all'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setReportPeriod(p)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize cursor-pointer ${
                          reportPeriod === p ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                    <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
                    <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
                    <div className="p-4 border border-slate-200 rounded-lg">
                      <div className="text-xs text-slate-500">Filtered Gross Value</div>
                      <div className="text-lg font-bold font-mono tabular-nums">{formatINR(filteredSettlements.reduce((s, r) => s + r.grossAmount, 0))}</div>
                    </div>
                    <div className="p-4 border border-slate-200 rounded-lg">
                      <div className="text-xs text-slate-500">Platform Commission</div>
                      <div className="text-lg font-bold font-mono tabular-nums text-blue-700">{formatINR(filteredSettlements.reduce((s, r) => s + r.commissionAmount, 0))}</div>
                    </div>
                    <div className="p-4 border border-slate-200 rounded-lg">
                      <div className="text-xs text-slate-500">Garage Payable</div>
                      <div className="text-lg font-bold font-mono tabular-nums">{formatINR(filteredSettlements.reduce((s, r) => s + r.garagePayable, 0))}</div>
                    </div>
                    <div className="p-4 border border-slate-200 rounded-lg">
                      <div className="text-xs text-slate-500">Refunds Recorded</div>
                      <div className="text-lg font-bold font-mono tabular-nums text-red-700">{formatINR(kpis.refundsTotal)}</div>
                    </div>
                  </div>
                </div>
              )}

              {/* 8. Partner Settlements */}
              {section === 'settlements' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="p-5 border-b border-slate-200 font-bold text-slate-900">Partner Payout Settlements</div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Garage / Booking</th>
                          <th className="py-3 px-4 text-right">Gross</th>
                          <th className="py-3 px-4 text-right">Commission</th>
                          <th className="py-3 px-4 text-right">Payable</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {settlements.map((s) => (
                          <tr key={s.settlementId}>
                            <td className="py-3 px-4 text-xs">
                              <div className="font-semibold text-slate-900">{s.garageName}</div>
                              <div className="font-mono text-slate-500">{s.bookingId}</div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(s.grossAmount)}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(s.commissionAmount)}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-bold">{formatINR(s.garagePayable)}</td>
                            <td className="py-3 px-4 text-xs font-semibold">{s.settlementStatus}</td>
                            <td className="py-3 px-4 text-right space-x-2">
                              {s.settlementStatus === 'Pending' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void adminUpdateSettlementStatus({
                                      settlement: s,
                                      status: 'Settled',
                                      referenceNote: `Settled by Super Admin on ${new Date().toISOString().slice(0, 10)}`,
                                      adminUid: account.uid,
                                    }).then(loadSnapshot)
                                  }
                                  className="px-3 py-1 bg-emerald-700 text-white text-xs font-semibold rounded cursor-pointer"
                                >
                                  Mark Settled
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 9. Reviews Moderation */}
              {section === 'reviews' && (
                <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                  <div className="p-5 font-bold text-slate-900">Reviews &amp; Flagged Content Moderation</div>
                  {reviews.map((r) => (
                    <div key={r.reviewId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm">
                      <div>
                        <div className="text-xs text-slate-500">
                          {r.customerName} → {r.garageName} · ★ {r.rating}/5 · Status: <strong>{r.moderationStatus}</strong>
                        </div>
                        <p className="text-slate-800 mt-1">{r.comment}</p>
                        {r.reportReason && <p className="text-xs text-red-700 mt-1">Flag Reason: {r.reportReason}</p>}
                      </div>
                      <div className="flex gap-2 shrink-0">
                        {(['Published', 'Hidden'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => void adminModerateReview(r.reviewId, st, account.uid).then(loadSnapshot)}
                            className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer"
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 10. Customer Support (with Internal Staff Notes) */}
              {section === 'support' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                    <div className="p-5 font-bold text-slate-900">Support Tickets ({tickets.length})</div>
                    {tickets.map((t) => (
                      <div key={t.ticketId} className="p-4 space-y-2">
                        <div className="flex justify-between text-xs font-semibold">
                          <span>{t.subject}</span>
                          <span className="text-blue-700">{t.status}</span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {t.customerName} · {t.category} · Priority: {t.priority}
                          {t.refundRequested ? ` · Refund: ${t.refundStatus}` : ''}
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button type="button" onClick={() => void openSupportDrawer(t)} className="text-xs font-semibold text-blue-700 cursor-pointer">
                            Open Thread
                          </button>
                          <select
                            value={t.status}
                            onChange={(e) =>
                              void adminUpdateSupportTicket({
                                ticket: t,
                                status: e.target.value as SupportTicket['status'],
                                refundStatus: t.refundStatus,
                                adminUid: account.uid,
                              }).then(loadSnapshot)
                            }
                            className="text-xs border border-slate-300 rounded px-2 py-0.5"
                          >
                            {['Open', 'In Progress', 'Resolved', 'Closed'].map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                          {t.refundRequested && (
                            <select
                              value={t.refundStatus}
                              onChange={(e) =>
                                void adminUpdateSupportTicket({
                                  ticket: t,
                                  status: t.status,
                                  refundStatus: e.target.value as SupportTicket['refundStatus'],
                                  adminUid: account.uid,
                                }).then(loadSnapshot)
                              }
                              className="text-xs border border-slate-300 rounded px-2 py-0.5"
                            >
                              {['Requested', 'Approved', 'Settled'].map((rs) => <option key={rs} value={rs}>Refund: {rs}</option>)}
                            </select>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
                    {!activeTicket ? (
                      <p className="text-sm text-slate-500">Select a ticket to view customer messages and internal staff notes.</p>
                    ) : (
                      <div className="space-y-4">
                        <h3 className="font-bold text-slate-900">{activeTicket.subject}</h3>
                        <div className="space-y-2 max-h-64 overflow-y-auto">
                          {ticketMsgs.map((m) => (
                            <div
                              key={m.messageId}
                              className={`p-3 rounded-lg border text-xs ${
                                m.isInternalNote ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-200'
                              }`}
                            >
                              <div className="font-semibold text-slate-900">
                                {m.senderName} {m.isInternalNote ? '(Internal Staff Note — Hidden From Customer)' : ''}
                              </div>
                              <p className="text-slate-700 mt-1">{m.body}</p>
                            </div>
                          ))}
                        </div>
                        <form onSubmit={handleAdminReply} className="space-y-2">
                          <textarea rows={2} required value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Write reply or internal note..." className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                          <div className="flex items-center justify-between">
                            <label className="inline-flex items-center gap-1.5 text-xs text-amber-900 font-medium">
                              <input type="checkbox" checked={isInternalNote} onChange={(e) => setIsInternalNote(e.target.checked)} />
                              Internal Staff Note Only
                            </label>
                            <button type="submit" className="px-4 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer">
                              Post Message
                            </button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 11. Audit Logs */}
              {section === 'audit' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="p-5 border-b border-slate-200 font-bold text-slate-900">Immutable Administrative Audit Logs</div>
                  <div className="divide-y divide-slate-100">
                    {auditLogs.map((log) => (
                      <div key={log.logId} className="p-4 flex items-start justify-between gap-4 text-xs">
                        <div>
                          <div className="font-mono font-bold text-slate-900">{log.action} · {log.targetCollection}/{log.targetId}</div>
                          <div className="text-slate-600 mt-0.5">{log.summary}</div>
                        </div>
                        <span className="font-mono text-slate-400 shrink-0">{formatTimestamp(log.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 12. Commission & System Settings */}
              {section === 'settings' && settings && (
                <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <h2 className="text-lg font-bold text-slate-900">Commission &amp; Venture Financial Assumptions</h2>
                  <p className="text-xs text-slate-600">
                    Initial venture defaults: ₹3,000 avg transaction, 10% platform commission (~₹300 revenue/tx), ₹76 variable cost/tx, ₹30,000 monthly fixed cost.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Platform Commission Rate (%)</label>
                      <input type="number" step="0.5" min={0} max={50} value={settings.defaultCommissionRate} onChange={(e) => setSettings({ ...settings, defaultCommissionRate: Number(e.target.value) })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Avg Transaction Assumption (INR)</label>
                      <input type="number" min={0} value={settings.avgTransactionAssumption} onChange={(e) => setSettings({ ...settings, avgTransactionAssumption: Number(e.target.value) })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Variable Cost per Transaction (INR)</label>
                      <input type="number" min={0} value={settings.variableCostPerTx} onChange={(e) => setSettings({ ...settings, variableCostPerTx: Number(e.target.value) })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Monthly Fixed Cost (INR)</label>
                      <input type="number" min={0} value={settings.monthlyFixedCost} onChange={(e) => setSettings({ ...settings, monthlyFixedCost: Number(e.target.value) })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Pilot City</label>
                      <select value={settings.pilotCity} onChange={(e) => setSettings({ ...settings, pilotCity: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                        {SUPPORTED_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Cancellation Window (Hours Before Slot)</label>
                      <input type="number" min={0} max={72} value={settings.cancellationWindowHours} onChange={(e) => setSettings({ ...settings, cancellationWindowHours: Number(e.target.value) })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                    </div>
                  </div>
                  <button type="submit" className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg cursor-pointer">
                    Save Platform Settings
                  </button>
                </form>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
