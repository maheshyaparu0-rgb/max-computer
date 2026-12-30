import {
  DEFAULT_STORE_ADDRESS,
  DEFAULT_STORE_HOURS,
  MAX_PRODUCTS,
  formatINR,
  getProductVideoUrl,
  isValidIndianMobile,
  todayISO,
  uid,
} from './format';
import { base64ToBlob, blobToBase64 } from './media';
import type {
  AppDataSnapshot,
  AppSettings,
  BusinessMetrics,
  CartLine,
  Customer,
  Expense,
  Invoice,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  Product,
  ProductCondition,
  ProductMedia,
  Purchase,
  RepairJob,
  Sale,
  SaleItem,
  StockMovement,
  Supplier,
} from '../types';

const DB_NAME = 'maxComputerDB';
const DB_VERSION = 4;

export const STORES = [
  'products',
  'media',
  'customers',
  'suppliers',
  'purchases',
  'sales',
  'invoices',
  'stockMovements',
  'payments',
  'expenses',
  'repairs',
  'settings',
  'counters',
] as const;

type StoreName = (typeof STORES)[number];

const DEFAULT_SETTINGS: AppSettings = {
  adminPin: '1234',
  storeAddress: DEFAULT_STORE_ADDRESS,
  storeHours: DEFAULT_STORE_HOURS,
  lowStockThreshold: 3,
  demoSeeded: 'cleared',
  demoBizSeeded: 'cleared',
  lastBackupAt: null,
};

function normalizeError(err: unknown): Error {
  const e = err as { name?: string; message?: string } | null;
  if (e && (e.name === 'QuotaExceededError' || /quota/i.test(e.message || ''))) {
    return new Error('Browser storage is full. Delete unused media or export a backup.');
  }
  if (e && e.name === 'ConstraintError') {
    return new Error('Duplicate record detected (such as an existing invoice number).');
  }
  return err instanceof Error ? err : new Error(String(err || 'Database write failed.'));
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(normalizeError(req.error));
  });
}

class MaxComputerDB {
  private db: IDBDatabase | null = null;

  async open(): Promise<IDBDatabase> {
    if (this.db) return this.db;
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (ev) => {
        const db = (ev.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains('products')) {
          const s = db.createObjectStore('products', { keyPath: 'id' });
          s.createIndex('brand', 'brand', { unique: false });
          s.createIndex('createdAt', 'createdAt', { unique: false });
          s.createIndex('featured', 'featured', { unique: false });
        }
        if (!db.objectStoreNames.contains('media')) {
          const s = db.createObjectStore('media', { keyPath: 'id' });
          s.createIndex('productId', 'productId', { unique: false });
        }
        if (!db.objectStoreNames.contains('customers')) {
          const s = db.createObjectStore('customers', { keyPath: 'id' });
          s.createIndex('phone', 'phone', { unique: false });
        }
        if (!db.objectStoreNames.contains('suppliers')) {
          const s = db.createObjectStore('suppliers', { keyPath: 'id' });
          s.createIndex('name', 'name', { unique: false });
        }
        if (!db.objectStoreNames.contains('purchases')) {
          const s = db.createObjectStore('purchases', { keyPath: 'id' });
          s.createIndex('invoiceNumber', 'invoiceNumber', { unique: true });
          s.createIndex('supplierId', 'supplierId', { unique: false });
          s.createIndex('purchaseDate', 'purchaseDate', { unique: false });
          s.createIndex('paymentStatus', 'paymentStatus', { unique: false });
        }
        if (!db.objectStoreNames.contains('sales')) {
          const s = db.createObjectStore('sales', { keyPath: 'id' });
          s.createIndex('invoiceNumber', 'invoiceNumber', { unique: true });
          s.createIndex('customerId', 'customerId', { unique: false });
          s.createIndex('saleDate', 'saleDate', { unique: false });
        }
        if (!db.objectStoreNames.contains('invoices')) {
          const s = db.createObjectStore('invoices', { keyPath: 'id' });
          s.createIndex('invoiceNumber', 'invoiceNumber', { unique: true });
          s.createIndex('saleId', 'saleId', { unique: false });
          s.createIndex('customerId', 'customerId', { unique: false });
          s.createIndex('invoiceDate', 'invoiceDate', { unique: false });
        }
        if (!db.objectStoreNames.contains('stockMovements')) {
          const s = db.createObjectStore('stockMovements', { keyPath: 'id' });
          s.createIndex('productId', 'productId', { unique: false });
          s.createIndex('createdAt', 'createdAt', { unique: false });
          s.createIndex('type', 'type', { unique: false });
        }
        if (!db.objectStoreNames.contains('payments')) {
          const s = db.createObjectStore('payments', { keyPath: 'id' });
          s.createIndex('entityType', 'entityType', { unique: false });
          s.createIndex('entityId', 'entityId', { unique: false });
          s.createIndex('purchaseId', 'purchaseId', { unique: false });
          s.createIndex('saleId', 'saleId', { unique: false });
          s.createIndex('date', 'date', { unique: false });
        }
        if (!db.objectStoreNames.contains('expenses')) {
          const s = db.createObjectStore('expenses', { keyPath: 'id' });
          s.createIndex('date', 'date', { unique: false });
        }
        if (!db.objectStoreNames.contains('repairs')) {
          const s = db.createObjectStore('repairs', { keyPath: 'id' });
          s.createIndex('jobNumber', 'jobNumber', { unique: false });
          s.createIndex('status', 'status', { unique: false });
          s.createIndex('receivedDate', 'receivedDate', { unique: false });
          s.createIndex('createdAt', 'createdAt', { unique: false });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('counters')) {
          db.createObjectStore('counters', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => {
        this.db = req.result;
        resolve(this.db);
      };
      req.onerror = () => reject(normalizeError(req.error));
    });
  }

  async getAll<T>(storeName: StoreName): Promise<T[]> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve((req.result || []) as T[]);
      req.onerror = () => reject(normalizeError(req.error));
    });
  }

  async runTransaction<T>(
    storeNames: readonly StoreName[],
    mode: IDBTransactionMode,
    fn: (tx: IDBTransaction, getStore: (name: StoreName) => IDBObjectStore) => Promise<T> | T
  ): Promise<T> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(Array.from(storeNames), mode);
      let result: T;
      let settled = false;

      tx.oncomplete = () => {
        if (!settled) {
          settled = true;
          resolve(result);
        }
      };
      tx.onerror = () => {
        if (!settled) {
          settled = true;
          reject(normalizeError(tx.error));
        }
      };
      tx.onabort = () => {
        if (!settled) {
          settled = true;
          reject(normalizeError(tx.error || new Error('Transaction rolled back.')));
        }
      };

      try {
        Promise.resolve(fn(tx, (name) => tx.objectStore(name)))
          .then((res) => {
            result = res;
          })
          .catch((err) => {
            if (!settled) {
              settled = true;
              try {
                tx.abort();
              } catch {
                // noop
              }
              reject(normalizeError(err));
            }
          });
      } catch (err) {
        if (!settled) {
          settled = true;
          try {
            tx.abort();
          } catch {
            // noop
          }
          reject(normalizeError(err));
        }
      }
    });
  }
}

export const dbClient = new MaxComputerDB();

function normalizeConfigKey(p: Pick<Product, 'brand' | 'model' | 'processor' | 'ram' | 'storage'>): string {
  return [p.brand, p.model, p.processor, p.ram, p.storage]
    .map((x) => String(x || '').trim().toLowerCase().replace(/\s+/g, ' '))
    .join('|');
}

export async function loadAllData(): Promise<AppDataSnapshot> {
  const [
    products,
    media,
    customers,
    suppliers,
    purchases,
    sales,
    invoices,
    stockMovements,
    payments,
    expenses,
    repairs,
    settingsRows,
  ] = await Promise.all([
    dbClient.getAll<Product>('products'),
    dbClient.getAll<ProductMedia>('media'),
    dbClient.getAll<Customer>('customers'),
    dbClient.getAll<Supplier>('suppliers'),
    dbClient.getAll<Purchase>('purchases'),
    dbClient.getAll<Sale>('sales'),
    dbClient.getAll<Invoice>('invoices'),
    dbClient.getAll<StockMovement>('stockMovements'),
    dbClient.getAll<PaymentRecord>('payments'),
    dbClient.getAll<Expense>('expenses'),
    dbClient.getAll<RepairJob>('repairs'),
    dbClient.getAll<{ key: keyof AppSettings; value: unknown }>('settings'),
  ]);

  const mediaByProduct = new Map<string, ProductMedia[]>();
  for (const m of media) {
    const arr = mediaByProduct.get(m.productId) || [];
    arr.push(m);
    mediaByProduct.set(m.productId, arr);
  }

  const settings: AppSettings = { ...DEFAULT_SETTINGS };
  for (const row of settingsRows) {
    (settings as unknown as Record<string, unknown>)[row.key] = row.value;
  }

  if (settings.storeAddress === 'Shop No. 12, Tech Plaza, Main Road, Pune, Maharashtra 411001') {
    settings.storeAddress = DEFAULT_STORE_ADDRESS;
    await saveSetting('storeAddress', settings.storeAddress);
  }

  return {
    products: products.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    mediaByProduct,
    customers: customers.sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    suppliers: suppliers.sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    purchases: purchases.sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || '')),
    sales: sales.sort((a, b) => (b.saleDate || '').localeCompare(a.saleDate || '')),
    invoices: invoices.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    stockMovements: stockMovements.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    payments: payments.sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    expenses: expenses.sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    repairs: repairs.sort((a, b) => (b.createdAt || b.receivedDate || '').localeCompare(a.createdAt || a.receivedDate || '')),
    settings,
  };
}

export async function saveSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): Promise<void> {
  await dbClient.runTransaction(['settings'], 'readwrite', async (_, store) => {
    await reqToPromise(store('settings').put({ key, value }));
  });
}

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

export async function saveProduct(input: SaveProductInput, stagedMedia: ProductMedia[]): Promise<void> {
  const isEdit = Boolean(input.id);
  const now = new Date().toISOString();
  const targetConfig = normalizeConfigKey(input);

  await dbClient.runTransaction(['products', 'media', 'stockMovements'], 'readwrite', async (_, store) => {
    const prodStore = store('products');
    const mediaStore = store('media');
    const moveStore = store('stockMovements');

    const existingProducts = await reqToPromise<Product[]>(prodStore.getAll());
    if (!isEdit && existingProducts.length >= MAX_PRODUCTS) {
      throw new Error('Maximum limit of 25 laptop products reached.');
    }

    const hasFullConfig = [input.brand, input.model, input.processor, input.ram, input.storage].every(
      (v) => String(v || '').trim().length > 0
    );
    const duplicate = hasFullConfig
      ? existingProducts.find((p) => p.id !== input.id && normalizeConfigKey(p) === targetConfig)
      : undefined;
    if (duplicate) {
      throw new Error(
        `Duplicate configuration: ${duplicate.brand} ${duplicate.model} (${duplicate.processor}, ${duplicate.ram}, ${duplicate.storage}).`
      );
    }

    const existing = isEdit ? existingProducts.find((p) => p.id === input.id) : undefined;
    const product: Product = {
      id: isEdit && input.id ? input.id : uid('prod'),
      brand: input.brand.trim(),
      model: input.model.trim(),
      processor: input.processor.trim(),
      ram: input.ram.trim(),
      storage: input.storage.trim(),
      graphics: input.graphics.trim(),
      display: input.display.trim(),
      os: input.os.trim(),
      condition: input.condition,
      warranty: input.warranty.trim(),
      hsnCode: (input.hsnCode || '8471').trim() || '8471',
      purchasePrice: Math.max(0, Number(input.purchasePrice) || 0),
      sellingPrice: Math.max(0, Number(input.sellingPrice) || 0),
      stock: Math.max(0, Math.floor(Number(input.stock) || 0)),
      featured: Boolean(input.featured),
      description: (input.description || '').trim(),
      ...(existing?.videoUrl ? { videoUrl: existing.videoUrl } : {}),
      stockOnly: input.stockOnly !== undefined ? Boolean(input.stockOnly) : Boolean(existing?.stockOnly),
      isDemo: existing ? Boolean(existing.isDemo) : false,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
    };

    await reqToPromise(prodStore.put(product));

    const allMedia = await reqToPromise<ProductMedia[]>(mediaStore.index('productId').getAll(product.id));
    const keptIds = new Set(stagedMedia.map((m) => m.id));
    for (const oldM of allMedia) {
      if (!keptIds.has(oldM.id)) {
        await reqToPromise(mediaStore.delete(oldM.id));
      }
    }
    for (const m of stagedMedia) {
      await reqToPromise(
        mediaStore.put({
          id: m.id || uid('med'),
          productId: product.id,
          kind: m.kind,
          name: m.name,
          mimeType: m.mimeType,
          size: m.size,
          width: m.width || null,
          height: m.height || null,
          blob: m.blob,
          thumbBlob: m.thumbBlob || null,
          createdAt: m.createdAt || now,
        })
      );
    }

    const displayName =
      `${product.brand} ${product.model}`.trim() ||
      product.processor ||
      product.ram ||
      product.storage ||
      product.graphics ||
      product.display ||
      product.os ||
      product.warranty ||
      'Untitled Laptop';

    if (!isEdit && product.stock > 0) {
      await reqToPromise(
        moveStore.put({
          id: uid('mov'),
          productId: product.id,
          productName: displayName,
          type: 'in',
          qty: product.stock,
          reason: 'Opening Stock',
          refNumber: 'CATALOG-ADD',
          date: todayISO(),
          createdAt: now,
        })
      );
    } else if (isEdit && existing && existing.stock !== product.stock) {
      const diff = product.stock - existing.stock;
      await reqToPromise(
        moveStore.put({
          id: uid('mov'),
          productId: product.id,
          productName: displayName,
          type: diff > 0 ? 'in' : 'out',
          qty: Math.abs(diff),
          reason: 'Product Edit Adjustment',
          refNumber: 'CATALOG-EDIT',
          date: todayISO(),
          createdAt: now,
        })
      );
    }
  });
}

export async function deleteProduct(productId: string): Promise<void> {
  await dbClient.runTransaction(['products', 'media'], 'readwrite', async (_, store) => {
    await reqToPromise(store('products').delete(productId));
    const mediaRows = await reqToPromise<ProductMedia[]>(store('media').index('productId').getAll(productId));
    for (const m of mediaRows) {
      await reqToPromise(store('media').delete(m.id));
    }
  });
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

export async function savePurchase(input: SavePurchaseInput): Promise<void> {
  const isEdit = Boolean(input.id);
  const now = new Date().toISOString();
  const qty = Math.floor(Number(input.qty) || 0);
  const unitPrice = Math.max(0, Number(input.unitPrice) || 0);
  if (qty <= 0) throw new Error('Purchase quantity must be at least 1.');
  if (!input.supplierName.trim()) throw new Error('Supplier name is required.');
  if (!input.invoiceNumber.trim()) throw new Error('Purchase invoice number is required.');

  const totalAmount = qty * unitPrice;
  let amountPaid = 0;
  if (input.paymentStatus === 'Paid') amountPaid = totalAmount;
  else if (input.paymentStatus === 'Partial') {
    amountPaid = Math.min(totalAmount, Math.max(0, Number(input.amountPaid) || 0));
  }
  const computedStatus: PaymentStatus =
    amountPaid >= totalAmount ? 'Paid' : amountPaid > 0 ? 'Partial' : 'Pending';

  await dbClient.runTransaction(
    ['purchases', 'products', 'suppliers', 'stockMovements', 'payments'],
    'readwrite',
    async (_, store) => {
      const purStore = store('purchases');
      const prodStore = store('products');
      const supStore = store('suppliers');
      const moveStore = store('stockMovements');
      const payStore = store('payments');

      const existingPurchase = isEdit && input.id ? await reqToPromise<Purchase | undefined>(purStore.get(input.id)) : undefined;

      const allPurchases = await reqToPromise<Purchase[]>(purStore.getAll());
      const invDup = allPurchases.find(
        (p) =>
          p.id !== input.id &&
          p.invoiceNumber.trim().toLowerCase() === input.invoiceNumber.trim().toLowerCase()
      );
      if (invDup) {
        throw new Error(`Purchase invoice number "${input.invoiceNumber}" already exists.`);
      }

      const allSuppliers = await reqToPromise<Supplier[]>(supStore.getAll());
      let supplier = input.supplierId
        ? allSuppliers.find((s) => s.id === input.supplierId)
        : allSuppliers.find((s) => s.name.trim().toLowerCase() === input.supplierName.trim().toLowerCase());

      if (!supplier) {
        supplier = {
          id: uid('sup'),
          name: input.supplierName.trim(),
          phone: input.supplierContact.trim(),
          address: '',
          createdAt: now,
        };
      } else {
        supplier = {
          ...supplier,
          name: input.supplierName.trim(),
          phone: input.supplierContact.trim() || supplier.phone,
          updatedAt: now,
        };
      }
      await reqToPromise(supStore.put(supplier));

      if (existingPurchase) {
        const oldProd = await reqToPromise<Product | undefined>(prodStore.get(existingPurchase.productId));
        if (oldProd) {
          if (oldProd.id === input.productId) {
            const netDelta = qty - existingPurchase.qty;
            if (oldProd.stock + netDelta < 0) {
              throw new Error(`Cannot reduce purchase quantity: "${oldProd.brand} ${oldProd.model}" stock would become negative.`);
            }
          } else {
            if (oldProd.stock - existingPurchase.qty < 0) {
              throw new Error(`Cannot switch product on purchase: "${oldProd.brand} ${oldProd.model}" stock would become negative.`);
            }
            oldProd.stock -= existingPurchase.qty;
            await reqToPromise(prodStore.put(oldProd));
            await reqToPromise(
              moveStore.put({
                id: uid('mov'),
                productId: oldProd.id,
                productName: `${oldProd.brand} ${oldProd.model}`,
                type: 'out',
                qty: existingPurchase.qty,
                reason: 'Purchase Edit Reversal',
                refNumber: existingPurchase.invoiceNumber,
                date: input.purchaseDate,
                createdAt: now,
              })
            );
          }
        }
      }

      const targetProd = await reqToPromise<Product | undefined>(prodStore.get(input.productId));
      if (!targetProd) throw new Error('Selected laptop product was not found.');

      const stockDelta =
        existingPurchase && existingPurchase.productId === targetProd.id ? qty - existingPurchase.qty : qty;

      if (targetProd.stock + stockDelta < 0) {
        throw new Error('Stock cannot go below 0.');
      }
      targetProd.stock += stockDelta;
      if (input.updateProductPrice) {
        targetProd.purchasePrice = unitPrice;
      }
      targetProd.updatedAt = now;
      await reqToPromise(prodStore.put(targetProd));

      const purchaseRecord: Purchase = {
        id: existingPurchase ? existingPurchase.id : uid('pur'),
        invoiceNumber: input.invoiceNumber.trim(),
        supplierId: supplier.id,
        supplierName: supplier.name,
        supplierContact: supplier.phone,
        productId: targetProd.id,
        productName: `${targetProd.brand} ${targetProd.model}`,
        productSnapshot: `${targetProd.brand} ${targetProd.model} (${targetProd.processor}, ${targetProd.ram}, ${targetProd.storage})`,
        qty,
        unitPrice,
        totalAmount,
        paymentStatus: computedStatus,
        amountPaid,
        paymentMethod: input.paymentMethod,
        purchaseDate: input.purchaseDate,
        createdAt: existingPurchase ? existingPurchase.createdAt : now,
        updatedAt: now,
      };
      await reqToPromise(purStore.put(purchaseRecord));

      if (stockDelta !== 0) {
        await reqToPromise(
          moveStore.put({
            id: uid('mov'),
            productId: targetProd.id,
            productName: `${targetProd.brand} ${targetProd.model}`,
            type: stockDelta > 0 ? 'in' : 'out',
            qty: Math.abs(stockDelta),
            reason: isEdit ? 'Purchase Edited' : 'Purchase Stock-In',
            refNumber: purchaseRecord.invoiceNumber,
            date: input.purchaseDate,
            createdAt: now,
          })
        );
      }

      if (!isEdit && amountPaid > 0) {
        await reqToPromise(
          payStore.put({
            id: uid('pay'),
            entityType: 'supplier',
            entityId: supplier.id,
            purchaseId: purchaseRecord.id,
            invoiceNumber: purchaseRecord.invoiceNumber,
            amount: amountPaid,
            method: input.paymentMethod,
            date: input.purchaseDate,
            note: 'Initial purchase payment',
            createdAt: now,
          })
        );
      }
    }
  );
}

export async function deletePurchase(purchaseId: string): Promise<void> {
  const now = new Date().toISOString();
  await dbClient.runTransaction(['purchases', 'products', 'stockMovements'], 'readwrite', async (_, store) => {
    const purStore = store('purchases');
    const prodStore = store('products');
    const moveStore = store('stockMovements');

    const purchase = await reqToPromise<Purchase | undefined>(purStore.get(purchaseId));
    if (!purchase) throw new Error('Purchase record not found.');

    const prod = await reqToPromise<Product | undefined>(prodStore.get(purchase.productId));
    if (prod) {
      if (prod.stock - purchase.qty < 0) {
        throw new Error(
          `Cannot delete purchase ${purchase.invoiceNumber}: reversing ${purchase.qty} units would make "${prod.brand} ${prod.model}" stock negative.`
        );
      }
      prod.stock -= purchase.qty;
      prod.updatedAt = now;
      await reqToPromise(prodStore.put(prod));

      await reqToPromise(
        moveStore.put({
          id: uid('mov'),
          productId: prod.id,
          productName: `${prod.brand} ${prod.model}`,
          type: 'out',
          qty: purchase.qty,
          reason: 'Purchase Deleted Reversal',
          refNumber: purchase.invoiceNumber,
          date: todayISO(),
          createdAt: now,
        })
      );
    }

    await reqToPromise(purStore.delete(purchaseId));
  });
}

export async function adjustStock(params: {
  productId: string;
  direction: 'in' | 'out';
  qty: number;
  reason: string;
  date: string;
  note: string;
}): Promise<void> {
  const q = Math.floor(Number(params.qty) || 0);
  if (q <= 0) throw new Error('Adjustment quantity must be greater than 0.');
  const delta = params.direction === 'in' ? q : -q;
  const now = new Date().toISOString();

  await dbClient.runTransaction(['products', 'stockMovements'], 'readwrite', async (_, store) => {
    const prodStore = store('products');
    const prod = await reqToPromise<Product | undefined>(prodStore.get(params.productId));
    if (!prod) throw new Error('Product not found.');
    if (prod.stock + delta < 0) {
      throw new Error(`Cannot reduce stock by ${q}. Only ${prod.stock} units available for ${prod.brand} ${prod.model}.`);
    }
    prod.stock += delta;
    prod.updatedAt = now;
    await reqToPromise(prodStore.put(prod));

    await reqToPromise(
      store('stockMovements').put({
        id: uid('mov'),
        productId: prod.id,
        productName: `${prod.brand} ${prod.model}`,
        type: params.direction,
        qty: q,
        reason: params.note ? `${params.reason}: ${params.note}` : params.reason,
        refNumber: 'MANUAL-ADJ',
        date: params.date || todayISO(),
        createdAt: now,
      })
    );
  });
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

export async function createSale(input: CreateSaleInput): Promise<string> {
  if (!input.items.length) throw new Error('Please add at least one laptop to the invoice.');
  if (!input.customerName.trim()) throw new Error('Customer name is required.');
  if (!isValidIndianMobile(input.customerPhone)) {
    throw new Error('Please enter a valid 10-digit Indian mobile number.');
  }

  const now = new Date().toISOString();
  let createdInvoiceId = '';

  await dbClient.runTransaction(
    ['products', 'sales', 'invoices', 'customers', 'stockMovements', 'payments', 'counters'],
    'readwrite',
    async (_, store) => {
      const prodStore = store('products');
      const saleStore = store('sales');
      const invStore = store('invoices');
      const custStore = store('customers');
      const moveStore = store('stockMovements');
      const payStore = store('payments');
      const counterStore = store('counters');

      const requestedByProd = new Map<string, number>();
      for (const line of input.items) {
        const q = Math.floor(Number(line.qty) || 0);
        if (q <= 0) throw new Error('Item quantity must be at least 1.');
        requestedByProd.set(line.productId, (requestedByProd.get(line.productId) || 0) + q);
      }

      const liveProducts = new Map<string, Product>();
      for (const [productId, totalReq] of requestedByProd.entries()) {
        const prod = await reqToPromise<Product | undefined>(prodStore.get(productId));
        if (!prod) throw new Error('One of the selected laptops no longer exists.');
        if (prod.stock < totalReq) {
          throw new Error(`Insufficient stock for ${prod.brand} ${prod.model}. Available: ${prod.stock}, Requested: ${totalReq}.`);
        }
        liveProducts.set(productId, prod);
      }

      const existingInvoices = await reqToPromise<Invoice[]>(invStore.getAll());
      const usedNumbers = new Set(existingInvoices.map((i) => String(i.invoiceNumber || '').trim().toLowerCase()));
      let invoiceNumber = (input.customBillNumber || '').trim();
      if (invoiceNumber) {
        if (usedNumbers.has(invoiceNumber.toLowerCase())) {
          throw new Error(`Bill / Invoice number "${invoiceNumber}" already exists.`);
        }
      } else {
        const year = (input.saleDate || todayISO()).slice(0, 4);
        const counterKey = `invoice_${year}`;
        const counterRow =
          (await reqToPromise<{ key: string; seq: number } | undefined>(counterStore.get(counterKey))) || {
            key: counterKey,
            seq: 0,
          };
        let nextSeq = (counterRow.seq || 0) + 1;
        invoiceNumber = `MC-${year}-${String(nextSeq).padStart(4, '0')}`;
        while (usedNumbers.has(invoiceNumber.toLowerCase())) {
          nextSeq += 1;
          invoiceNumber = `MC-${year}-${String(nextSeq).padStart(4, '0')}`;
        }
        await reqToPromise(counterStore.put({ key: counterKey, seq: nextSeq }));
      }

      let grandTotal = 0;
      let cogsTotal = 0;
      const finalizedItems: SaleItem[] = [];

      for (const line of input.items) {
        const prod = liveProducts.get(line.productId)!;
        const q = Math.floor(Number(line.qty));
        const unitPrice = Math.max(0, Number(line.unitPrice));
        const lineTotal = q * unitPrice;
        grandTotal += lineTotal;
        cogsTotal += q * (Number(prod.purchasePrice) || 0);

        prod.stock -= q;
        prod.updatedAt = now;

        finalizedItems.push({
          productId: prod.id,
          brand: prod.brand,
          model: prod.model,
          productName: `${prod.brand} ${prod.model}`,
          specs: {
            processor: prod.processor,
            ram: prod.ram,
            storage: prod.storage,
            graphics: prod.graphics,
            display: prod.display,
            os: prod.os,
            warranty: prod.warranty,
          },
          serialNumber: (line.serialNumber || '').trim(),
          hsnCode: (line.hsnCode || prod.hsnCode || '8471').trim() || '8471',
          qty: q,
          unitPrice,
          purchasePriceSnapshot: Number(prod.purchasePrice) || 0,
          lineTotal,
        });

        await reqToPromise(
          moveStore.put({
            id: uid('mov'),
            productId: prod.id,
            productName: `${prod.brand} ${prod.model}`,
            type: 'out',
            qty: q,
            reason: `Sale to ${input.customerName.trim()}`,
            refNumber: invoiceNumber,
            date: input.saleDate,
            createdAt: now,
          })
        );
      }

      for (const prod of liveProducts.values()) {
        await reqToPromise(prodStore.put(prod));
      }

      let amountReceived = 0;
      if (input.paymentStatus === 'Paid') amountReceived = grandTotal;
      else if (input.paymentStatus === 'Partial') {
        amountReceived = Math.min(grandTotal, Math.max(0, Number(input.amountReceivedInput) || 0));
      }
      const finalStatus: PaymentStatus =
        amountReceived >= grandTotal ? 'Paid' : amountReceived > 0 ? 'Partial' : 'Pending';
      const balanceDue = Math.max(0, grandTotal - amountReceived);

      const cleanPhone = input.customerPhone.trim();
      const allCustomers = await reqToPromise<Customer[]>(custStore.getAll());
      let customer = allCustomers.find((c) => c.phone === cleanPhone);
      if (!customer) {
        customer = {
          id: uid('cust'),
          name: input.customerName.trim(),
          phone: cleanPhone,
          createdAt: now,
          updatedAt: now,
        };
      } else {
        customer = { ...customer, name: input.customerName.trim(), updatedAt: now };
      }
      await reqToPromise(custStore.put(customer));

      const saleId = uid('sale');
      const invoiceId = uid('inv');
      createdInvoiceId = invoiceId;

      await reqToPromise(
        saleStore.put({
          id: saleId,
          invoiceId,
          invoiceNumber,
          customerId: customer.id,
          customerName: customer.name,
          customerPhone: customer.phone,
          saleDate: input.saleDate,
          items: finalizedItems,
          grandTotal,
          cogsTotal,
          paymentMethod: input.paymentMethod,
          paymentStatus: finalStatus,
          amountReceived,
          balanceDue,
          createdAt: now,
        })
      );

      await reqToPromise(
        invStore.put({
          id: invoiceId,
          saleId,
          invoiceNumber,
          invoiceDate: input.saleDate,
          customerId: customer.id,
          customerName: customer.name,
          customerPhone: customer.phone,
          items: finalizedItems,
          grandTotal,
          paymentMethod: input.paymentMethod,
          paymentStatus: finalStatus,
          amountPaid: amountReceived,
          balanceDue,
          storeAddressSnapshot: input.storeAddress,
          createdAt: now,
        })
      );

      if (amountReceived > 0) {
        await reqToPromise(
          payStore.put({
            id: uid('pay'),
            entityType: 'customer',
            entityId: customer.id,
            saleId,
            invoiceNumber,
            amount: amountReceived,
            method: input.paymentMethod,
            date: input.saleDate,
            note: 'Sale receipt',
            createdAt: now,
          })
        );
      }
    }
  );

  return createdInvoiceId;
}

export async function recordSupplierPayment(params: {
  supplierId: string;
  purchaseId: string;
  amount: number;
  date: string;
  method: PaymentMethod;
}): Promise<void> {
  const payAmt = Math.max(0, Number(params.amount) || 0);
  if (payAmt <= 0) throw new Error('Payment amount must be greater than 0.');
  const now = new Date().toISOString();

  await dbClient.runTransaction(['purchases', 'payments'], 'readwrite', async (_, store) => {
    const purStore = store('purchases');
    const purchase = await reqToPromise<Purchase | undefined>(purStore.get(params.purchaseId));
    if (!purchase) throw new Error('Purchase record not found.');

    const pending = Math.max(0, purchase.totalAmount - (purchase.amountPaid || 0));
    if (payAmt > pending) {
      throw new Error(`Payment exceeds pending balance (${formatINR(pending)}).`);
    }

    purchase.amountPaid = (purchase.amountPaid || 0) + payAmt;
    purchase.paymentStatus = purchase.amountPaid >= purchase.totalAmount ? 'Paid' : 'Partial';
    purchase.updatedAt = now;
    await reqToPromise(purStore.put(purchase));

    await reqToPromise(
      store('payments').put({
        id: uid('pay'),
        entityType: 'supplier',
        entityId: params.supplierId,
        purchaseId: purchase.id,
        invoiceNumber: purchase.invoiceNumber,
        amount: payAmt,
        method: params.method,
        date: params.date,
        note: 'Balance settlement',
        createdAt: now,
      })
    );
  });
}

export async function saveSupplier(data: { id?: string | null; name: string; phone: string; address: string }): Promise<void> {
  if (!data.name.trim()) throw new Error('Supplier name is required.');
  if (!data.phone.trim()) throw new Error('Supplier phone is required.');
  const now = new Date().toISOString();
  await dbClient.runTransaction(['suppliers'], 'readwrite', async (_, store) => {
    await reqToPromise(
      store('suppliers').put({
        id: data.id || uid('sup'),
        name: data.name.trim(),
        phone: data.phone.trim(),
        address: (data.address || '').trim(),
        createdAt: now,
        updatedAt: now,
      })
    );
  });
}

export async function updateCustomer(id: string, name: string, phone: string): Promise<void> {
  if (!name.trim()) throw new Error('Customer name is required.');
  if (!isValidIndianMobile(phone)) throw new Error('Please enter a valid 10-digit Indian mobile number.');
  await dbClient.runTransaction(['customers'], 'readwrite', async (_, store) => {
    const custStore = store('customers');
    const c = await reqToPromise<Customer | undefined>(custStore.get(id));
    if (!c) throw new Error('Customer not found.');
    c.name = name.trim();
    c.phone = phone.trim();
    c.updatedAt = new Date().toISOString();
    await reqToPromise(custStore.put(c));
  });
}

export async function addExpense(params: { category: string; amount: number; date: string; note: string }): Promise<void> {
  const amt = Math.max(0, Number(params.amount) || 0);
  if (!params.category.trim()) throw new Error('Expense category is required.');
  if (amt <= 0) throw new Error('Expense amount must be greater than 0.');
  await dbClient.runTransaction(['expenses'], 'readwrite', async (_, store) => {
    await reqToPromise(
      store('expenses').put({
        id: uid('exp'),
        category: params.category.trim(),
        amount: amt,
        date: params.date || todayISO(),
        note: (params.note || '').trim(),
        createdAt: new Date().toISOString(),
      })
    );
  });
}

export async function saveRepair(
  input: Omit<RepairJob, 'id' | 'jobNumber' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<RepairJob> {
  const now = new Date().toISOString();
  return dbClient.runTransaction(['repairs'], 'readwrite', async (_, store) => {
    const repStore = store('repairs');
    const existing = input.id
      ? await reqToPromise<RepairJob | undefined>(repStore.get(input.id))
      : undefined;

    let jobNumber = existing?.jobNumber || '';
    if (!jobNumber) {
      const all = await reqToPromise<RepairJob[]>(repStore.getAll());
      const nextNum =
        all.reduce((max, r) => {
          const m = String(r.jobNumber || '').match(/(\d+)$/);
          return Math.max(max, m ? Number(m[1]) : 0);
        }, 0) + 1;
      jobNumber = `REP-${String(nextNum).padStart(4, '0')}`;
    }

    const record: RepairJob = {
      id: existing ? existing.id : uid('rep'),
      jobNumber,
      customerName: input.customerName.trim(),
      customerPhone: input.customerPhone.trim(),
      deviceBrand: input.deviceBrand.trim(),
      deviceModel: input.deviceModel.trim(),
      serialNumber: input.serialNumber.trim(),
      issue: input.issue.trim(),
      diagnosis: input.diagnosis.trim(),
      status: input.status,
      estimatedCost: Math.max(0, Number(input.estimatedCost) || 0),
      finalCost: Math.max(0, Number(input.finalCost) || 0),
      advancePaid: Math.max(0, Number(input.advancePaid) || 0),
      paymentStatus: input.paymentStatus,
      receivedDate: input.receivedDate || todayISO(),
      expectedDate: input.expectedDate || '',
      deliveredDate: input.deliveredDate || '',
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
    };

    await reqToPromise(repStore.put(record));
    return record;
  });
}

export async function deleteRepair(repairId: string): Promise<void> {
  await dbClient.runTransaction(['repairs'], 'readwrite', async (_, store) => {
    await reqToPromise(store('repairs').delete(repairId));
  });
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

export async function clearDemoData(products: Product[]): Promise<void> {
  const demoProdIds = new Set(products.filter((p) => p.isDemo).map((p) => p.id));
  await dbClient.runTransaction(
    [
      'products',
      'media',
      'suppliers',
      'purchases',
      'customers',
      'sales',
      'invoices',
      'payments',
      'expenses',
      'stockMovements',
      'settings',
    ],
    'readwrite',
    async (_, store) => {
      for (const pid of demoProdIds) {
        await reqToPromise(store('products').delete(pid));
        const mediaRows = await reqToPromise<ProductMedia[]>(store('media').index('productId').getAll(pid));
        for (const m of mediaRows) {
          await reqToPromise(store('media').delete(m.id));
        }
      }
      for (const sName of [
        'suppliers',
        'purchases',
        'customers',
        'sales',
        'invoices',
        'payments',
        'expenses',
        'stockMovements',
      ] as StoreName[]) {
        const rows = await reqToPromise<Array<{ id: string; isDemo?: boolean }>>(store(sName).getAll());
        for (const row of rows) {
          if (row.isDemo) await reqToPromise(store(sName).delete(row.id));
        }
      }
      await reqToPromise(store('settings').put({ key: 'demoSeeded', value: 'cleared' }));
      await reqToPromise(store('settings').put({ key: 'demoBizSeeded', value: 'cleared' }));
    }
  );
}

export async function clearDashboardData(): Promise<void> {
  const dashboardStores: StoreName[] = [
    'suppliers',
    'purchases',
    'customers',
    'sales',
    'invoices',
    'payments',
    'expenses',
    'stockMovements',
  ];
  await dbClient.runTransaction(
    [...dashboardStores, 'settings'],
    'readwrite',
    async (_, store) => {
      for (const sName of dashboardStores) {
        await reqToPromise(store(sName).clear());
      }
      await reqToPromise(store('settings').put({ key: 'demoBizSeeded', value: 'cleared' }));
    }
  );
}

export async function clearBillingInvoiceStockData(): Promise<void> {
  const clearStores: StoreName[] = [
    'customers',
    'sales',
    'invoices',
    'payments',
    'stockMovements',
    'counters',
  ];
  await dbClient.runTransaction(
    [...clearStores, 'products', 'media', 'settings'],
    'readwrite',
    async (_, store) => {
      for (const sName of clearStores) {
        await reqToPromise(store(sName).clear());
      }
      const allProducts = await reqToPromise<Product[]>(store('products').getAll());
      for (const p of allProducts) {
        if (p.stockOnly) {
          await reqToPromise(store('products').delete(p.id));
          const mediaRows = await reqToPromise<ProductMedia[]>(store('media').index('productId').getAll(p.id));
          for (const m of mediaRows) {
            await reqToPromise(store('media').delete(m.id));
          }
        } else if (Number(p.stock) !== 0) {
          await reqToPromise(store('products').put({ ...p, stock: 0, updatedAt: new Date().toISOString() }));
        }
      }
      await reqToPromise(store('settings').put({ key: 'billingInvoiceStockClearedV1', value: 'done' }));
      await reqToPromise(store('settings').put({ key: 'demoBizSeeded', value: 'cleared' }));
    }
  );
}

export async function exportFullBackupJson(includeMedia: boolean): Promise<string> {
  const payload: {
    app: string;
    schemaVersion: number;
    exportedAt: string;
    includeMedia: boolean;
    stores: Record<string, unknown[]>;
  } = {
    app: 'MAX COMPUTER',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    includeMedia,
    stores: {},
  };

  for (const storeName of STORES) {
    const rows = await dbClient.getAll<Record<string, unknown>>(storeName);
    if (storeName === 'media') {
      if (!includeMedia) {
        payload.stores.media = [];
      } else {
        const encodedMedia: Record<string, unknown>[] = [];
        for (const m of rows) {
          encodedMedia.push({
            ...m,
            blob: m.blob instanceof Blob ? await blobToBase64(m.blob) : null,
            thumbBlob: m.thumbBlob instanceof Blob ? await blobToBase64(m.thumbBlob) : null,
          });
        }
        payload.stores.media = encodedMedia;
      }
    } else {
      payload.stores[storeName] = rows;
    }
  }

  await saveSetting('lastBackupAt', new Date().toISOString());
  return JSON.stringify(payload, null, 2);
}

export interface BackupImportPreview {
  exportedAt: string;
  productCount: number;
  repairCount: number;
  parsed: {
    app: string;
    schemaVersion: number;
    exportedAt: string;
    stores: Record<string, unknown[]>;
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export async function parseBackupFile(file: File): Promise<BackupImportPreview> {
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (!isPlainObject(parsed) || parsed.app !== 'MAX COMPUTER' || parsed.schemaVersion !== 1 || !isPlainObject(parsed.stores)) {
    throw new Error('Invalid backup file schema or unsupported version.');
  }
  const products = parsed.stores.products;
  if (!Array.isArray(products)) {
    throw new Error('Corrupted backup: products store is missing or invalid.');
  }
  if (products.length > MAX_PRODUCTS) {
    throw new Error(`Restore rejected: backup contains ${products.length} products, exceeding the limit of ${MAX_PRODUCTS}.`);
  }
  const repairCount = Array.isArray(parsed.stores.repairs) ? parsed.stores.repairs.length : 0;
  return {
    exportedAt: String(parsed.exportedAt || ''),
    productCount: products.length,
    repairCount,
    parsed: parsed as BackupImportPreview['parsed'],
  };
}

export async function applyBackupRestore(parsed: BackupImportPreview['parsed']): Promise<{ mediaCount: number }> {
  const rawMedia = Array.isArray(parsed.stores.media) ? parsed.stores.media : [];
  const decodedMedia: Record<string, unknown>[] = [];
  for (const m of rawMedia) {
    if (!isPlainObject(m)) continue;
    decodedMedia.push({
      ...m,
      blob: typeof m.blob === 'string' ? await base64ToBlob(m.blob) : null,
      thumbBlob: typeof m.thumbBlob === 'string' ? await base64ToBlob(m.thumbBlob) : null,
    });
  }

  await dbClient.runTransaction(STORES, 'readwrite', async (_, store) => {
    for (const sName of STORES) {
      await reqToPromise(store(sName).clear());
      const rows = sName === 'media' ? decodedMedia : parsed.stores[sName];
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (!isPlainObject(row)) continue;
        if (sName === 'products' && typeof row.videoUrl === 'string') {
          const safeUrl = getProductVideoUrl({ brand: '', model: '', videoUrl: row.videoUrl });
          await reqToPromise(store(sName).put({ ...row, videoUrl: safeUrl || undefined }));
        } else if (sName === 'settings' && row.key === 'adminPin') {
          const pin = String(row.value ?? '').trim();
          await reqToPromise(store(sName).put({ key: 'adminPin', value: /^\d{4,8}$/.test(pin) ? pin : '1234' }));
        } else {
          await reqToPromise(store(sName).put(row));
        }
      }
    }
  });

  return { mediaCount: decodedMedia.length };
}
