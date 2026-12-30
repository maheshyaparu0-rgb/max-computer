import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { AppDataSnapshot, Customer } from '../../types';
import { formatDateDDMMYYYY, formatINR } from '../../lib/format';
import { updateCustomer } from '../../lib/db';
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

export const CustomersView: React.FC<Props> = ({ data, onRefresh, onNotify, embedded = false }) => {
  const [search, setSearch] = useState('');
  const [viewing, setViewing] = useState<Customer | null>(null);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editError, setEditError] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.customers.filter((c) => !q || `${c.name} ${c.phone}`.toLowerCase().includes(q));
  }, [data.customers, search]);

  const openEdit = (c: Customer) => {
    setEditing(c);
    setEditName(c.name);
    setEditPhone(c.phone);
    setEditError('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditError('');
    setSaving(true);
    try {
      await updateCustomer(editing.id, editName, editPhone);
      await onRefresh();
      setEditing(null);
      onNotify('Customer updated.', 'success');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  const customerInvoices = viewing
    ? data.invoices.filter((i) => i.customerId === viewing.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="animate-fade-in">
        {embedded ? (
          <h2 className="text-lg font-semibold tracking-tight text-white">Customers</h2>
        ) : (
          <h1 className="text-2xl font-bold tracking-tight text-white">Customers</h1>
        )}
        <p className="mt-1 text-sm text-slate-400">
          Customer records automatically created from sales with linked invoice history.
        </p>
      </div>

      <div className="animate-fade-in relative max-w-md" style={{ animationDelay: '60ms' }}>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customer by name or mobile..."
          className={`${inputCls} pl-10`}
        />
      </div>

      <div className="animate-card-in rounded-xl border border-white/10 bg-[#0A0D14] overflow-hidden" style={{ animationDelay: '120ms' }}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse">
            <thead>
              <tr>
                <th className={tableThCls}>Name</th>
                <th className={tableThCls}>Mobile</th>
                <th className={`${tableThCls} text-right`}>Orders</th>
                <th className={`${tableThCls} text-right`}>Total Purchases</th>
                <th className={tableThCls}>Last Purchase</th>
                <th className={`${tableThCls} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length ? (
                filtered.map((c, idx) => {
                  const orders = data.invoices.filter((i) => i.customerId === c.id);
                  const totalSpent = orders.reduce((a, i) => a + (Number(i.grandTotal) || 0), 0);
                  const lastDate = orders[0] ? formatDateDDMMYYYY(orders[0].invoiceDate) : '-';
                  return (
                    <tr
                      key={c.id}
                      style={{ animationDelay: `${getStaggerDelayMs(idx, 30, 360)}ms` }}
                      className="animate-row-in table-row-smooth hover:bg-white/[0.03]"
                    >
                      <td className={`${tableTdCls} font-medium text-white`}>{c.name}</td>
                      <td className={`${tableTdCls} font-mono text-xs tabular-nums`}>+91 {c.phone}</td>
                      <td className={`${tableTdCls} text-right font-mono tabular-nums`}>{orders.length}</td>
                      <td className={`${tableTdCls} text-right font-mono font-semibold tabular-nums`}>{formatINR(totalSpent)}</td>
                      <td className={`${tableTdCls} tabular-nums`}>{lastDate}</td>
                      <td className={`${tableTdCls} text-right`}>
                        <div className="inline-flex gap-2">
                          <button type="button" onClick={() => setViewing(c)} className={`${btnSecondaryCls} px-3 py-1.5 text-xs`}>
                            Invoices
                          </button>
                          <button type="button" onClick={() => openEdit(c)} className={`${btnGhostCls} px-3 py-1.5 text-xs`}>
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="animate-fade-in px-5 py-10 text-center text-sm text-slate-500">
                    No customers recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={Boolean(viewing)} title={`Invoices · ${viewing?.name || ''}`} onClose={() => setViewing(null)} maxWidth="md">
        <p className="text-sm text-slate-400 mb-4">
          Mobile: <span className="font-mono font-medium text-white">+91 {viewing?.phone}</span>
        </p>
        {customerInvoices.length ? (
          <div className="divide-y divide-white/[0.06] rounded-lg border border-white/10">
            {customerInvoices.map((inv, idx) => (
              <div
                key={inv.id}
                style={{ animationDelay: `${getStaggerDelayMs(idx, 30, 240)}ms` }}
                className="animate-row-in table-row-smooth flex items-center justify-between px-4 py-3 text-sm hover:bg-white/[0.03]"
              >
                <span>
                  <span className="font-mono text-xs font-medium">{inv.invoiceNumber}</span> · {formatDateDDMMYYYY(inv.invoiceDate)}
                </span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatINR(inv.grandTotal)} <span className="font-sans text-xs font-normal text-slate-500">({inv.paymentStatus})</span>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">No invoices linked to this customer.</p>
        )}
      </Modal>

      <Modal open={Boolean(editing)} title="Edit Customer" onClose={() => setEditing(null)} maxWidth="sm">
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className={labelCls}>Customer name *</label>
            <input value={editName} onChange={(e) => setEditName(e.target.value)} className={inputCls} required />
          </div>
          <div>
            <label className={labelCls}>Mobile number (10 digits) *</label>
            <input
              type="tel"
              maxLength={10}
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value.replace(/\D/g, ''))}
              className={inputCls}
              required
            />
          </div>
          {editError && <p className="text-xs font-medium text-red-400">{editError}</p>}
          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <button type="button" onClick={() => setEditing(null)} className={btnGhostCls}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
