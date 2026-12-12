import React, { useMemo, useState } from 'react';
import {
  Search,
  ShieldCheck,
  MapPin,
  Star,
  Clock,
  ChevronDown,
  ChevronUp,
  Wrench,
  CheckCircle2,
  Flag,
  X,
  ArrowRight,
  PhoneCall,
} from 'lucide-react';
import { Garage, Review, ServiceItem, ServicePrice } from '../lib/types';
import {
  CITY_LOCALITIES,
  SERVICE_CATEGORIES,
  SUPPORTED_CITIES,
  TIME_SLOTS,
  VEHICLE_MAKES_MODELS,
  WORKSHOP_IMAGES,
} from '../lib/constants';
import { formatINR, formatTimestamp } from '../lib/validation';
import { useAuth } from '../context/AuthContext';
import { reportReview } from '../services/firestoreService';

interface MarketplaceHomeProps {
  garages: Garage[];
  services: ServiceItem[];
  servicePrices: ServicePrice[];
  reviews: Review[];
  loading: boolean;
  onSelectBooking: (garage: Garage, price: ServicePrice) => void;
  onGoPartnerApply: () => void;
  onOpenAuth: () => void;
  onRefreshPublic: () => void;
}

const FAQS = [
  {
    q: 'Are the prices shown on AutoCare Connect final?',
    a: 'All upfront prices are itemized repair estimates (labour, spare parts, consumables, and tax). After vehicle check-in and physical inspection, if additional repairs are required, the workshop submits a revised estimate for your explicit approval before proceeding.',
  },
  {
    q: 'Which cities are currently live?',
    a: 'AutoCare Connect is launching in Sambalpur, Odisha (covering Ainthapali, Budharaja, Dhanupali, Bareipali, Modipara, Khetrajpur, Burla, and Hirakud), with expansion configured for Bhubaneswar, Cuttack, and Rourkela.',
  },
  {
    q: 'How are garages verified on the platform?',
    a: 'Every workshop submits business registration, owner identity, GST/compliance records, and workshop capacity for manual review by the AutoCare Connect team. Unverified workshops never appear in verified marketplace listings.',
  },
  {
    q: 'Can I track my vehicle service history and invoices?',
    a: 'Yes. Every completed appointment automatically updates your vehicle service log with parts replaced, mechanic notes, final invoice breakdown, and next recommended service date.',
  },
];

export function MarketplaceHome({
  garages,
  services,
  servicePrices,
  reviews,
  loading,
  onSelectBooking,
  onGoPartnerApply,
  onOpenAuth,
  onRefreshPublic,
}: MarketplaceHomeProps) {
  const { account } = useAuth();
  const [city, setCity] = useState<string>('Sambalpur');
  const [locality, setLocality] = useState<string>('All');
  const [brand, setBrand] = useState<string>('All');
  const [model, setModel] = useState<string>('All');
  const [category, setCategory] = useState<string>('All');
  const [maxPrice, setMaxPrice] = useState<number>(15000);
  const [minRating, setMinRating] = useState<number>(0);
  const [slotFilter, setSlotFilter] = useState<string>('All');
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(true);
  const [searchText, setSearchText] = useState<string>('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [activeGarage, setActiveGarage] = useState<Garage | null>(null);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState<string>('');
  const [contactMsg, setContactMsg] = useState('');

  const localities = city === 'All' ? [] : CITY_LOCALITIES[city] || [];
  const models = brand === 'All' ? [] : VEHICLE_MAKES_MODELS[brand] || [];

  const reviewStatsByGarage = useMemo(() => {
    const map = new Map<string, { count: number; avg: number; items: Review[] }>();
    for (const r of reviews) {
      const existing = map.get(r.garageId) || { count: 0, avg: 0, items: [] };
      existing.items.push(r);
      existing.count += 1;
      map.set(r.garageId, existing);
    }
    for (const [k, v] of map.entries()) {
      const sum = v.items.reduce((acc, item) => acc + item.rating, 0);
      v.avg = v.count > 0 ? Math.round((sum / v.count) * 10) / 10 : 0;
      map.set(k, v);
    }
    return map;
  }, [reviews]);

  const approvedGaragesMap = useMemo(() => {
    const m = new Map<string, Garage>();
    for (const g of garages) {
      if (g.verificationStatus === 'Approved' && !g.isDeleted) {
        m.set(g.garageId, g);
      }
    }
    return m;
  }, [garages]);

  const filteredGarages = useMemo(() => {
    return garages.filter((g) => {
      if (verifiedOnly && g.verificationStatus !== 'Approved') return false;
      if (city !== 'All' && g.city.toLowerCase() !== city.toLowerCase()) return false;
      if (locality !== 'All' && g.locality.toLowerCase() !== locality.toLowerCase()) return false;
      if (brand !== 'All' && !g.supportedBrands.some((b) => b.toLowerCase() === brand.toLowerCase() || b === 'All Brands')) return false;
      if (category !== 'All' && !g.serviceCategories.includes(category)) return false;
      if (slotFilter !== 'All' && !g.availableSlots.includes(slotFilter)) return false;
      const stats = reviewStatsByGarage.get(g.garageId);
      const effectiveRating = stats ? stats.avg : g.ratingAvg;
      if (minRating > 0 && effectiveRating < minRating) return false;
      if (searchText.trim()) {
        const q = searchText.trim().toLowerCase();
        const matches =
          g.name.toLowerCase().includes(q) ||
          g.locality.toLowerCase().includes(q) ||
          g.city.toLowerCase().includes(q) ||
          g.serviceCategories.some((c) => c.toLowerCase().includes(q));
        if (!matches) return false;
      }
      return true;
    });
  }, [garages, verifiedOnly, city, locality, brand, category, slotFilter, minRating, searchText, reviewStatsByGarage]);

  const comparisonRows = useMemo(() => {
    const filteredGarageIds = new Set(filteredGarages.map((g) => g.garageId));
    return servicePrices
      .filter((p) => {
        const g = approvedGaragesMap.get(p.garageId);
        if (!g) return false;
        if (!filteredGarageIds.has(p.garageId)) return false;
        if (category !== 'All' && p.category !== category) return false;
        if (p.totalEstimate > maxPrice) return false;
        return true;
      })
      .sort((a, b) => a.totalEstimate - b.totalEstimate);
  }, [servicePrices, approvedGaragesMap, filteredGarages, category, maxPrice]);

  const displayServices = useMemo(() => {
    if (services.length > 0) return services;
    return SERVICE_CATEGORIES.map((cat) => ({
      serviceId: `cat_${cat.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      name: cat,
      category: cat,
      description: 'Verified workshop inspection, transparent upfront estimate, and digital service record.',
      baseBenchmarkPrice: 0,
      estimatedDurationMinutes: 120,
      isActive: true,
    }));
  }, [services]);

  const handleReportSubmit = async (reviewId: string) => {
    if (!account) {
      onOpenAuth();
      return;
    }
    if (!reportReason.trim()) return;
    await reportReview(reviewId, reportReason.trim());
    setReportTargetId(null);
    setReportReason('');
    onRefreshPublic();
  };

  return (
    <div className="bg-slate-50 text-slate-900">
      {/* 1. Hero Section */}
      <section className="bg-slate-950 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-sm font-medium text-blue-300 mb-3">
              Sambalpur, Odisha · Verified Multi-Brand Car Care Marketplace
            </p>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight text-white [text-wrap:balance] mb-5">
              Trusted Car Service. Transparent Pricing. Easy Booking.
            </h1>
            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl mb-8">
              Compare upfront labour and parts estimates across verified workshops in Sambalpur, book guaranteed time slots, approve inspection revisions before work starts, and maintain a permanent digital service log.
            </p>

            <div className="flex flex-wrap items-center gap-4">
              <a
                href="#discover-garages"
                className="inline-flex items-center gap-2 px-6 py-3 bg-blue-700 hover:bg-blue-600 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Explore Verified Garages
                <ArrowRight className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={onGoPartnerApply}
                className="inline-flex items-center gap-2 px-5 py-3 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Register Your Workshop
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative h-72 sm:h-80 lg:h-full min-h-[300px] rounded-xl overflow-hidden border border-slate-800 bg-slate-900">
              <img
                src={WORKSHOP_IMAGES.hero}
                alt="Service advisor and mechanic inspecting a vehicle engine bay with a digital checklist"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 text-xs text-slate-200 flex items-center justify-between gap-4">
                <span>100% Estimate Approval Before Extra Work</span>
                <span className="font-mono tabular-nums text-emerald-300">Digital Records</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Search & Multi-Parameter Discovery Filter Bar */}
      <section id="discover-garages" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-6 relative z-10">
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">City</label>
              <select
                value={city}
                onChange={(e) => {
                  setCity(e.target.value);
                  setLocality('All');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-700"
              >
                <option value="All">All Odisha Cities</option>
                {SUPPORTED_CITIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Locality</label>
              <select
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                disabled={city === 'All'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
              >
                <option value="All">All Localities</option>
                {localities.map((loc) => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Vehicle Brand &amp; Model</label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={brand}
                  onChange={(e) => {
                    setBrand(e.target.value);
                    setModel('All');
                  }}
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-700"
                >
                  <option value="All">Brand</option>
                  {Object.keys(VEHICLE_MAKES_MODELS).map((mk) => (
                    <option key={mk} value={mk}>{mk}</option>
                  ))}
                </select>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  disabled={brand === 'All'}
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
                >
                  <option value="All">Model</option>
                  {models.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Service Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-700"
              >
                <option value="All">All 12 Services</option>
                {SERVICE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end pt-3 border-t border-slate-100">
            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Search Workshop or Area</label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search garage name, Ainthapali, AC repair..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Max Estimate (<span className="font-mono tabular-nums">{formatINR(maxPrice)}</span>)
              </label>
              <input
                type="range"
                min={500}
                max={25000}
                step={500}
                value={maxPrice}
                onChange={(e) => setMaxPrice(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Appointment Slot &amp; Rating</label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={slotFilter}
                  onChange={(e) => setSlotFilter(e.target.value)}
                  className="px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="All">Any Slot</option>
                  {TIME_SLOTS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <select
                  value={minRating}
                  onChange={(e) => setMinRating(Number(e.target.value))}
                  className="px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value={0}>Any Rating</option>
                  <option value={4}>4.0+ Stars</option>
                  <option value={4.5}>4.5+ Stars</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => setVerifiedOnly(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                Verified only
              </label>
              <button
                type="button"
                onClick={() => {
                  setCity('Sambalpur');
                  setLocality('All');
                  setBrand('All');
                  setModel('All');
                  setCategory('All');
                  setMaxPrice(15000);
                  setMinRating(0);
                  setSlotFilter('All');
                  setSearchText('');
                }}
                className="text-xs font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Featured Verified Garages */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">Verified Service Centres</h2>
            <p className="text-sm text-slate-600 mt-1">
              Showing approved workshops in {city === 'All' ? 'Odisha' : city}
              {brand !== 'All' ? ` servicing ${brand}${model !== 'All' ? ` ${model}` : ''}` : ''}.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {filteredGarages.length} workshop{filteredGarages.length === 1 ? '' : 's'} matched
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div key={n} className="bg-white border border-slate-200 rounded-xl p-5 animate-pulse space-y-4">
                <div className="h-44 bg-slate-200 rounded-lg" />
                <div className="h-5 bg-slate-200 rounded w-2/3" />
                <div className="h-4 bg-slate-100 rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : filteredGarages.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <Wrench className="w-10 h-10 text-slate-400 mx-auto mb-3" />
            <h3 className="text-lg font-semibold text-slate-900 mb-1">No verified workshops match these filters yet</h3>
            <p className="text-sm text-slate-600 max-w-lg mx-auto mb-5">
              Only workshops approved by AutoCare Connect verification appear here. You can broaden your locality filter or register a workshop in {city === 'All' ? 'Sambalpur' : city}.
            </p>
            <button
              type="button"
              onClick={onGoPartnerApply}
              className="px-4 py-2 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 transition-colors cursor-pointer"
            >
              Register a Workshop
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredGarages.map((garage, idx) => {
              const stats = reviewStatsByGarage.get(garage.garageId);
              const avgRating = stats ? stats.avg : garage.ratingAvg;
              const revCount = stats ? stats.count : garage.reviewCount;
              const garagePrices = comparisonRows.filter((p) => p.garageId === garage.garageId);
              const lowestPrice = garagePrices[0];
              const fallbackImg = idx % 2 === 0 ? WORKSHOP_IMAGES.bay : WORKSHOP_IMAGES.detailing;

              return (
                <article
                  key={garage.garageId}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="h-44 bg-slate-100 overflow-hidden relative">
                      <img
                        src={garage.coverImage || fallbackImg}
                        alt={`${garage.name} workshop in ${garage.locality}, ${garage.city}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-5">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1.5">
                        {garage.verificationStatus === 'Approved' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <ShieldCheck className="w-3.5 h-3.5" /> Verified Partner
                          </span>
                        ) : (
                          <span>Verification {garage.verificationStatus}</span>
                        )}
                        <span className="font-mono tabular-nums text-slate-700 inline-flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                          {revCount > 0 ? `${avgRating} (${revCount})` : 'New'}
                        </span>
                      </div>

                      <h3 className="text-lg font-bold text-slate-900 leading-snug">{garage.name}</h3>
                      <p className="text-xs text-slate-600 mt-1 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{garage.locality}, {garage.city} · {garage.operatingHours}</span>
                      </p>

                      <p className="text-xs text-slate-500 mt-3 leading-relaxed">
                        {garage.serviceCategories.slice(0, 4).join(' · ')}
                        {garage.serviceCategories.length > 4 ? ` +${garage.serviceCategories.length - 4} more` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between gap-3">
                    <div>
                      <span className="block text-xs text-slate-500">
                        {lowestPrice ? `Est. from (${lowestPrice.serviceName})` : 'Workshop services'}
                      </span>
                      <span className="text-base font-bold font-mono tabular-nums text-slate-900">
                        {lowestPrice ? formatINR(lowestPrice.totalEstimate) : 'View Catalogue'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveGarage(garage)}
                        className="px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Details
                      </button>
                      {lowestPrice && (
                        <button
                          type="button"
                          onClick={() => onSelectBooking(garage, lowestPrice)}
                          className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Book
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Transparent Service Price Comparison */}
      <section id="price-compare" className="bg-white border-y border-slate-200 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">Transparent Service Price Comparison</h2>
            <p className="text-sm text-slate-600 mt-1">
              Side-by-side itemized estimates from verified workshops. Every figure below is an initial estimate; final billing requires physical inspection and your approval.
            </p>
          </div>

          {comparisonRows.length === 0 ? (
            <div className="border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
              No published service price estimates match the current filter criteria. Adjust your category or max price slider, or await verified partner price lists.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Workshop</th>
                    <th className="py-3 px-4">Service &amp; Segment</th>
                    <th className="py-3 px-4 text-right">Est. Labour</th>
                    <th className="py-3 px-4 text-right">Est. Parts</th>
                    <th className="py-3 px-4 text-right">Addl. + Tax</th>
                    <th className="py-3 px-4 text-right">Total Estimate</th>
                    <th className="py-3 px-4">Duration &amp; Warranty</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {comparisonRows.map((row) => {
                    const g = approvedGaragesMap.get(row.garageId);
                    if (!g) return null;
                    const stats = reviewStatsByGarage.get(g.garageId);
                    const rating = stats ? stats.avg : g.ratingAvg;
                    const subtotal = row.labourCharge + row.partsEstimate + row.additionalCharges;
                    const taxAmt = Math.round(subtotal * (row.taxPercent / 100));

                    return (
                      <tr key={row.priceId} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{g.name}</div>
                          <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                            <span>Verified · {g.locality}</span>
                            {rating > 0 && <span className="font-mono tabular-nums">· ★ {rating}</span>}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-slate-900">{row.serviceName}</div>
                          <div className="text-xs text-slate-500">{row.vehicleSegment} · Estimate Only</div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatINR(row.labourCharge)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatINR(row.partsEstimate)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600">
                          {formatINR(row.additionalCharges + taxAmt)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                          {formatINR(row.totalEstimate)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600">
                          <div className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {row.durationMinutes} mins</div>
                          {row.warrantyText && <div className="text-slate-500 mt-0.5">{row.warrantyText}</div>}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onSelectBooking(g, row)}
                            className="px-3.5 py-2 bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Book Slot
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* 5. Popular Services (12 Categories) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="mb-8">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">All 12 Automotive Service Categories</h2>
          <p className="text-sm text-slate-600 mt-1">Select any category to filter verified garages and upfront estimates.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {displayServices.map((svc, idx) => (
            <button
              key={svc.serviceId}
              type="button"
              onClick={() => {
                setCategory(svc.category);
                document.getElementById('price-compare')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className={`text-left p-5 rounded-xl border transition-colors cursor-pointer ${
                category === svc.category
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-900 border-slate-200 hover:border-blue-700'
              }`}
            >
              <div className={`text-xs font-mono tabular-nums mb-2 ${category === svc.category ? 'text-blue-300' : 'text-slate-400'}`}>
                {String(idx + 1).padStart(2, '0')}.
              </div>
              <div className="font-semibold text-base mb-1.5">{svc.name}</div>
              <p className={`text-xs leading-relaxed ${category === svc.category ? 'text-slate-300' : 'text-slate-600'}`}>
                {svc.description}
              </p>
              {svc.baseBenchmarkPrice > 0 && (
                <div className={`mt-3 text-xs font-mono tabular-nums ${category === svc.category ? 'text-emerald-300' : 'text-blue-700'}`}>
                  Benchmark ~ {formatINR(svc.baseBenchmarkPrice)}
                </div>
              )}
            </button>
          ))}
        </div>
      </section>

      {/* 6. Why Choose AutoCare Connect & How It Works */}
      <section className="bg-slate-900 text-white py-14 border-y border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5">
            <h2 className="text-2xl sm:text-3xl font-bold mb-4">Why Car Owners Choose AutoCare Connect</h2>
            <p className="text-sm text-slate-300 leading-relaxed mb-6">
              Built for working professionals, families, and first-time car owners maintaining 2–8 year old vehicles without surprise workshop markups.
            </p>
            <ul className="space-y-4 text-sm text-slate-200">
              <li className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <span>Verified multi-brand workshops with documented capacity and GST/business registration checks.</span>
              </li>
              <li className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <span>Mandatory customer approval for any revised repair estimate after vehicle inspection.</span>
              </li>
              <li className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <span>Permanent digital service log per vehicle registration number with itemized invoices.</span>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              { step: '01. Compare Estimates', body: 'Filter by Sambalpur locality, car brand, and service category to review itemized labour and parts estimates.' },
              { step: '02. Reserve Time Slot', body: 'Book your vehicle for a confirmed 2-hour check-in window with duplicate-slot protection.' },
              { step: '03. Inspect & Approve', body: 'Track check-in, diagnostic inspection, and approve any revised work before a single extra rupee is billed.' },
              { step: '04. Collect & Keep Records', body: 'Confirm collection, download your final invoice, leave a verified review, and store permanent vehicle history.' },
            ].map((item) => (
              <div key={item.step} className="p-5 rounded-xl bg-slate-800/70 border border-slate-700">
                <h3 className="text-base font-semibold text-white mb-2">{item.step}</h3>
                <p className="text-xs text-slate-300 leading-relaxed">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. Verified Customer Reviews */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">Verified Customer Reviews</h2>
            <p className="text-sm text-slate-600 mt-1">
              Reviews can only be submitted after confirmed completion of a real booked service.
            </p>
          </div>
        </div>

        {reviews.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
            No verified customer reviews have been published yet. Complete a booked service in your Customer Account to submit the first verified review.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {reviews.slice(0, 6).map((rev) => (
              <div key={rev.reviewId} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                    <span className="font-semibold text-emerald-700 inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" /> Verified Booking
                    </span>
                    <span className="font-mono tabular-nums text-slate-700">★ {rev.rating}/5</span>
                  </div>
                  <p className="text-sm text-slate-800 leading-relaxed mb-3">"{rev.comment}"</p>
                  {rev.garageResponse && (
                    <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
                      <span className="font-semibold text-slate-900">Workshop Reply: </span>
                      {rev.garageResponse}
                    </div>
                  )}
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>{rev.customerName} · {rev.garageName}</span>
                  <button
                    type="button"
                    onClick={() => setReportTargetId(rev.reviewId)}
                    className="inline-flex items-center gap-1 hover:text-red-700 cursor-pointer"
                  >
                    <Flag className="w-3 h-3" /> Report
                  </button>
                </div>

                {reportTargetId === rev.reviewId && (
                  <div className="mt-3 pt-3 border-t border-slate-200 space-y-2">
                    <input
                      type="text"
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      placeholder="Reason for reporting review..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                    />
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setReportTargetId(null)} className="text-xs text-slate-500">Cancel</button>
                      <button type="button" onClick={() => void handleReportSubmit(rev.reviewId)} className="text-xs font-semibold text-red-700">Submit Report</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 8. Partner Registration Banner + FAQs + Contact */}
      <section className="bg-white border-t border-slate-200 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-7">
            <h2 className="text-2xl font-bold text-slate-900 mb-6">Frequently Asked Questions</h2>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
              {FAQS.map((faq, i) => (
                <div key={faq.q} className="p-4 sm:p-5">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(openFaq === i ? null : i)}
                    className="w-full flex items-center justify-between text-left gap-4 cursor-pointer"
                  >
                    <span className="text-sm font-semibold text-slate-900">{faq.q}</span>
                    {openFaq === i ? <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />}
                  </button>
                  {openFaq === i && <p className="mt-3 text-sm text-slate-600 leading-relaxed">{faq.a}</p>}
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="p-6 rounded-xl bg-slate-950 text-white">
              <h3 className="text-xl font-bold mb-2">Own a Car Workshop in Sambalpur?</h3>
              <p className="text-sm text-slate-300 leading-relaxed mb-5">
                Receive pre-scheduled appointments, manage mechanic job cards, publish transparent rate cards, and track weekly commission settlements.
              </p>
              <button
                type="button"
                onClick={onGoPartnerApply}
                className="px-5 py-2.5 bg-blue-700 hover:bg-blue-600 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Apply as Garage Partner
              </button>
            </div>

            <div className="p-6 rounded-xl border border-slate-200 bg-slate-50">
              <h3 className="text-base font-bold text-slate-900 mb-2 inline-flex items-center gap-2">
                <PhoneCall className="w-4 h-4 text-blue-700" /> Customer Care &amp; Pilot Support
              </h3>
              <p className="text-xs text-slate-600 mb-4">
                Sambalpur Operations Desk · Mon–Sun 08:30–20:00 IST · support@autocareconnect.in
              </p>
              {contactMsg ? (
                <p className="text-xs text-emerald-700 font-medium">{contactMsg}</p>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Have a question? Sign in to open a ticket or call desk"
                    readOnly
                    className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!account) {
                        onOpenAuth();
                      } else {
                        setContactMsg('Use My Account -> Support & Profile to open a tracked support ticket.');
                      }
                    }}
                    className="px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Open Support
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-slate-950 text-slate-400 border-t border-slate-800 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <span>AutoCare Connect · Sambalpur, Odisha Pilot Marketplace</span>
          <span>Trusted Car Service · Transparent Pricing · Easy Booking</span>
        </div>
      </footer>

      {/* Garage Details Drawer Modal */}
      {activeGarage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8 relative my-8">
            <button
              type="button"
              onClick={() => setActiveGarage(null)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 mb-1">
              <ShieldCheck className="w-4 h-4" />
              <span>{activeGarage.verificationStatus === 'Approved' ? 'Verified Workshop' : activeGarage.verificationStatus}</span>
            </div>
            <h3 className="text-2xl font-bold text-slate-900">{activeGarage.name}</h3>
            <p className="text-sm text-slate-600 mt-1">
              {activeGarage.address} · {activeGarage.locality}, {activeGarage.city}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Hours: {activeGarage.operatingHours} · Daily Capacity: {activeGarage.dailyCapacity} bays · Supported Brands: {activeGarage.supportedBrands.join(', ')}
            </p>

            <div className="mt-6">
              <h4 className="text-sm font-bold text-slate-900 mb-3">Published Service Estimates</h4>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {servicePrices.filter((p) => p.garageId === activeGarage.garageId).length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">No service price entries published yet.</p>
                ) : (
                  servicePrices
                    .filter((p) => p.garageId === activeGarage.garageId)
                    .map((p) => (
                      <div key={p.priceId} className="p-3.5 flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-slate-900">{p.serviceName} ({p.vehicleSegment})</div>
                          <div className="text-xs text-slate-500">
                            Labour {formatINR(p.labourCharge)} · Parts {formatINR(p.partsEstimate)} · {p.durationMinutes} mins
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                            {formatINR(p.totalEstimate)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const g = activeGarage;
                              setActiveGarage(null);
                              onSelectBooking(g, p);
                            }}
                            className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Book
                          </button>
                        </div>
                      </div>
                    ))
                )}
              </div>
            </div>

            <div className="mt-6">
              <h4 className="text-sm font-bold text-slate-900 mb-3">Verified Customer Reviews</h4>
              {(reviewStatsByGarage.get(activeGarage.garageId)?.items || []).length === 0 ? (
                <p className="text-xs text-slate-500">No reviews yet for this workshop.</p>
              ) : (
                <div className="space-y-3 max-h-56 overflow-y-auto">
                  {(reviewStatsByGarage.get(activeGarage.garageId)?.items || []).map((r) => (
                    <div key={r.reviewId} className="p-3 border border-slate-200 rounded-lg text-xs">
                      <div className="flex justify-between font-semibold text-slate-900 mb-1">
                        <span>{r.customerName}</span>
                        <span className="font-mono">★ {r.rating}/5</span>
                      </div>
                      <p className="text-slate-700">{r.comment}</p>
                      <div className="text-slate-400 mt-1">{formatTimestamp(r.createdAt)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
