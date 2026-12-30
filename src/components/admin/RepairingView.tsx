import React, { useMemo, useState } from 'react';
import { AlertTriangle, BellRing, Check, Copy, MessageCircle, Plus, Search, Wrench, X } from 'lucide-react';
import type {
  ConfirmOptions,
  PaymentStatus,
  RepairJob,
  RepairStatus,
} from '../../types';
import { STORE_NAME, STORE_PHONE, formatDateDDMMYYYY, formatINR, todayISO } from '../../lib/format';
import { deleteRepair, saveRepair } from '../../lib/db';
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
  repairs: RepairJob[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type: 'success' | 'error' | 'warning' | 'info') => void;
  onConfirm: (opts: ConfirmOptions) => Promise<boolean>;
}

const REPAIR_STATUSES: RepairStatus[] = [
  'Received',
  'Diagnosing',
  'Waiting Parts',
  'Completed',
  'Delivered',
];

const emptyForm = {
  id: '',
  jobNumber: '',
  customerName: '',
  customerPhone: '',
  deviceBrand: '',
  deviceModel: '',
  serialNumber: '',
  issue: '',
  diagnosis: '',
  status: 'Received' as RepairStatus,
  estimatedCost: '',
  finalCost: '',
  advancePaid: '',
  paymentStatus: 'Pending' as PaymentStatus,
  receivedDate: todayISO(),
  expectedDate: '',
  deliveredDate: '',
};

function getStatusColor(status: RepairStatus): string {
  switch (status) {
    case 'Delivered':
      return 'text-[#D4FF24]';
    case 'Completed':
      return 'text-emerald-400';
    case 'Waiting Parts':
      return 'text-amber-300';
    case 'Diagnosing':
      return 'text-sky-400';
    default:
      return 'text-slate-300';
  }
}

function normalizeWhatsAppPhone(phone: string): string | null {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return null;
}

const REPAIR_COMPLETED_NOTIFICATION_MESSAGE = [
  '🔔 *REPAIR COMPLETED – READY FOR COLLECTION*',
  '',
  'Dear Customer,',
  '',
  'Your product repair is complete and ready for collection.',
  '',
  'Please visit us and collect your product at your earliest convenience.',
  '',
  'Thank you!',
  '*Repair Service Department*',
].join('\n');

const UNCOLLECTED_NOTICE_MESSAGE = [
  '⚠️ *IMPORTANT NOTICE – UNCOLLECTED REPAIRED ITEMS*',
  '',
  'Dear Customer,',
  '',
  'Please collect your repaired product as soon as possible after receiving the completion notification.',
  '',
  '*Note:* We are not responsible for any loss or damage caused by delayed collection, subject to applicable laws and terms.',
  '',
  'Thank you for your cooperation.',
  '',
  '*Repair Service Department*',
].join('\n');

function buildRepairWhatsAppUrl(r: RepairJob): string | null {
  const waPhone = normalizeWhatsAppPhone(r.customerPhone);
  if (!waPhone) return null;
  const device = `${r.deviceBrand} ${r.deviceModel}`.trim() || 'your device';
  const billAmt = r.finalCost > 0 ? r.finalCost : r.estimatedCost;
  const balance = Math.max(0, billAmt - (r.advancePaid || 0));
  const lines = [
    `Hello ${r.customerName || 'Customer'},`,
    `Update from ${STORE_NAME} regarding your repair job:`,
    `• Job #: ${r.jobNumber}`,
    `• Device: ${device}${r.serialNumber ? ` (SN: ${r.serialNumber})` : ''}`,
    ...(r.issue ? [`• Issue: ${r.issue}`] : []),
    `• Status: *${r.status}*`,
    ...(r.diagnosis ? [`• Diagnosis / Notes: ${r.diagnosis}`] : []),
    ...(r.receivedDate ? [`• Received Date: ${formatDateDDMMYYYY(r.receivedDate)}`] : []),
    ...(r.expectedDate && r.status !== 'Delivered'
      ? [`• Expected Delivery: ${formatDateDDMMYYYY(r.expectedDate)}`]
      : []),
    ...(r.deliveredDate ? [`• Delivered Date: ${formatDateDDMMYYYY(r.deliveredDate)}`] : []),
    ...(billAmt > 0 ? [`• ${r.finalCost > 0 ? 'Final' : 'Estimated'} Cost: ${formatINR(billAmt)}`] : []),
    ...(r.advancePaid > 0 ? [`• Paid: ${formatINR(r.advancePaid)}`] : []),
    ...(billAmt > 0 ? [`• Balance Due: ${formatINR(balance)} (${r.paymentStatus})`] : []),
    `Contact: ${STORE_PHONE}`,
  ];
  if (r.status === 'Completed') {
    lines.push('', REPAIR_COMPLETED_NOTIFICATION_MESSAGE);
  }
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

function buildCompletedNotificationWhatsAppUrl(phone: string): string | null {
  const waPhone = normalizeWhatsAppPhone(phone);
  if (!waPhone) return null;
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(REPAIR_COMPLETED_NOTIFICATION_MESSAGE)}`;
}

function buildUncollectedNoticeWhatsAppUrl(phone: string): string | null {
  const waPhone = normalizeWhatsAppPhone(phone);
  if (!waPhone) return null;
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(UNCOLLECTED_NOTICE_MESSAGE)}`;
}

function openWhatsAppLink(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export const RepairingView: React.FC<Props> = ({ repairs, onRefresh, onNotify, onConfirm }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [autoWhatsApp, setAutoWhatsApp] = useState(true);
  const [lastWaAction, setLastWaAction] = useState<{ jobNumber: string; phone: string; url: string; status: RepairStatus } | null>(null);
  const [formError, setFormError] = useState('');
  const [noticeModalOpen, setNoticeModalOpen] = useState(false);
  const [noticeType, setNoticeType] = useState<'notification' | 'notice'>('notification');
  const [noticePhone, setNoticePhone] = useState('');
  const [noticeError, setNoticeError] = useState('');
  const [copiedNotice, setCopiedNotice] = useState(false);

  const stats = useMemo(() => {
    let inProgress = 0;
    let completed = 0;
    let pendingBalance = 0;
    for (const r of repairs) {
      if (r.status === 'Received' || r.status === 'Diagnosing' || r.status === 'Waiting Parts') {
        inProgress += 1;
      } else if (r.status === 'Completed') {
        completed += 1;
      }
      const billAmt = r.finalCost > 0 ? r.finalCost : r.estimatedCost;
      pendingBalance += Math.max(0, billAmt - (r.advancePaid || 0));
    }
    return {
      total: repairs.length,
      inProgress,
      completed,
      pendingBalance,
    };
  }, [repairs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return repairs.filter((r) => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (q) {
        const hay = `${r.jobNumber} ${r.customerName} ${r.customerPhone} ${r.deviceBrand} ${r.deviceModel} ${r.serialNumber} ${r.issue} ${r.diagnosis} ${r.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [repairs, search, statusFilter]);

  const openAdd = () => {
    setForm({ ...emptyForm, receivedDate: todayISO() });
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (r: RepairJob) => {
    setForm({
      id: r.id,
      jobNumber: r.jobNumber,
      customerName: r.customerName,
      customerPhone: r.customerPhone,
      deviceBrand: r.deviceBrand,
      deviceModel: r.deviceModel,
      serialNumber: r.serialNumber,
      issue: r.issue,
      diagnosis: r.diagnosis,
      status: r.status,
      estimatedCost: r.estimatedCost ? String(r.estimatedCost) : '',
      finalCost: r.finalCost ? String(r.finalCost) : '',
      advancePaid: r.advancePaid ? String(r.advancePaid) : '',
      paymentStatus: r.paymentStatus,
      receivedDate: r.receivedDate || todayISO(),
      expectedDate: r.expectedDate || '',
      deliveredDate: r.deliveredDate || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const hasAny =
      form.customerName.trim() ||
      form.customerPhone.trim() ||
      form.deviceBrand.trim() ||
      form.deviceModel.trim() ||
      form.issue.trim();
    if (!hasAny) {
      const msg = 'Please enter at least a customer name, device, or repair issue.';
      setFormError(msg);
      onNotify(msg, 'error');
      return;
    }

    const isEdit = Boolean(form.id);
    try {
      const savedJob = await saveRepair({
        id: form.id || undefined,
        customerName: form.customerName,
        customerPhone: form.customerPhone,
        deviceBrand: form.deviceBrand,
        deviceModel: form.deviceModel,
        serialNumber: form.serialNumber,
        issue: form.issue,
        diagnosis: form.diagnosis,
        status: form.status,
        estimatedCost: Math.max(0, Number(form.estimatedCost) || 0),
        finalCost: Math.max(0, Number(form.finalCost) || 0),
        advancePaid: Math.max(0, Number(form.advancePaid) || 0),
        paymentStatus: form.paymentStatus,
        receivedDate: form.receivedDate || todayISO(),
        expectedDate: form.expectedDate,
        deliveredDate: form.deliveredDate,
      });

      await onRefresh();
      setModalOpen(false);

      const waUrl = buildRepairWhatsAppUrl(savedJob);
      if (waUrl && autoWhatsApp) {
        setLastWaAction({
          jobNumber: savedJob.jobNumber,
          phone: savedJob.customerPhone,
          url: waUrl,
          status: savedJob.status,
        });
        openWhatsAppLink(waUrl);
        onNotify(
          savedJob.status === 'Completed'
            ? `${isEdit ? 'Repair job updated' : 'Repair job saved'} — Job details & completion notification opened in WhatsApp for ${savedJob.customerPhone}.`
            : `${isEdit ? 'Repair job updated' : 'Repair job saved'} — WhatsApp message opened for ${savedJob.customerPhone}.`,
          'success'
        );
      } else {
        if (waUrl) {
          setLastWaAction({
            jobNumber: savedJob.jobNumber,
            phone: savedJob.customerPhone,
            url: waUrl,
            status: savedJob.status,
          });
        }
        onNotify(isEdit ? 'Repair job updated.' : 'Repair job saved.', 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save repair job.';
      setFormError(msg);
      onNotify(msg, 'error');
    }
  };

  const handleQuickStatus = async (r: RepairJob, nextStatus: RepairStatus) => {
    try {
      const updatedJob = await saveRepair({
        id: r.id,
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        deviceBrand: r.deviceBrand,
        deviceModel: r.deviceModel,
        serialNumber: r.serialNumber,
        issue: r.issue,
        diagnosis: r.diagnosis,
        status: nextStatus,
        estimatedCost: r.estimatedCost,
        finalCost: r.finalCost,
        advancePaid: r.advancePaid,
        paymentStatus: r.paymentStatus,
        receivedDate: r.receivedDate,
        expectedDate: r.expectedDate,
        deliveredDate: nextStatus === 'Delivered' ? r.deliveredDate || todayISO() : r.deliveredDate,
      });
      await onRefresh();

      const waUrl = buildRepairWhatsAppUrl(updatedJob);
      if (waUrl) {
        setLastWaAction({
          jobNumber: updatedJob.jobNumber,
          phone: updatedJob.customerPhone,
          url: waUrl,
          status: nextStatus,
        });
        openWhatsAppLink(waUrl);
        onNotify(
          nextStatus === 'Completed'
            ? `${r.jobNumber} marked as Completed — Job details & completion notification opened in WhatsApp for ${updatedJob.customerPhone}.`
            : `${r.jobNumber} marked as ${nextStatus} — WhatsApp opened for ${updatedJob.customerPhone}.`,
          'success'
        );
      } else {
        onNotify(`${r.jobNumber} marked as ${nextStatus}.`, 'success');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update repair status.', 'error');
    }
  };

  const activeNoticeText =
    noticeType === 'notification' ? REPAIR_COMPLETED_NOTIFICATION_MESSAGE : UNCOLLECTED_NOTICE_MESSAGE;

  const openNoticeModal = (type: 'notification' | 'notice' = 'notification', phone = '') => {
    setNoticeType(type);
    setNoticePhone(phone.replace(/\D/g, '').slice(-10));
    setNoticeError('');
    setCopiedNotice(false);
    setNoticeModalOpen(true);
  };

  const handleSendQuickNotice = (e: React.FormEvent) => {
    e.preventDefault();
    setNoticeError('');
    const waUrl =
      noticeType === 'notification'
        ? buildCompletedNotificationWhatsAppUrl(noticePhone)
        : buildUncollectedNoticeWhatsAppUrl(noticePhone);
    if (!waUrl) {
      setNoticeError('Enter a valid 10-digit mobile number.');
      return;
    }
    openWhatsAppLink(waUrl);
    onNotify(
      noticeType === 'notification'
        ? `Completion notification opened in WhatsApp for ${noticePhone}.`
        : `Uncollected item notice opened in WhatsApp for ${noticePhone}.`,
      'success'
    );
    setNoticeModalOpen(false);
  };

  const handleCopyNotice = async () => {
    try {
      await navigator.clipboard.writeText(activeNoticeText);
      setCopiedNotice(true);
      onNotify(
        noticeType === 'notification' ? 'Notification message copied.' : 'Notice message copied.',
        'success'
      );
      setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      onNotify('Unable to copy automatically. Please select and copy the text.', 'warning');
    }
  };

  const handleDelete = async (r: RepairJob) => {
    const label = `${r.jobNumber} (${r.customerName || r.deviceModel || 'Repair job'})`;
    const ok = await onConfirm({
      title: 'Delete repair job?',
      message: `Remove ${label} from repairing records?`,
      okLabel: 'Delete job',
    });
    if (!ok) return;
    try {
      await deleteRepair(r.id);
      await onRefresh();
      onNotify('Repair job deleted.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete repair job.', 'error');
    }
  };

  const billAmtPreview = (Number(form.finalCost) || 0) > 0 ? Number(form.finalCost) : Number(form.estimatedCost) || 0;
  const balancePreview = Math.max(0, billAmtPreview - (Number(form.advancePaid) || 0));

  return (
    <div className="space-y-6">
      <div className="animate-fade-in flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Repairing</h1>
          <p className="mt-1 text-sm text-slate-400">
            Track customer laptop repair jobs, diagnostics, parts status, and service charges.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openNoticeModal('notification')}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3.5 py-2.5 text-sm font-medium text-sky-200 hover:bg-sky-500/20 hover:border-sky-400/50 transition-colors cursor-pointer"
          >
            <BellRing className="h-4 w-4 text-sky-300" />
            Notify ready
          </button>
          <button
            type="button"
            onClick={() => openNoticeModal('notice')}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-sm font-medium text-amber-200 hover:bg-amber-500/20 hover:border-amber-400/50 transition-colors cursor-pointer"
          >
            <AlertTriangle className="h-4 w-4 text-amber-300" />
            Send notice
          </button>
          <button type="button" onClick={openAdd} className={btnPrimaryCls}>
            <Plus className="h-4 w-4" />
            Add repair job
          </button>
        </div>
      </div>

      {lastWaAction && (
        <div className="animate-banner-in flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-5 py-3 text-sm text-emerald-100">
          <div className="flex items-center gap-2.5">
            <MessageCircle className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              WhatsApp update ready for <strong>{lastWaAction.jobNumber}</strong> ({lastWaAction.status}) to{' '}
              <span className="font-mono">+91 {lastWaAction.phone.replace(/^91/, '')}</span>.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {buildCompletedNotificationWhatsAppUrl(lastWaAction.phone) ? (
              <a
                href={buildCompletedNotificationWhatsAppUrl(lastWaAction.phone)!}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  onNotify(`Completion notification opened in WhatsApp for ${lastWaAction.phone}.`, 'success')
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-400 px-3 py-1.5 text-xs font-semibold text-[#030407] hover:bg-sky-300 transition-colors"
              >
                <BellRing className="h-3.5 w-3.5" />
                Notify ready
              </a>
            ) : null}
            {buildUncollectedNoticeWhatsAppUrl(lastWaAction.phone) ? (
              <a
                href={buildUncollectedNoticeWhatsAppUrl(lastWaAction.phone)!}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  onNotify(`Uncollected notice opened in WhatsApp for ${lastWaAction.phone}.`, 'success')
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-[#030407] hover:bg-amber-300 transition-colors"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Send notice
              </a>
            ) : null}
            <a
              href={lastWaAction.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-[#030407] hover:bg-emerald-400 transition-colors"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Send on WhatsApp
            </a>
            <button
              type="button"
              onClick={() => setLastWaAction(null)}
              aria-label="Dismiss WhatsApp notice"
              className="rounded-lg p-1 text-emerald-200/70 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '40ms' }}>
          <p className="text-xs font-medium text-slate-500">Total repair jobs</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">{stats.total}</p>
        </div>
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '85ms' }}>
          <p className="text-xs font-medium text-slate-500">In progress</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-300 tabular-nums">{stats.inProgress}</p>
        </div>
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '130ms' }}>
          <p className="text-xs font-medium text-slate-500">Ready / completed</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#D4FF24] tabular-nums">{stats.completed}</p>
        </div>
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '175ms' }}>
          <p className="text-xs font-medium text-slate-500">Pending service balance</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">{formatINR(stats.pendingBalance)}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="animate-card-in smooth-kpi grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#0A0D14] p-4" style={{ animationDelay: '180ms' }}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search job #, customer, mobile, laptop, issue..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={inputCls}>
          <option value="">All repair statuses</option>
          {REPAIR_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {/* Repair Jobs Table */}
      <div className="animate-card-in rounded-xl border border-white/10 bg-[#0A0D14] overflow-hidden" style={{ animationDelay: '220ms' }}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px] border-collapse">
            <thead>
              <tr>
                <th className={tableThCls}>Job #</th>
                <th className={tableThCls}>Received</th>
                <th className={tableThCls}>Customer</th>
                <th className={tableThCls}>Device &amp; Issue</th>
                <th className={tableThCls}>Status</th>
                <th className={`${tableThCls} text-right`}>Cost</th>
                <th className={`${tableThCls} text-right`}>Paid</th>
                <th className={`${tableThCls} text-right`}>Balance</th>
                <th className={tableThCls}>Payment</th>
                <th className={`${tableThCls} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length ? (
                filtered.map((r, idx) => {
                  const billAmt = r.finalCost > 0 ? r.finalCost : r.estimatedCost;
                  const balance = Math.max(0, billAmt - (r.advancePaid || 0));
                  return (
                    <tr
                      key={r.id}
                      style={{ animationDelay: `${getStaggerDelayMs(idx, 30, 360)}ms` }}
                      className="animate-row-in table-row-smooth hover:bg-white/[0.03]"
                    >
                      <td className={`${tableTdCls} font-mono text-xs font-medium whitespace-nowrap`}>{r.jobNumber}</td>
                      <td className={`${tableTdCls} tabular-nums whitespace-nowrap`}>{formatDateDDMMYYYY(r.receivedDate)}</td>
                      <td className={tableTdCls}>
                        <p className="font-medium text-white whitespace-nowrap">{r.customerName || '—'}</p>
                        <p className="text-xs text-slate-500 tabular-nums">{r.customerPhone || '—'}</p>
                      </td>
                      <td className={tableTdCls}>
                        <p className="font-medium text-slate-100">
                          {`${r.deviceBrand} ${r.deviceModel}`.trim() || 'Laptop / Device'}
                          {r.serialNumber ? <span className="ml-2 font-mono text-[11px] text-slate-500">{r.serialNumber}</span> : null}
                        </p>
                        <p className="text-xs text-slate-400 max-w-xs truncate">{r.issue || r.diagnosis || '—'}</p>
                      </td>
                      <td className={tableTdCls}>
                        <select
                          value={r.status}
                          onChange={(e) => handleQuickStatus(r, e.target.value as RepairStatus)}
                          aria-label={`Status for ${r.jobNumber}`}
                          className={`rounded-md border border-white/10 bg-[#06080E] px-2.5 py-1 text-xs font-medium focus:border-[#D4FF24] focus:outline-none cursor-pointer ${getStatusColor(r.status)}`}
                        >
                          {REPAIR_STATUSES.map((s) => (
                            <option key={s} value={s} className="text-slate-200 bg-[#06080E]">{s}</option>
                          ))}
                        </select>
                      </td>
                      <td className={`${tableTdCls} text-right font-mono text-xs tabular-nums whitespace-nowrap`}>
                        {formatINR(billAmt)}
                        {r.finalCost > 0 && r.estimatedCost > 0 && r.finalCost !== r.estimatedCost && (
                          <div className="text-[11px] text-slate-500">Est: {formatINR(r.estimatedCost)}</div>
                        )}
                      </td>
                      <td className={`${tableTdCls} text-right font-mono text-xs tabular-nums whitespace-nowrap`}>
                        {formatINR(r.advancePaid)}
                      </td>
                      <td className={`${tableTdCls} text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${balance > 0 ? 'text-red-400' : 'text-[#D4FF24]'}`}>
                        {formatINR(balance)}
                      </td>
                      <td className={`${tableTdCls} whitespace-nowrap`}>
                        <PaymentStatusText status={r.paymentStatus} />
                      </td>
                      <td className={`${tableTdCls} text-right whitespace-nowrap`}>
                        <div className="inline-flex items-center gap-2">
                          {buildCompletedNotificationWhatsAppUrl(r.customerPhone) ? (
                            <a
                              href={buildCompletedNotificationWhatsAppUrl(r.customerPhone)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() =>
                                onNotify(`Completion notification opened in WhatsApp for ${r.customerPhone}.`, 'success')
                              }
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/20 hover:border-sky-400/50 transition-colors cursor-pointer"
                              title="Send repair completed notification on WhatsApp"
                            >
                              <BellRing className="h-3.5 w-3.5 text-sky-300" />
                              Notify
                            </a>
                          ) : null}
                          {buildUncollectedNoticeWhatsAppUrl(r.customerPhone) ? (
                            <a
                              href={buildUncollectedNoticeWhatsAppUrl(r.customerPhone)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() =>
                                onNotify(`Uncollected notice opened in WhatsApp for ${r.customerPhone}.`, 'success')
                              }
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20 hover:border-amber-400/50 transition-colors cursor-pointer"
                              title="Send uncollected item notice on WhatsApp"
                            >
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />
                              Notice
                            </a>
                          ) : null}
                          {buildRepairWhatsAppUrl(r) ? (
                            <a
                              href={buildRepairWhatsAppUrl(r)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`${btnSecondaryCls} px-2.5 py-1.5 text-xs`}
                              title="Send repair job details on WhatsApp"
                            >
                              <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                              WhatsApp
                            </a>
                          ) : null}
                          <button type="button" onClick={() => openEdit(r)} className={`${btnSecondaryCls} px-3 py-1.5 text-xs`}>
                            Edit
                          </button>
                          <button type="button" onClick={() => handleDelete(r)} className={btnDangerOutlineCls}>
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={10} className="animate-fade-in px-5 py-12 text-center">
                    <Wrench className="mx-auto mb-2.5 h-7 w-7 text-slate-600 animate-hero-float" />
                    <p className="text-sm text-slate-400">No repair jobs recorded yet.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Repair Job Modal */}
      <Modal
        open={modalOpen}
        title={form.id ? `Edit Repair Job ${form.jobNumber}` : 'Add Repair Job'}
        onClose={() => setModalOpen(false)}
        maxWidth="xl"
      >
        <form onSubmit={handleSave} noValidate className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Customer name</label>
              <input
                value={form.customerName}
                onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                placeholder="Full name"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Mobile number</label>
              <input
                type="tel"
                maxLength={10}
                value={form.customerPhone}
                onChange={(e) => setForm({ ...form, customerPhone: e.target.value.replace(/\D/g, '') })}
                placeholder="10-digit mobile"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Device brand</label>
              <input
                value={form.deviceBrand}
                onChange={(e) => setForm({ ...form, deviceBrand: e.target.value })}
                placeholder="e.g. HP, Dell, Lenovo"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Device model</label>
              <input
                value={form.deviceModel}
                onChange={(e) => setForm({ ...form, deviceModel: e.target.value })}
                placeholder="e.g. Pavilion 15, Inspiron"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Serial / service tag</label>
              <input
                value={form.serialNumber}
                onChange={(e) => setForm({ ...form, serialNumber: e.target.value })}
                placeholder="Optional"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Repair status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as RepairStatus })}
                className={inputCls}
              >
                {REPAIR_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={labelCls}>Issue / problem reported</label>
            <textarea
              rows={2}
              value={form.issue}
              onChange={(e) => setForm({ ...form, issue: e.target.value })}
              placeholder="e.g. Screen broken, not charging, motherboard dead, keyboard keys stuck..."
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Diagnosis / work done</label>
            <textarea
              rows={2}
              value={form.diagnosis}
              onChange={(e) => setForm({ ...form, diagnosis: e.target.value })}
              placeholder="Technician inspection notes, replaced parts..."
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>Received date</label>
              <input
                type="date"
                value={form.receivedDate}
                onChange={(e) => setForm({ ...form, receivedDate: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Expected delivery</label>
              <input
                type="date"
                value={form.expectedDate}
                onChange={(e) => setForm({ ...form, expectedDate: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Delivered date</label>
              <input
                type="date"
                value={form.deliveredDate}
                onChange={(e) => setForm({ ...form, deliveredDate: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className={labelCls}>Estimated cost (₹)</label>
              <input
                type="number"
                min={0}
                step={1}
                value={form.estimatedCost}
                onChange={(e) => setForm({ ...form, estimatedCost: e.target.value })}
                placeholder="0"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Final cost (₹)</label>
              <input
                type="number"
                min={0}
                step={1}
                value={form.finalCost}
                onChange={(e) => setForm({ ...form, finalCost: e.target.value })}
                placeholder="0"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Advance / paid (₹)</label>
              <input
                type="number"
                min={0}
                step={1}
                value={form.advancePaid}
                onChange={(e) => setForm({ ...form, advancePaid: e.target.value })}
                placeholder="0"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Payment status</label>
              <select
                value={form.paymentStatus}
                onChange={(e) => setForm({ ...form, paymentStatus: e.target.value as PaymentStatus })}
                className={inputCls}
              >
                <option value="Pending">Pending</option>
                <option value="Partial">Partial</option>
                <option value="Paid">Paid</option>
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={autoWhatsApp}
              onChange={(e) => setAutoWhatsApp(e.target.checked)}
              className="h-4 w-4 rounded border-white/20 accent-[#D4FF24]"
            />
            Automatically open pre-filled WhatsApp update message on save
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
            <p className="text-xs text-slate-400">
              Balance due:{' '}
              <span className={`font-mono font-semibold ${balancePreview > 0 ? 'text-red-400' : 'text-[#D4FF24]'}`}>
                {formatINR(balancePreview)}
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className={btnGhostCls}>
                Cancel
              </button>
              <button type="submit" className={btnPrimaryCls}>
                Save repair job
              </button>
            </div>
          </div>
          {formError && <p className="text-xs font-medium text-red-400">{formError}</p>}
        </form>
      </Modal>

      {/* Direct Send Notification / Notice Modal */}
      <Modal
        open={noticeModalOpen}
        title={
          noticeType === 'notification'
            ? 'Send Repair Completion Notification'
            : 'Send Uncollected Item Notice'
        }
        onClose={() => setNoticeModalOpen(false)}
        maxWidth="md"
      >
        <form onSubmit={handleSendQuickNotice} noValidate className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-lg border border-white/10 bg-[#06080E] p-1">
            <button
              type="button"
              onClick={() => {
                setNoticeType('notification');
                setCopiedNotice(false);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                noticeType === 'notification'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-500/40'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <BellRing className="h-3.5 w-3.5" />
              Completion Notification
            </button>
            <button
              type="button"
              onClick={() => {
                setNoticeType('notice');
                setCopiedNotice(false);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                noticeType === 'notice'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Uncollected Notice
            </button>
          </div>

          {repairs.some((r) => Boolean(normalizeWhatsAppPhone(r.customerPhone))) && (
            <div>
              <label className={labelCls}>Select repair job (optional)</label>
              <select
                value=""
                onChange={(e) => {
                  const chosen = repairs.find((r) => r.id === e.target.value);
                  if (chosen) {
                    setNoticePhone(chosen.customerPhone.replace(/\D/g, '').slice(-10));
                    setNoticeError('');
                  }
                }}
                className={inputCls}
              >
                <option value="">Choose a customer repair job...</option>
                {repairs
                  .filter((r) => Boolean(normalizeWhatsAppPhone(r.customerPhone)))
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.jobNumber} · {r.customerName || 'Customer'} ({r.customerPhone}) — {r.status}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div>
            <label className={labelCls}>Customer WhatsApp mobile number *</label>
            <input
              type="tel"
              maxLength={10}
              value={noticePhone}
              onChange={(e) => {
                setNoticePhone(e.target.value.replace(/\D/g, ''));
                setNoticeError('');
              }}
              placeholder="10-digit mobile number"
              className={inputCls}
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-400">Message preview</label>
              <button
                type="button"
                onClick={handleCopyNotice}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 hover:text-[#D4FF24] transition-colors cursor-pointer"
              >
                {copiedNotice ? <Check className="h-3.5 w-3.5 text-[#D4FF24]" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedNotice ? 'Copied' : 'Copy text'}
              </button>
            </div>
            <pre
              className={`whitespace-pre-wrap rounded-lg border bg-[#06080E] p-3.5 font-sans text-xs leading-relaxed text-slate-200 ${
                noticeType === 'notification' ? 'border-sky-500/25' : 'border-amber-500/25'
              }`}
            >
              {activeNoticeText}
            </pre>
          </div>

          {noticeError && <p className="text-xs font-medium text-red-400">{noticeError}</p>}

          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <button type="button" onClick={() => setNoticeModalOpen(false)} className={btnGhostCls}>
              Cancel
            </button>
            <button
              type="submit"
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold text-[#030407] transition-colors cursor-pointer ${
                noticeType === 'notification'
                  ? 'bg-sky-400 hover:bg-sky-300'
                  : 'bg-amber-400 hover:bg-amber-300'
              }`}
            >
              <MessageCircle className="h-4 w-4" />
              Send on WhatsApp
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
