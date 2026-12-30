import React, { useMemo, useState } from 'react';
import { SlidersHorizontal, AlertTriangle, Plus } from 'lucide-react';
import type { AppDataSnapshot, ConfirmOptions, Product, ProductCondition } from '../../types';
import { MAX_PRODUCTS, formatDateDDMMYYYY, formatINR, todayISO } from '../../lib/format';
import { adjustStock, deleteProduct, saveProduct } from '../../lib/db';
import { getStaggerDelayMs } from '../../lib/motion';
import { SlidingTabs } from '../Motion';
import {
  Modal,
  StockText,
  btnDangerOutlineCls,
  btnGhostCls,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
  labelCls,
  tableTdCls,
  tableThCls,
} from '../ui';

interface Props {
  data: AppDataSnapshot;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type: 'success' | 'error' | 'warning' | 'info') => void;
  onConfirm: (opts: ConfirmOptions) => Promise<boolean>;
}

const emptyProductForm = {
  id: '',
  brand: '',
  model: '',
  processor: '',
  ram: '',
  storage: '',
  graphics: '',
  display: '',
  os: '',
  warranty: '',
  condition: 'New' as ProductCondition,
  stock: '1',
  purchasePrice: '',
  sellingPrice: '',
};

function getLaptopLabel(p: Product): string {
  return (
    `${p.brand} ${p.model}`.trim() ||
    p.processor ||
    p.ram ||
    p.storage ||
    p.graphics ||
    p.display ||
    p.os ||
    p.warranty ||
    'Untitled Laptop'
  );
}

export const StockView: React.FC<Props> = ({ data, onRefresh, onNotify, onConfirm }) => {
  const [moveFilter, setMoveFilter] = useState<'all' | 'in' | 'out'>('all');
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [adjError, setAdjError] = useState('');
  const [prodError, setProdError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingProd, setSavingProd] = useState(false);
  const [form, setForm] = useState({
    productId: '',
    direction: 'in' as 'in' | 'out',
    qty: '1',
    reason: 'Correction',
    date: todayISO(),
    note: '',
  });
  const [prodForm, setProdForm] = useState(emptyProductForm);

  const atLimit = data.products.length >= MAX_PRODUCTS;
  const threshold = Number(data.settings.lowStockThreshold) || 3;
  const totalUnits = data.products.reduce((a, p) => a + (Number(p.stock) || 0), 0);
  const costValue = data.products.reduce((a, p) => a + (Number(p.stock) || 0) * (Number(p.purchasePrice) || 0), 0);
  const sellValue = data.products.reduce((a, p) => a + (Number(p.stock) || 0) * (Number(p.sellingPrice) || 0), 0);
  const lowOrOut = data.products.filter((p) => p.stock <= threshold);

  const moves = useMemo(() => {
    if (moveFilter === 'all') return data.stockMovements;
    return data.stockMovements.filter((m) => m.type === moveFilter);
  }, [data.stockMovements, moveFilter]);

  const openAddProduct = () => {
    if (atLimit) {
      onNotify(`Maximum limit of ${MAX_PRODUCTS} laptop products reached.`, 'error');
      return;
    }
    setProdForm(emptyProductForm);
    setProdError('');
    setProductOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setProdForm({
      id: p.id,
      brand: p.brand || '',
      model: p.model || '',
      processor: p.processor || '',
      ram: p.ram || '',
      storage: p.storage || '',
      graphics: p.graphics || '',
      display: p.display || '',
      os: p.os || '',
      warranty: p.warranty || '',
      condition: p.condition || 'New',
      stock: String(p.stock ?? 0),
      purchasePrice: String(p.purchasePrice ?? 0),
      sellingPrice: String(p.sellingPrice ?? 0),
    });
    setProdError('');
    setProductOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setProdError('');
    const detailKeys: Array<keyof typeof prodForm> = [
      'brand',
      'model',
      'processor',
      'ram',
      'storage',
      'graphics',
      'display',
      'os',
      'warranty',
    ];
    const hasAnyDetail =
      detailKeys.some((k) => String(prodForm[k]).trim().length > 0) ||
      (Number(prodForm.sellingPrice) || 0) > 0 ||
      (Number(prodForm.purchasePrice) || 0) > 0;

    if (!hasAnyDetail) {
      const msg = 'Please fill in at least one laptop detail before saving.';
      setProdError(msg);
      onNotify(msg, 'error');
      return;
    }

    const existing = prodForm.id ? data.products.find((p) => p.id === prodForm.id) : undefined;
    const existingMedia = existing ? [...(data.mediaByProduct.get(existing.id) || [])] : [];

    setSavingProd(true);
    try {
      await saveProduct(
        {
          id: prodForm.id || null,
          brand: prodForm.brand,
          model: prodForm.model,
          processor: prodForm.processor,
          ram: prodForm.ram,
          storage: prodForm.storage,
          graphics: prodForm.graphics,
          display: prodForm.display,
          os: prodForm.os,
          condition: prodForm.condition,
          warranty: prodForm.warranty,
          hsnCode: existing?.hsnCode || '8471',
          purchasePrice: Math.max(0, Number(prodForm.purchasePrice) || 0),
          sellingPrice: Math.max(0, Number(prodForm.sellingPrice) || 0),
          stock: Math.max(0, Math.floor(Number(prodForm.stock) || 0)),
          featured: existing ? Boolean(existing.featured) : false,
          description: existing?.description || '',
          stockOnly: existing ? Boolean(existing.stockOnly) : true,
        },
        existingMedia
      );
      await onRefresh();
      setProductOpen(false);
      onNotify(prodForm.id ? 'Stock laptop details updated.' : 'Laptop added to Stock.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save laptop details.';
      setProdError(msg);
      onNotify(msg, 'error');
    } finally {
      setSavingProd(false);
    }
  };

  const openAdjust = () => {
    if (!data.products.length) {
      onNotify('Add a laptop product first.', 'warning');
      return;
    }
    setForm({
      productId: data.products[0].id,
      direction: 'in',
      qty: '1',
      reason: 'Correction',
      date: todayISO(),
      note: '',
    });
    setAdjError('');
    setAdjustOpen(true);
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdjError('');
    setSaving(true);
    try {
      await adjustStock({
        productId: form.productId,
        direction: form.direction,
        qty: Number(form.qty) || 0,
        reason: form.reason,
        date: form.date,
        note: form.note,
      });
      await onRefresh();
      setAdjustOpen(false);
      onNotify('Stock adjusted successfully.', 'success');
    } catch (err) {
      setAdjError(err instanceof Error ? err.message : 'Adjustment failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    const label = getLaptopLabel(p);
    const hasSales = data.sales.some((s) => (s.items || []).some((i) => i.productId === p.id));
    const hasPurchases = data.purchases.some((x) => x.productId === p.id);
    const msg =
      hasSales || hasPurchases
        ? `"${label}" has purchase or sales history. Deleting will remove it from stock while keeping past invoices intact with snapshots.`
        : `Delete "${label}" from stock inventory?`;
    const ok = await onConfirm({ title: 'Delete stock product?', message: msg, okLabel: 'Delete product' });
    if (!ok) return;
    try {
      await deleteProduct(p.id);
      if (historyProduct?.id === p.id) setHistoryProduct(null);
      await onRefresh();
      onNotify('Product deleted from stock.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const historyPurchases = historyProduct
    ? data.purchases.filter((x) => x.productId === historyProduct.id)
    : [];
  const historySales = historyProduct
    ? data.sales.filter((s) => (s.items || []).some((i) => i.productId === historyProduct.id))
    : [];

  return (
    <div className="space-y-6">
      <div className="animate-fade-in flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Stock Management</h1>
          <p className="mt-1 text-sm text-slate-400">
            Live inventory specs, valuation, movement ledger, and manual stock corrections.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={openAddProduct} disabled={atLimit} className={btnSecondaryCls}>
            <Plus className="h-4 w-4" />
            Add stock
          </button>
          <button type="button" onClick={openAdjust} className={btnPrimaryCls}>
            <SlidersHorizontal className="h-4 w-4" />
            Adjust stock
          </button>
        </div>
      </div>

      {lowOrOut.length > 0 && (
        <div className="animate-banner-in flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-5 py-3.5 text-sm text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
          <span>
            <strong>{lowOrOut.length}</strong> product{lowOrOut.length === 1 ? '' : 's'} at or below {threshold} units.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '40ms' }}>
          <p className="text-xs font-medium text-slate-500">Total units in stock</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">{totalUnits}</p>
        </div>
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '90ms' }}>
          <p className="text-xs font-medium text-slate-500">Inventory value (at cost)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">{formatINR(costValue)}</p>
        </div>
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '140ms' }}>
          <p className="text-xs font-medium text-slate-500">Inventory value (at selling)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#D4FF24] tabular-nums">{formatINR(sellValue)}</p>
        </div>
      </div>

      {/* Product-wise Table */}
      <div className="animate-card-in rounded-xl border border-white/10 bg-[#0A0D14] overflow-hidden" style={{ animationDelay: '180ms' }}>
        <div className="border-b border-white/10 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-white">Product-wise available stock</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1440px] border-collapse">
            <thead>
              <tr>
                <th className={tableThCls}>Brand</th>
                <th className={tableThCls}>Model Name</th>
                <th className={tableThCls}>Processor</th>
                <th className={tableThCls}>RAM</th>
                <th className={tableThCls}>Storage</th>
                <th className={tableThCls}>Graphics Card</th>
                <th className={tableThCls}>Display</th>
                <th className={tableThCls}>OS</th>
                <th className={tableThCls}>Warranty</th>
                <th className={`${tableThCls} text-right`}>Units</th>
                <th className={tableThCls}>Status</th>
                <th className={`${tableThCls} text-right`}>Value (Cost)</th>
                <th className={`${tableThCls} text-right`}>Value (Selling)</th>
                <th className={`${tableThCls} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.products.length ? (
                data.products.map((p, idx) => (
                  <tr
                    key={p.id}
                    style={{ animationDelay: `${getStaggerDelayMs(idx, 28, 360)}ms` }}
                    className="animate-row-in table-row-smooth hover:bg-white/[0.03]"
                  >
                    <td className={`${tableTdCls} text-slate-300 whitespace-nowrap`}>{p.brand || '—'}</td>
                    <td className={`${tableTdCls} font-medium text-white whitespace-nowrap`}>{p.model || '—'}</td>
                    <td className={`${tableTdCls} text-xs text-slate-300 whitespace-nowrap`}>{p.processor || '—'}</td>
                    <td className={`${tableTdCls} text-xs text-slate-300 whitespace-nowrap`}>{p.ram || '—'}</td>
                    <td className={`${tableTdCls} text-xs text-slate-300 whitespace-nowrap`}>{p.storage || '—'}</td>
                    <td className={`${tableTdCls} text-xs text-slate-300 whitespace-nowrap`}>{p.graphics || '—'}</td>
                    <td className={`${tableTdCls} text-xs text-slate-300 whitespace-nowrap`}>{p.display || '—'}</td>
                    <td className={`${tableTdCls} text-xs text-slate-300 whitespace-nowrap`}>{p.os || '—'}</td>
                    <td className={`${tableTdCls} text-xs text-slate-300 whitespace-nowrap`}>{p.warranty || '—'}</td>
                    <td className={`${tableTdCls} text-right font-mono font-semibold tabular-nums`}>{p.stock}</td>
                    <td className={`${tableTdCls} whitespace-nowrap`}><StockText stock={p.stock} threshold={threshold} /></td>
                    <td className={`${tableTdCls} text-right font-mono text-xs tabular-nums whitespace-nowrap`}>{formatINR(p.stock * p.purchasePrice)}</td>
                    <td className={`${tableTdCls} text-right font-mono text-xs font-medium tabular-nums whitespace-nowrap`}>{formatINR(p.stock * p.sellingPrice)}</td>
                    <td className={`${tableTdCls} text-right whitespace-nowrap`}>
                      <div className="inline-flex items-center gap-2">
                        <button type="button" onClick={() => openEditProduct(p)} className={`${btnSecondaryCls} px-3 py-1.5 text-xs`}>
                          Edit
                        </button>
                        <button type="button" onClick={() => setHistoryProduct(p)} className={`${btnGhostCls} px-3 py-1.5 text-xs`}>
                          History
                        </button>
                        <button type="button" onClick={() => handleDeleteProduct(p)} className={btnDangerOutlineCls}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={14} className="px-5 py-8 text-center text-sm text-slate-500">
                    No products in inventory.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stock Ledger */}
      <div className="animate-card-in rounded-xl border border-white/10 bg-[#0A0D14] overflow-hidden" style={{ animationDelay: '220ms' }}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-white">Stock movement ledger</h3>
          <SlidingTabs
            ariaLabel="Filter stock movements"
            items={[
              { id: 'all', label: 'All' },
              { id: 'in', label: 'Stock in' },
              { id: 'out', label: 'Stock out' },
            ]}
            activeId={moveFilter}
            onChange={setMoveFilter}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse">
            <thead>
              <tr>
                <th className={tableThCls}>Date</th>
                <th className={tableThCls}>Direction</th>
                <th className={tableThCls}>Product</th>
                <th className={`${tableThCls} text-right`}>Qty</th>
                <th className={tableThCls}>Reason / Reference</th>
              </tr>
            </thead>
            <tbody key={moveFilter}>
              {moves.length ? (
                moves.map((m, idx) => (
                  <tr
                    key={m.id}
                    style={{ animationDelay: `${getStaggerDelayMs(idx, 26, 320)}ms` }}
                    className="animate-row-in table-row-smooth hover:bg-white/[0.03]"
                  >
                    <td className={`${tableTdCls} tabular-nums whitespace-nowrap`}>{formatDateDDMMYYYY(m.date)}</td>
                    <td className={tableTdCls}>
                      <span className={m.type === 'in' ? 'text-xs font-medium text-[#D4FF24]' : 'text-xs font-medium text-red-400'}>
                        {m.type === 'in' ? 'Stock in' : 'Stock out'}
                      </span>
                    </td>
                    <td className={tableTdCls}>{m.productName}</td>
                    <td className={`${tableTdCls} text-right font-mono font-semibold tabular-nums`}>
                      {m.type === 'in' ? `+${m.qty}` : `−${m.qty}`}
                    </td>
                    <td className={`${tableTdCls} text-xs text-slate-400`}>
                      {m.reason} {m.refNumber ? <span className="font-mono text-slate-500">· {m.refNumber}</span> : null}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="animate-fade-in px-5 py-8 text-center text-sm text-slate-500">
                    No stock movements recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Laptop Details Modal */}
      <Modal
        open={productOpen}
        title={prodForm.id ? `Edit ${`${prodForm.brand} ${prodForm.model}`.trim() || 'Stock Laptop'}` : 'Add Stock'}
        onClose={() => setProductOpen(false)}
        maxWidth="xl"
      >
        <form onSubmit={handleSaveProduct} noValidate className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Brand</label>
              <input
                value={prodForm.brand}
                onChange={(e) => setProdForm({ ...prodForm, brand: e.target.value })}
                placeholder="e.g. ASUS, Lenovo, Apple"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Model Name</label>
              <input
                value={prodForm.model}
                onChange={(e) => setProdForm({ ...prodForm, model: e.target.value })}
                placeholder="e.g. ROG Strix G16"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Processor</label>
              <input
                value={prodForm.processor}
                onChange={(e) => setProdForm({ ...prodForm, processor: e.target.value })}
                placeholder="e.g. Intel Core i7-13650HX"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>RAM</label>
              <input
                value={prodForm.ram}
                onChange={(e) => setProdForm({ ...prodForm, ram: e.target.value })}
                placeholder="e.g. 16GB DDR5"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Storage</label>
              <input
                value={prodForm.storage}
                onChange={(e) => setProdForm({ ...prodForm, storage: e.target.value })}
                placeholder="e.g. 1TB NVMe SSD"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Graphics Card</label>
              <input
                value={prodForm.graphics}
                onChange={(e) => setProdForm({ ...prodForm, graphics: e.target.value })}
                placeholder="e.g. NVIDIA RTX 4060 8GB"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Display</label>
              <input
                value={prodForm.display}
                onChange={(e) => setProdForm({ ...prodForm, display: e.target.value })}
                placeholder='e.g. 16" FHD+ 165Hz'
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Operating System</label>
              <input
                value={prodForm.os}
                onChange={(e) => setProdForm({ ...prodForm, os: e.target.value })}
                placeholder="e.g. Windows 11 Home"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Warranty</label>
              <input
                value={prodForm.warranty}
                onChange={(e) => setProdForm({ ...prodForm, warranty: e.target.value })}
                placeholder="e.g. 1 Year Brand Warranty"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Condition</label>
              <select
                value={prodForm.condition}
                onChange={(e) => setProdForm({ ...prodForm, condition: e.target.value as ProductCondition })}
                className={inputCls}
              >
                <option value="New">New</option>
                <option value="Used">Used</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Units in stock</label>
              <input
                type="number"
                min={0}
                step={1}
                value={prodForm.stock}
                onChange={(e) => setProdForm({ ...prodForm, stock: e.target.value })}
                placeholder="0"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Purchase Price (₹)</label>
              <input
                type="number"
                min={0}
                step={1}
                value={prodForm.purchasePrice}
                onChange={(e) => setProdForm({ ...prodForm, purchasePrice: e.target.value })}
                placeholder="0"
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Selling Price (₹)</label>
              <input
                type="number"
                min={0}
                step={1}
                value={prodForm.sellingPrice}
                onChange={(e) => setProdForm({ ...prodForm, sellingPrice: e.target.value })}
                placeholder="e.g. 65000"
                className={inputCls}
              />
            </div>
          </div>

          {prodError && <p className="text-xs font-medium text-red-400">{prodError}</p>}

          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <button type="button" onClick={() => setProductOpen(false)} className={btnGhostCls}>
              Cancel
            </button>
            <button type="submit" disabled={savingProd} className={btnPrimaryCls}>
              {savingProd ? 'Saving...' : 'Save laptop'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Adjust Modal */}
      <Modal open={adjustOpen} title="Manual Stock Adjustment" onClose={() => setAdjustOpen(false)} maxWidth="md">
        <form onSubmit={handleAdjust} className="space-y-4">
          <div>
            <label className={labelCls}>Laptop product *</label>
            <select value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })} className={inputCls} required>
              {data.products.map((p) => (
                <option key={p.id} value={p.id}>{getLaptopLabel(p)} (Current: {p.stock})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Type *</label>
              <select value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value as 'in' | 'out' })} className={inputCls}>
                <option value="in">Add stock (+)</option>
                <option value="out">Reduce stock (−)</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Quantity *</label>
              <input type="number" min={1} step={1} value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} className={inputCls} required />
            </div>
            <div>
              <label className={labelCls}>Reason *</label>
              <select value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className={inputCls}>
                <option value="Correction">Inventory correction</option>
                <option value="Return">Customer / vendor return</option>
                <option value="Damage">Damaged / defective</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Date *</label>
              <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} required />
            </div>
          </div>
          <div>
            <label className={labelCls}>Notes</label>
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Optional reference note" className={inputCls} />
          </div>
          {adjError && <p className="text-xs font-medium text-red-400">{adjError}</p>}
          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <button type="button" onClick={() => setAdjustOpen(false)} className={btnGhostCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Applying...' : 'Apply adjustment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Product History Modal */}
      <Modal
        open={Boolean(historyProduct)}
        title={historyProduct ? `History · ${getLaptopLabel(historyProduct)}` : 'History'}
        onClose={() => setHistoryProduct(null)}
        maxWidth="lg"
      >
        <div className="space-y-6">
          <div>
            <h4 className="text-xs font-semibold text-slate-500 mb-2">
              Purchases ({historyPurchases.length})
            </h4>
            {historyPurchases.length ? (
              <div className="divide-y divide-white/[0.06] rounded-lg border border-white/10">
                {historyPurchases.map((x, idx) => (
                  <div
                    key={x.id}
                    style={{ animationDelay: `${getStaggerDelayMs(idx, 30, 240)}ms` }}
                    className="animate-row-in table-row-smooth flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-white/[0.03]"
                  >
                    <span className="text-slate-200">
                      {formatDateDDMMYYYY(x.purchaseDate)} · <span className="font-mono text-xs">{x.invoiceNumber}</span> · {x.supplierName}
                    </span>
                    <span className="font-mono font-medium text-[#D4FF24] tabular-nums">
                      +{x.qty} @ {formatINR(x.unitPrice)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">No purchases recorded for this model.</p>
            )}
          </div>

          <div>
            <h4 className="text-xs font-semibold text-slate-500 mb-2">
              Sales ({historySales.length})
            </h4>
            {historySales.length ? (
              <div className="divide-y divide-white/[0.06] rounded-lg border border-white/10">
                {historySales.map((s, idx) => {
                  const line = s.items.find((i) => i.productId === historyProduct?.id);
                  return (
                    <div
                      key={s.id}
                      style={{ animationDelay: `${getStaggerDelayMs(idx, 30, 240)}ms` }}
                      className="animate-row-in table-row-smooth flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-white/[0.03]"
                    >
                      <span className="text-slate-200">
                        {formatDateDDMMYYYY(s.saleDate)} · <span className="font-mono text-xs">{s.invoiceNumber}</span> · {s.customerName}
                      </span>
                      <span className="font-mono font-medium text-red-400 tabular-nums">
                        −{line ? line.qty : 0} @ {formatINR(line ? line.unitPrice : 0)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-slate-500">No sales recorded for this model.</p>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
};
