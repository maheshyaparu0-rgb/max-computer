import React, { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, ShieldCheck, Settings, Trash2 } from 'lucide-react';
import type { AppDataSnapshot, ConfirmOptions } from '../../types';
import { formatBytes, formatDateDDMMYYYY, todayISO } from '../../lib/format';
import {
  applyBackupRestore,
  clearBillingInvoiceStockData,
  clearDashboardData,
  exportFullBackupJson,
  parseBackupFile,
} from '../../lib/db';
import { btnDangerOutlineCls, btnPrimaryCls, btnSecondaryCls, inputCls } from '../ui';

interface Props {
  data: AppDataSnapshot;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type: 'success' | 'error' | 'warning' | 'info') => void;
  onConfirm: (opts: ConfirmOptions) => Promise<boolean>;
  onOpenSettings: () => void;
}

export const StorageView: React.FC<Props> = ({
  data,
  onRefresh,
  onNotify,
  onConfirm,
  onOpenSettings,
}) => {
  const [usageText, setUsageText] = useState('Checking storage...');
  const [pct, setPct] = useState(0);
  const [persistText, setPersistText] = useState('Checking persistence status...');
  const [includeMedia, setIncludeMedia] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [restoreReport, setRestoreReport] = useState<{ ok: boolean; text: string } | null>(null);

  const refreshEstimate = useCallback(async () => {
    setRefreshing(true);
    window.setTimeout(() => setRefreshing(false), 550);
    if (navigator.storage && navigator.storage.estimate) {
      try {
        const est = await navigator.storage.estimate();
        const used = est.usage || 0;
        const quota = est.quota || 0;
        const nextPct = quota > 0 ? Math.min(100, (used / quota) * 100) : 0;
        setUsageText(`Used ${formatBytes(used)} of ${formatBytes(quota)} estimated browser quota`);
        setPct(nextPct);
      } catch {
        setUsageText('Storage estimate unavailable in this browser.');
      }
    } else {
      setUsageText('Storage estimation is not supported in this browser.');
    }

    if (navigator.storage && navigator.storage.persisted) {
      try {
        const persisted = await navigator.storage.persisted();
        setPersistText(
          persisted
            ? 'Persistent storage is granted. Your browser retains local data unless cleared manually.'
            : 'Persistent storage is in best-effort mode.'
        );
      } catch {
        setPersistText('Persistence status unavailable.');
      }
    } else {
      setPersistText('Persistent storage API is not supported in this browser.');
    }
  }, []);

  useEffect(() => {
    refreshEstimate();
  }, [refreshEstimate]);

  const handleRequestPersist = async () => {
    if (!navigator.storage || !navigator.storage.persist) {
      onNotify('Persistent storage API is unsupported in this browser.', 'warning');
      return;
    }
    const granted = await navigator.storage.persist();
    await refreshEstimate();
    onNotify(
      granted ? 'Persistent storage granted.' : 'Browser declined persistent storage request.',
      granted ? 'success' : 'info'
    );
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const json = await exportFullBackupJson(includeMedia);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `max-computer-backup-${todayISO()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      await onRefresh();
      onNotify('Backup downloaded successfully.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Backup export failed.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreReport(null);
    try {
      const preview = await parseBackupFile(file);
      const ok = await onConfirm({
        title: 'Restore backup & overwrite?',
        message: `Replace all current records with the backup from ${formatDateDDMMYYYY(preview.exportedAt)} (${preview.productCount} products, ${preview.repairCount} repair jobs)? This cannot be undone.`,
        okLabel: 'Overwrite & restore',
      });
      if (!ok) return;
      const { mediaCount } = await applyBackupRestore(preview.parsed);
      await onRefresh();
      setRestoreReport({
        ok: true,
        text: `Restore complete: loaded ${preview.productCount} products, ${preview.repairCount} repair job(s), and ${mediaCount} media file(s).`,
      });
      onNotify('Backup restored successfully.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Restore failed.';
      setRestoreReport({ ok: false, text: msg });
      onNotify(msg, 'error');
    }
  };

  const handleClearDashboard = async () => {
    const ok = await onConfirm({
      title: 'Delete all dashboard data?',
      message:
        'This permanently removes all sales, invoices, purchases, expenses, payments, stock movement history, customers, and suppliers shown on the dashboard. Your Display & Stock laptops, photos, and store settings will stay safe.',
      okLabel: 'Delete dashboard data',
    });
    if (!ok) return;
    await clearDashboardData();
    await onRefresh();
    onNotify('All dashboard data deleted.', 'success');
  };

  const handleClearBillingInvoiceStock = async () => {
    const ok = await onConfirm({
      title: 'Remove billing, invoice & stock data?',
      message:
        'This permanently deletes all sales, invoices, payments, customers, stock history, and stock-only laptops, and resets Display laptop stock units to 0.',
      okLabel: 'Clear billing, invoice & stock',
    });
    if (!ok) return;
    await clearBillingInvoiceStockData();
    await onRefresh();
    onNotify('Billing, invoice, and stock data removed.', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="animate-fade-in">
        <h1 className="text-2xl font-bold tracking-tight text-white">Backup &amp; Storage</h1>
        <p className="mt-1 text-sm text-slate-400">
          Monitor local IndexedDB quota, export JSON backups, and manage store preferences.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Storage Usage */}
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-6 space-y-4" style={{ animationDelay: '60ms' }}>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Browser storage usage</h3>
            <button type="button" onClick={refreshEstimate} className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition-colors hover:text-[#D4FF24] cursor-pointer">
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin-once' : ''}`} />
              Refresh
            </button>
          </div>
          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-slate-400">{usageText}</span>
              <span className="font-mono font-semibold text-white tabular-nums">{pct.toFixed(2)}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div className="animate-meter-grow meter-shimmer h-full rounded-full bg-[#D4FF24] transition-all duration-500" style={{ width: `${Math.max(1, pct)}%` }} />
            </div>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">{persistText}</p>
          <button type="button" onClick={handleRequestPersist} className={btnSecondaryCls}>
            <ShieldCheck className="h-4 w-4" />
            Request persistent storage
          </button>
          <p className="text-xs text-slate-500 border-t border-white/10 pt-3">
            All records, compressed images, and videos are stored locally in IndexedDB (<code className="font-mono text-[11px]">maxComputerDB</code>). Export a backup regularly for safety across device changes.
          </p>
        </div>

        {/* Backup Export / Restore */}
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-6 space-y-5" style={{ animationDelay: '120ms' }}>
          <div>
            <h3 className="text-sm font-semibold text-white">Export JSON backup</h3>
            <p className="mt-1 text-xs text-slate-500">
              Download a full snapshot of products, purchases, sales, invoices, customers, suppliers, repair jobs, and settings.
            </p>
            <label className="mt-3 inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={includeMedia}
                onChange={(e) => setIncludeMedia(e.target.checked)}
                className="h-4 w-4 rounded border-white/20 accent-[#D4FF24]"
              />
              Include uploaded photos &amp; videos (Base64)
            </label>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="button" onClick={handleExport} disabled={exporting} className={btnPrimaryCls}>
                <Download className="h-4 w-4" />
                {exporting ? 'Preparing...' : 'Download backup'}
              </button>
              {data.settings.lastBackupAt && (
                <span className="text-xs text-slate-500 tabular-nums">
                  Last backup: {formatDateDDMMYYYY(data.settings.lastBackupAt)}
                </span>
              )}
            </div>
          </div>

          <div className="border-t border-white/10 pt-5">
            <h3 className="text-sm font-semibold text-white">Restore from backup</h3>
            <p className="mt-1 text-xs text-slate-500 mb-3">
              Validates schema version and enforces the 25-product limit before overwriting.
            </p>
            <input type="file" accept="application/json,.json" onChange={handleImport} className={inputCls} />
            {restoreReport && (
              <p className={`animate-banner-in mt-3 text-xs font-medium ${restoreReport.ok ? 'text-[#D4FF24]' : 'text-red-400'}`}>
                {restoreReport.text}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Store Settings & Data Cleanup */}
      <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4" style={{ animationDelay: '180ms' }}>
        <div>
          <h3 className="text-sm font-semibold text-white">Store preferences &amp; data cleanup</h3>
          <p className="mt-1 text-xs text-slate-500">
            Update address, opening hours, low-stock threshold, admin PIN, or delete dashboard transaction data.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={onOpenSettings} className={btnSecondaryCls}>
            <Settings className="h-4 w-4" />
            Store &amp; PIN settings
          </button>
          <button type="button" onClick={handleClearBillingInvoiceStock} className={btnDangerOutlineCls}>
            <Trash2 className="h-3.5 w-3.5" />
            Clear billing, invoice &amp; stock
          </button>
          <button type="button" onClick={handleClearDashboard} className={btnDangerOutlineCls}>
            <Trash2 className="h-3.5 w-3.5" />
            Delete dashboard data
          </button>
        </div>
      </div>
    </div>
  );
};
