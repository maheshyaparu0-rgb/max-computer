import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { AppDataSnapshot, ConfirmOptions, PaymentMethod, PaymentStatus, Purchase } from '../../types';
import { formatDateDDMMYYYY, formatINR, todayISO } from '../../lib/format';
import { deletePurchase, savePurchase } from '../../lib/db';
import { getStaggerDelayMs } from '../../lib/motion';
import {
  Modal,
  PaymentStatusText,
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
  embedded?: boolean;
}

export const PurchasesView: React.FC<Props> = ({ data, onRefresh, onNotify, onConfirm, embedded = false }) => {
  const [search, setSearch] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    id: '',
    supplierId: '',
    supplierName: '',
    supplierContact: '',
    purchaseDate: todayISO(),
    productId: '',
    invoiceNumber: '',
    qty: '1',
    unitPrice: '0',
    paymentMethod: 'Bank Transfer' as PaymentMethod,
    paymentStatus: 'Paid' as PaymentStatus,
    amountPaid: '0',
    updateProductPrice: true,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.purchases.filter((p) => {
      if (supplierFilter && p.supplierId !== supplierFilter) return false;
      if (statusFilter && p.paymentStatus !== statusFilter) return false;
      if (dateFrom && p.purchaseDate < dateFrom) return false;
      if (dateTo && p.purchaseDate > dateTo) return false;
      if (q && !`${p.invoiceNumber} ${p.supplierName} ${p.productName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data.purchases, search, supplierFilter, statusFilter, dateFrom, dateTo]);

  const openAdd = () => {
    if (!data.products.length) {
      onNotify('Add at least one laptop product before recording a purchase.', 'warning');
      return;
    }
    const first = data.products[0];
    setForm({
      id: '',
      supplierId: '',
      supplierName: '',
      supplierContact: '',
      purchaseDate: todayISO(),
      productId: first.id,
      invoiceNumber: '',
      qty: '1',
      unitPrice: String(first.purchasePrice || 0),
      paymentMethod: 'Bank Transfer',
      paymentStatus: 'Paid',
      amountPaid: '0',
      updateProductPrice: true,
    });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (p: Purchase) => {
    setForm({
      id: p.id,
      supplierId: p.supplierId || '',
      supplierName: p.supplierName,
      supplierContact: p.supplierContact,
      purchaseDate: p.purchaseDate,
      productId: p.productId,
      invoiceNumber: p.invoiceNumber,
      qty: String(p.qty),
      unitPrice: String(p.unitPrice),
      paymentMethod: p.paymentMethod,
      paymentStatus: p.paymentStatus,
      amountPaid: String(p.amountPaid || 0),
      updateProductPrice: false,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await savePurchase({
        id: form.id || null,
        supplierId: form.supplierId,
        supplierName: form.supplierName,
        supplierContact: form.supplierContact,
        purchaseDate: form.purchaseDate,
        productId: form.productId,
        invoiceNumber: form.invoiceNumber,
        qty: Number(form.qty) || 0,
        unitPrice: Number(form.unitPrice) || 0,
        paymentMethod: form.paymentMethod,
        paymentStatus: form.paymentStatus,
        amountPaid: Number(form.amountPaid) || 0,
        updateProductPrice: form.updateProductPrice,
      });
      await onRefresh();
      setModalOpen(false);
      onNotify('Purchase saved and stock updated.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save purchase.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Purchase) => {
    const ok = await onConfirm({
      title: 'Delete purchase bill?',
      message: `Deleting ${p.invoiceNumber} will reverse ${p.qty} unit(s) back from stock (blocked if stock would drop below zero).`,
      okLabel: 'Delete purchase',
    });
    if (!ok) return;
    try {
      await deletePurchase(p.id);
      await onRefresh();
      onNotify('Purchase deleted and stock reversed.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const totalPreview = (Number(form.qty) || 0) * (Number(form.unitPrice) || 0);

  return (
    <div className="space-y-6">
      <div className="animate-fade-in flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          {embedded ? (
            <h2 className="text-lg font-semibold tracking-tight text-white">Purchases</h2>
          ) : (
            <h1 className="text-2xl font-bold tracking-tight text-white">Purchases</h1>
          )}
          <p className="mt-1 text-sm text-slate-400">
            Record supplier stock-in bills with atomic inventory adjustments.
          </p>
        </div>
        <button type="button" onClick={openAdd} className={btnPrimaryCls}>
          <Plus className="h-4 w-4" />
          Add purchase
        </button>
      </div>

      <div className="animate-card-in smooth-kpi grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl border border-white/10 bg-[#0A0D14] p-4" style={{ animationDelay: '60ms' }}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Invoice #, model, supplier"
            className={`${inputCls} pl-9`}
          />
        </div>
        <select value={supplierFilter} onChange={(e) => setSupplierFilter(e.target.value)} className={inputCls}>
          <option value="">All suppliers</option>
          {data.suppliers.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={inputCls}>
          <option value="">All statuses</option>
          <option value="Paid">Paid</option>
          <option value="Partial">Partial</option>
          <option value="Pending">Pending</option>
        </select>
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={inputCls} aria-label="From date" />
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={inputCls} aria-label="To date" />
      </div>

      <div className="animate-card-in rounded-xl border border-white/10 bg-[#0A0D14] overflow-hidden" style={{ animationDelay: '120ms' }}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse">
            <thead>
              <tr>
                <th className={tableThCls}>Date</th>
                <th className={tableThCls}>Invoice #</th>
                <th className={tableThCls}>Supplier</th>
                <th className={tableThCls}>Laptop Model</th>
                <th className={`${tableThCls} text-right`}>Qty</th>
                <th className={`${tableThCls} text-right`}>Unit Cost</th>
                <th className={`${tableThCls} text-right`}>Total</th>
                <th className={tableThCls}>Paid / Status</th>
                <th className={`${tableThCls} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length ? (
                filtered.map((p, idx) => (
                  <tr
                    key={p.id}
                    style={{ animationDelay: `${getStaggerDelayMs(idx, 30, 360)}ms` }}
                    className="animate-row-in table-row-smooth hover:bg-white/[0.03]"
                  >
                    <td className={`${tableTdCls} tabular-nums whitespace-nowrap`}>{formatDateDDMMYYYY(p.purchaseDate)}</td>
                    <td className={`${tableTdCls} font-mono text-xs whitespace-nowrap`}>{p.invoiceNumber}</td>
                    <td className={tableTdCls}>{p.supplierName}</td>
                    <td className={tableTdCls}>{p.productName}</td>
                    <td className={`${tableTdCls} text-right font-mono tabular-nums`}>{p.qty}</td>
                    <td className={`${tableTdCls} text-right font-mono text-xs tabular-nums`}>{formatINR(p.unitPrice)}</td>
                    <td className={`${tableTdCls} text-right font-mono font-semibold tabular-nums`}>{formatINR(p.totalAmount)}</td>
                    <td className={tableTdCls}>
                      <div className="flex items-center gap-2 whitespace-nowrap">
                        <span className="font-mono text-xs tabular-nums">{formatINR(p.amountPaid)}</span>
                        <span className="text-slate-300">·</span>
                        <PaymentStatusText status={p.paymentStatus} />
                      </div>
                    </td>
                    <td className={`${tableTdCls} text-right`}>
                      <div className="inline-flex gap-2">
                        <button type="button" onClick={() => openEdit(p)} className={`${btnSecondaryCls} px-3 py-1.5 text-xs`}>
                          Edit
                        </button>
                        <button type="button" onClick={() => handleDelete(p)} className={btnDangerOutlineCls}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="animate-fade-in px-5 py-10 text-center text-sm text-slate-500">
                    No purchase bills match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} title={form.id ? `Edit Purchase ${form.invoiceNumber}` : 'Add Laptop Purchase'} onClose={() => setModalOpen(false)} maxWidth="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Existing supplier</label>
              <select
                value={form.supplierId}
                onChange={(e) => {
                  const s = data.suppliers.find((x) => x.id === e.target.value);
                  setForm({
                    ...form,
                    supplierId: e.target.value,
                    supplierName: s ? s.name : form.supplierName,
                    supplierContact: s ? s.phone : form.supplierContact,
                  });
                }}
                className={inputCls}
              >
                <option value="">Create new supplier</option>
                {data.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.phone})</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Purchase date *</label>
              <input type="date" value={form.purchaseDate} onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} className={inputCls} required />
            </div>
            <div>
              <label className={labelCls}>Supplier name *</label>
              <input value={form.supplierName} onChange={(e) => setForm({ ...form, supplierName: e.target.value })} placeholder="Distributor / vendor" className={inputCls} required />
            </div>
            <div>
              <label className={labelCls}>Supplier phone *</label>
              <input value={form.supplierContact} onChange={(e) => setForm({ ...form, supplierContact: e.target.value })} placeholder="Phone number" className={inputCls} required />
            </div>
            <div>
              <label className={labelCls}>Laptop model *</label>
              <select
                value={form.productId}
                onChange={(e) => {
                  const p = data.products.find((x) => x.id === e.target.value);
                  setForm({
                    ...form,
                    productId: e.target.value,
                    unitPrice: !form.id && p ? String(p.purchasePrice || 0) : form.unitPrice,
                  });
                }}
                className={inputCls}
                required
              >
                {data.products.map((p) => (
                  <option key={p.id} value={p.id}>{p.brand} {p.model} ({p.ram})</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Purchase invoice # *</label>
              <input value={form.invoiceNumber} onChange={(e) => setForm({ ...form, invoiceNumber: e.target.value })} placeholder="e.g. SUP-2026-101" className={inputCls} required />
            </div>
            <div>
              <label className={labelCls}>Quantity *</label>
              <input type="number" min={1} step={1} value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} className={inputCls} required />
            </div>
            <div>
              <label className={labelCls}>Unit cost (₹) *</label>
              <input type="number" min={0} step={1} value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: e.target.value })} className={inputCls} required />
            </div>
            <div>
              <label className={labelCls}>Total amount</label>
              <input readOnly value={formatINR(totalPreview)} className={`${inputCls} bg-[#06080E] font-mono font-semibold text-[#D4FF24]`} />
            </div>
            <div>
              <label className={labelCls}>Payment method</label>
              <select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as PaymentMethod })} className={inputCls}>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Payment status</label>
              <select value={form.paymentStatus} onChange={(e) => setForm({ ...form, paymentStatus: e.target.value as PaymentStatus })} className={inputCls}>
                <option value="Paid">Paid</option>
                <option value="Partial">Partial</option>
                <option value="Pending">Pending</option>
              </select>
            </div>
            {form.paymentStatus === 'Partial' && (
              <div>
                <label className={labelCls}>Amount paid (₹) *</label>
                <input type="number" min={0} step={1} value={form.amountPaid} onChange={(e) => setForm({ ...form, amountPaid: e.target.value })} className={inputCls} required />
              </div>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={form.updateProductPrice}
              onChange={(e) => setForm({ ...form, updateProductPrice: e.target.checked })}
              className="h-4 w-4 rounded border-white/20 accent-[#D4FF24]"
            />
            Update laptop default purchase price in catalog
          </label>

          {error && <p className="text-xs font-medium text-red-400">{error}</p>}

          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <button type="button" onClick={() => setModalOpen(false)} className={btnGhostCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : 'Save purchase'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
