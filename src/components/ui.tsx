import React, { createContext, useContext, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle2, AlertTriangle, Info, XCircle } from 'lucide-react';
import type { ConfirmOptions, ToastItem } from '../types';

export const AdminThemeContext = createContext<string>('');

export const inputCls =
  'w-full rounded-lg border border-white/15 bg-[#06080E] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-200 focus:border-[#D4FF24] focus:outline-none focus:ring-2 focus:ring-[#D4FF24]/20';

export const labelCls = 'block text-xs font-medium text-slate-300 mb-1.5';

export const btnPrimaryCls =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-[#1558C9] px-4 py-2 text-sm font-medium text-white transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:bg-[#1C66E3] hover:-translate-y-px active:translate-y-0 active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 whitespace-nowrap shrink-0 cursor-pointer';

export const btnAccentCls =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-[#D4FF24] px-4 py-2 text-sm font-semibold text-[#030407] transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:bg-[#C2EB1A] hover:-translate-y-px active:translate-y-0 active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 whitespace-nowrap shrink-0 cursor-pointer';

export const btnSecondaryCls =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#0E131F] px-4 py-2 text-sm font-medium text-slate-100 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-[#1558C9] hover:bg-[#141B2D] active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer';

export const btnGhostCls =
  'inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-400 transition-all duration-200 hover:bg-white/10 hover:text-white active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer';

export const btnDangerCls =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-[#DC1422] px-4 py-2 text-sm font-medium text-white transition-all duration-200 hover:bg-[#B5101B] active:scale-[0.97] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer';

export const btnDangerOutlineCls =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 transition-all duration-200 hover:bg-red-500/20 hover:border-red-400 active:scale-[0.97] whitespace-nowrap shrink-0 cursor-pointer';

export const tableThCls =
  'px-4 py-3 text-left text-xs font-medium text-slate-400 border-b border-white/10 bg-[#06080E] whitespace-nowrap';

export const tableTdCls = 'px-4 py-3 text-sm text-slate-200 border-b border-white/[0.06] align-middle';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  headerActions?: React.ReactNode;
}

const maxWidthMap = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-3xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-5xl',
};

export const Modal: React.FC<ModalProps> = ({
  open,
  title,
  onClose,
  children,
  maxWidth = 'lg',
  headerActions,
}) => {
  const themeClass = useContext(AdminThemeContext);
  const [rendered, setRendered] = React.useState(open);
  const [closing, setClosing] = React.useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      return;
    }
    if (!rendered) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!rendered) return null;

  return createPortal(
    <div
      className={`themed-modal-overlay ${themeClass} ${
        closing ? 'animate-backdrop-out pointer-events-none' : 'animate-backdrop-in'
      } fixed inset-0 z-50 flex items-center justify-center bg-[#030407]/80 p-4 backdrop-blur-sm`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`${closing ? 'animate-modal-out' : 'animate-modal-in'} w-full ${maxWidthMap[maxWidth]} max-h-[90dvh] flex flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0A0D14] text-slate-100 shadow-2xl shadow-black/70`}
      >
        <div className="shrink-0 flex items-center justify-between gap-4 border-b border-white/10 px-6 py-4 bg-[#06080E]">
          <h2 className="text-base font-semibold text-white truncate">{title}</h2>
          <div className="flex items-center gap-2 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-all duration-200 hover:bg-white/10 hover:text-white active:scale-95 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5">{children}</div>
      </div>
    </div>,
    document.body
  );
};

interface ConfirmDialogProps {
  options: ConfirmOptions | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ options, onConfirm, onCancel }) => {
  return (
    <Modal open={Boolean(options)} title={options?.title || 'Confirm'} onClose={onCancel} maxWidth="sm">
      <p className="text-sm leading-relaxed text-slate-300">{options?.message}</p>
      <div className="mt-6 flex items-center justify-end gap-3">
        <button type="button" onClick={onCancel} className={btnGhostCls}>
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={options?.danger === false ? btnPrimaryCls : btnDangerCls}
        >
          {options?.okLabel || 'Confirm'}
        </button>
      </div>
    </Modal>
  );
};

export const ToastStack: React.FC<{ toasts: ToastItem[]; onDismiss: (id: string) => void }> = ({
  toasts,
  onDismiss,
}) => {
  if (!toasts.length) return null;
  return (
    <div
      className="fixed bottom-5 right-5 z-[60] flex max-w-sm flex-col gap-2.5 print:hidden"
      aria-live="polite"
      aria-atomic="true"
    >
      {toasts.map((t) => {
        const icon =
          t.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-[#D4FF24] shrink-0" />
          ) : t.type === 'error' ? (
            <XCircle className="h-4 w-4 text-red-400 shrink-0" />
          ) : t.type === 'warning' ? (
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
          ) : (
            <Info className="h-4 w-4 text-[#60A5FA] shrink-0" />
          );
        return (
          <div
            key={t.id}
            role="status"
            className="animate-toast-in flex items-center gap-3 rounded-lg border border-white/15 bg-[#0A0D14] px-4 py-3 text-sm text-white shadow-2xl shadow-black/60"
          >
            {icon}
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#0A0D14] px-6 py-12 text-center">
    <p className="text-sm font-semibold text-white">{title}</p>
    <p className="mt-1 max-w-sm text-sm text-slate-400">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const StockText: React.FC<{ stock: number; threshold: number }> = ({ stock, threshold }) => {
  const s = Number(stock) || 0;
  if (s <= 0) {
    return <span className="text-xs font-medium text-red-400 tabular-nums">Out of stock</span>;
  }
  if (s <= threshold) {
    return <span className="text-xs font-medium text-amber-300 tabular-nums">Low stock ({s})</span>;
  }
  return <span className="text-xs font-medium text-[#D4FF24] tabular-nums">In stock ({s})</span>;
};

export const PaymentStatusText: React.FC<{ status: 'Paid' | 'Partial' | 'Pending' }> = ({ status }) => {
  const cls =
    status === 'Paid'
      ? 'text-[#D4FF24]'
      : status === 'Partial'
      ? 'text-amber-300'
      : 'text-red-400';
  return <span className={`text-xs font-medium ${cls}`}>{status}</span>;
};
