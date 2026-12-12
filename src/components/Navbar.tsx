import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';

export type AppView = 'home' | 'customer' | 'partner' | 'staff' | 'admin' | 'partner-apply';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenAuth: () => void;
  unreadNotifications: number;
}

export function Navbar({ currentView, onNavigate, onOpenAuth, unreadNotifications }: NavbarProps) {
  const { account, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (view: AppView, anchorId?: string) => {
    setMobileOpen(false);
    onNavigate(view);
    if (anchorId && view === 'home') {
      setTimeout(() => {
        document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-700 rounded"
        >
          AutoCare Connect
        </button>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => handleNav('home', 'discover-garages')}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              currentView === 'home' ? 'text-slate-900 underline underline-offset-8 decoration-blue-700 decoration-2' : ''
            }`}
          >
            Find Garages
          </button>
          <button
            type="button"
            onClick={() => handleNav('home', 'price-compare')}
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Compare Prices
          </button>
          <button
            type="button"
            onClick={() => handleNav('partner-apply')}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              currentView === 'partner-apply' ? 'text-slate-900 underline underline-offset-8 decoration-blue-700 decoration-2' : ''
            }`}
          >
            For Garages
          </button>
          {account && (
            <button
              type="button"
              onClick={() => handleNav('customer')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'customer' ? 'text-slate-900 underline underline-offset-8 decoration-blue-700 decoration-2' : ''
              }`}
            >
              My Account{unreadNotifications > 0 ? ` (${unreadNotifications})` : ''}
            </button>
          )}
          {account?.role === 'garage_partner' && (
            <button
              type="button"
              onClick={() => handleNav('partner')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'partner' ? 'text-slate-900 underline underline-offset-8 decoration-blue-700 decoration-2' : ''
              }`}
            >
              Partner Hub
            </button>
          )}
          {account?.role === 'mechanic_staff' && (
            <button
              type="button"
              onClick={() => handleNav('staff')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'staff' ? 'text-slate-900 underline underline-offset-8 decoration-blue-700 decoration-2' : ''
              }`}
            >
              Staff Workbench
            </button>
          )}
          {account?.role === 'super_admin' && (
            <button
              type="button"
              onClick={() => handleNav('admin')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'admin' ? 'text-slate-900 underline underline-offset-8 decoration-blue-700 decoration-2' : ''
              }`}
            >
              Super Admin
            </button>
          )}
        </nav>

        <div className="hidden md:flex items-center shrink-0">
          {!account ? (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void logout()}
              className="px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign Out
            </button>
          )}
        </div>

        <button
          type="button"
          aria-label="Toggle navigation menu"
          onClick={() => setMobileOpen((v) => !v)}
          className="md:hidden p-2 text-slate-700 hover:text-slate-900 rounded-lg"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden bg-white border-t border-slate-200 px-4 py-4 space-y-2">
          <button
            type="button"
            onClick={() => handleNav('home', 'discover-garages')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg"
          >
            Find Garages
          </button>
          <button
            type="button"
            onClick={() => handleNav('home', 'price-compare')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg"
          >
            Compare Prices
          </button>
          <button
            type="button"
            onClick={() => handleNav('partner-apply')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg"
          >
            For Garages
          </button>
          {account && (
            <button
              type="button"
              onClick={() => handleNav('customer')}
              className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg"
            >
              My Account{unreadNotifications > 0 ? ` (${unreadNotifications})` : ''}
            </button>
          )}
          {account?.role === 'garage_partner' && (
            <button
              type="button"
              onClick={() => handleNav('partner')}
              className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg"
            >
              Partner Hub
            </button>
          )}
          {account?.role === 'mechanic_staff' && (
            <button
              type="button"
              onClick={() => handleNav('staff')}
              className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg"
            >
              Staff Workbench
            </button>
          )}
          {account?.role === 'super_admin' && (
            <button
              type="button"
              onClick={() => handleNav('admin')}
              className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg"
            >
              Super Admin
            </button>
          )}
          <div className="pt-2 border-t border-slate-100">
            {!account ? (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenAuth();
                }}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 rounded-lg"
              >
                Sign In
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void logout();
                }}
                className="w-full py-2.5 px-4 text-sm font-semibold text-slate-800 bg-slate-100 rounded-lg"
              >
                Sign Out
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
