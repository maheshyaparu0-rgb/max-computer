import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { Plus, Settings, AlertTriangle, ArrowRight } from 'lucide-react';
import type { AppDataSnapshot, AppRoute } from '../../types';
import { computeMetrics } from '../../lib/db';
import { MAX_PRODUCTS, formatDateDDMMYYYY, formatINR, todayISO } from '../../lib/format';
import { getStaggerDelayMs } from '../../lib/motion';
import { StockText, btnAccentCls, btnSecondaryCls, tableTdCls, tableThCls } from '../ui';

interface Props {
  data: AppDataSnapshot;
  onNavigate: (route: AppRoute) => void;
  onOpenExpense: () => void;
  onOpenSettings: () => void;
}

const BRAND_COLORS = ['#1558C9', '#D4FF24', '#38BDF8', '#94A3B8', '#DC1422', '#22C55E', '#F59E0B'];

const darkTooltipStyle = {
  backgroundColor: '#0A0D14',
  border: '1px solid rgba(255,255,255,0.16)',
  borderRadius: '8px',
  color: '#F8FAFC',
  fontSize: '12px',
};

export const DashboardView: React.FC<Props> = ({
  data,
  onNavigate,
  onOpenExpense,
  onOpenSettings,
}) => {
  const m = useMemo(() => computeMetrics(data), [data]);

  const monthlyData = useMemo(() => {
    const months: string[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    return months.map((ym) => ({
      month: `${ym.slice(5)}/${ym.slice(2, 4)}`,
      Sales: data.sales
        .filter((s) => (s.saleDate || '').startsWith(ym))
        .reduce((a, s) => a + s.grandTotal, 0),
      Purchases: data.purchases
        .filter((p) => (p.purchaseDate || '').startsWith(ym))
        .reduce((a, p) => a + p.totalAmount, 0),
    }));
  }, [data.sales, data.purchases]);

  const revExpData = useMemo(
    () => [
      { label: 'Revenue', amount: m.revenueReceived },
      { label: 'Expenses', amount: m.expensesTotal },
      { label: 'Gross Profit', amount: m.grossProfit },
      { label: 'Net Profit', amount: m.netEstimatedProfit },
    ],
    [m]
  );

  const stockByBrand = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of data.products) {
      map.set(p.brand, (map.get(p.brand) || 0) + (Number(p.stock) || 0));
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [data.products]);

  const topModels = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of data.sales) {
      for (const item of s.items || []) {
        map.set(item.productName, (map.get(item.productName) || 0) + item.qty);
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, units]) => ({ name: name.length > 20 ? `${name.slice(0, 18)}…` : name, units }));
  }, [data.sales]);

  const recentTx = useMemo(() => {
    return [
      ...data.sales.map((s) => ({
        id: s.id,
        date: s.saleDate,
        createdAt: s.createdAt,
        type: 'Sale',
        ref: s.invoiceNumber,
        party: s.customerName,
        summary: (s.items || []).map((i) => `${i.productName} ×${i.qty}`).join(', '),
        amount: s.grandTotal,
        status: s.paymentStatus,
      })),
      ...data.purchases.map((p) => ({
        id: p.id,
        date: p.purchaseDate,
        createdAt: p.createdAt,
        type: 'Purchase',
        ref: p.invoiceNumber,
        party: p.supplierName,
        summary: `${p.productName} ×${p.qty}`,
        amount: p.totalAmount,
        status: p.paymentStatus,
      })),
    ]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 12);
  }, [data.sales, data.purchases]);

  const kpis = [
    { label: 'Display', value: `${m.totalProducts}/${MAX_PRODUCTS}`, foot: 'Unique configurations', accent: 'text-white' },
    { label: 'Total units', value: String(m.totalStockUnits), foot: 'Available across models', accent: 'text-white' },
    { label: 'Total sales', value: formatINR(m.totalSalesAmount), foot: `${data.sales.length} invoices issued`, accent: 'text-[#D4FF24]' },
    { label: 'Revenue received', value: formatINR(m.revenueReceived), foot: `Receivable: ${formatINR(m.pendingReceivables)}`, accent: 'text-[#60A5FA]' },
    { label: 'Total purchases', value: formatINR(m.totalPurchasesAmount), foot: `${data.purchases.length} supplier bills`, accent: 'text-white' },
    { label: 'Total expenses', value: formatINR(m.expensesTotal), foot: `Includes ${formatINR(m.totalManualExpenses)} manual`, accent: 'text-white' },
    { label: 'Gross profit', value: formatINR(m.grossProfit), foot: 'Sales minus COGS', accent: 'text-[#D4FF24]' },
    { label: 'Net estimated profit', value: formatINR(m.netEstimatedProfit), foot: 'Received minus expenses', accent: 'text-[#60A5FA]' },
    { label: "Today's sales", value: formatINR(m.todaySales), foot: formatDateDDMMYYYY(todayISO()), accent: 'text-white' },
    { label: 'Monthly sales', value: formatINR(m.monthlySales), foot: 'Current calendar month', accent: 'text-white' },
  ];

  return (
    <div className="space-y-6">
      <div className="animate-fade-in flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Business Dashboard</h1>
          <p className="mt-1 text-sm text-slate-400">
            Live inventory, revenue, COGS profit, and transaction overview.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={onOpenExpense} className={btnSecondaryCls}>
            <Plus className="h-4 w-4" />
            Add expense
          </button>
          <button type="button" onClick={onOpenSettings} className={btnAccentCls}>
            <Settings className="h-4 w-4" />
            Settings
          </button>
        </div>
      </div>

      {m.lowStockProducts.length > 0 && (
        <div className="animate-banner-in flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-5 py-3.5 text-sm text-amber-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0" />
            <span>
              <strong>{m.lowStockProducts.length}</strong> model{m.lowStockProducts.length === 1 ? '' : 's'} at or below the low-stock threshold ({m.threshold} units).
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('stock')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-amber-200 hover:text-white whitespace-nowrap cursor-pointer"
          >
            Review stock
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Flat Hairline KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {kpis.map((k, idx) => (
          <div
            key={k.label}
            style={{ animationDelay: `${getStaggerDelayMs(idx, 35, 320)}ms` }}
            className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-4"
          >
            <p className="text-xs font-medium text-slate-400">{k.label}</p>
            <p className={`mt-2 font-mono text-xl font-semibold tabular-nums ${k.accent}`}>
              {k.value}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 truncate">{k.foot}</p>
          </div>
        ))}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '160ms' }}>
          <h3 className="text-sm font-semibold text-white mb-4">Monthly Sales vs Purchases</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                <Tooltip contentStyle={darkTooltipStyle} formatter={(val) => formatINR(Number(val) || 0)} />
                <Legend wrapperStyle={{ fontSize: 12, color: '#CBD5E1' }} />
                <Bar dataKey="Sales" fill="#D4FF24" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Purchases" fill="#1558C9" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '220ms' }}>
          <h3 className="text-sm font-semibold text-white mb-4">Revenue, Expenses &amp; Profit</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revExpData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                <Tooltip contentStyle={darkTooltipStyle} formatter={(val) => formatINR(Number(val) || 0)} />
                <Bar dataKey="amount" radius={[4, 4, 0, 0]}>
                  {revExpData.map((entry, idx) => (
                    <Cell key={entry.label} fill={['#1558C9', '#DC1422', '#D4FF24', '#38BDF8'][idx % 4]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '280ms' }}>
          <h3 className="text-sm font-semibold text-white mb-4">Stock Units by Brand</h3>
          <div className="h-64">
            {stockByBrand.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={stockByBrand}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={88}
                    paddingAngle={2}
                    stroke="#0A0D14"
                    strokeWidth={2}
                  >
                    {stockByBrand.map((entry, idx) => (
                      <Cell key={entry.name} fill={BRAND_COLORS[idx % BRAND_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={darkTooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12, color: '#CBD5E1' }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-500">
                No inventory data yet.
              </div>
            )}
          </div>
        </div>

        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '340ms' }}>
          <h3 className="text-sm font-semibold text-white mb-4">Top Selling Models (Units)</h3>
          <div className="h-64">
            {topModels.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topModels} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11, fill: '#CBD5E1' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={darkTooltipStyle} />
                  <Bar dataKey="units" fill="#D4FF24" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-500">
                No sales recorded yet.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Low Stock */}
      <div className="animate-card-in rounded-xl border border-white/10 bg-[#0A0D14] overflow-hidden" style={{ animationDelay: '240ms' }}>
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-white">Low-stock products (≤ {m.threshold})</h3>
          <button
            type="button"
            onClick={() => onNavigate('stock')}
            className="text-xs font-medium text-[#D4FF24] hover:underline cursor-pointer"
          >
            Manage stock
          </button>
        </div>
        <div className="divide-y divide-white/[0.06]">
          {m.lowStockProducts.length ? (
            m.lowStockProducts.map((p, idx) => (
              <div
                key={p.id}
                style={{ animationDelay: `${getStaggerDelayMs(idx, 28, 300)}ms` }}
                className="animate-row-in table-row-smooth flex items-center justify-between px-5 py-3 text-sm hover:bg-white/[0.03]"
              >
                <span className="font-medium text-slate-100">{p.brand} {p.model}</span>
                <StockText stock={p.stock} threshold={m.threshold} />
              </div>
            ))
          ) : (
            <p className="px-5 py-6 text-sm text-slate-400">All models are comfortably stocked.</p>
          )}
        </div>
      </div>

      {/* Recent Transactions Table */}
      <div className="animate-card-in rounded-xl border border-white/10 bg-[#0A0D14] overflow-hidden" style={{ animationDelay: '280ms' }}>
        <div className="border-b border-white/10 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-white">Recent transactions</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse">
            <thead>
              <tr>
                <th className={tableThCls}>Date</th>
                <th className={tableThCls}>Type</th>
                <th className={tableThCls}>Reference</th>
                <th className={tableThCls}>Party</th>
                <th className={tableThCls}>Summary</th>
                <th className={`${tableThCls} text-right`}>Amount</th>
                <th className={tableThCls}>Status</th>
              </tr>
            </thead>
            <tbody>
              {recentTx.length ? (
                recentTx.map((t, idx) => (
                  <tr
                    key={`${t.type}-${t.id}`}
                    style={{ animationDelay: `${getStaggerDelayMs(idx, 26, 320)}ms` }}
                    className="animate-row-in table-row-smooth hover:bg-white/[0.03]"
                  >
                    <td className={`${tableTdCls} tabular-nums whitespace-nowrap`}>{formatDateDDMMYYYY(t.date)}</td>
                    <td className={tableTdCls}>
                      <span className={t.type === 'Sale' ? 'text-xs font-medium text-[#D4FF24]' : 'text-xs font-medium text-[#60A5FA]'}>
                        {t.type}
                      </span>
                    </td>
                    <td className={`${tableTdCls} font-mono text-xs whitespace-nowrap`}>{t.ref}</td>
                    <td className={tableTdCls}>{t.party}</td>
                    <td className={`${tableTdCls} text-slate-400 max-w-xs truncate`}>{t.summary}</td>
                    <td className={`${tableTdCls} text-right font-mono font-medium tabular-nums whitespace-nowrap text-white`}>
                      {formatINR(t.amount)}
                    </td>
                    <td className={`${tableTdCls} text-xs text-slate-400`}>{t.status}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-sm text-slate-500">
                    No transactions recorded yet.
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
