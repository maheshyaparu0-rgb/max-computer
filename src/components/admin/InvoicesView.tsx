import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { AppDataSnapshot, Invoice } from '../../types';
import { formatDateDDMMYYYY, formatINR } from '../../lib/format';
import { getInvoiceHsnSummary } from '../InvoiceModal';
import { getStaggerDelayMs } from '../../lib/motion';
import { PaymentStatusText, btnPrimaryCls, inputCls, tableTdCls, tableThCls } from '../ui';

interface Props {
  data: AppDataSnapshot;
  onViewInvoice: (invoice: Invoice) => void;
  embedded?: boolean;
}

export const InvoicesView: React.FC<Props> = ({ data, onViewInvoice, embedded = false }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.invoices.filter((inv) => {
      if (statusFilter && inv.paymentStatus !== statusFilter) return false;
      if (methodFilter && inv.paymentMethod !== methodFilter) return false;
      if (q) {
        const itemsText = (inv.items || []).map((i) => `${i.productName} ${i.hsnCode || '8471'}`).join(' ');
        const hay = `${inv.invoiceNumber} ${inv.customerName} ${inv.customerPhone} ${itemsText} ${formatDateDDMMYYYY(inv.invoiceDate)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.invoices, search, statusFilter, methodFilter]);

  return (
    <div className="space-y-6">
      <div className="animate-fade-in">
        {embedded ? (
          <h2 className="text-lg font-semibold tracking-tight text-white">Invoices</h2>
        ) : (
          <h1 className="text-2xl font-bold tracking-tight text-white">Billing &amp; Invoices</h1>
        )}
        <p className="mt-1 text-sm text-slate-400">
          Search, print A4 copies, download PDFs, or share invoices over WhatsApp.
        </p>
      </div>

      <div className="animate-card-in smooth-kpi grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-white/10 bg-[#0A0D14] p-4" style={{ animationDelay: '60ms' }}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Bill #, customer, mobile, HSN..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={inputCls}>
          <option value="">All payment statuses</option>
          <option value="Paid">Paid</option>
          <option value="Partial">Partial</option>
          <option value="Pending">Pending</option>
        </select>
        <select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} className={inputCls}>
          <option value="">All payment methods</option>
          <option value="UPI">UPI</option>
          <option value="Cash">Cash</option>
          <option value="Card">Card</option>
          <option value="Bank Transfer">Bank Transfer</option>
        </select>
      </div>

      <div className="animate-card-in rounded-xl border border-white/10 bg-[#0A0D14] overflow-hidden" style={{ animationDelay: '120ms' }}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse">
            <thead>
              <tr>
                <th className={tableThCls}>Invoice #</th>
                <th className={tableThCls}>Date</th>
                <th className={tableThCls}>Customer</th>
                <th className={tableThCls}>Laptops</th>
                <th className={tableThCls}>HSN</th>
                <th className={`${tableThCls} text-right`}>Total</th>
                <th className={`${tableThCls} text-right`}>Paid / Due</th>
                <th className={tableThCls}>Status</th>
                <th className={`${tableThCls} text-right`}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length ? (
                filtered.map((inv, idx) => (
                  <tr
                    key={inv.id}
                    style={{ animationDelay: `${getStaggerDelayMs(idx, 30, 360)}ms` }}
                    className="animate-row-in table-row-smooth hover:bg-white/[0.03]"
                  >
                    <td className={`${tableTdCls} font-mono text-xs font-medium whitespace-nowrap`}>{inv.invoiceNumber}</td>
                    <td className={`${tableTdCls} tabular-nums whitespace-nowrap`}>{formatDateDDMMYYYY(inv.invoiceDate)}</td>
                    <td className={tableTdCls}>
                      <p className="font-medium text-white">{inv.customerName}</p>
                      <p className="text-xs text-slate-500 tabular-nums">{inv.customerPhone}</p>
                    </td>
                    <td className={`${tableTdCls} text-xs text-slate-400 max-w-xs truncate`}>
                      {(inv.items || []).map((i) => `${i.productName} ×${i.qty}`).join(', ')}
                    </td>
                    <td className={`${tableTdCls} font-mono text-xs`}>{getInvoiceHsnSummary(inv)}</td>
                    <td className={`${tableTdCls} text-right font-mono font-semibold tabular-nums whitespace-nowrap`}>
                      {formatINR(inv.grandTotal)}
                    </td>
                    <td className={`${tableTdCls} text-right font-mono text-xs tabular-nums whitespace-nowrap`}>
                      {formatINR(inv.amountPaid)} / {formatINR(inv.balanceDue)}
                    </td>
                    <td className={tableTdCls}><PaymentStatusText status={inv.paymentStatus} /></td>
                    <td className={`${tableTdCls} text-right`}>
                      <button type="button" onClick={() => onViewInvoice(inv)} className={`${btnPrimaryCls} px-3 py-1.5 text-xs`}>
                        Open invoice
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="animate-fade-in px-5 py-10 text-center text-sm text-slate-500">
                    No invoices found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
