import React, { useMemo, useState } from 'react';
import { Calendar, Download, Printer, Search } from 'lucide-react';
import type { AppDataSnapshot, Invoice, PaymentMethod } from '../../types';
import {
  DEFAULT_STORE_ADDRESS,
  STORE_EMAIL,
  STORE_GSTIN,
  STORE_NAME,
  STORE_PHONE,
  formatDateDDMMYYYY,
  formatINR,
} from '../../lib/format';
import { getInvoiceHsnSummary } from '../InvoiceModal';
import { buildXlsxBlob } from '../../lib/excelBackup';
import { getStaggerDelayMs } from '../../lib/motion';
import {
  PaymentStatusText,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
  tableTdCls,
  tableThCls,
} from '../ui';

interface Props {
  data: AppDataSnapshot;
  onViewInvoice: (invoice: Invoice) => void;
  onNotify: (msg: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function getMonthKey(dateStr?: string | null): string {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const match = dateStr.match(/^(\d{4})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : '';
}

function formatMonthLabel(key: string): string {
  if (key === 'all') return 'All Months';
  const [y, m] = key.split('-');
  const idx = Number(m) - 1;
  if (!y || Number.isNaN(idx) || idx < 0 || idx > 11) return key;
  return `${MONTH_NAMES[idx]} ${y}`;
}

function currentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export const MonthlyRecordView: React.FC<Props> = ({ data, onViewInvoice, onNotify }) => {
  const thisMonth = useMemo(() => currentMonthKey(), []);

  const monthSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        bills: number;
        units: number;
        totalBilled: number;
        amountPaid: number;
        balanceDue: number;
        paidCount: number;
        partialCount: number;
        pendingCount: number;
      }
    >();

    for (const inv of data.invoices) {
      const key = getMonthKey(inv.invoiceDate) || thisMonth;
      const existing = map.get(key) || {
        key,
        bills: 0,
        units: 0,
        totalBilled: 0,
        amountPaid: 0,
        balanceDue: 0,
        paidCount: 0,
        partialCount: 0,
        pendingCount: 0,
      };
      existing.bills += 1;
      existing.units += (inv.items || []).reduce((a, i) => a + (Number(i.qty) || 0), 0);
      existing.totalBilled += Number(inv.grandTotal) || 0;
      existing.amountPaid += Number(inv.amountPaid) || 0;
      existing.balanceDue += Number(inv.balanceDue) || 0;
      if (inv.paymentStatus === 'Paid') existing.paidCount += 1;
      else if (inv.paymentStatus === 'Partial') existing.partialCount += 1;
      else existing.pendingCount += 1;
      map.set(key, existing);
    }

    return [...map.values()].sort((a, b) => b.key.localeCompare(a.key));
  }, [data.invoices, thisMonth]);

  const monthOptions = useMemo(() => {
    const keys = new Set<string>([thisMonth]);
    for (const ms of monthSummaries) keys.add(ms.key);
    return [...keys].sort((a, b) => b.localeCompare(a));
  }, [monthSummaries, thisMonth]);

  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const cur = currentMonthKey();
    if (data.invoices.some((inv) => getMonthKey(inv.invoiceDate) === cur)) return cur;
    const latest = [...data.invoices]
      .map((inv) => getMonthKey(inv.invoiceDate))
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a))[0];
    return latest || cur;
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const monthInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.invoices]
      .filter((inv) => {
        if (selectedMonth !== 'all' && getMonthKey(inv.invoiceDate) !== selectedMonth) return false;
        if (statusFilter && inv.paymentStatus !== statusFilter) return false;
        if (q) {
          const itemsText = (inv.items || []).map((i) => `${i.productName} ${i.hsnCode || '8471'}`).join(' ');
          const hay = `${inv.invoiceNumber} ${inv.customerName} ${inv.customerPhone} ${inv.paymentMethod} ${itemsText} ${formatDateDDMMYYYY(inv.invoiceDate)}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.invoiceDate || '').localeCompare(b.invoiceDate || '') || a.invoiceNumber.localeCompare(b.invoiceNumber));
  }, [data.invoices, selectedMonth, statusFilter, search]);

  const totals = useMemo(() => {
    const byMethod: Record<PaymentMethod, number> = {
      UPI: 0,
      Cash: 0,
      Card: 0,
      'Bank Transfer': 0,
    };
    let units = 0;
    let totalBilled = 0;
    let amountPaid = 0;
    let balanceDue = 0;
    let paidCount = 0;
    let partialCount = 0;
    let pendingCount = 0;

    for (const inv of monthInvoices) {
      units += (inv.items || []).reduce((a, i) => a + (Number(i.qty) || 0), 0);
      totalBilled += Number(inv.grandTotal) || 0;
      const paid = Number(inv.amountPaid) || 0;
      amountPaid += paid;
      balanceDue += Number(inv.balanceDue) || 0;
      if (inv.paymentMethod in byMethod) {
        byMethod[inv.paymentMethod] += paid;
      }
      if (inv.paymentStatus === 'Paid') paidCount += 1;
      else if (inv.paymentStatus === 'Partial') partialCount += 1;
      else pendingCount += 1;
    }

    return {
      bills: monthInvoices.length,
      units,
      totalBilled,
      amountPaid,
      balanceDue,
      paidCount,
      partialCount,
      pendingCount,
      byMethod,
    };
  }, [monthInvoices]);

  const handleExportExcel = async () => {
    if (!monthInvoices.length) {
      onNotify('No bills in the selected period to export.', 'warning');
      return;
    }
    try {
      const headers = [
        'Bill No',
        'Date',
        'Customer',
        'Mobile',
        'Items',
        'Qty',
        'HSN',
        'Payment Method',
        'Status',
        'Bill Total (INR)',
        'Amount Paid (INR)',
        'Balance Due (INR)',
      ];
      const rows = monthInvoices.map((inv) => {
        const qty = (inv.items || []).reduce((a, i) => a + (Number(i.qty) || 0), 0);
        const itemsText = (inv.items || []).map((i) => `${i.productName} x${i.qty}`).join('; ');
        return [
          inv.invoiceNumber,
          formatDateDDMMYYYY(inv.invoiceDate),
          inv.customerName,
          inv.customerPhone,
          itemsText,
          qty,
          getInvoiceHsnSummary(inv),
          inv.paymentMethod,
          inv.paymentStatus,
          Number(inv.grandTotal) || 0,
          Number(inv.amountPaid) || 0,
          Number(inv.balanceDue) || 0,
        ];
      });
      const summaryRow = [
        'TOTAL',
        formatMonthLabel(selectedMonth),
        `${totals.bills} bills`,
        '',
        '',
        totals.units,
        '',
        '',
        '',
        totals.totalBilled,
        totals.amountPaid,
        totals.balanceDue,
      ];

      const summarySheetRows: Array<Array<string | number>> = [
        ['Store', STORE_NAME],
        ['Period', formatMonthLabel(selectedMonth)],
        ['Total Bills', totals.bills],
        ['Total Units Sold', totals.units],
        ['Total Billed (INR)', totals.totalBilled],
        ['Amount Collected (INR)', totals.amountPaid],
        ['Balance Due (INR)', totals.balanceDue],
        ['Paid Bills', totals.paidCount],
        ['Partial Bills', totals.partialCount],
        ['Pending Bills', totals.pendingCount],
        ['UPI Total (INR)', totals.byMethod.UPI || 0],
        ['Cash Total (INR)', totals.byMethod.Cash || 0],
        ['Card Total (INR)', totals.byMethod.Card || 0],
        ['Bank Transfer Total (INR)', totals.byMethod['Bank Transfer'] || 0],
      ];

      const blob = await buildXlsxBlob([
        { name: 'Statement', headers, rows: [...rows, summaryRow] },
        { name: 'Summary', headers: ['Metric', 'Value'], rows: summarySheetRows },
      ]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `MAX-COMPUTER-statement-${selectedMonth}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify(`Exported ${formatMonthLabel(selectedMonth)} statement Excel (.xlsx).`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to export Excel statement.', 'error');
    }
  };

  const handlePrintStatement = () => {
    document.body.classList.add('printing-statement');
    const cleanup = () => {
      document.body.classList.remove('printing-statement');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);
  };

  const storeAddress = data.settings.storeAddress || DEFAULT_STORE_ADDRESS;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="animate-fade-in flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-white">Monthly Record &amp; Bill-wise Statement</h2>
          <p className="mt-1 text-sm text-slate-400">
            Track monthly sales totals, payment mode breakdown, and every bill issued in order.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          <div className="relative min-w-[190px]">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Select billing month"
              className={`${inputCls} pl-9`}
            >
              {monthOptions.map((key) => (
                <option key={key} value={key}>{formatMonthLabel(key)}</option>
              ))}
              <option value="all">All Months</option>
            </select>
          </div>
          <button type="button" onClick={handleExportExcel} className={btnSecondaryCls}>
            <Download className="h-4 w-4" />
            Export Excel
          </button>
          <button type="button" onClick={handlePrintStatement} className={btnPrimaryCls}>
            <Printer className="h-4 w-4" />
            Print statement
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '40ms' }}>
          <p className="text-xs font-medium text-slate-500">Total bills ({formatMonthLabel(selectedMonth)})</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">{totals.bills}</p>
          <p className="mt-1 text-xs text-slate-400">
            {totals.paidCount} paid · {totals.partialCount} partial · {totals.pendingCount} pending
          </p>
        </div>
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '85ms' }}>
          <p className="text-xs font-medium text-slate-500">Total billed amount</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">{formatINR(totals.totalBilled)}</p>
          <p className="mt-1 text-xs text-slate-400">{totals.units} unit{totals.units === 1 ? '' : 's'} sold</p>
        </div>
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '130ms' }}>
          <p className="text-xs font-medium text-slate-500">Amount collected</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#D4FF24] tabular-nums">{formatINR(totals.amountPaid)}</p>
          <p className="mt-1 text-xs text-slate-400">
            UPI {formatINR(totals.byMethod.UPI)} · Cash {formatINR(totals.byMethod.Cash)}
          </p>
        </div>
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '175ms' }}>
          <p className="text-xs font-medium text-slate-500">Balance due</p>
          <p className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${totals.balanceDue > 0 ? 'text-red-400' : 'text-white'}`}>
            {formatINR(totals.balanceDue)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Card {formatINR(totals.byMethod.Card)} · Bank {formatINR(totals.byMethod['Bank Transfer'])}
          </p>
        </div>
      </div>

      {/* Month-wise Overview */}
      <div className="animate-card-in rounded-xl border border-white/10 bg-[#0A0D14] overflow-hidden print:hidden" style={{ animationDelay: '190ms' }}>
        <div className="border-b border-white/10 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-white">Month-wise summary</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse">
            <thead>
              <tr>
                <th className={tableThCls}>Month</th>
                <th className={`${tableThCls} text-right`}>Bills</th>
                <th className={`${tableThCls} text-right`}>Units Sold</th>
                <th className={`${tableThCls} text-right`}>Total Billed</th>
                <th className={`${tableThCls} text-right`}>Collected</th>
                <th className={`${tableThCls} text-right`}>Balance Due</th>
                <th className={`${tableThCls} text-right`}>Action</th>
              </tr>
            </thead>
            <tbody>
              {monthSummaries.length ? (
                monthSummaries.map((ms, idx) => {
                  const isActive = selectedMonth === ms.key;
                  return (
                    <tr
                      key={ms.key}
                      onClick={() => setSelectedMonth(ms.key)}
                      style={{ animationDelay: `${getStaggerDelayMs(idx, 28, 320)}ms` }}
                      className={`animate-row-in table-row-smooth cursor-pointer ${isActive ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'}`}
                    >
                      <td className={`${tableTdCls} font-medium text-white whitespace-nowrap`}>
                        {formatMonthLabel(ms.key)}
                      </td>
                      <td className={`${tableTdCls} text-right font-mono tabular-nums`}>{ms.bills}</td>
                      <td className={`${tableTdCls} text-right font-mono tabular-nums`}>{ms.units}</td>
                      <td className={`${tableTdCls} text-right font-mono font-semibold tabular-nums`}>{formatINR(ms.totalBilled)}</td>
                      <td className={`${tableTdCls} text-right font-mono text-xs tabular-nums`}>{formatINR(ms.amountPaid)}</td>
                      <td className={`${tableTdCls} text-right font-mono text-xs tabular-nums ${ms.balanceDue > 0 ? 'text-red-400 font-semibold' : ''}`}>
                        {formatINR(ms.balanceDue)}
                      </td>
                      <td className={`${tableTdCls} text-right`}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedMonth(ms.key);
                          }}
                          className={`${isActive ? btnPrimaryCls : btnSecondaryCls} px-3 py-1 text-xs`}
                        >
                          {isActive ? 'Viewing' : 'View bills'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-sm text-slate-500">
                    No monthly billing records yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Filters for Bill-wise Statement */}
      <div className="animate-card-in smooth-kpi grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#0A0D14] p-4 print:hidden" style={{ animationDelay: '220ms' }}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter bill #, customer, mobile, laptop, HSN..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={inputCls}>
          <option value="">All payment statuses</option>
          <option value="Paid">Paid</option>
          <option value="Partial">Partial</option>
          <option value="Pending">Pending</option>
        </select>
      </div>

      {/* Printable Bill-wise Statement Table */}
      <div id="monthly-statement-print" className="animate-card-in rounded-xl border border-white/10 bg-[#0A0D14] overflow-hidden" style={{ animationDelay: '250ms' }}>
        {/* Print-only letterhead */}
        <div className="hidden print:block border-b-2 border-[#030407] pb-4 mb-4 text-[#030407]">
          <div className="flex justify-between items-start gap-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight">{STORE_NAME}</h2>
              <p className="text-xs mt-1">{storeAddress}</p>
              <p className="text-xs">Contact: {STORE_PHONE} · Email: {STORE_EMAIL}</p>
              <p className="text-xs font-mono font-semibold">GSTIN: {STORE_GSTIN}</p>
            </div>
            <div className="text-right">
              <p className="text-base font-bold">BILL-WISE STATEMENT</p>
              <p className="text-xs mt-1">Period: {formatMonthLabel(selectedMonth)}</p>
              <p className="text-xs">Total Bills: {totals.bills} · Units: {totals.units}</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-3.5 print:hidden">
          <h3 className="text-sm font-semibold text-white">
            Bill-wise statement · {formatMonthLabel(selectedMonth)}
          </h3>
          <span className="text-xs text-slate-400 font-mono tabular-nums">
            {totals.bills} bill{totals.bills === 1 ? '' : 's'} · {formatINR(totals.totalBilled)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1060px] border-collapse">
            <thead>
              <tr>
                <th className={tableThCls}>Bill #</th>
                <th className={tableThCls}>Date</th>
                <th className={tableThCls}>Customer</th>
                <th className={tableThCls}>Items / Qty</th>
                <th className={tableThCls}>HSN</th>
                <th className={tableThCls}>Method</th>
                <th className={`${tableThCls} text-right`}>Bill Total</th>
                <th className={`${tableThCls} text-right`}>Paid</th>
                <th className={`${tableThCls} text-right`}>Balance Due</th>
                <th className={tableThCls}>Status</th>
                <th className={`${tableThCls} text-right print:hidden`}>Invoice</th>
              </tr>
            </thead>
            <tbody key={`${selectedMonth}-${statusFilter}`}>
              {monthInvoices.length ? (
                monthInvoices.map((inv, idx) => {
                  const qty = (inv.items || []).reduce((a, i) => a + (Number(i.qty) || 0), 0);
                  return (
                    <tr
                      key={inv.id}
                      style={{ animationDelay: `${getStaggerDelayMs(idx, 26, 320)}ms` }}
                      className="animate-row-in table-row-smooth hover:bg-white/[0.03]"
                    >
                      <td className={`${tableTdCls} font-mono text-xs font-medium whitespace-nowrap`}>{inv.invoiceNumber}</td>
                      <td className={`${tableTdCls} tabular-nums whitespace-nowrap`}>{formatDateDDMMYYYY(inv.invoiceDate)}</td>
                      <td className={tableTdCls}>
                        <p className="font-medium text-white whitespace-nowrap">{inv.customerName}</p>
                        <p className="text-xs text-slate-500 tabular-nums">{inv.customerPhone}</p>
                      </td>
                      <td className={`${tableTdCls} text-xs text-slate-300 max-w-xs`}>
                        {(inv.items || []).map((i) => `${i.productName} ×${i.qty}`).join(', ')}
                        <span className="ml-1.5 text-slate-500">({qty})</span>
                      </td>
                      <td className={`${tableTdCls} font-mono text-xs whitespace-nowrap`}>{getInvoiceHsnSummary(inv)}</td>
                      <td className={`${tableTdCls} text-xs whitespace-nowrap`}>{inv.paymentMethod}</td>
                      <td className={`${tableTdCls} text-right font-mono font-semibold tabular-nums whitespace-nowrap`}>
                        {formatINR(inv.grandTotal)}
                      </td>
                      <td className={`${tableTdCls} text-right font-mono text-xs tabular-nums whitespace-nowrap`}>
                        {formatINR(inv.amountPaid)}
                      </td>
                      <td className={`${tableTdCls} text-right font-mono text-xs tabular-nums whitespace-nowrap ${inv.balanceDue > 0 ? 'text-red-400 font-semibold' : ''}`}>
                        {formatINR(inv.balanceDue)}
                      </td>
                      <td className={`${tableTdCls} whitespace-nowrap`}><PaymentStatusText status={inv.paymentStatus} /></td>
                      <td className={`${tableTdCls} text-right whitespace-nowrap print:hidden`}>
                        <button
                          type="button"
                          onClick={() => onViewInvoice(inv)}
                          className={`${btnPrimaryCls} px-3 py-1.5 text-xs`}
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={11} className="px-5 py-10 text-center text-sm text-slate-500">
                    No bills found for {formatMonthLabel(selectedMonth)}.
                  </td>
                </tr>
              )}
            </tbody>
            {monthInvoices.length > 0 && (
              <tfoot>
                <tr className="border-t border-white/15 bg-white/[0.04] font-semibold">
                  <td colSpan={6} className={`${tableTdCls} text-xs uppercase tracking-wide`}>
                    Total ({totals.bills} bills · {totals.units} units)
                  </td>
                  <td className={`${tableTdCls} text-right font-mono tabular-nums whitespace-nowrap`}>
                    {formatINR(totals.totalBilled)}
                  </td>
                  <td className={`${tableTdCls} text-right font-mono tabular-nums whitespace-nowrap`}>
                    {formatINR(totals.amountPaid)}
                  </td>
                  <td className={`${tableTdCls} text-right font-mono tabular-nums whitespace-nowrap ${totals.balanceDue > 0 ? 'text-red-400' : ''}`}>
                    {formatINR(totals.balanceDue)}
                  </td>
                  <td colSpan={2} className={`${tableTdCls} print:hidden`} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};
