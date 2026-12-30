import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { AppDataSnapshot, PaymentMethod, Supplier } from '../../types';
import { formatDateDDMMYYYY, formatINR, todayISO } from '../../lib/format';
import { recordSupplierPayment, saveSupplier } from '../../lib/db';
import { getStaggerDelayMs } from '../../lib/motion';
import {
  Modal,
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
  embedded?: boolean;
}

export const SuppliersView: React.FC<Props> = ({ data, onRefresh, onNotify, embedded = false }) => {
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [supForm, setSupForm] = useState({ name: '', phone: '', address: '' });
  const [supError, setSupError] = useState('');

  const [ledgerSup, setLedgerSup] = useState<Supplier | null>(null);
  const [paySup, setPaySup] = useState<Supplier | null>(null);
  const [payForm, setPayForm] = useState({
    purchaseId: '',
    amount: '',
    date: todayISO(),
    method: 'Bank Transfer' as PaymentMethod,
  });
  const [payError, setPayError] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.suppliers.filter((s) => !q || `${s.name} ${s.phone} ${s.address}`.toLowerCase().includes(q));
  }, [data.suppliers, search]);

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupError('');
    setSaving(true);
    try {
      await saveSupplier(supForm);
      await onRefresh();
      setAddOpen(false);
      setSupForm({ name: '', phone: '', address: '' });
      onNotify('Supplier saved.', 'success');
    } catch (err) {
      setSupError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const openPayModal = (s: Supplier) => {
    const pending = data.purchases.filter((p) => p.supplierId === s.id && p.totalAmount > (p.amountPaid || 0));
    if (!pending.length) return;
    const first = pending[0];
    setPaySup(s);
    setPayForm({
      purchaseId: first.id,
      amount: String(first.totalAmount - (first.amountPaid || 0)),
      date: todayISO(),
      method: 'Bank Transfer',
    });
    setPayError('');
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySup) return;
    setPayError('');
    setSaving(true);
    try {
      await recordSupplierPayment({
        supplierId: paySup.id,
        purchaseId: payForm.purchaseId,
        amount: Number(payForm.amount) || 0,
        date: payForm.date,
        method: payForm.method,
      });
      await onRefresh();
      setPaySup(null);
      onNotify('Supplier payment recorded.', 'success');
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setSaving(false);
    }
  };

  const pendingPurchasesForModal = paySup
    ? data.purchases.filter((p) => p.supplierId === paySup.id && p.totalAmount > (p.amountPaid || 0))
    : [];

  const ledgerPurchases = ledgerSup ? data.purchases.filter((p) => p.supplierId === ledgerSup.id) : [];
  const ledgerPayments = ledgerSup
    ? data.payments.filter((p) => p.entityType === 'supplier' && p.entityId === ledgerSup.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="animate-fade-in flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          {embedded ? (
            <h2 className="text-lg font-semibold tracking-tight text-white">Suppliers &amp; Payables</h2>
          ) : (
            <h1 className="text-2xl font-bold tracking-tight text-white">Suppliers &amp; Payables</h1>
          )}
          <p className="mt-1 text-sm text-slate-400">
            Vendor directory, purchase ledgers, and balance settlements.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSupForm({ name: '', phone: '', address: '' });
            setSupError('');
            setAddOpen(true);
          }}
          className={btnPrimaryCls}
        >
          <Plus className="h-4 w-4" />
          Add supplier
        </button>
      </div>

      <div className="animate-fade-in relative max-w-md" style={{ animationDelay: '60ms' }}>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search supplier name, phone, address..."
          className={`${inputCls} pl-10`}
        />
      </div>

      <div className="animate-card-in rounded-xl border border-white/10 bg-[#0A0D14] overflow-hidden" style={{ animationDelay: '120ms' }}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse">
            <thead>
              <tr>
                <th className={tableThCls}>Supplier</th>
                <th className={tableThCls}>Phone</th>
                <th className={tableThCls}>Address</th>
                <th className={`${tableThCls} text-right`}>Purchased</th>
                <th className={`${tableThCls} text-right`}>Paid</th>
                <th className={`${tableThCls} text-right`}>Pending</th>
                <th className={`${tableThCls} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length ? (
                filtered.map((s, idx) => {
                  const purs = data.purchases.filter((p) => p.supplierId === s.id);
                  const total = purs.reduce((a, p) => a + (Number(p.totalAmount) || 0), 0);
                  const paid = purs.reduce((a, p) => a + (Number(p.amountPaid) || 0), 0);
                  const pending = Math.max(0, total - paid);
                  return (
                    <tr
                      key={s.id}
                      style={{ animationDelay: `${getStaggerDelayMs(idx, 30, 360)}ms` }}
                      className="animate-row-in table-row-smooth hover:bg-white/[0.03]"
                    >
                      <td className={`${tableTdCls} font-medium text-white`}>{s.name}</td>
                      <td className={`${tableTdCls} font-mono text-xs tabular-nums`}>{s.phone}</td>
                      <td className={`${tableTdCls} text-xs text-slate-400`}>{s.address || '-'}</td>
                      <td className={`${tableTdCls} text-right font-mono text-xs tabular-nums`}>{formatINR(total)}</td>
                      <td className={`${tableTdCls} text-right font-mono text-xs tabular-nums`}>{formatINR(paid)}</td>
                      <td className={`${tableTdCls} text-right font-mono text-xs font-semibold tabular-nums ${pending > 0 ? 'text-red-400' : 'text-[#D4FF24]'}`}>
                        {formatINR(pending)}
                      </td>
                      <td className={`${tableTdCls} text-right`}>
                        <div className="inline-flex gap-2">
                          <button type="button" onClick={() => setLedgerSup(s)} className={`${btnSecondaryCls} px-3 py-1.5 text-xs`}>
                            Ledger
                          </button>
                          {pending > 0 && (
                            <button type="button" onClick={() => openPayModal(s)} className={`${btnPrimaryCls} px-3 py-1.5 text-xs`}>
                              Record payment
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">
                    No suppliers found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Supplier Modal */}
      <Modal open={addOpen} title="Add Supplier" onClose={() => setAddOpen(false)} maxWidth="md">
        <form onSubmit={handleSaveSupplier} className="space-y-4">
          <div>
            <label className={labelCls}>Supplier name *</label>
            <input value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} className={inputCls} required />
          </div>
          <div>
            <label className={labelCls}>Phone number *</label>
            <input value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} className={inputCls} required />
          </div>
          <div>
            <label className={labelCls}>Address</label>
            <textarea rows={2} value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} className={inputCls} />
          </div>
          {supError && <p className="text-xs font-medium text-red-400">{supError}</p>}
          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <button type="button" onClick={() => setAddOpen(false)} className={btnGhostCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'Saving...' : 'Save supplier'}</button>
          </div>
        </form>
      </Modal>

      {/* Ledger Modal */}
      <Modal open={Boolean(ledgerSup)} title={`Ledger · ${ledgerSup?.name || ''}`} onClose={() => setLedgerSup(null)} maxWidth="lg">
        <div className="space-y-5">
          <p className="text-sm text-slate-400">
            Phone: <span className="font-mono text-white">{ledgerSup?.phone}</span> · Address: {ledgerSup?.address || '-'}
          </p>
          <div>
            <h4 className="text-xs font-semibold text-slate-500 mb-2">Purchases ({ledgerPurchases.length})</h4>
            {ledgerPurchases.length ? (
              <div className="divide-y divide-white/[0.06] rounded-lg border border-white/10">
                {ledgerPurchases.map((p, idx) => (
                  <div
                    key={p.id}
                    style={{ animationDelay: `${getStaggerDelayMs(idx, 30, 240)}ms` }}
                    className="animate-row-in table-row-smooth flex flex-wrap justify-between gap-2 px-4 py-2.5 text-sm hover:bg-white/[0.03]"
                  >
                    <span>{formatDateDDMMYYYY(p.purchaseDate)} · <span className="font-mono text-xs">{p.invoiceNumber}</span> · {p.productName}</span>
                    <span className="font-mono tabular-nums">{formatINR(p.totalAmount)} (Paid: {formatINR(p.amountPaid)})</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">No purchases yet.</p>
            )}
          </div>
          <div>
            <h4 className="text-xs font-semibold text-slate-500 mb-2">Payments ({ledgerPayments.length})</h4>
            {ledgerPayments.length ? (
              <div className="divide-y divide-white/[0.06] rounded-lg border border-white/10">
                {ledgerPayments.map((p, idx) => (
                  <div
                    key={p.id}
                    style={{ animationDelay: `${getStaggerDelayMs(idx, 30, 240)}ms` }}
                    className="animate-row-in table-row-smooth flex flex-wrap justify-between gap-2 px-4 py-2.5 text-sm hover:bg-white/[0.03]"
                  >
                    <span>{formatDateDDMMYYYY(p.date)} · <span className="font-mono text-xs">{p.invoiceNumber}</span> · {p.method}</span>
                    <span className="font-mono font-semibold tabular-nums">{formatINR(p.amount)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">No payments recorded.</p>
            )}
          </div>
        </div>
      </Modal>

      {/* Record Supplier Payment Modal */}
      <Modal open={Boolean(paySup)} title={`Record Payment · ${paySup?.name || ''}`} onClose={() => setPaySup(null)} maxWidth="md">
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div>
            <label className={labelCls}>Pending purchase invoice *</label>
            <select
              value={payForm.purchaseId}
              onChange={(e) => {
                const pur = pendingPurchasesForModal.find((p) => p.id === e.target.value);
                setPayForm({
                  ...payForm,
                  purchaseId: e.target.value,
                  amount: pur ? String(pur.totalAmount - (pur.amountPaid || 0)) : payForm.amount,
                });
              }}
              className={inputCls}
              required
            >
              {pendingPurchasesForModal.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.invoiceNumber} — Pending: {formatINR(p.totalAmount - (p.amountPaid || 0))}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Amount (₹) *</label>
              <input type="number" min={1} step={1} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className={inputCls} required />
            </div>
            <div>
              <label className={labelCls}>Payment date *</label>
              <input type="date" value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} className={inputCls} required />
            </div>
          </div>
          <div>
            <label className={labelCls}>Method</label>
            <select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value as PaymentMethod })} className={inputCls}>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="UPI">UPI</option>
              <option value="Cash">Cash</option>
              <option value="Card">Card</option>
            </select>
          </div>
          {payError && <p className="text-xs font-medium text-red-400">{payError}</p>}
          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <button type="button" onClick={() => setPaySup(null)} className={btnGhostCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'Saving...' : 'Record payment'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
