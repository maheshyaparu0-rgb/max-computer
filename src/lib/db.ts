import { todayISO } from './format';
import { parseExcelOrZipBackupFile } from './excelBackup';
import {
  sbAddExpense,
  sbAdjustStock,
  sbApplyBackupRestore,
  sbClearBillingInvoiceStockData,
  sbClearDashboardData,
  sbCreateSale,
  sbDeleteProduct,
  sbDeletePurchase,
  sbDeleteRepair,
  sbExportExcelZipBackup,
  sbLoadAllData,
  sbRecordSupplierPayment,
  sbSaveProduct,
  sbSavePurchase,
  sbSaveRepair,
  sbSaveSetting,
  sbSaveSupplier,
  sbUpdateCustomer,
} from './supabaseDb';
import type {
  AppDataSnapshot,
  AppSettings,
  BusinessMetrics,
  CartLine,
  PaymentMethod,
  PaymentStatus,
  ProductCondition,
  ProductMedia,
  RepairJob,
} from '../types';

export interface SaveProductInput {
  id?: string | null;
  brand: string;
  model: string;
  processor: string;
  ram: string;
  storage: string;
  graphics: string;
  display: string;
  os: string;
  condition: ProductCondition;
  warranty: string;
  hsnCode: string;
  purchasePrice: number;
  sellingPrice: number;
  stock: number;
  featured: boolean;
  description: string;
  stockOnly?: boolean;
}

export interface SavePurchaseInput {
  id?: string | null;
  supplierId?: string;
  supplierName: string;
  supplierContact: string;
  purchaseDate: string;
  productId: string;
  invoiceNumber: string;
  qty: number;
  unitPrice: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  amountPaid: number;
  updateProductPrice: boolean;
}

export interface CreateSaleInput {
  customerName: string;
  customerPhone: string;
  saleDate: string;
  customBillNumber?: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  amountReceivedInput?: number;
  items: CartLine[];
  storeAddress: string;
}

export interface BackupImportPreview {
  exportedAt: string;
  productCount: number;
  repairCount: number;
  mediaCount: number;
  parsed: {
    app: string;
    schemaVersion: number;
    exportedAt: string;
    stores: Record<string, unknown[]>;
  };
}

export async function loadAllData(isAdmin = true): Promise<AppDataSnapshot> {
  return sbLoadAllData(isAdmin);
}

export async function saveSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): Promise<void> {
  return sbSaveSetting(key, value);
}

export async function saveProduct(input: SaveProductInput, stagedMedia: ProductMedia[]): Promise<void> {
  return sbSaveProduct(input, stagedMedia);
}

export async function deleteProduct(productId: string): Promise<void> {
  return sbDeleteProduct(productId);
}

export async function savePurchase(input: SavePurchaseInput): Promise<void> {
  return sbSavePurchase(input);
}

export async function deletePurchase(purchaseId: string): Promise<void> {
  return sbDeletePurchase(purchaseId);
}

export async function adjustStock(params: {
  productId: string;
  direction: 'in' | 'out';
  qty: number;
  reason: string;
  date: string;
  note: string;
}): Promise<void> {
  return sbAdjustStock(params);
}

export async function createSale(input: CreateSaleInput): Promise<string> {
  return sbCreateSale(input);
}

export async function recordSupplierPayment(params: {
  supplierId: string;
  purchaseId: string;
  amount: number;
  date: string;
  method: PaymentMethod;
}): Promise<void> {
  return sbRecordSupplierPayment(params);
}

export async function saveSupplier(data: { id?: string | null; name: string; phone: string; address: string }): Promise<void> {
  return sbSaveSupplier(data);
}

export async function updateCustomer(id: string, name: string, phone: string): Promise<void> {
  return sbUpdateCustomer(id, name, phone);
}

export async function addExpense(params: { category: string; amount: number; date: string; note: string }): Promise<void> {
  return sbAddExpense(params);
}

export async function saveRepair(
  input: Omit<RepairJob, 'id' | 'jobNumber' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<RepairJob> {
  return sbSaveRepair(input);
}

export async function deleteRepair(repairId: string): Promise<void> {
  return sbDeleteRepair(repairId);
}

export function computeMetrics(data: AppDataSnapshot): BusinessMetrics {
  const threshold = Number(data.settings.lowStockThreshold) || 3;
  const totalProducts = data.products.length;
  const totalStockUnits = data.products.reduce((acc, p) => acc + (Number(p.stock) || 0), 0);
  const lowStockProducts = data.products.filter((p) => (Number(p.stock) || 0) <= threshold);

  const totalPurchasesAmount = data.purchases.reduce((acc, p) => acc + (Number(p.totalAmount) || 0), 0);
  const totalSalesAmount = data.sales.reduce((acc, s) => acc + (Number(s.grandTotal) || 0), 0);
  const revenueReceived = data.sales.reduce((acc, s) => acc + (Number(s.amountReceived) || 0), 0);
  const pendingReceivables = data.sales.reduce(
    (acc, s) => acc + Math.max(0, (Number(s.grandTotal) || 0) - (Number(s.amountReceived) || 0)),
    0
  );

  const totalManualExpenses = data.expenses.reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
  const expensesTotal = totalPurchasesAmount + totalManualExpenses;
  const cogsTotal = data.sales.reduce((acc, s) => acc + (Number(s.cogsTotal) || 0), 0);
  const grossProfit = totalSalesAmount - cogsTotal;
  const netEstimatedProfit = revenueReceived - expensesTotal;

  const today = todayISO();
  const currentMonth = today.slice(0, 7);
  const todaySales = data.sales
    .filter((s) => s.saleDate === today)
    .reduce((acc, s) => acc + (Number(s.grandTotal) || 0), 0);
  const monthlySales = data.sales
    .filter((s) => (s.saleDate || '').startsWith(currentMonth))
    .reduce((acc, s) => acc + (Number(s.grandTotal) || 0), 0);

  return {
    threshold,
    totalProducts,
    totalStockUnits,
    lowStockProducts,
    totalPurchasesAmount,
    totalSalesAmount,
    revenueReceived,
    pendingReceivables,
    totalManualExpenses,
    expensesTotal,
    cogsTotal,
    grossProfit,
    netEstimatedProfit,
    todaySales,
    monthlySales,
  };
}

export async function clearDashboardData(): Promise<{ deletedRows: number }> {
  return sbClearDashboardData();
}

export async function clearBillingInvoiceStockData(): Promise<{
  deletedRows: number;
  deletedStockOnlyProducts: number;
  resetDisplayProducts: number;
}> {
  return sbClearBillingInvoiceStockData();
}

export async function exportExcelZipBackup(includeMedia: boolean): Promise<{
  blob: Blob;
  filename: string;
  mediaCount: number;
}> {
  return sbExportExcelZipBackup(includeMedia);
}

export async function parseBackupFile(file: File): Promise<BackupImportPreview> {
  return parseExcelOrZipBackupFile(file);
}

export async function applyBackupRestore(parsed: BackupImportPreview['parsed']): Promise<{ mediaCount: number }> {
  return sbApplyBackupRestore(parsed);
}
