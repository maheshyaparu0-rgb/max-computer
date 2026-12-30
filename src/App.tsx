import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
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
  todayISO,
  uid,
} from './lib/format';
import {
  addExpense,
  clearBillingInvoiceStockData,
  clearDemoData,
  dbClient,
  loadAllData,
  saveSetting,
} from './lib/db';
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
    adminPin: '1234',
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
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pendingRoute, setPendingRoute] = useState<AppRoute | null>(null);
  const [pinValue, setPinValue] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinAttempts, setPinAttempts] = useState(0);
  const [pinLockedUntil, setPinLockedUntil] = useState(0);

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
    newPin: '',
  });
  const [setError, setSetError] = useState('');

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

  const refreshData = useCallback(async () => {
    const next = await loadAllData();
    setData(next);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await dbClient.open();
        let snap = await loadAllData();
        const hasAnyDemoData =
          snap.products.some((p) => p.isDemo) ||
          snap.suppliers.some((s) => s.isDemo) ||
          snap.purchases.some((p) => p.isDemo) ||
          snap.customers.some((c) => c.isDemo) ||
          snap.sales.some((s) => s.isDemo) ||
          snap.invoices.some((i) => i.isDemo) ||
          snap.payments.some((p) => p.isDemo) ||
          snap.expenses.some((e) => e.isDemo) ||
          snap.stockMovements.some((m) => m.isDemo) ||
          snap.settings.demoSeeded !== 'cleared' ||
          snap.settings.demoBizSeeded !== 'cleared';
        if (hasAnyDemoData) {
          await clearDemoData(snap.products);
          snap = await loadAllData();
        }
        if (snap.settings.billingInvoiceStockClearedV1 !== 'done') {
          await clearBillingInvoiceStockData();
          snap = await loadAllData();
        }
        if (mounted) setData(snap);
      } catch (err) {
        if (mounted) {
          notify(err instanceof Error ? `Startup error: ${err.message}` : 'Failed to initialize database.', 'error');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [notify]);

  const navigate = useCallback(
    (next: AppRoute) => {
      if (next !== 'home' && !isAdminUnlocked) {
        setPendingRoute(next);
        setPinValue('');
        setPinError('');
        setPinModalOpen(true);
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

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const now = Date.now();
    if (pinLockedUntil > now) {
      const waitSec = Math.ceil((pinLockedUntil - now) / 1000);
      setPinError(`Too many incorrect attempts. Try again in ${waitSec}s.`);
      return;
    }
    const activePin = String(data.settings.adminPin || '1234');
    if (pinValue.trim() === activePin) {
      setPinAttempts(0);
      setPinLockedUntil(0);
      setIsAdminUnlocked(true);
      setPinModalOpen(false);
      const target = pendingRoute || 'dashboard';
      setPendingRoute(null);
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
      notify('Admin workspace unlocked.', 'success');
    } else {
      const nextAttempts = pinAttempts + 1;
      if (nextAttempts >= 5) {
        setPinAttempts(0);
        setPinLockedUntil(now + 30_000);
        setPinError('Too many incorrect attempts. Locked for 30 seconds.');
      } else {
        setPinAttempts(nextAttempts);
        setPinError(`Incorrect PIN. (${5 - nextAttempts} attempts remaining before cooldown.)`);
      }
    }
  };

  const handleLockAdmin = () => {
    setIsAdminUnlocked(false);
    setRoute('home');
    notify('Admin area locked.', 'info');
  };

  const openSettings = () => {
    setSetForm({
      storeAddress: data.settings.storeAddress,
      storeHours: data.settings.storeHours,
      lowStockThreshold: String(data.settings.lowStockThreshold || 3),
      newPin: '',
    });
    setSetError('');
    setSettingsOpen(true);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetError('');
    const newPin = setForm.newPin.trim();
    if (newPin && !/^\d{4,8}$/.test(newPin)) {
      setSetError('Admin PIN must be 4 to 8 digits.');
      return;
    }
    await saveSetting('storeAddress', setForm.storeAddress.trim());
    await saveSetting('storeHours', setForm.storeHours.trim());
    await saveSetting('lowStockThreshold', Math.max(1, Number(setForm.lowStockThreshold) || 3));
    if (newPin) await saveSetting('adminPin', newPin);
    await refreshData();
    setSettingsOpen(false);
    notify('Store and admin settings saved.', 'success');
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
      notify('Expense recorded.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save expense.', 'error');
    }
  };

  const handleInvoiceCreated = async (invoiceId: string) => {
    const fresh = await loadAllData();
    setData(fresh);
    const inv = fresh.invoices.find((i) => i.id === invoiceId);
    if (inv) setActiveInvoice(inv);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#030407] text-slate-100">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/10 border-t-[#D4FF24]" />
        <p className="mt-4 text-sm font-medium text-slate-500">Loading showroom catalog...</p>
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
          onLockAdmin={handleLockAdmin}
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

      {/* Admin PIN Modal */}
      <Modal
        open={pinModalOpen}
        title="Admin Access"
        onClose={() => setPinModalOpen(false)}
        maxWidth="sm"
      >
        <form onSubmit={handlePinSubmit} className="space-y-4">
          <p className="text-sm text-slate-400">
            Enter your admin PIN to open the business dashboard, inventory, billing, and backup tools.
          </p>
          <div>
            <label className={labelCls}>Admin PIN</label>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinValue}
              onChange={(e) => {
                setPinValue(e.target.value);
                setPinError('');
              }}
              placeholder="Enter admin PIN"
              className={inputCls}
              required
            />
            {pinError && <p className="mt-1.5 text-xs font-medium text-red-400">{pinError}</p>}
          </div>
          {String(data.settings.adminPin || '1234') === '1234' && (
            <p className="text-xs text-amber-300/90">
              Still using the initial setup PIN (<code className="font-mono">1234</code>). Please change it in Settings after unlocking.
            </p>
          )}
          <button type="submit" className={`${btnPrimaryCls} w-full py-2.5`}>
            <Lock className="h-4 w-4" />
            Unlock workspace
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

      {/* Store & Admin Settings Modal */}
      <Modal open={settingsOpen} title="Store & Admin Settings" onClose={() => setSettingsOpen(false)} maxWidth="md">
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
            <div>
              <label className={labelCls}>New admin PIN (blank keeps current)</label>
              <input
                type="password"
                inputMode="numeric"
                value={setForm.newPin}
                onChange={(e) => setSetForm({ ...setForm, newPin: e.target.value })}
                placeholder="4–8 digits"
                className={inputCls}
              />
            </div>
          </div>
          {setError && <p className="text-xs font-medium text-red-400">{setError}</p>}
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
