import { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar, AppView } from './components/Navbar';
import { AuthModal } from './components/AuthModal';
import { BookingModal } from './components/BookingModal';
import { MarketplaceHome } from './components/MarketplaceHome';
import { CustomerDashboard } from './components/CustomerDashboard';
import { PartnerOnboarding } from './components/PartnerOnboarding';
import { PartnerDashboard } from './components/PartnerDashboard';
import { StaffWorkbench } from './components/StaffWorkbench';
import { AdminDashboard } from './components/AdminDashboard';
import {
  Booking,
  Garage,
  NotificationItem,
  PlatformSettings,
  Review,
  ServiceItem,
  ServicePrice,
  Vehicle,
} from './lib/types';
import { DEFAULT_PLATFORM_SETTINGS } from './lib/constants';
import {
  fetchActiveServicePrices,
  fetchActiveServices,
  fetchApprovedGarages,
  fetchBookingsForCustomer,
  fetchBookingsForGarageOwner,
  fetchBookingsForStaff,
  fetchCustomerVehicles,
  fetchPlatformSettings,
  fetchPublishedReviews,
  fetchUserNotifications,
} from './services/firestoreService';

function AppShell() {
  const { account, authReady } = useAuth();
  const [view, setView] = useState<AppView>('home');
  const [authOpen, setAuthOpen] = useState(false);

  // Public discovery state
  const [garages, setGarages] = useState<Garage[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [servicePrices, setServicePrices] = useState<ServicePrice[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [settings, setSettings] = useState<PlatformSettings>({
    ...DEFAULT_PLATFORM_SETTINGS,
    updatedBy: 'system',
  });
  const [publicLoading, setPublicLoading] = useState(true);

  // Authenticated state
  const [customerVehicles, setCustomerVehicles] = useState<Vehicle[]>([]);
  const [customerBookings, setCustomerBookings] = useState<Booking[]>([]);
  const [partnerBookings, setPartnerBookings] = useState<Booking[]>([]);
  const [staffBookings, setStaffBookings] = useState<Booking[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Booking modal selection
  const [bookingTarget, setBookingTarget] = useState<{ garage: Garage; price: ServicePrice } | null>(null);

  const loadPublic = useCallback(async () => {
    setPublicLoading(true);
    try {
      const [gList, sList, pList, rList, plat] = await Promise.all([
        fetchApprovedGarages(),
        fetchActiveServices(),
        fetchActiveServicePrices(),
        fetchPublishedReviews(),
        fetchPlatformSettings(),
      ]);
      setGarages(gList);
      setServices(sList);
      setServicePrices(pList);
      setReviews(rList);
      setSettings(plat);
    } catch (err) {
      console.error('Public marketplace fetch error:', err);
    } finally {
      setPublicLoading(false);
    }
  }, []);

  const loadPrivate = useCallback(async () => {
    if (!authReady || !account) {
      setCustomerVehicles([]);
      setCustomerBookings([]);
      setPartnerBookings([]);
      setStaffBookings([]);
      setNotifications([]);
      return;
    }
    try {
      const [vehs, custBks, notifs] = await Promise.all([
        fetchCustomerVehicles(account.uid),
        fetchBookingsForCustomer(account.uid),
        fetchUserNotifications(account.uid),
      ]);
      setCustomerVehicles(vehs);
      setCustomerBookings(custBks);
      setNotifications(notifs);

      if (account.role === 'garage_partner') {
        setPartnerBookings(await fetchBookingsForGarageOwner(account.uid));
      } else {
        setPartnerBookings([]);
      }

      if (account.role === 'mechanic_staff') {
        setStaffBookings(await fetchBookingsForStaff(account.uid));
      } else {
        setStaffBookings([]);
      }
    } catch (err) {
      console.error('Private user data fetch error:', err);
    }
  }, [authReady, account]);

  useEffect(() => {
    void loadPublic();
  }, [loadPublic]);

  useEffect(() => {
    void loadPrivate();
  }, [loadPrivate]);

  // Role route protection fallback
  useEffect(() => {
    if (!authReady) return;
    if (!account && ['customer', 'partner', 'staff', 'admin'].includes(view)) {
      setView('home');
    } else if (account) {
      if (view === 'admin' && account.role !== 'super_admin') setView('customer');
      if (view === 'partner' && account.role !== 'garage_partner') setView('customer');
      if (view === 'staff' && account.role !== 'mechanic_staff') setView('customer');
    }
  }, [authReady, account, view]);

  const unreadNotifications = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar
        currentView={view}
        onNavigate={setView}
        onOpenAuth={() => setAuthOpen(true)}
        unreadNotifications={unreadNotifications}
      />

      <main className="flex-1">
        {view === 'home' && (
          <MarketplaceHome
            garages={garages}
            services={services}
            servicePrices={servicePrices}
            reviews={reviews}
            loading={publicLoading}
            onSelectBooking={(garage, price) => setBookingTarget({ garage, price })}
            onGoPartnerApply={() => setView('partner-apply')}
            onOpenAuth={() => setAuthOpen(true)}
            onRefreshPublic={() => void loadPublic()}
          />
        )}

        {view === 'partner-apply' && (
          <PartnerOnboarding
            onOpenAuth={() => setAuthOpen(true)}
            onRegistered={() => {
              void loadPublic();
              void loadPrivate();
              setView('partner');
            }}
          />
        )}

        {view === 'customer' && account && (
          <CustomerDashboard
            bookings={customerBookings}
            notifications={notifications}
            onRefresh={() => {
              void loadPrivate();
              void loadPublic();
            }}
            onGoHome={() => setView('home')}
          />
        )}

        {view === 'partner' && account?.role === 'garage_partner' && (
          <PartnerDashboard
            bookings={partnerBookings}
            services={services}
            settings={settings}
            onRefresh={() => {
              void loadPrivate();
              void loadPublic();
            }}
            onGoApply={() => setView('partner-apply')}
          />
        )}

        {view === 'staff' && account?.role === 'mechanic_staff' && (
          <StaffWorkbench
            bookings={staffBookings}
            onRefresh={() => void loadPrivate()}
          />
        )}

        {view === 'admin' && account?.role === 'super_admin' && (
          <AdminDashboard onRefreshPublic={() => void loadPublic()} />
        )}
      </main>

      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />

      <BookingModal
        isOpen={Boolean(bookingTarget)}
        onClose={() => setBookingTarget(null)}
        garage={bookingTarget?.garage || null}
        servicePrice={bookingTarget?.price || null}
        vehicles={customerVehicles}
        commissionRate={settings.defaultCommissionRate}
        onGoToVehicles={() => setView('customer')}
        onOpenAuth={() => setAuthOpen(true)}
        onBookingCreated={() => {
          void loadPrivate();
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
