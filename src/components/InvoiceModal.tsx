import React, { useState } from 'react';
import { Printer, Download, MessageCircle, MapPin, Phone, Mail } from 'lucide-react';
import { jsPDF, GState } from 'jspdf';
import type { Invoice } from '../types';
import {
  INVOICE_LOGO_PATH,
  LOGO_PATH,
  STORE_EMAIL,
  STORE_GSTIN,
  STORE_PHONE,
  STORE_PHONE_ALT,
  amountToIndianWords,
  formatDateDDMMYYYY,
  formatINR,
} from '../lib/format';
import { Modal, btnPrimaryCls, btnSecondaryCls } from './ui';

interface Props {
  invoice: Invoice | null;
  fallbackAddress: string;
  onClose: () => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export function getInvoiceHsnSummary(inv: Invoice): string {
  const codes = [...new Set((inv.items || []).map((i) => (i.hsnCode || '8471').trim()).filter(Boolean))];
  return codes.length ? codes.join(', ') : '8471';
}

function formatINR2(amount: number): string {
  const num = Number(amount) || 0;
  const abs = Math.abs(num);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return (num < 0 ? '-₹' : '₹') + formatted;
}

// Standard PDF Helvetica lacks the Unicode rupee glyph; format as crisp ASCII "Rs." for universal WhatsApp/viewer compatibility.
function formatPdfMoney(amount: number): string {
  const num = Number(amount) || 0;
  const abs = Math.abs(num);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return (num < 0 ? '-Rs. ' : 'Rs. ') + formatted;
}

async function loadImageAsPngDataUrl(src: string): Promise<{ dataUrl: string; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 1;
        canvas.height = img.naturalHeight || 1;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0);
        resolve({ dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawSvgCubicPath(
  pdf: jsPDF,
  fillHex: string,
  commands: Array<
    | { op: 'M' | 'L'; x: number; y: number }
    | { op: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
    | { op: 'Z' }
  >,
  ox: number,
  oy: number,
  sx: number,
  sy: number
) {
  pdf.setFillColor(fillHex);
  for (const cmd of commands) {
    if (cmd.op === 'M') {
      pdf.moveTo(ox + cmd.x * sx, oy + cmd.y * sy);
    } else if (cmd.op === 'L') {
      pdf.lineTo(ox + cmd.x * sx, oy + cmd.y * sy);
    } else if (cmd.op === 'C') {
      pdf.curveTo(
        ox + cmd.x1 * sx,
        oy + cmd.y1 * sy,
        ox + cmd.x2 * sx,
        oy + cmd.y2 * sy,
        ox + cmd.x * sx,
        oy + cmd.y * sy
      );
    } else {
      pdf.close();
    }
  }
  pdf.fill();
}

function drawInvoiceTopWaves(pdf: jsPDF, pageW: number) {
  const sx = pageW / 800;
  const sy = 58 / 225;
  drawSvgCubicPath(
    pdf,
    '#EAF0FA',
    [
      { op: 'M', x: 0, y: 0 },
      { op: 'L', x: 800, y: 0 },
      { op: 'L', x: 800, y: 104 },
      { op: 'C', x1: 695, y1: 156, x2: 565, y2: 172, x: 445, y: 112 },
      { op: 'C', x1: 330, y1: 52, x2: 190, y2: 126, x: 0, y: 202 },
      { op: 'Z' },
    ],
    0,
    0,
    sx,
    sy
  );
  drawSvgCubicPath(
    pdf,
    '#DCE6F7',
    [
      { op: 'M', x: 250, y: 0 },
      { op: 'L', x: 565, y: 0 },
      { op: 'C', x1: 520, y1: 50, x2: 432, y2: 48, x: 370, y: 74 },
      { op: 'C', x1: 300, y1: 100, x2: 265, y2: 142, x: 140, y: 174 },
      { op: 'C', x1: 95, y1: 186, x2: 48, y2: 205, x: 0, y: 220 },
      { op: 'L', x: 0, y: 0 },
      { op: 'Z' },
    ],
    0,
    0,
    sx,
    sy
  );
  drawSvgCubicPath(
    pdf,
    '#1155CC',
    [
      { op: 'M', x: 0, y: 0 },
      { op: 'L', x: 542, y: 0 },
      { op: 'C', x1: 525, y1: 58, x2: 498, y2: 104, x: 448, y: 126 },
      { op: 'C', x1: 398, y1: 148, x2: 335, y2: 154, x: 278, y: 160 },
      { op: 'C', x1: 355, y1: 146, x2: 422, y2: 148, x: 478, y: 152 },
      { op: 'C', x1: 362, y1: 160, x2: 260, y2: 174, x: 178, y: 192 },
      { op: 'C', x1: 95, y1: 208, x2: 38, y2: 216, x: 0, y: 225 },
      { op: 'Z' },
    ],
    0,
    0,
    sx,
    sy
  );
}

function drawInvoiceBottomWaves(pdf: jsPDF, pageW: number, pageH: number) {
  const waveH = 44;
  const oy = pageH - waveH;
  const sx = pageW / 800;
  const sy = waveH / 160;
  drawSvgCubicPath(
    pdf,
    '#FEF2F2',
    [
      { op: 'M', x: 0, y: 78 },
      { op: 'C', x1: 95, y1: 22, x2: 215, y2: 38, x: 290, y: 96 },
      { op: 'C', x1: 380, y1: 164, x2: 565, y2: 120, x: 800, y: 14 },
      { op: 'L', x: 800, y: 160 },
      { op: 'L', x: 0, y: 160 },
      { op: 'Z' },
    ],
    0,
    oy,
    sx,
    sy
  );
  drawSvgCubicPath(
    pdf,
    '#FEE2E2',
    [
      { op: 'M', x: 320, y: 108 },
      { op: 'C', x1: 410, y1: 126, x2: 520, y2: 108, x: 615, y: 72 },
      { op: 'C', x1: 685, y1: 46, x2: 745, y2: 16, x: 800, y: 0 },
      { op: 'L', x: 800, y: 160 },
      { op: 'L', x: 265, y: 160 },
      { op: 'Z' },
    ],
    0,
    oy,
    sx,
    sy
  );
  drawSvgCubicPath(
    pdf,
    '#DC1422',
    [
      { op: 'M', x: 270, y: 160 },
      { op: 'C', x1: 315, y1: 124, x2: 385, y2: 126, x: 465, y: 112 },
      { op: 'C', x1: 565, y1: 94, x2: 600, y2: 62, x: 560, y: 60 },
      { op: 'C', x1: 505, y1: 58, x2: 430, y2: 86, x: 355, y: 70 },
      { op: 'C', x1: 470, y1: 66, x2: 565, y2: 58, x: 645, y: 38 },
      { op: 'C', x1: 712, y1: 21, x2: 762, y2: 6, x: 800, y: 0 },
      { op: 'L', x: 800, y: 160 },
      { op: 'Z' },
    ],
    0,
    oy,
    sx,
    sy
  );
}

export const InvoiceModal: React.FC<Props> = ({ invoice, fallbackAddress, onClose, onNotify }) => {
  const [exporting, setExporting] = useState(false);

  if (!invoice) return null;

  const address = invoice.storeAddressSnapshot || fallbackAddress;

  // Break down GST-inclusive grandTotal into Taxable Subtotal + SGST 9.0% + CGST 9.0%
  const grandTotal = Math.max(0, Number(invoice.grandTotal) || 0);
  const taxableSubtotal = Math.round((grandTotal / 1.18) * 100) / 100;
  const sgstAmount = Math.round(taxableSubtotal * 0.09 * 100) / 100;
  const cgstAmount = Math.round((grandTotal - taxableSubtotal - sgstAmount) * 100) / 100;

  const buildPdf = async () => {
    const [headerLogo, watermarkLogo] = await Promise.all([
      loadImageAsPngDataUrl(INVOICE_LOGO_PATH),
      loadImageAsPngDataUrl(LOGO_PATH),
    ]);

    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    const pageW = pdf.internal.pageSize.getWidth(); // 210
    const pageH = pdf.internal.pageSize.getHeight(); // 297
    const marginX = 11;
    const contentW = pageW - marginX * 2; // 188

    const drawHeader = () => {
      drawInvoiceTopWaves(pdf, pageW);

      if (headerLogo) {
        const targetW = 92;
        const targetH = (headerLogo.height / headerLogo.width) * targetW;
        pdf.addImage(headerLogo.dataUrl, 'PNG', marginX, 7.5, targetW, targetH, undefined, 'FAST');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.2);
        pdf.setTextColor('#FFFFFF');
        pdf.text('WHERE QUALITY MATTERS', marginX + 1, 7.5 + targetH + 5.2, { charSpace: 0.7 });
      } else {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(22);
        pdf.setTextColor('#FFFFFF');
        pdf.text('MAX COMPUTER', marginX, 18);
        pdf.setFontSize(8.2);
        pdf.text('WHERE QUALITY MATTERS', marginX, 24.5, { charSpace: 0.7 });
      }

      // Top-Right INVOICE Block (no HSN Code below Invoice Date)
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(21);
      pdf.setTextColor('#0F172A');
      pdf.text('INVOICE', pageW - marginX, 16, { align: 'right' });

      const metaRows: Array<{ label: string; value: string; color: string; bold: boolean }> = [
        { label: 'Invoice No', value: invoice.invoiceNumber, color: '#0F172A', bold: true },
        { label: 'Invoice Date', value: formatDateDDMMYYYY(invoice.invoiceDate), color: '#0F172A', bold: false },
        { label: 'GSTIN', value: STORE_GSTIN, color: '#1155CC', bold: true },
      ];
      let metaY = 23.5;
      for (const row of metaRows) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8.5);
        pdf.setTextColor('#64748B');
        pdf.text(row.label, pageW - marginX - 38, metaY, { align: 'right' });
        pdf.setTextColor('#94A3B8');
        pdf.text(':', pageW - marginX - 35, metaY, { align: 'center' });
        pdf.setFont('helvetica', row.bold ? 'bold' : 'normal');
        pdf.setTextColor(row.color);
        pdf.text(row.value, pageW - marginX, metaY, { align: 'right' });
        metaY += 5.2;
      }
    };

    const drawFooter = () => {
      drawInvoiceBottomWaves(pdf, pageW, pageH);

      // Bottom-Left Get In Touch
      const footLeftX = marginX;
      let fy = pageH - 27;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.2);
      pdf.setTextColor('#0F172A');
      pdf.text('GET IN TOUCH', footLeftX, fy, { charSpace: 0.5 });
      fy += 5;

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.8);
      pdf.setTextColor('#334155');
      const addrLines = pdf.splitTextToSize(address, 88) as string[];
      for (const line of addrLines) {
        pdf.text(line, footLeftX, fy);
        fy += 4;
      }
      fy += 0.5;
      pdf.setFont('helvetica', 'bold');
      pdf.text(`${STORE_PHONE}  |  ${STORE_PHONE_ALT}`, footLeftX, fy);
      fy += 4.3;
      pdf.setFont('helvetica', 'normal');
      pdf.text(STORE_EMAIL, footLeftX, fy);

      // Bottom-Right Authorised Signatory over Red Wave
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor('#FFFFFF');
      pdf.text('For MAX COMPUTER', pageW - marginX, pageH - 25, { align: 'right' });
      pdf.setDrawColor('#FFFFFF');
      pdf.setLineWidth(0.35);
      pdf.line(pageW - marginX - 44, pageH - 12.5, pageW - marginX, pageH - 12.5);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.text('Authorised Signatory', pageW - marginX, pageH - 8, { align: 'right' });
    };

    const drawWatermark = () => {
      if (!watermarkLogo) return;
      const wmW = 172;
      const wmH = (watermarkLogo.height / watermarkLogo.width) * wmW;
      const wmX = (pageW - wmW) / 2;
      const wmY = 122;
      pdf.saveGraphicsState();
      pdf.setGState(new GState({ opacity: 0.065 }));
      pdf.addImage(watermarkLogo.dataUrl, 'PNG', wmX, wmY, wmW, wmH, undefined, 'FAST');
      pdf.restoreGraphicsState();
    };

    drawHeader();

    // Billed To Strip (16px look ≈ 11.5pt–12pt)
    let y = 66;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor('#1155CC');
    const billedPrefix = 'BILLED TO: ';
    pdf.text(billedPrefix, marginX, y);
    const prefixW = pdf.getTextWidth(billedPrefix);

    pdf.setTextColor('#0F172A');
    const custNameText = `${invoice.customerName}  `;
    pdf.text(custNameText, marginX + prefixW, y);
    const nameW = pdf.getTextWidth(custNameText);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor('#334155');
    pdf.text(`+91 ${invoice.customerPhone}`, marginX + prefixW + nameW, y);

    const statusColor =
      invoice.paymentStatus === 'Paid'
        ? '#047857'
        : invoice.paymentStatus === 'Partial'
          ? '#B45309'
          : '#DC1422';
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.2);
    pdf.setTextColor('#64748B');
    const statusText = invoice.paymentStatus.toUpperCase();
    const statusW = pdf.getTextWidth(statusText);
    pdf.text('STATUS:', pageW - marginX - statusW - 2, y, { align: 'right' });
    pdf.setTextColor(statusColor);
    pdf.text(statusText, pageW - marginX, y, { align: 'right' });

    y += 4;
    pdf.setDrawColor('#E2E8F0');
    pdf.setLineWidth(0.35);
    pdf.line(marginX, y, pageW - marginX, y);
    y += 6;

    // Items Table — Exact column order: Item Description, HSN Code, Qty, Price, Total
    const cols = {
      descX: marginX,
      descW: 94,
      hsnX: marginX + 94,
      hsnW: 24,
      qtyX: marginX + 118,
      qtyW: 14,
      priceX: marginX + 132,
      priceW: 28,
      totalX: marginX + 160,
      totalW: 28,
    };

    const drawTableHeader = (topY: number) => {
      pdf.setFillColor('#1155CC');
      pdf.rect(marginX, topY, contentW, 8.5, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor('#FFFFFF');
      const midY = topY + 5.7;
      pdf.text('Item Description', cols.descX + 3, midY);
      pdf.text('HSN Code', cols.hsnX + cols.hsnW / 2, midY, { align: 'center' });
      pdf.text('Qty', cols.qtyX + cols.qtyW / 2, midY, { align: 'center' });
      pdf.text('Price', cols.priceX + cols.priceW - 3, midY, { align: 'right' });
      pdf.text('Total', cols.totalX + cols.totalW - 3, midY, { align: 'right' });
      return topY + 8.5;
    };

    y = drawTableHeader(y);

    const items = invoice.items || [];
    items.forEach((item, idx) => {
      const sp = item.specs || { processor: '', ram: '', storage: '', graphics: '', display: '', os: '', warranty: '' };
      const specLine = [sp.processor, sp.ram, sp.storage, sp.graphics, sp.display, sp.os].filter(Boolean).join(' · ');
      const metaParts = [
        item.serialNumber ? `SN: ${item.serialNumber}` : '',
        `Warranty: ${sp.warranty || 'As per brand policy'}`,
      ].filter(Boolean);

      const titleLines = pdf.splitTextToSize(item.productName, cols.descW - 6) as string[];
      const specLines = specLine ? (pdf.splitTextToSize(specLine, cols.descW - 6) as string[]) : [];
      const metaLines = pdf.splitTextToSize(metaParts.join('  |  '), cols.descW - 6) as string[];

      const rowH = Math.max(
        11,
        4 + titleLines.length * 4.4 + specLines.length * 3.7 + metaLines.length * 3.5 + 3.2
      );

      if (y + rowH > pageH - 56) {
        drawWatermark();
        drawFooter();
        pdf.addPage();
        drawHeader();
        y = drawTableHeader(64);
      }

      if (idx % 2 === 1) {
        pdf.setFillColor('#F3F4F6');
        pdf.rect(marginX, y, contentW, rowH, 'F');
      }

      let ty = y + 5.2;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor('#0F172A');
      for (const ln of titleLines) {
        pdf.text(ln, cols.descX + 3, ty);
        ty += 4.4;
      }
      if (specLines.length) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.5);
        pdf.setTextColor('#475569');
        for (const ln of specLines) {
          pdf.text(ln, cols.descX + 3, ty);
          ty += 3.7;
        }
      }
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.2);
      pdf.setTextColor('#1155CC');
      for (const ln of metaLines) {
        pdf.text(ln, cols.descX + 3, ty);
        ty += 3.5;
      }

      const numY = y + 5.2;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor('#334155');
      pdf.text(item.hsnCode || '8471', cols.hsnX + cols.hsnW / 2, numY, { align: 'center' });
      pdf.setTextColor('#0F172A');
      pdf.text(String(item.qty), cols.qtyX + cols.qtyW / 2, numY, { align: 'center' });
      pdf.setTextColor('#334155');
      pdf.text(formatPdfMoney(item.unitPrice), cols.priceX + cols.priceW - 3, numY, { align: 'right' });
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor('#0F172A');
      pdf.text(formatPdfMoney(item.lineTotal), cols.totalX + cols.totalW - 3, numY, { align: 'right' });

      y += rowH;
      pdf.setDrawColor('#E5E7EB');
      pdf.setLineWidth(0.25);
      pdf.line(marginX, y, pageW - marginX, y);
    });

    // If remaining space is too tight for Summary + Terms + Footer, start a new page
    if (y + 82 > pageH - 46) {
      drawWatermark();
      drawFooter();
      pdf.addPage();
      drawHeader();
      y = 64;
    } else {
      y += 9;
    }

    // Payment Info (Left) & Totals (Right)
    const payYStart = y;
    pdf.setFillColor('#1155CC');
    pdf.rect(marginX, payYStart, 52, 6.8, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor('#FFFFFF');
    pdf.text('Payment info:', marginX + 3.5, payYStart + 4.7);

    const payRows: Array<{ label: string; value: string; color: string; bold: boolean }> = [
      { label: 'Method', value: invoice.paymentMethod, color: '#0F172A', bold: true },
      { label: 'Status', value: invoice.paymentStatus, color: '#0F172A', bold: true },
      { label: 'Amount Paid', value: formatPdfMoney(invoice.amountPaid), color: '#047857', bold: true },
      {
        label: 'Balance Due',
        value: formatPdfMoney(invoice.balanceDue),
        color: invoice.balanceDue > 0 ? '#DC1422' : '#334155',
        bold: true,
      },
    ];
    let py = payYStart + 12;
    for (const row of payRows) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor('#64748B');
      pdf.text(row.label, marginX, py);
      pdf.text(':', marginX + 24, py);
      pdf.setFont('helvetica', row.bold ? 'bold' : 'normal');
      pdf.setTextColor(row.color);
      pdf.text(row.value, marginX + 27, py);
      py += 4.6;
    }

    // Amount in words box
    const wordsText = `In Words: ${amountToIndianWords(grandTotal)}`;
    const wordsLines = pdf.splitTextToSize(wordsText, 88) as string[];
    const wordsBoxH = wordsLines.length * 4 + 4.5;
    pdf.setFillColor('#F8FAFC');
    pdf.setDrawColor('#E2E8F0');
    pdf.setLineWidth(0.25);
    pdf.roundedRect(marginX, py + 1.5, 94, wordsBoxH, 1.5, 1.5, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.6);
    pdf.setTextColor('#334155');
    pdf.text(wordsLines, marginX + 3, py + 5.6);

    // Right Totals Breakdown (Subtotal, SGST 9.0%, CGST 9.0%, TOTAL)
    const totX = pageW - marginX - 72;
    const totW = 72;
    let ty = payYStart + 4;
    const totRows = [
      { label: 'Subtotal', value: formatPdfMoney(taxableSubtotal) },
      { label: 'SGST (9.0%)', value: formatPdfMoney(sgstAmount) },
      { label: 'CGST (9.0%)', value: formatPdfMoney(cgstAmount) },
    ];
    for (const row of totRows) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor('#334155');
      pdf.text(row.label, totX, ty);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor('#0F172A');
      pdf.text(row.value, totX + totW, ty, { align: 'right' });
      ty += 2.6;
      pdf.setDrawColor('#E5E7EB');
      pdf.setLineWidth(0.25);
      pdf.line(totX, ty, totX + totW, ty);
      ty += 5.2;
    }

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor('#0F172A');
    pdf.text('TOTAL', totX, ty + 1.5);
    pdf.setFontSize(11.5);
    pdf.setTextColor('#1155CC');
    pdf.text(formatPdfMoney(grandTotal), totX + totW, ty + 1.5, { align: 'right' });
    ty += 4;
    pdf.setDrawColor('#1155CC');
    pdf.setLineWidth(0.6);
    pdf.line(totX, ty, totX + totW, ty);
    ty += 4.5;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor('#64748B');
    pdf.text('Inclusive of 18.0% GST (SGST 9.0% + CGST 9.0%)', totX + totW, ty, { align: 'right' });

    // Terms and Conditions (Bold)
    const afterSummaryY = Math.max(py + wordsBoxH + 8, ty + 8);
    const terms = [
      '1. Goods once sold will not be taken back.',
      '2. Refurb / import product has one month warranty, 6 months service.',
      '3. We are not responsible for any data loss.',
      '4. Physical burning and liquid damage - no warranty.',
      '5. Warranty if applicable as per terms and conditions of the company.',
    ];
    const termsBoxH = 8 + terms.length * 4.2 + 3.5;
    pdf.setFillColor('#F8FAFC');
    pdf.setDrawColor('#E2E8F0');
    pdf.setLineWidth(0.3);
    pdf.roundedRect(marginX, afterSummaryY, contentW, termsBoxH, 2, 2, 'FD');

    let tcy = afterSummaryY + 6;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.2);
    pdf.setTextColor('#1155CC');
    pdf.text('TERMS AND CONDITIONS', marginX + 4, tcy, { charSpace: 0.4 });
    tcy += 5;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.8);
    pdf.setTextColor('#0F172A');
    for (const line of terms) {
      pdf.text(line, marginX + 4, tcy);
      tcy += 4.2;
    }

    drawWatermark();
    drawFooter();
    return pdf;
  };

  const handleDownloadPdf = async () => {
    setExporting(true);
    try {
      const pdf = await buildPdf();
      pdf.save(`${invoice.invoiceNumber}.pdf`);
      onNotify('Vector invoice PDF downloaded.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'PDF export failed.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleWhatsAppShare = async () => {
    const msg = `Thank you for shopping at MAX COMPUTER! Invoice #${invoice.invoiceNumber} dated ${formatDateDDMMYYYY(invoice.invoiceDate)} for ${formatINR(invoice.grandTotal)} (incl. 9% SGST + 9% CGST, ${invoice.paymentStatus}). Contact: ${STORE_PHONE} / ${STORE_PHONE_ALT}`;
    setExporting(true);
    try {
      const pdf = await buildPdf();
      const file = new File([pdf.output('blob')], `${invoice.invoiceNumber}.pdf`, { type: 'application/pdf' });
      if (navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `MAX COMPUTER Invoice ${invoice.invoiceNumber}`,
          text: msg,
          files: [file],
        });
        return;
      }
      // Desktop browsers cannot attach local PDFs directly to wa.me links, so download the real PDF and open WhatsApp chat.
      pdf.save(`${invoice.invoiceNumber}.pdf`);
      onNotify(`PDF downloaded (${invoice.invoiceNumber}.pdf). Attach it in the opened WhatsApp chat.`, 'info');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      // Fall back to wa.me text link
    } finally {
      setExporting(false);
    }
    const link = document.createElement('a');
    link.href = `https://wa.me/91${invoice.customerPhone}?text=${encodeURIComponent(msg)}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <Modal
      open={Boolean(invoice)}
      title={`Invoice ${invoice.invoiceNumber}`}
      onClose={onClose}
      maxWidth="2xl"
      headerActions={
        <div className="hidden sm:flex items-center gap-2 print:hidden">
          <button type="button" onClick={() => window.print()} className={btnSecondaryCls}>
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          <button type="button" onClick={handleDownloadPdf} disabled={exporting} className={btnPrimaryCls}>
            <Download className="h-3.5 w-3.5" />
            {exporting ? 'Exporting...' : 'Download PDF'}
          </button>
          <button type="button" onClick={handleWhatsAppShare} className={btnSecondaryCls}>
            <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
            WhatsApp
          </button>
        </div>
      }
    >
      {/* Mobile action bar */}
      <div className="flex flex-wrap gap-2 mb-4 sm:hidden print:hidden">
        <button type="button" onClick={() => window.print()} className={btnSecondaryCls}>
          <Printer className="h-3.5 w-3.5" />
          Print
        </button>
        <button type="button" onClick={handleDownloadPdf} disabled={exporting} className={btnPrimaryCls}>
          <Download className="h-3.5 w-3.5" />
          PDF
        </button>
        <button type="button" onClick={handleWhatsAppShare} className={btnSecondaryCls}>
          <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
          Share
        </button>
      </div>

      {/* Printable A4 Sheet — Royal Blue Wave Invoice Design */}
      <div
        id="invoice-print-sheet"
        className="animate-fade-in relative overflow-hidden rounded-lg border border-[#CBD5E1] bg-white text-[#1E293B] shadow-xl"
      >
        {/* Top Flowing Royal Blue Wave Header Graphic */}
        <div className="relative w-full bg-white" style={{ minHeight: '190px' }}>
          <svg
            viewBox="0 0 800 225"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none block w-full h-[205px] sm:h-[225px]"
          >
            {/* Soft ice-blue secondary wave sweep */}
            <path
              d="M0,0 L800,0 L800,104 C695,156 565,172 445,112 C330,52 190,126 0,202 Z"
              fill="#EAF0FA"
            />
            {/* Secondary pale curved swoosh */}
            <path
              d="M250,0 L565,0 C520,50 432,48 370,74 C300,100 265,142 140,174 C95,186 48,205 0,220 L0,0 Z"
              fill="#DCE6F7"
            />
            {/* Primary royal blue flowing wave */}
            <path
              d="M0,0 L542,0 C525,58 498,104 448,126 C398,148 335,154 278,160 C355,146 422,148 478,152 C362,160 260,174 178,192 C95,208 38,216 0,225 Z"
              fill="#1155CC"
            />
          </svg>

          {/* Header Overlay Content */}
          <div className="absolute inset-0 flex flex-row justify-between items-start gap-2 px-5 sm:px-9 pt-5 sm:pt-6">
            {/* Top-Left Brand Logo — Transparent directly on Royal Blue Wave */}
            <div className="inline-flex flex-col items-start min-w-0 flex-1">
              <img
                src={INVOICE_LOGO_PATH}
                alt="MAX COMPUTER"
                className="h-14 sm:h-[82px] w-auto max-w-[235px] sm:max-w-[360px] object-contain object-left bg-transparent"
              />
              <p className="mt-1.5 ml-1 text-[10.5px] sm:text-[13px] font-bold uppercase tracking-[0.14em] whitespace-nowrap text-white inv-dark-band">
                Where Quality Matters
              </p>
            </div>

            {/* Top-Right INVOICE Heading & Details */}
            <div className="sm:text-right shrink-0 min-w-[190px] sm:min-w-[205px]">
              <h3 className="text-2xl sm:text-3xl font-extrabold tracking-[0.06em] text-[#0F172A]">
                INVOICE
              </h3>
              <div className="mt-2.5 space-y-1 text-[11px] sm:text-xs text-[#334155]">
                <div className="flex justify-between sm:justify-end gap-3">
                  <span className="font-medium text-[#64748B] w-24 text-left sm:text-right">Invoice No</span>
                  <span className="text-[#94A3B8]">:</span>
                  <span className="font-mono font-bold text-[#0F172A] min-w-[96px] text-left sm:text-right tabular-nums">
                    {invoice.invoiceNumber}
                  </span>
                </div>
                <div className="flex justify-between sm:justify-end gap-3">
                  <span className="font-medium text-[#64748B] w-24 text-left sm:text-right">Invoice Date</span>
                  <span className="text-[#94A3B8]">:</span>
                  <span className="font-medium text-[#0F172A] min-w-[96px] text-left sm:text-right tabular-nums">
                    {formatDateDDMMYYYY(invoice.invoiceDate)}
                  </span>
                </div>
                <div className="flex justify-between sm:justify-end gap-3">
                  <span className="font-medium text-[#64748B] w-24 text-left sm:text-right">GSTIN</span>
                  <span className="text-[#94A3B8]">:</span>
                  <span className="font-mono font-bold text-[#1155CC] min-w-[96px] text-left sm:text-right">
                    {STORE_GSTIN}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Main Content Body */}
        <div className="relative z-10 px-6 sm:px-9 pt-2 pb-4">
          {/* Subtle Centered MAX COMPUTER Logo Watermark */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 z-20 flex items-center justify-center px-2"
          >
            <img
              src={LOGO_PATH}
              alt=""
              className="w-[92%] max-w-[920px] h-auto object-contain opacity-[0.065]"
            />
          </div>

          {/* Customer / Bill To Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5 border-b border-[#E2E8F0] pb-3 text-xs">
            <div className="text-[16px] leading-snug">
              <span className="font-bold uppercase tracking-[0.06em] text-[#1155CC] mr-2">
                Billed To:
              </span>
              <span className="font-bold text-[#0F172A]">{invoice.customerName}</span>
              <span className="ml-2.5 text-[#334155] font-mono font-semibold tabular-nums">+91 {invoice.customerPhone}</span>
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider">
              <span className="text-[#64748B] mr-1.5">Status:</span>
              <span
                className={
                  invoice.paymentStatus === 'Paid'
                    ? 'text-[#047857]'
                    : invoice.paymentStatus === 'Partial'
                      ? 'text-[#B45309]'
                      : 'text-[#DC1422]'
                }
              >
                {invoice.paymentStatus}
              </span>
            </div>
          </div>

          {/* Royal Blue Items Table */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="inv-dark-band bg-[#1155CC] text-white">
                  <th className="px-3.5 py-2.5 text-left font-bold">Item Description</th>
                  <th className="px-3 py-2.5 text-center font-bold whitespace-nowrap">HSN Code</th>
                  <th className="px-3 py-2.5 text-center font-bold whitespace-nowrap w-14">Qty</th>
                  <th className="px-3.5 py-2.5 text-right font-bold whitespace-nowrap">Price</th>
                  <th className="px-3.5 py-2.5 text-right font-bold whitespace-nowrap">Total</th>
                </tr>
              </thead>
              <tbody>
                {(invoice.items || []).map((item, idx) => {
                  const sp = item.specs || { processor: '', ram: '', storage: '', graphics: '', display: '', os: '', warranty: '' };
                  const specLine = [sp.processor, sp.ram, sp.storage, sp.graphics, sp.display, sp.os].filter(Boolean).join(' · ');
                  return (
                    <tr
                      key={`${item.productId}-${idx}`}
                      className={`table-row-smooth border-b border-[#E5E7EB] hover:bg-[#EAF0FA]/60 ${idx % 2 === 1 ? 'bg-[#F3F4F6]' : 'bg-white'}`}
                    >
                      <td className="px-3.5 py-3 align-top">
                        <p className="font-semibold text-[#0F172A] text-[12.5px]">{item.productName}</p>
                        {specLine && (
                          <p className="mt-0.5 text-[11px] text-[#475569] leading-snug">{specLine}</p>
                        )}
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] text-[#64748B]">
                          {item.serialNumber ? <span className="font-mono">SN: {item.serialNumber}</span> : null}
                          <span className="text-[#1155CC] font-medium">
                            Warranty: {sp.warranty || 'As per brand policy'}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3 align-top text-center font-mono font-medium text-[#334155] tabular-nums whitespace-nowrap">
                        {item.hsnCode || '8471'}
                      </td>
                      <td className="px-3 py-3 align-top text-center font-mono font-medium text-[#0F172A] tabular-nums whitespace-nowrap">
                        {item.qty}
                      </td>
                      <td className="px-3.5 py-3 align-top text-right font-mono text-[#334155] tabular-nums whitespace-nowrap">
                        {formatINR2(item.unitPrice)}
                      </td>
                      <td className="px-3.5 py-3 align-top text-right font-mono font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                        {formatINR2(item.lineTotal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Payment Info (Left) & Subtotal / SGST 9.0% / CGST 9.0% / TOTAL (Right) */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-start mt-5">
            <div className="sm:col-span-6 space-y-3">
              {/* Signature Royal Blue Bar Label */}
              <div>
                <div className="inv-dark-band inline-block bg-[#1155CC] px-4 py-1.5 text-xs font-bold text-white min-w-[190px]">
                  Payment info:
                </div>
                <div className="mt-2.5 space-y-1 text-[11px] text-[#334155]">
                  <div className="flex gap-2">
                    <span className="w-24 text-[#64748B] font-medium">Method</span>
                    <span>:</span>
                    <span className="font-semibold text-[#0F172A]">{invoice.paymentMethod}</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="w-24 text-[#64748B] font-medium">Status</span>
                    <span>:</span>
                    <span className="font-semibold text-[#0F172A]">{invoice.paymentStatus}</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="w-24 text-[#64748B] font-medium">Amount Paid</span>
                    <span>:</span>
                    <span className="font-mono font-semibold text-[#047857] tabular-nums">
                      {formatINR2(invoice.amountPaid)}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <span className="w-24 text-[#64748B] font-medium">Balance Due</span>
                    <span>:</span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        invoice.balanceDue > 0 ? 'text-[#DC1422]' : 'text-[#334155]'
                      }`}
                    >
                      {formatINR2(invoice.balanceDue)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-[#475569] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md px-3 py-2">
                <span className="font-semibold text-[#0F172A]">In Words: </span>
                {amountToIndianWords(grandTotal)}
              </div>
            </div>

            <div className="sm:col-span-6">
              <div className="ml-auto w-full sm:max-w-[270px] text-xs">
                <div className="flex items-center justify-between border-b border-[#E5E7EB] py-2">
                  <span className="font-semibold text-[#334155]">Subtotal</span>
                  <span className="font-mono font-medium text-[#0F172A] tabular-nums">
                    {formatINR2(taxableSubtotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-[#E5E7EB] py-2">
                  <span className="font-semibold text-[#334155]">SGST (9.0%)</span>
                  <span className="font-mono font-medium text-[#0F172A] tabular-nums">
                    {formatINR2(sgstAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-[#E5E7EB] py-2">
                  <span className="font-semibold text-[#334155]">CGST (9.0%)</span>
                  <span className="font-mono font-medium text-[#0F172A] tabular-nums">
                    {formatINR2(cgstAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b-2 border-[#1155CC] py-2.5">
                  <span className="text-sm font-extrabold tracking-wide text-[#0F172A]">TOTAL</span>
                  <span className="font-mono text-base font-extrabold text-[#1155CC] tabular-nums">
                    {formatINR2(grandTotal)}
                  </span>
                </div>
                <p className="mt-1.5 text-right text-[10px] text-[#64748B]">
                  Inclusive of 18.0% GST (SGST 9.0% + CGST 9.0%)
                </p>
              </div>
            </div>
          </div>

          {/* Terms and Conditions */}
          <div className="mt-6 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-[10.5px] leading-relaxed text-[#0F172A]">
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#1155CC] mb-1.5">
              Terms and Conditions
            </p>
            <ol className="list-decimal list-inside space-y-0.5 font-bold">
              <li>Goods once sold will not be taken back.</li>
              <li>Refurb / import product has one month warranty, 6 months service.</li>
              <li>We are not responsible for any data loss.</li>
              <li>Physical burning and liquid damage — no warranty.</li>
              <li>Warranty if applicable as per terms and conditions of the company.</li>
            </ol>
          </div>
        </div>

        {/* Bottom Flowing Royal Blue Wave Footer Graphic */}
        <div className="relative w-full bg-white mt-2" style={{ minHeight: '148px' }}>
          <svg
            viewBox="0 0 800 160"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none block w-full h-[155px] sm:h-[160px]"
          >
            {/* Soft #FEF2F2 left/bottom secondary wave */}
            <path
              d="M0,78 C95,22 215,38 290,96 C380,164 565,120 800,14 L800,160 L0,160 Z"
              fill="#FEF2F2"
            />
            {/* Secondary pale crest */}
            <path
              d="M320,108 C410,126 520,108 615,72 C685,46 745,16 800,0 L800,160 L265,160 Z"
              fill="#FEE2E2"
            />
            {/* Primary red bottom-right wave swoosh */}
            <path
              d="M270,160 C315,124 385,126 465,112 C565,94 600,62 560,60 C505,58 430,86 355,70 C470,66 565,58 645,38 C712,21 762,6 800,0 L800,160 Z"
              fill="#DC1422"
            />
          </svg>

          {/* Footer Overlay Content */}
          <div className="absolute inset-x-0 bottom-0 flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4 px-6 sm:px-9 pb-5">
            {/* Bottom-Left Contact Details */}
            <div className="space-y-1 text-[10.5px] text-[#334155] max-w-sm">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#0F172A] mb-1">
                Get In Touch
              </p>
              <p className="flex items-start gap-1.5">
                <MapPin className="h-3 w-3 shrink-0 mt-0.5 text-[#DC1422]" />
                <span>{address}</span>
              </p>
              <p className="flex items-center gap-1.5 font-medium">
                <Phone className="h-3 w-3 shrink-0 text-[#DC1422]" />
                <span className="tabular-nums">{STORE_PHONE} · {STORE_PHONE_ALT}</span>
              </p>
              <p className="flex items-center gap-1.5">
                <Mail className="h-3 w-3 shrink-0 text-[#DC1422]" />
                <span>{STORE_EMAIL}</span>
              </p>
            </div>

            {/* Bottom-Right Authorised Signatory on Red Wave */}
            <div className="sm:text-right min-w-[175px] inv-dark-band text-white">
              <p className="text-[11px] font-medium text-white">For MAX COMPUTER</p>
              <div className="mt-8 border-t border-white pt-1.5">
                <p className="text-xs font-bold tracking-wide text-white">Authorised Signatory</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <p className="mt-3 text-xs text-slate-400 print:hidden">
        Exports a real vector PDF (selectable text, not a screenshot image). On supported mobile devices WhatsApp attaches the PDF directly; on desktop the PDF downloads automatically and WhatsApp opens so you can attach it.
      </p>
    </Modal>
  );
};
