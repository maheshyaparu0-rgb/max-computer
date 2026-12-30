import type { Invoice } from '../types';

export const MAX_PRODUCTS = 25;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const STORE_NAME = 'MAX COMPUTER';
export const STORE_PHONE = '+91 9595933909';
export const STORE_PHONE_ALT = '+91 8329606757';
export const STORE_EMAIL = 'yaparum@yahoo.com';
export const STORE_GSTIN = '27AGPPY9777K1ZX';
export const STORE_WA_NUMBER = '919595933909';
export const STORE_COORDS = '19°10\'42.4"N 77°18\'16.6"E';
export const DEFAULT_STORE_ADDRESS = 'Raj Mohammed Complex, 1st Floor, Shop 303, Shree Nagar, Nanded';
export const DEFAULT_STORE_HOURS = 'Mon – Sat: 10:00 AM – 8:30 PM | Sun: 11:00 AM – 6:00 PM';
export const LOGO_PATH = '/assets/aistudio/logo_e5e09db4.png';
export const INVOICE_LOGO_PATH = '/assets/logo-invoice.png';
export const DARK_LOGO_PATH = '/assets/logo-dark.png';

export function getProductVideoUrl(product: { brand: string; model: string; videoUrl?: string }): string | null {
  const raw = typeof product.videoUrl === 'string' ? product.videoUrl.trim() : '';
  if (!raw) return null;
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function formatINR(amount: number): string {
  const num = Number(amount) || 0;
  const abs = Math.abs(num);
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(Math.round(abs));
  return (num < 0 ? '-₹' : '₹') + formatted;
}

export function formatDateDDMMYYYY(dateInput?: string | null): string {
  if (!dateInput) return '-';
  const d =
    typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)
      ? new Date(`${dateInput}T00:00:00`)
      : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return String(dateInput);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function todayISO(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

export function isValidIndianMobile(phone: string): boolean {
  return /^[6-9]\d{9}$/.test(String(phone || '').trim());
}

export function amountToIndianWords(num: number): string {
  const n = Math.round(Math.abs(Number(num) || 0));
  if (n === 0) return 'Rupees Zero Only';
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (v: number) =>
    v < 20 ? ones[v] : tens[Math.floor(v / 10)] + (v % 10 ? ` ${ones[v % 10]}` : '');

  const threeDigits = (v: number) => {
    const h = Math.floor(v / 100);
    const rem = v % 100;
    return (h ? `${ones[h]} Hundred${rem ? ' ' : ''}` : '') + (rem ? twoDigits(rem) : '');
  };

  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));
  return `Rupees ${parts.join(' ').trim()} Only`;
}

export function getStockStatus(stock: number, threshold: number): {
  label: string;
  tone: 'success' | 'warning' | 'danger';
} {
  const s = Number(stock) || 0;
  if (s <= 0) return { label: 'Out of stock', tone: 'danger' };
  if (s <= threshold) return { label: `Low stock (${s})`, tone: 'warning' };
  return { label: `In stock (${s})`, tone: 'success' };
}

export function getMapSearchUrl(address: string): string {
  if (address === DEFAULT_STORE_ADDRESS) {
    return 'https://www.google.com/maps/search/?api=1&query=19.178444,77.304611';
  }
  return `https://maps.google.com/?q=${encodeURIComponent(`MAX COMPUTER ${address}`)}`;
}

export function getWhatsAppInquiryUrl(text: string, phone = STORE_WA_NUMBER): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export function normalizeWhatsAppPhone(phone: string): string | null {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return null;
}

export function buildInvoiceWhatsAppMessage(invoice: Invoice, fallbackAddress?: string): string {
  const items = Array.isArray(invoice.items) ? invoice.items : [];
  const itemLines = items.map((item) => {
    const serial = item.serialNumber ? ` (SN: ${item.serialNumber})` : '';
    return `  - ${item.productName} × ${item.qty} = ${formatINR(item.lineTotal)}${serial}`;
  });
  const address = invoice.storeAddressSnapshot || fallbackAddress || DEFAULT_STORE_ADDRESS;
  const lines = [
    `Thank you for shopping at *${STORE_NAME}*!`,
    'Here is your bill summary:',
    '',
    `• Invoice #: ${invoice.invoiceNumber}`,
    `• Date: ${formatDateDDMMYYYY(invoice.invoiceDate)}`,
    `• Customer: ${invoice.customerName}`,
    ...(itemLines.length ? ['• Items:', ...itemLines] : []),
    '',
    `• Grand Total: *${formatINR(invoice.grandTotal)}* (incl. 9% SGST + 9% CGST)`,
    `• Paid: ${formatINR(invoice.amountPaid)}`,
    ...(invoice.balanceDue > 0 ? [`• Balance Due: *${formatINR(invoice.balanceDue)}*`] : []),
    `• Payment: ${invoice.paymentMethod} (${invoice.paymentStatus})`,
    '',
    `Address: ${address}`,
    `Contact: ${STORE_PHONE} / ${STORE_PHONE_ALT}`,
  ];
  return lines.join('\n');
}

export function buildInvoiceWhatsAppUrl(invoice: Invoice, fallbackAddress?: string): string | null {
  const waPhone = normalizeWhatsAppPhone(invoice.customerPhone);
  if (!waPhone) return null;
  const msg = buildInvoiceWhatsAppMessage(invoice, fallbackAddress);
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
}

export function openExternalLink(url: string): void {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return;
  } catch {
    return;
  }
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

