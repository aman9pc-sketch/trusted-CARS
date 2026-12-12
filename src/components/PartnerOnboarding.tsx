import React, { useState } from 'react';
import { ShieldCheck, AlertCircle, CheckCircle2 } from 'lucide-react';
import {
  CITY_LOCALITIES,
  SERVICE_CATEGORIES,
  SUPPORTED_CITIES,
  TIME_SLOTS,
  VEHICLE_MAKES_MODELS,
} from '../lib/constants';
import { isValidPhone } from '../lib/validation';
import { useAuth } from '../context/AuthContext';
import { registerGaragePartner } from '../services/firestoreService';

interface PartnerOnboardingProps {
  onOpenAuth: () => void;
  onRegistered: () => void;
}

export function PartnerOnboarding({ onOpenAuth, onRegistered }: PartnerOnboardingProps) {
  const { account, firebaseUser, refreshAccount } = useAuth();
  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState(account?.displayName || '');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState(account?.email || '');
  const [city, setCity] = useState('Sambalpur');
  const [locality, setLocality] = useState('Ainthapali');
  const [address, setAddress] = useState('');
  const [operatingHours, setOperatingHours] = useState('09:00 AM - 07:30 PM (Mon-Sun)');
  const [dailyCapacity, setDailyCapacity] = useState(8);
  const [businessRegNumber, setBusinessRegNumber] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [payoutUpi, setPayoutUpi] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>(['General Car Service', 'Brake Service', 'AC Repair']);
  const [selectedBrands, setSelectedBrands] = useState<string[]>(['Maruti Suzuki', 'Hyundai', 'Tata']);
  const [selectedSlots, setSelectedSlots] = useState<string[]>([...TIME_SLOTS]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const toggleItem = (list: string[], setter: (v: string[]) => void, value: string) => {
    if (list.includes(value)) {
      if (list.length > 1) setter(list.filter((i) => i !== value));
    } else {
      setter([...list, value]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!account || !firebaseUser) {
      onOpenAuth();
      return;
    }
    if (!firebaseUser.emailVerified) {
      setError('Please verify your email address before submitting workshop registration.');
      return;
    }
    if (!isValidPhone(contactPhone)) {
      setError('Please enter a valid 10+ digit contact phone number.');
      return;
    }
    setSubmitting(true);
    try {
      await registerGaragePartner({
        user: account,
        name,
        city,
        locality,
        address,
        operatingHours,
        dailyCapacity,
        serviceCategories: selectedCategories,
        supportedBrands: selectedBrands,
        availableSlots: selectedSlots,
        ownerName: ownerName || account.displayName,
        contactPhone,
        contactEmail: contactEmail || account.email,
        businessRegNumber,
        gstNumber,
        payoutUpi,
      });
      await refreshAccount();
      setDone(true);
      onRegistered();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register workshop.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-10">
        <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 mb-2">
          <ShieldCheck className="w-4 h-4" />
          <span>Garage Partner Onboarding · Sambalpur &amp; Odisha Network</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-2">Register Your Automobile Workshop</h1>
        <p className="text-sm text-slate-600 mb-8">
          Applications start in <strong>Pending</strong> status. Only workshops verified and approved by a Super Admin appear in public customer searches and receive bookings.
        </p>

        {done ? (
          <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
            <div className="flex items-center gap-2 text-emerald-800 font-bold">
              <CheckCircle2 className="w-5 h-5" />
              <span>Application Submitted for Verification</span>
            </div>
            <p className="text-sm text-emerald-900">
              Your workshop profile and compliance details have been saved. You can now open your Partner Hub to configure service pricing and workshop staff while Super Admin reviews your application.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            {error && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {!account && (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
                <span className="text-sm text-slate-700">Sign in first to link your workshop to your verified account.</span>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Sign In
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Workshop / Garage Name</label>
                <input type="text" required minLength={3} value={name} onChange={(e) => setName(e.target.value)} placeholder="Maa Samaleswari Auto Care" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Owner / Authorized Signatory</label>
                <input type="text" required minLength={2} value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Suresh Panda" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Phone (Private)</label>
                <input type="tel" required value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="+91 9437XXXXXX" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Email (Private)</label>
                <input type="email" required value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                <select
                  value={city}
                  onChange={(e) => {
                    setCity(e.target.value);
                    setLocality(CITY_LOCALITIES[e.target.value]?.[0] || '');
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {SUPPORTED_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Locality</label>
                <select value={locality} onChange={(e) => setLocality(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                  {(CITY_LOCALITIES[city] || []).map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Workshop Street Address</label>
              <input type="text" required minLength={5} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Plot 42, NH-53, Near Ainthapali Chowk, Sambalpur" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Operating Hours</label>
                <input type="text" required value={operatingHours} onChange={(e) => setOperatingHours(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Daily Bay Capacity</label>
                <input type="number" min={1} max={100} required value={dailyCapacity} onChange={(e) => setDailyCapacity(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">GST / Trade Reg. (Optional)</label>
                <input type="text" value={gstNumber} onChange={(e) => setGstNumber(e.target.value.toUpperCase())} placeholder="21ABCDE1234F1Z5" className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Business Registration / Udyam No.</label>
                <input type="text" value={businessRegNumber} onChange={(e) => setBusinessRegNumber(e.target.value)} placeholder="UDYAM-OD-26-0001234" className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Settlement UPI ID (For Ledger Payouts)</label>
                <input type="text" value={payoutUpi} onChange={(e) => setPayoutUpi(e.target.value)} placeholder="workshop@upi" className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">Service Categories Offered</label>
              <div className="flex flex-wrap gap-2">
                {SERVICE_CATEGORIES.map((cat) => {
                  const active = selectedCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleItem(selectedCategories, setSelectedCategories, cat)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                        active ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">Car Brands Serviced</label>
              <div className="flex flex-wrap gap-2">
                {Object.keys(VEHICLE_MAKES_MODELS).map((b) => {
                  const active = selectedBrands.includes(b);
                  return (
                    <button
                      key={b}
                      type="button"
                      onClick={() => toggleItem(selectedBrands, setSelectedBrands, b)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                        active ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {b}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">Available Appointment Slots</label>
              <div className="flex flex-wrap gap-2">
                {TIME_SLOTS.map((slot) => {
                  const active = selectedSlots.includes(slot);
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => toggleItem(selectedSlots, setSelectedSlots, slot)}
                      className={`px-3 py-1.5 text-xs font-mono rounded-lg border cursor-pointer ${
                        active ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {slot}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-3 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Submitting Application...' : 'Submit Partner Registration'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
