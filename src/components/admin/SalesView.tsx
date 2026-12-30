import React, { useMemo, useState } from 'react';
import { CheckCircle2, MessageCircle, Plus, Trash2, X } from 'lucide-react';
import type { AppDataSnapshot, CartLine, Invoice, PaymentMethod, PaymentStatus } from '../../types';
import { buildInvoiceWhatsAppUrl, formatINR, todayISO } from '../../lib/format';
import { createSale } from '../../lib/db';
import {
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
  onInvoiceCreated: (invoiceId: string, autoWhatsApp?: boolean) => Promise<Invoice | null>;
  embedded?: boolean;
}

export const SalesView: React.FC<Props> = ({ data, onRefresh, onNotify, onInvoiceCreated, embedded = false }) => {
  const available = useMemo(() => data.products.filter((p) => p.stock > 0), [data.products]);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [itemPrice, setItemPrice] = useState('');
  const [itemHsn, setItemHsn] = useState('8471');
  const [itemSerial, setItemSerial] = useState('');
  const [cartError, setCartError] = useState('');

  const [existingCustomerId, setExistingCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [saleDate, setSaleDate] = useState(todayISO());
  const [customBillNo, setCustomBillNo] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Paid');
  const [amountReceived, setAmountReceived] = useState('0');
  const [autoWhatsApp, setAutoWhatsApp] = useState(true);
  const [lastBillWa, setLastBillWa] = useState<{
    invoiceNumber: string;
    customerName: string;
    customerPhone: string;
    total: number;
    url: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedProduct = available.find((p) => p.id === selectedProductId);

  const handleAddToCart = (e: React.FormEvent) => {
    e.preventDefault();
    setCartError('');
    if (!selectedProduct) {
      setCartError('Select an available laptop first.');
      return;
    }
    const qty = Math.floor(Number(itemQty) || 0);
    const unitPrice = Math.max(0, Number(itemPrice) || 0);
    const alreadyInCart = cart
      .filter((c) => c.productId === selectedProduct.id)
      .reduce((a, c) => a + c.qty, 0);

    if (qty <= 0 || alreadyInCart + qty > selectedProduct.stock) {
      setCartError(
        `Insufficient stock for ${selectedProduct.brand} ${selectedProduct.model}. Available: ${selectedProduct.stock}, already in cart: ${alreadyInCart}.`
      );
      return;
    }

    setCart((prev) => [
      ...prev,
      {
        productId: selectedProduct.id,
        productName: `${selectedProduct.brand} ${selectedProduct.model}`,
        qty,
        unitPrice,
        hsnCode: (itemHsn || selectedProduct.hsnCode || '8471').trim(),
        serialNumber: itemSerial.trim(),
      },
    ]);
    setItemQty('1');
    setItemSerial('');
  };

  const totalUnits = cart.reduce((a, c) => a + c.qty, 0);
  const grandTotal = cart.reduce((a, c) => a + c.qty * c.unitPrice, 0);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const invoiceId = await createSale({
        customerName,
        customerPhone,
        saleDate,
        customBillNumber: customBillNo,
        paymentMethod,
        paymentStatus,
        amountReceivedInput: Number(amountReceived) || 0,
        items: cart,
        storeAddress: data.settings.storeAddress,
      });
      setCart([]);
      setExistingCustomerId('');
      setCustomerName('');
      setCustomerPhone('');
      setCustomBillNo('');
      setAmountReceived('0');
      setPaymentStatus('Paid');
      setSaleDate(todayISO());
      await onRefresh();
      const createdInvoice = await onInvoiceCreated(invoiceId, autoWhatsApp);
      if (createdInvoice) {
        const waUrl = buildInvoiceWhatsAppUrl(createdInvoice, data.settings.storeAddress);
        if (waUrl) {
          setLastBillWa({
            invoiceNumber: createdInvoice.invoiceNumber,
            customerName: createdInvoice.customerName,
            customerPhone: createdInvoice.customerPhone,
            total: createdInvoice.grandTotal,
            url: waUrl,
          });
        } else {
          setLastBillWa(null);
        }
        onNotify(
          autoWhatsApp && waUrl
            ? `Invoice ${createdInvoice.invoiceNumber} generated & opened in customer's WhatsApp.`
            : autoWhatsApp && !waUrl
              ? `Invoice ${createdInvoice.invoiceNumber} generated. Mobile number is invalid for WhatsApp.`
              : `Invoice ${createdInvoice.invoiceNumber} generated.`,
          autoWhatsApp && !waUrl ? 'warning' : 'success'
        );
      } else {
        onNotify('Sale completed and invoice generated.', 'success');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Checkout failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="animate-fade-in">
        {embedded ? (
          <h2 className="text-lg font-semibold tracking-tight text-white">New Bill</h2>
        ) : (
          <h1 className="text-2xl font-bold tracking-tight text-white">Billing</h1>
        )}
        <p className="mt-1 text-sm text-slate-400">
          Enter customer details, add laptops with live stock validation, and complete payment to generate MC invoices.
        </p>
      </div>

      {lastBillWa && (
        <div className="animate-banner-in flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            <div className="text-sm">
              <p className="font-semibold text-white">
                Bill {lastBillWa.invoiceNumber} ready for {lastBillWa.customerName} ({formatINR(lastBillWa.total)})
              </p>
              <p className="mt-0.5 text-xs text-emerald-200/80">
                WhatsApp chat prepared for +91 {lastBillWa.customerPhone}. Tap below if the browser blocked auto-open.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={lastBillWa.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              <MessageCircle className="h-4 w-4" />
              Send on WhatsApp
            </a>
            <button
              type="button"
              onClick={() => setLastBillWa(null)}
              aria-label="Dismiss WhatsApp banner"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-emerald-200/80 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* 1. Customer */}
      <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '50ms' }}>
        <h3 className="text-sm font-semibold text-white mb-4">1. Customer</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className={labelCls}>Existing customer quick fill</label>
            <select
              value={existingCustomerId}
              onChange={(e) => {
                const id = e.target.value;
                setExistingCustomerId(id);
                const c = data.customers.find((x) => x.id === id);
                if (c) {
                  setCustomerName(c.name);
                  setCustomerPhone(c.phone);
                }
              }}
              className={inputCls}
            >
              <option value="">New / enter manually</option>
              {data.customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.phone})</option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Customer name *</label>
            <input
              form="billing-checkout-form"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Full name"
              className={inputCls}
              required
            />
          </div>

          <div>
            <label className={labelCls}>Mobile number (10 digits) *</label>
            <input
              form="billing-checkout-form"
              type="tel"
              maxLength={10}
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, ''))}
              placeholder="9876543210"
              className={inputCls}
              required
            />
          </div>
        </div>
      </div>

      {/* 2. Add available laptops */}
      <div className="space-y-4">
        <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '100ms' }}>
          <h3 className="text-sm font-semibold text-white mb-4">2. Add available laptops</h3>
          <form onSubmit={handleAddToCart} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-5">
                <label className={labelCls}>Laptop model *</label>
                <select
                  value={selectedProductId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedProductId(id);
                    const p = available.find((x) => x.id === id);
                    if (p) {
                      setItemPrice(String(p.sellingPrice));
                      setItemHsn(p.hsnCode || '8471');
                    }
                  }}
                  className={inputCls}
                >
                  <option value="">{available.length ? 'Select laptop...' : 'No stock available'}</option>
                  {available.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.brand} {p.model} — {formatINR(p.sellingPrice)} (Stock: {p.stock})
                    </option>
                  ))}
                </select>
                {selectedProduct && (
                  <p className="mt-1 text-xs text-slate-500">Available: {selectedProduct.stock} unit(s)</p>
                )}
              </div>
              <div className="lg:col-span-2">
                <label className={labelCls}>Qty *</label>
                <input type="number" min={1} value={itemQty} onChange={(e) => setItemQty(e.target.value)} className={inputCls} />
              </div>
              <div className="lg:col-span-3">
                <label className={labelCls}>Price (₹) *</label>
                <input type="number" min={0} step={1} value={itemPrice} onChange={(e) => setItemPrice(e.target.value)} className={inputCls} />
              </div>
              <div className="lg:col-span-2">
                <label className={labelCls}>HSN</label>
                <input value={itemHsn} onChange={(e) => setItemHsn(e.target.value)} className={inputCls} />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1">
                <label className={labelCls}>Serial / service tag (optional)</label>
                <input value={itemSerial} onChange={(e) => setItemSerial(e.target.value)} placeholder="e.g. SN-88412A" className={inputCls} />
              </div>
              <button type="submit" className={btnSecondaryCls}>
                <Plus className="h-4 w-4" />
                Add to invoice
              </button>
            </div>
            {cartError && <p className="animate-banner-in text-xs font-medium text-red-400">{cartError}</p>}
          </form>
        </div>

        <div className="animate-card-in rounded-xl border border-white/10 bg-[#0A0D14] overflow-hidden" style={{ animationDelay: '150ms' }}>
          <div className="border-b border-white/10 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-white">Invoice line items</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse">
              <thead>
                <tr>
                  <th className={tableThCls}>Laptop</th>
                  <th className={tableThCls}>HSN</th>
                  <th className={tableThCls}>Serial #</th>
                  <th className={`${tableThCls} text-right`}>Qty</th>
                  <th className={`${tableThCls} text-right`}>Unit Price</th>
                  <th className={`${tableThCls} text-right`}>Total</th>
                  <th className={tableThCls}></th>
                </tr>
              </thead>
              <tbody>
                {cart.length ? (
                  cart.map((line, idx) => (
                    <tr key={`${line.productId}-${idx}`} className="animate-row-in table-row-smooth hover:bg-white/[0.03]">
                      <td className={`${tableTdCls} font-medium text-white`}>{line.productName}</td>
                      <td className={`${tableTdCls} font-mono text-xs`}>{line.hsnCode}</td>
                      <td className={`${tableTdCls} font-mono text-xs text-slate-400`}>{line.serialNumber || '-'}</td>
                      <td className={`${tableTdCls} text-right font-mono tabular-nums`}>{line.qty}</td>
                      <td className={`${tableTdCls} text-right font-mono text-xs tabular-nums`}>{formatINR(line.unitPrice)}</td>
                      <td className={`${tableTdCls} text-right font-mono font-semibold tabular-nums`}>
                        {formatINR(line.qty * line.unitPrice)}
                      </td>
                      <td className={`${tableTdCls} text-right`}>
                        <button
                          type="button"
                          onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="Remove item"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-all duration-200 hover:bg-red-500/15 hover:text-red-300 active:scale-90 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="animate-fade-in px-5 py-10 text-center text-sm text-slate-500">
                      Cart is empty. Select a laptop above to add line items.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 3. Payment */}
      <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '200ms' }}>
        <h3 className="text-sm font-semibold text-white mb-4">3. Payment</h3>
        <form id="billing-checkout-form" onSubmit={handleCheckout} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className={labelCls}>Sale date *</label>
              <input type="date" value={saleDate} onChange={(e) => setSaleDate(e.target.value)} className={inputCls} required />
            </div>
            <div>
              <label className={labelCls}>Bill # (optional)</label>
              <input value={customBillNo} onChange={(e) => setCustomBillNo(e.target.value)} placeholder="Auto MC-XXXX" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Payment method *</label>
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)} className={inputCls}>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Payment status *</label>
              <select value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)} className={inputCls}>
                <option value="Paid">Paid</option>
                <option value="Partial">Partial</option>
                <option value="Pending">Pending</option>
              </select>
            </div>
          </div>

          {paymentStatus === 'Partial' && (
            <div className="max-w-xs">
              <label className={labelCls}>Received (₹) *</label>
              <input
                type="number"
                min={0}
                step={1}
                value={amountReceived}
                onChange={(e) => setAmountReceived(e.target.value)}
                className={inputCls}
                required
              />
            </div>
          )}

          <label className="flex items-start gap-2.5 cursor-pointer select-none rounded-lg border border-white/10 bg-white/[0.02] px-3.5 py-2.5">
            <input
              type="checkbox"
              checked={autoWhatsApp}
              onChange={(e) => setAutoWhatsApp(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#06080E] accent-emerald-400 cursor-pointer"
            />
            <span className="text-xs leading-relaxed text-slate-300">
              <span className="font-medium text-white">Auto-open bill on customer&apos;s WhatsApp</span>
              <span className="block text-slate-500">
                Opens WhatsApp chat with the complete bill summary right after checkout (tap Send once).
              </span>
            </span>
          </label>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-white/10 pt-5">
            <div className="flex flex-wrap items-center gap-6 text-sm">
              <div>
                <span className="text-slate-400">Line items: </span>
                <span className="font-mono font-medium text-white tabular-nums">{cart.length}</span>
              </div>
              <div>
                <span className="text-slate-400">Total units: </span>
                <span className="font-mono font-medium text-white tabular-nums">{totalUnits}</span>
              </div>
              <div className="text-base font-semibold text-white">
                <span>Grand total: </span>
                <span className="font-mono tabular-nums text-[#D4FF24]">{formatINR(grandTotal)}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !cart.length}
              className={`${btnPrimaryCls} w-full sm:w-auto px-6 py-2.5`}
            >
              {submitting ? 'Generating invoice...' : 'Complete sale & generate invoice'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
