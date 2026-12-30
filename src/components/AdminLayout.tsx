import React, { useState } from 'react';
import {
  LayoutDashboard,
  Laptop,
  PackagePlus,
  Boxes,
  ShoppingBag,
  HardDrive,
  Wrench,
  Store,
  Lock,
  Menu,
  X,
} from 'lucide-react';
import type { AppRoute } from '../types';
import { DARK_LOGO_PATH, MAX_PRODUCTS } from '../lib/format';
import { AdminThemeContext } from './ui';

interface Props {
  activeRoute: AppRoute;
  productCount: number;
  onNavigate: (route: AppRoute) => void;
  onLockAdmin: () => void;
  children: React.ReactNode;
}

const navItems: Array<{ route: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { route: 'products', label: 'Display', icon: Laptop },
  { route: 'sales', label: 'Billing & Customers', icon: ShoppingBag },
  { route: 'stock', label: 'Stock', icon: Boxes },
  { route: 'purchases', label: 'Purchases', icon: PackagePlus },
  { route: 'repairing', label: 'Repairing', icon: Wrench },
  { route: 'storage', label: 'Backup & Storage', icon: HardDrive },
];

const routeTitles: Record<AppRoute, string> = {
  home: 'Storefront',
  dashboard: 'Business Dashboard',
  products: 'Display',
  purchases: 'Purchases',
  repairing: 'Repairing',
  stock: 'Stock Management',
  sales: 'Billing, Invoices & Customers',
  invoices: 'Billing, Invoices & Customers',
  customers: 'Billing, Invoices & Customers',
  suppliers: 'Purchases',
  storage: 'Backup & Storage',
};

const routeThemeMap: Record<AppRoute, string> = {
  home: '',
  dashboard: '',
  products: 'theme-display',
  purchases: 'theme-purchases',
  repairing: '',
  suppliers: 'theme-purchases',
  stock: 'theme-stock',
  sales: 'theme-billing',
  invoices: 'theme-billing',
  customers: 'theme-billing',
  storage: 'theme-storage',
};

export const AdminLayout: React.FC<Props> = ({
  activeRoute,
  productCount,
  onNavigate,
  onLockAdmin,
  children,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerClosing, setDrawerClosing] = useState(false);
  const pct = Math.min(100, Math.round((productCount / MAX_PRODUCTS) * 100));
  const themeClass = routeThemeMap[activeRoute] || '';

  const closeDrawer = () => {
    if (!drawerOpen) return;
    setDrawerClosing(true);
    window.setTimeout(() => {
      setDrawerOpen(false);
      setDrawerClosing(false);
    }, 200);
  };

  const handleNav = (route: AppRoute) => {
    onNavigate(route);
    closeDrawer();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#06080E] text-slate-300 border-r border-white/10">
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="inline-flex items-center cursor-pointer"
          aria-label="Return to storefront"
        >
          <img src={DARK_LOGO_PATH} alt="MAX COMPUTER" className="h-6 w-auto object-contain" />
        </button>
        <button
          type="button"
          onClick={closeDrawer}
          className="lg:hidden rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          aria-label="Close menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="thin-scroll flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div>
          <p className="px-3 mb-2 text-[11px] font-medium text-slate-500">Workspace</p>
          <nav className="space-y-0.5">
            {navItems.map(({ route, label, icon: Icon }) => {
              const active = activeRoute === route;
              return (
                <button
                  key={route}
                  type="button"
                  onClick={() => handleNav(route)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#1558C9] text-white shadow-sm'
                      : 'text-slate-400 hover:bg-white/[0.06] hover:text-white hover:translate-x-0.5'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#D4FF24]' : 'opacity-80'}`} />
                  <span className="truncate">{label}</span>
                  {route === 'products' && (
                    <span className={`ml-auto font-mono text-[11px] tabular-nums ${active ? 'text-[#D4FF24]' : 'text-slate-500'}`}>
                      {productCount}/{MAX_PRODUCTS}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => handleNav('home')}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-400 hover:bg-white/[0.06] hover:text-[#D4FF24] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Store className="h-4 w-4 shrink-0" />
            <span>View storefront</span>
          </button>
        </div>
      </div>

      <div className="border-t border-white/10 p-4 space-y-3">
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-slate-400">Catalog slots</span>
            <span className="font-mono font-semibold text-[#D4FF24] tabular-nums">
              {productCount}/{MAX_PRODUCTS}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                productCount >= MAX_PRODUCTS ? 'bg-[#DC1422]' : 'bg-[#D4FF24]'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onLockAdmin}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-[#D4FF24] hover:text-[#D4FF24] cursor-pointer"
        >
          <Lock className="h-3.5 w-3.5" />
          Lock admin area
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#030407] text-slate-100">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className={`${drawerClosing ? 'animate-backdrop-out' : 'animate-backdrop-in'} fixed inset-0 bg-[#030407]/75 backdrop-blur-[1px]`}
            onClick={closeDrawer}
          />
          <aside className={`${drawerClosing ? 'animate-drawer-out' : 'animate-drawer-in'} relative z-10 w-64 max-w-[82vw] h-full shadow-2xl`}>
            {sidebarContent}
          </aside>
        </div>
      )}

      <AdminThemeContext.Provider value={themeClass}>
        <div className={`admin-theme-shell ${themeClass || 'bg-[#030407] text-slate-100'} flex-1 min-w-0 flex flex-col`}>
          <header className="themed-header sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-white/10 bg-[#030407]/90 backdrop-blur-md px-5 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setDrawerClosing(false);
                  setDrawerOpen(true);
                }}
                aria-label="Open navigation menu"
                className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-slate-200 transition-colors hover:bg-white/10 cursor-pointer"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2 text-sm truncate">
                <span className="text-slate-500 hidden sm:inline">Admin</span>
                <span className="text-slate-600 hidden sm:inline">/</span>
                <span key={activeRoute} className="animate-fade-in font-semibold text-white truncate">
                  {routeTitles[activeRoute]}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleNav('home')}
              className="themed-header-link inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-[#D4FF24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Store className="h-3.5 w-3.5" />
              Storefront
            </button>
          </header>

          <main key={activeRoute} className="flex-1 px-5 py-6 lg:px-8 lg:py-8 max-w-[1440px] w-full mx-auto animate-view-in">
            {children}
          </main>
        </div>
      </AdminThemeContext.Provider>
    </div>
  );
};
