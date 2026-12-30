export type AppRoute =
  | 'home'
  | 'dashboard'
  | 'products'
  | 'purchases'
  | 'stock'
  | 'sales'
  | 'invoices'
  | 'customers'
  | 'suppliers'
  | 'repairing'
  | 'storage';

export type PaymentMethod = 'UPI' | 'Cash' | 'Card' | 'Bank Transfer';
export type PaymentStatus = 'Paid' | 'Partial' | 'Pending';
export type ProductCondition = 'New' | 'Used';
export type RepairStatus = 'Received' | 'Diagnosing' | 'Waiting Parts' | 'Completed' | 'Delivered';

export interface Product {
  id: string;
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
  videoUrl?: string;
  stockOnly?: boolean;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductMedia {
  id: string;
  productId: string;
  kind: 'image' | 'video';
  name: string;
  mimeType: string;
  size: number;
  width?: number | null;
  height?: number | null;
  blob?: Blob | null;
  thumbBlob?: Blob | null;
  url?: string | null;
  thumbUrl?: string | null;
  storagePath?: string | null;
  thumbPath?: string | null;
  createdAt?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  address: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface Purchase {
  id: string;
  invoiceNumber: string;
  supplierId: string;
  supplierName: string;
  supplierContact: string;
  productId: string;
  productName: string;
  productSnapshot: string;
  qty: number;
  unitPrice: number;
  totalAmount: number;
  paymentStatus: PaymentStatus;
  amountPaid: number;
  paymentMethod: PaymentMethod;
  purchaseDate: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface SaleItemSpecs {
  processor: string;
  ram: string;
  storage: string;
  graphics: string;
  display: string;
  os: string;
  warranty: string;
}

export interface SaleItem {
  productId: string;
  brand: string;
  model: string;
  productName: string;
  specs: SaleItemSpecs;
  serialNumber: string;
  hsnCode: string;
  qty: number;
  unitPrice: number;
  purchasePriceSnapshot: number;
  lineTotal: number;
}

export interface Sale {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  saleDate: string;
  items: SaleItem[];
  grandTotal: number;
  cogsTotal: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  amountReceived: number;
  balanceDue: number;
  isDemo?: boolean;
  createdAt: string;
}

export interface Invoice {
  id: string;
  saleId: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  items: SaleItem[];
  grandTotal: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  amountPaid: number;
  balanceDue: number;
  storeAddressSnapshot: string;
  isDemo?: boolean;
  createdAt: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: 'in' | 'out';
  qty: number;
  reason: string;
  refNumber: string;
  date: string;
  isDemo?: boolean;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  entityType: 'supplier' | 'customer';
  entityId: string;
  purchaseId?: string;
  saleId?: string;
  invoiceNumber: string;
  amount: number;
  method: PaymentMethod;
  date: string;
  note: string;
  isDemo?: boolean;
  createdAt: string;
}

export interface Expense {
  id: string;
  category: string;
  amount: number;
  date: string;
  note: string;
  isDemo?: boolean;
  createdAt: string;
}

export interface AppSettings {
  storeAddress: string;
  storeHours: string;
  lowStockThreshold: number;
  demoSeeded?: string;
  demoBizSeeded?: string;
  billingInvoiceStockClearedV1?: string;
  lastBackupAt?: string | null;
}

export interface CartLine {
  productId: string;
  productName: string;
  qty: number;
  unitPrice: number;
  hsnCode: string;
  serialNumber: string;
}

export interface AppDataSnapshot {
  products: Product[];
  mediaByProduct: Map<string, ProductMedia[]>;
  customers: Customer[];
  suppliers: Supplier[];
  purchases: Purchase[];
  sales: Sale[];
  invoices: Invoice[];
  stockMovements: StockMovement[];
  payments: PaymentRecord[];
  expenses: Expense[];
  repairs: RepairJob[];
  settings: AppSettings;
}

export interface RepairJob {
  id: string;
  jobNumber: string;
  customerName: string;
  customerPhone: string;
  deviceBrand: string;
  deviceModel: string;
  serialNumber: string;
  issue: string;
  diagnosis: string;
  status: RepairStatus;
  estimatedCost: number;
  finalCost: number;
  advancePaid: number;
  paymentStatus: PaymentStatus;
  receivedDate: string;
  expectedDate: string;
  deliveredDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessMetrics {
  threshold: number;
  totalProducts: number;
  totalStockUnits: number;
  lowStockProducts: Product[];
  totalPurchasesAmount: number;
  totalSalesAmount: number;
  revenueReceived: number;
  pendingReceivables: number;
  totalManualExpenses: number;
  expensesTotal: number;
  cogsTotal: number;
  grossProfit: number;
  netEstimatedProfit: number;
  todaySales: number;
  monthlySales: number;
}

export type ToastType = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  type: ToastType;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  okLabel?: string;
  danger?: boolean;
}
