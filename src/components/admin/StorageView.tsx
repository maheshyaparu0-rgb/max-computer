import React, { useMemo, useState } from 'react';
import { Download, RefreshCw, Settings, Trash2 } from 'lucide-react';
import type { AppDataSnapshot, ConfirmOptions } from '../../types';
import { MAX_VIDEO_BYTES, formatBytes, formatDateDDMMYYYY } from '../../lib/format';
import {
  applyBackupRestore,
  clearBillingInvoiceStockData,
  clearDashboardData,
  exportExcelZipBackup,
  parseBackupFile,
} from '../../lib/db';
import { btnDangerOutlineCls, btnPrimaryCls, btnSecondaryCls, inputCls } from '../ui';

const SUPABASE_FREE_FILE_STORAGE_BYTES = 1024 * 1024 * 1024; // 1 GB
const SUPABASE_FREE_DB_LIMIT_BYTES = 500 * 1024 * 1024; // 500 MB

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
  const [includeMedia, setIncludeMedia] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [clearingAction, setClearingAction] = useState<'dashboard' | 'billing' | null>(null);
  const [restoreReport, setRestoreReport] = useState<{ ok: boolean; text: string } | null>(null);

  const cloudUsage = useMemo(() => {
    let mediaBytes = 0;
    let mediaCount = 0;
    for (const list of data.mediaByProduct.values()) {
      for (const m of list) {
        mediaBytes += Number(m.size) || 0;
        mediaCount += 1;
      }
    }
    const dbPayload = {
      products: data.products,
      customers: data.customers,
      suppliers: data.suppliers,
      purchases: data.purchases,
      sales: data.sales,
      invoices: data.invoices,
      stockMovements: data.stockMovements,
      payments: data.payments,
      expenses: data.expenses,
      repairs: data.repairs,
    };
    const estDbBytes = new Blob([JSON.stringify(dbPayload)]).size;
    const filePct = Math.min(100, (mediaBytes / SUPABASE_FREE_FILE_STORAGE_BYTES) * 100);
    const dbPct = Math.min(100, (estDbBytes / SUPABASE_FREE_DB_LIMIT_BYTES) * 100);
    return { mediaBytes, mediaCount, estDbBytes, filePct, dbPct };
  }, [data]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to refresh Supabase usage.', 'error');
    } finally {
      window.setTimeout(() => setRefreshing(false), 350);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const { blob, filename, mediaCount } = await exportExcelZipBackup(includeMedia);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      await onRefresh();
      onNotify(
        includeMedia
          ? `ZIP backup downloaded (Excel sheet + ${mediaCount} media file${mediaCount === 1 ? '' : 's'}).`
          : 'Excel backup (.xlsx) downloaded successfully.',
        'success'
      );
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
        title: 'Restore backup to Supabase?',
        message: `Replace all current Supabase records with the backup from ${formatDateDDMMYYYY(preview.exportedAt)} (${preview.productCount} products, ${preview.repairCount} repair jobs, ${preview.mediaCount} media file(s))? This cannot be undone.`,
        okLabel: 'Overwrite & restore',
      });
      if (!ok) return;
      const { mediaCount } = await applyBackupRestore(preview.parsed);
      await onRefresh();
      setRestoreReport({
        ok: true,
        text: `Restore complete: uploaded ${preview.productCount} products, ${preview.repairCount} repair job(s), and ${mediaCount} media file(s) to Supabase.`,
      });
      onNotify('Backup restored to Supabase.', 'success');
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
        'This permanently removes all sales, invoices, purchases, expenses, payments, stock movement history, customers, and suppliers from Supabase. Your Display & Stock laptops, photos, repair jobs, and store settings will stay safe.',
      okLabel: 'Delete dashboard data',
    });
    if (!ok) return;
    setClearingAction('dashboard');
    try {
      const res = await clearDashboardData();
      await onRefresh();
      onNotify(
        res.deletedRows > 0
          ? `Deleted ${res.deletedRows} dashboard record(s) from Supabase.`
          : 'Dashboard data is already empty in Supabase.',
        res.deletedRows > 0 ? 'success' : 'info'
      );
    } catch (err) {
      await onRefresh().catch(() => {});
      onNotify(err instanceof Error ? err.message : 'Failed to clear dashboard data.', 'error');
    } finally {
      setClearingAction(null);
    }
  };

  const handleClearBillingInvoiceStock = async () => {
    const ok = await onConfirm({
      title: 'Remove billing, invoice & stock data?',
      message:
        'This permanently deletes all sales, invoices, payments, customers, stock history, and stock-only laptops from Supabase, and resets Display laptop stock units to 0.',
      okLabel: 'Clear billing, invoice & stock',
    });
    if (!ok) return;
    setClearingAction('billing');
    try {
      const res = await clearBillingInvoiceStockData();
      await onRefresh();
      const totalChanges = res.deletedRows + res.deletedStockOnlyProducts + res.resetDisplayProducts;
      onNotify(
        totalChanges > 0
          ? `Cleared ${res.deletedRows} record(s), removed ${res.deletedStockOnlyProducts} stock-only laptop(s), and reset ${res.resetDisplayProducts} Display laptop(s) to 0 stock.`
          : 'Billing, invoice, and stock records are already empty.',
        totalChanges > 0 ? 'success' : 'info'
      );
    } catch (err) {
      await onRefresh().catch(() => {});
      onNotify(err instanceof Error ? err.message : 'Failed to clear data.', 'error');
    } finally {
      setClearingAction(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="animate-fade-in">
        <h1 className="text-2xl font-bold tracking-tight text-white">Backup &amp; Storage</h1>
        <p className="mt-1 text-sm text-slate-400">
          Monitor your Supabase Free Plan limits, export Excel + media ZIP backups, and manage store preferences.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Supabase Storage Usage */}
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-6 space-y-5" style={{ animationDelay: '60ms' }}>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Supabase storage usage</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Free Plan · Max {formatBytes(MAX_VIDEO_BYTES)} per file upload
              </p>
            </div>
            <button type="button" onClick={handleRefresh} className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition-colors hover:text-[#D4FF24] cursor-pointer">
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin-once' : ''}`} />
              Refresh
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="text-slate-400">
                  File storage ({cloudUsage.mediaCount} file{cloudUsage.mediaCount === 1 ? '' : 's'}): {formatBytes(cloudUsage.mediaBytes)} of {formatBytes(SUPABASE_FREE_FILE_STORAGE_BYTES)}
                </span>
                <span className="font-mono font-semibold text-white tabular-nums">{cloudUsage.filePct.toFixed(2)}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="animate-meter-grow h-full rounded-full bg-sky-400 transition-all duration-500"
                  style={{ width: `${Math.max(cloudUsage.mediaBytes > 0 ? 1 : 0, cloudUsage.filePct)}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="text-slate-400">
                  Database records (est.): {formatBytes(cloudUsage.estDbBytes)} of {formatBytes(SUPABASE_FREE_DB_LIMIT_BYTES)}
                </span>
                <span className="font-mono font-semibold text-white tabular-nums">{cloudUsage.dbPct.toFixed(2)}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="animate-meter-grow h-full rounded-full bg-[#D4FF24] transition-all duration-500"
                  style={{ width: `${Math.max(cloudUsage.estDbBytes > 0 ? 1 : 0, cloudUsage.dbPct)}%` }}
                />
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-500 border-t border-white/10 pt-3 leading-relaxed">
            All records, repair jobs, invoices, photos, and videos are saved exclusively in <strong className="text-slate-300">Supabase</strong> (no browser storage used). Free plan includes <strong className="text-slate-300">1 GB</strong> file storage, <strong className="text-slate-300">500 MB</strong> database, and <strong className="text-slate-300">50 MB</strong> max upload size per file.
          </p>
        </div>

        {/* Backup Export / Restore */}
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-6 space-y-5" style={{ animationDelay: '120ms' }}>
          <div>
            <h3 className="text-sm font-semibold text-white">Export Excel backup</h3>
            <p className="mt-1 text-xs text-slate-500">
              Download all store records in a multi-sheet Excel workbook (.xlsx) bundled with uploaded photos and videos inside a ZIP archive.
            </p>
            <label className="mt-3 inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={includeMedia}
                onChange={(e) => setIncludeMedia(e.target.checked)}
                className="h-4 w-4 rounded border-white/20 accent-[#D4FF24]"
              />
              Include uploaded photos &amp; videos (ZIP file)
            </label>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="button" onClick={handleExport} disabled={exporting} className={btnPrimaryCls}>
                <Download className="h-4 w-4" />
                {exporting
                  ? 'Preparing...'
                  : includeMedia
                  ? 'Download ZIP (Excel + Media)'
                  : 'Download Excel (.xlsx)'}
              </button>
              {data.settings.lastBackupAt && (
                <span className="text-xs text-slate-500 tabular-nums">
                  Last backup: {formatDateDDMMYYYY(data.settings.lastBackupAt)}
                </span>
              )}
            </div>
          </div>

          <div className="border-t border-white/10 pt-5">
            <h3 className="text-sm font-semibold text-white">Restore backup to Supabase</h3>
            <p className="mt-1 text-xs text-slate-500 mb-3">
              Select a MAX COMPUTER backup <strong className="text-slate-300">.zip</strong> (Excel + media) or standalone <strong className="text-slate-300">.xlsx</strong> file. Validates all data and media before overwriting Supabase.
            </p>
            <input
              type="file"
              accept=".zip,.xlsx,application/zip,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleImport}
              className={inputCls}
            />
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
            Update address, opening hours, low-stock threshold, or delete dashboard transaction data from Supabase.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={onOpenSettings} className={btnSecondaryCls}>
            <Settings className="h-4 w-4" />
            Store settings
          </button>
          <button
            type="button"
            onClick={handleClearBillingInvoiceStock}
            disabled={clearingAction !== null}
            className={`${btnDangerOutlineCls} disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {clearingAction === 'billing' ? 'Clearing...' : 'Clear billing, invoice & stock'}
          </button>
          <button
            type="button"
            onClick={handleClearDashboard}
            disabled={clearingAction !== null}
            className={`${btnDangerOutlineCls} disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {clearingAction === 'dashboard' ? 'Deleting...' : 'Delete dashboard data'}
          </button>
        </div>
      </div>
    </div>
  );
};
