import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Database, Lock } from 'lucide-react';
import type {
  AppDataSnapshot,
  AppRoute,
  ConfirmOptions,
  Invoice,
  Product,
  ToastItem,
  ToastType,
} from './types';
import {
  DEFAULT_STORE_ADDRESS,
  DEFAULT_STORE_HOURS,
  buildInvoiceWhatsAppUrl,
  openExternalLink,
  todayISO,
  uid,
} from './lib/format';
import {
  addExpense,
  loadAllData,
  saveSetting,
} from './lib/db';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { checkIsSupabaseAdmin, signInSupabaseAdmin, signOutSupabaseAdmin } from './lib/supabaseDb';
import { StorefrontView } from './components/StorefrontView';
import { ProductDetailModal } from './components/ProductDetailModal';
import { InvoiceModal } from './components/InvoiceModal';
import { AdminLayout } from './components/AdminLayout';
import { DashboardView } from './components/admin/DashboardView';
import { ProductsView } from './components/admin/ProductsView';
import { PurchasesView } from './components/admin/PurchasesView';
import { RepairingView } from './components/admin/RepairingView';
import { StockView } from './components/admin/StockView';
import { SalesView } from './components/admin/SalesView';
import { InvoicesView } from './components/admin/InvoicesView';
import { CustomersView } from './components/admin/CustomersView';
import { MonthlyRecordView } from './components/admin/MonthlyRecordView';
import { StorageView } from './components/admin/StorageView';
import { SlidingTabs } from './components/Motion';
import {
  ConfirmDialog,
  Modal,
  ToastStack,
  btnGhostCls,
  btnPrimaryCls,
  inputCls,
  labelCls,
} from './components/ui';

const EMPTY_DATA: AppDataSnapshot = {
  products: [],
  mediaByProduct: new Map(),
  customers: [],
  suppliers: [],
  purchases: [],
  sales: [],
  invoices: [],
  stockMovements: [],
  payments: [],
  expenses: [],
  repairs: [],
  settings: {
    storeAddress: DEFAULT_STORE_ADDRESS,
    storeHours: DEFAULT_STORE_HOURS,
    lowStockThreshold: 3,
  },
};

export default function App() {
  const [data, setData] = useState<AppDataSnapshot>(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [route, setRoute] = useState<AppRoute>('home');
  const [salesTab, setSalesTab] = useState<'billing' | 'invoices' | 'customers' | 'monthly'>('billing');
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);

  // Modals
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [pendingRoute, setPendingRoute] = useState<AppRoute | null>(null);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [inspectProduct, setInspectProduct] = useState<Product | null>(null);
  const [inspectStartVideo, setInspectStartVideo] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<Invoice | null>(null);

  const [expenseOpen, setExpenseOpen] = useState(false);
  const [expForm, setExpForm] = useState({ category: '', amount: '', date: todayISO(), note: '' });

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [setForm, setSetForm] = useState({
    storeAddress: DEFAULT_STORE_ADDRESS,
    storeHours: DEFAULT_STORE_HOURS,
    lowStockThreshold: '3',
  });

  // Toasts & Confirm
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmOpts, setConfirmOpts] = useState<ConfirmOptions | null>(null);
  const confirmResolverRef = useRef<((value: boolean) => void) | null>(null);

  const notify = useCallback((message: string, type: ToastType = 'info') => {
    const id = uid('toast');
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      confirmResolverRef.current = resolve;
      setConfirmOpts(options);
    });
  }, []);

  const handleConfirmAnswer = (answer: boolean) => {
    const resolver = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setConfirmOpts(null);
    if (resolver) resolver(answer);
  };

  const refreshData = useCallback(async (adminOverride?: boolean) => {
    if (!isSupabaseConfigured) return;
    const asAdmin = adminOverride !== undefined ? adminOverride : isAdminUnlocked;
    const next = await loadAllData(asAdmin);
    setData(next);
  }, [isAdminUnlocked]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;
    (async () => {
      try {
        const { isAdmin } = await checkIsSupabaseAdmin();
        const snap = await loadAllData(isAdmin);
        if (mounted) {
          setIsAdminUnlocked(isAdmin);
          setData(snap);
        }
      } catch (err) {
        if (mounted) {
          notify(err instanceof Error ? `Supabase error: ${err.message}` : 'Failed to connect to Supabase.', 'error');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    const authSub = supabase
      ? supabase.auth.onAuthStateChange((event) => {
          if (event === 'SIGNED_OUT' && mounted) {
            setIsAdminUnlocked(false);
            setRoute('home');
            loadAllData(false).then((snap) => {
              if (mounted) setData(snap);
            }).catch(() => {});
          }
        }).data.subscription
      : null;

    return () => {
      mounted = false;
      authSub?.unsubscribe();
    };
  }, [notify]);

  const navigate = useCallback(
    (next: AppRoute) => {
      if (next !== 'home' && !isAdminUnlocked) {
        setPendingRoute(next);
        setAuthError('');
        setAuthModalOpen(true);
        return;
      }
      if (next === 'suppliers' || next === 'purchases') {
        setRoute('purchases');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (next === 'invoices') {
        setSalesTab('invoices');
        setRoute('sales');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (next === 'customers') {
        setSalesTab('customers');
        setRoute('sales');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (next === 'sales') {
        setSalesTab('billing');
        setRoute('sales');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setRoute(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [isAdminUnlocked]
  );

  const openPendingRoute = (target: AppRoute) => {
    if (target === 'suppliers') {
      setRoute('purchases');
    } else if (target === 'invoices') {
      setSalesTab('invoices');
      setRoute('sales');
    } else if (target === 'customers') {
      setSalesTab('customers');
      setRoute('sales');
    } else {
      setRoute(target);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      await signInSupabaseAdmin(authEmail, authPassword);
      const fresh = await loadAllData(true);
      setData(fresh);
      setIsAdminUnlocked(true);
      setAuthPassword('');
      setAuthModalOpen(false);
      const target = pendingRoute || 'dashboard';
      setPendingRoute(null);
      openPendingRoute(target);
      notify('Signed in as admin.', 'success');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOutSupabaseAdmin();
    const publicSnap = await loadAllData(false);
    setData(publicSnap);
    setIsAdminUnlocked(false);
    setRoute('home');
    notify('Signed out of admin area.', 'info');
  };

  const openSettings = () => {
    setSetForm({
      storeAddress: data.settings.storeAddress,
      storeHours: data.settings.storeHours,
      lowStockThreshold: String(data.settings.lowStockThreshold || 3),
    });
    setSettingsOpen(true);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveSetting('storeAddress', setForm.storeAddress.trim());
      await saveSetting('storeHours', setForm.storeHours.trim());
      await saveSetting('lowStockThreshold', Math.max(1, Number(setForm.lowStockThreshold) || 3));
      await refreshData();
      setSettingsOpen(false);
      notify('Store settings saved to Supabase.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await addExpense({
        category: expForm.category,
        amount: Number(expForm.amount) || 0,
        date: expForm.date,
        note: expForm.note,
      });
      await refreshData();
      setExpenseOpen(false);
      setExpForm({ category: '', amount: '', date: todayISO(), note: '' });
      notify('Expense recorded in Supabase.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save expense.', 'error');
    }
  };

  const handleInvoiceCreated = async (invoiceId: string, autoWhatsApp = false): Promise<Invoice | null> => {
    const fresh = await loadAllData(true);
    setData(fresh);
    const inv = fresh.invoices.find((i) => i.id === invoiceId) || null;
    if (inv) {
      setActiveInvoice(inv);
      if (autoWhatsApp) {
        const waUrl = buildInvoiceWhatsAppUrl(inv, fresh.settings.storeAddress);
        if (waUrl) {
          openExternalLink(waUrl);
        }
      }
    }
    return inv;
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#030407] text-slate-100">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/10 border-t-[#D4FF24]" />
        <p className="mt-4 text-sm font-medium text-slate-500">Connecting to Supabase...</p>
      </div>
    );
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#030407] px-6 text-slate-100">
        <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0A0D14] p-8 space-y-5 shadow-2xl">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#D4FF24]/30 bg-[#D4FF24]/10 text-[#D4FF24]">
            <Database className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">Supabase Connection Required</h1>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              This app saves all records, repair jobs, invoices, and media exclusively in <strong className="text-slate-200">Supabase</strong> — browser storage is disabled.
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#06080E] p-4 space-y-2 text-xs text-slate-300">
            <p className="font-semibold text-white">Add these two values in Settings → Secrets, then refresh:</p>
            <p className="font-mono text-[#D4FF24]">VITE_SUPABASE_URL</p>
            <p className="font-mono text-[#D4FF24]">VITE_SUPABASE_ANON_KEY</p>
          </div>
          <p className="text-xs text-slate-500">
            Make sure you have already run <code className="font-mono text-slate-300">supabase/schema.sql</code>, created the <code className="font-mono text-slate-300">product-media</code> bucket, and added your admin account to <code className="font-mono text-slate-300">public.admin_users</code>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      {route === 'home' ? (
        <div key="storefront" className="animate-fade-in">
          <StorefrontView
            data={data}
            isAdminUnlocked={isAdminUnlocked}
            onOpenAdmin={() => navigate('dashboard')}
            onInspectProduct={(p, startVideo) => {
              setInspectStartVideo(Boolean(startVideo));
              setInspectProduct(p);
            }}
          />
        </div>
      ) : (
        <AdminLayout
          activeRoute={route}
          productCount={data.products.filter((p) => !p.stockOnly).length}
          onNavigate={navigate}
          onLockAdmin={handleSignOut}
        >
          {route === 'dashboard' && (
            <DashboardView
              data={data}
              onNavigate={navigate}
              onOpenExpense={() => {
                setExpForm({ category: '', amount: '', date: todayISO(), note: '' });
                setExpenseOpen(true);
              }}
              onOpenSettings={openSettings}
            />
          )}
          {route === 'products' && (
            <ProductsView data={data} onRefresh={refreshData} onNotify={notify} onConfirm={confirm} />
          )}
          {route === 'purchases' && (
            <PurchasesView data={data} onRefresh={refreshData} onNotify={notify} onConfirm={confirm} />
          )}
          {route === 'repairing' && (
            <RepairingView
              repairs={data.repairs}
              onRefresh={refreshData}
              onNotify={notify}
              onConfirm={confirm}
            />
          )}
          {route === 'stock' && (
            <StockView data={data} onRefresh={refreshData} onNotify={notify} onConfirm={confirm} />
          )}
          {route === 'sales' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-0">
                <div className="pb-4">
                  <h1 className="text-2xl font-bold tracking-tight text-white">Billing, Invoices &amp; Customers</h1>
                  <p className="mt-1 text-sm text-slate-400">
                    Switch between billing, issued MC invoices, customers, and monthly bill-wise statements.
                  </p>
                </div>
                <SlidingTabs
                  variant="underline"
                  ariaLabel="Billing, invoices, customers, and monthly record tabs"
                  activeId={salesTab}
                  onChange={setSalesTab}
                  items={[
                    { id: 'billing', label: 'Billing' },
                    { id: 'invoices', label: `Invoices (${data.invoices.length})` },
                    { id: 'customers', label: `Customers (${data.customers.length})` },
                    { id: 'monthly', label: 'Monthly Record' },
                  ]}
                />
              </div>
              <div key={salesTab} className="animate-view-in">
                {salesTab === 'billing' && (
                  <SalesView
                    embedded
                    data={data}
                    onRefresh={refreshData}
                    onNotify={notify}
                    onInvoiceCreated={handleInvoiceCreated}
                  />
                )}
                {salesTab === 'invoices' && (
                  <InvoicesView embedded data={data} onViewInvoice={(inv) => setActiveInvoice(inv)} />
                )}
                {salesTab === 'customers' && (
                  <CustomersView embedded data={data} onRefresh={refreshData} onNotify={notify} />
                )}
                {salesTab === 'monthly' && (
                  <MonthlyRecordView
                    data={data}
                    onViewInvoice={(inv) => setActiveInvoice(inv)}
                    onNotify={notify}
                  />
                )}
              </div>
            </div>
          )}
          {route === 'storage' && (
            <StorageView
              data={data}
              onRefresh={refreshData}
              onNotify={notify}
              onConfirm={confirm}
              onOpenSettings={openSettings}
            />
          )}
        </AdminLayout>
      )}

      {/* Product Detail Gallery Modal */}
      <ProductDetailModal
        product={inspectProduct}
        media={inspectProduct ? data.mediaByProduct.get(inspectProduct.id) || [] : []}
        lowStockThreshold={data.settings.lowStockThreshold}
        initialVideo={inspectStartVideo}
        onClose={() => {
          setInspectProduct(null);
          setInspectStartVideo(false);
        }}
      />

      {/* Invoice Print / PDF / WhatsApp Modal */}
      <InvoiceModal
        invoice={activeInvoice}
        fallbackAddress={data.settings.storeAddress}
        onClose={() => setActiveInvoice(null)}
        onNotify={notify}
      />

      {/* Admin Sign In Modal (Supabase Auth) */}
      <Modal
        open={authModalOpen}
        title="Admin Sign In"
        onClose={() => setAuthModalOpen(false)}
        maxWidth="sm"
      >
        <form onSubmit={handleLoginSubmit} className="space-y-4">
          <p className="text-sm text-slate-400">
            Sign in with your Supabase admin email and password to manage inventory, billing, repairs, and backups.
          </p>
          <div>
            <label className={labelCls}>Admin email</label>
            <input
              type="email"
              autoComplete="email"
              autoFocus
              value={authEmail}
              onChange={(e) => {
                setAuthEmail(e.target.value);
                setAuthError('');
              }}
              placeholder="admin@yourdomain.com"
              className={inputCls}
              required
            />
          </div>
          <div>
            <label className={labelCls}>Password</label>
            <input
              type="password"
              autoComplete="current-password"
              value={authPassword}
              onChange={(e) => {
                setAuthPassword(e.target.value);
                setAuthError('');
              }}
              placeholder="Enter password"
              className={inputCls}
              required
            />
            {authError && <p className="mt-1.5 text-xs font-medium text-red-400">{authError}</p>}
          </div>
          <button type="submit" disabled={authBusy} className={`${btnPrimaryCls} w-full py-2.5`}>
            <Lock className="h-4 w-4" />
            {authBusy ? 'Signing in...' : 'Sign in as admin'}
          </button>
        </form>
      </Modal>

      {/* Add Manual Expense Modal */}
      <Modal open={expenseOpen} title="Add Manual Expense" onClose={() => setExpenseOpen(false)} maxWidth="sm">
        <form onSubmit={handleSaveExpense} className="space-y-4">
          <div>
            <label className={labelCls}>Category *</label>
            <input
              value={expForm.category}
              onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
              placeholder="e.g. Shop rent, courier, electricity"
              className={inputCls}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Amount (₹) *</label>
              <input
                type="number"
                min={1}
                step={1}
                value={expForm.amount}
                onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                className={inputCls}
                required
              />
            </div>
            <div>
              <label className={labelCls}>Date *</label>
              <input
                type="date"
                value={expForm.date}
                onChange={(e) => setExpForm({ ...expForm, date: e.target.value })}
                className={inputCls}
                required
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Note</label>
            <input
              value={expForm.note}
              onChange={(e) => setExpForm({ ...expForm, note: e.target.value })}
              placeholder="Optional note"
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <button type="button" onClick={() => setExpenseOpen(false)} className={btnGhostCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save expense</button>
          </div>
        </form>
      </Modal>

      {/* Store Settings Modal */}
      <Modal open={settingsOpen} title="Store Settings" onClose={() => setSettingsOpen(false)} maxWidth="md">
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div>
            <label className={labelCls}>Physical store address *</label>
            <textarea
              rows={2}
              value={setForm.storeAddress}
              onChange={(e) => setSetForm({ ...setForm, storeAddress: e.target.value })}
              className={inputCls}
              required
            />
          </div>
          <div>
            <label className={labelCls}>Opening hours *</label>
            <input
              value={setForm.storeHours}
              onChange={(e) => setSetForm({ ...setForm, storeHours: e.target.value })}
              className={inputCls}
              required
            />
          </div>
          <div>
            <label className={labelCls}>Low-stock threshold (units)</label>
            <input
              type="number"
              min={1}
              max={50}
              value={setForm.lowStockThreshold}
              onChange={(e) => setSetForm({ ...setForm, lowStockThreshold: e.target.value })}
              className={inputCls}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <button type="button" onClick={() => setSettingsOpen(false)} className={btnGhostCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save settings</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        options={confirmOpts}
        onConfirm={() => handleConfirmAnswer(true)}
        onCancel={() => handleConfirmAnswer(false)}
      />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
