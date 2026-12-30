import {
  DEFAULT_STORE_ADDRESS,
  DEFAULT_STORE_HOURS,
  MAX_PRODUCTS,
  MAX_VIDEO_BYTES,
  formatINR,
  getProductVideoUrl,
  isValidIndianMobile,
  todayISO,
  uid,
} from './format';
import { base64ToBlob } from './media';
import {
  buildMediaZipPath,
  buildSnapshotSheets,
  buildXlsxBlob,
  packageExcelBackupZip,
} from './excelBackup';
import {
  MEDIA_BUCKET,
  PRIVATE_MEDIA_BUCKET,
  getPublicMediaUrl,
  isSameSupabaseOrigin,
  supabase,
} from './supabase';
import type {
  AppDataSnapshot,
  AppSettings,
  CartLine,
  Customer,
  Expense,
  Invoice,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  Product,
  ProductMedia,
  Purchase,
  RepairJob,
  Sale,
  SaleItem,
  StockMovement,
  Supplier,
} from '../types';
import type { BackupImportPreview, CreateSaleInput, SaveProductInput, SavePurchaseInput } from './db';

function requireClient() {
  if (!supabase) {
    throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Secrets.');
  }
  return supabase;
}

function throwIfError(error: { message: string } | null, fallback = 'Database request failed.'): void {
  if (error) {
    throw new Error(error.message || fallback);
  }
}

function normalizeConfigKey(p: Pick<Product, 'brand' | 'model' | 'processor' | 'ram' | 'storage'>): string {
  return [p.brand, p.model, p.processor, p.ram, p.storage]
    .map((x) => String(x || '').trim().toLowerCase().replace(/\s+/g, ' '))
    .join('|');
}

const MIME_EXT_MAP: Record<string, string> = {
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'video/webm': 'webm',
  'video/ogg': 'ogg',
  'video/quicktime': 'mov',
  'video/mp4': 'mp4',
};

function safeStorageSegment(raw: unknown, label: string): string {
  const cleaned = String(raw ?? '').trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(cleaned)) {
    throw new Error(`Invalid ${label} for storage path.`);
  }
  return cleaned;
}

function normalizeAllowedMime(mime: string): string {
  const clean = String(mime || '').split(';')[0].trim().toLowerCase();
  if (clean === 'image/jpg') return 'image/jpeg';
  if (!(clean in MIME_EXT_MAP)) {
    throw new Error(`Unsupported media MIME type: ${clean || 'unknown'}.`);
  }
  return clean;
}

function extFromMime(mime: string): string {
  const safeMime = normalizeAllowedMime(mime);
  return MIME_EXT_MAP[safeMime];
}

function mapProductRow(r: Record<string, unknown>): Product {
  return {
    id: String(r.id),
    brand: String(r.brand || ''),
    model: String(r.model || ''),
    processor: String(r.processor || ''),
    ram: String(r.ram || ''),
    storage: String(r.storage || ''),
    graphics: String(r.graphics || ''),
    display: String(r.display || ''),
    os: String(r.os || ''),
    condition: (r.condition === 'New' ? 'New' : 'Used'),
    warranty: String(r.warranty || ''),
    hsnCode: String(r.hsn_code || '8471'),
    purchasePrice: Number(r.purchase_price) || 0,
    sellingPrice: Number(r.selling_price) || 0,
    stock: Number(r.stock) || 0,
    featured: Boolean(r.featured),
    description: String(r.description || ''),
    ...(r.video_url ? { videoUrl: String(r.video_url) } : {}),
    stockOnly: Boolean(r.stock_only),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  };
}

function bucketForProduct(stockOnly?: boolean): string {
  return stockOnly ? PRIVATE_MEDIA_BUCKET : MEDIA_BUCKET;
}

function mapMediaRow(r: Record<string, unknown>, signedUrlMap?: Map<string, string>): ProductMedia {
  const storagePath = r.storage_path ? String(r.storage_path) : null;
  const thumbPath = r.thumb_path ? String(r.thumb_path) : null;
  const url = storagePath ? (signedUrlMap?.get(storagePath) || getPublicMediaUrl(storagePath)) : null;
  const thumbUrl = thumbPath ? (signedUrlMap?.get(thumbPath) || getPublicMediaUrl(thumbPath)) : null;
  return {
    id: String(r.id),
    productId: String(r.product_id),
    kind: r.kind === 'video' ? 'video' : 'image',
    name: String(r.name || ''),
    mimeType: String(r.mime_type || ''),
    size: Number(r.size) || 0,
    width: r.width != null ? Number(r.width) : null,
    height: r.height != null ? Number(r.height) : null,
    storagePath,
    thumbPath,
    url,
    thumbUrl,
    blob: null,
    thumbBlob: null,
    createdAt: String(r.created_at || ''),
  };
}

function mapCustomerRow(r: Record<string, unknown>): Customer {
  return {
    id: String(r.id),
    name: String(r.name || ''),
    phone: String(r.phone || ''),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  };
}

function mapSupplierRow(r: Record<string, unknown>): Supplier {
  return {
    id: String(r.id),
    name: String(r.name || ''),
    phone: String(r.phone || ''),
    address: String(r.address || ''),
    createdAt: String(r.created_at || ''),
    updatedAt: r.updated_at ? String(r.updated_at) : undefined,
  };
}

function mapPurchaseRow(r: Record<string, unknown>): Purchase {
  return {
    id: String(r.id),
    invoiceNumber: String(r.invoice_number || ''),
    supplierId: String(r.supplier_id || ''),
    supplierName: String(r.supplier_name || ''),
    supplierContact: String(r.supplier_contact || ''),
    productId: String(r.product_id || ''),
    productName: String(r.product_name || ''),
    productSnapshot: String(r.product_snapshot || ''),
    qty: Number(r.qty) || 0,
    unitPrice: Number(r.unit_price) || 0,
    totalAmount: Number(r.total_amount) || 0,
    paymentStatus: (r.payment_status as PaymentStatus) || 'Pending',
    amountPaid: Number(r.amount_paid) || 0,
    paymentMethod: (r.payment_method as PaymentMethod) || 'Cash',
    purchaseDate: String(r.purchase_date || ''),
    createdAt: String(r.created_at || ''),
    updatedAt: r.updated_at ? String(r.updated_at) : undefined,
  };
}

function mapSaleRow(r: Record<string, unknown>): Sale {
  return {
    id: String(r.id),
    invoiceId: String(r.invoice_id || ''),
    invoiceNumber: String(r.invoice_number || ''),
    customerId: String(r.customer_id || ''),
    customerName: String(r.customer_name || ''),
    customerPhone: String(r.customer_phone || ''),
    saleDate: String(r.sale_date || ''),
    items: Array.isArray(r.items) ? (r.items as SaleItem[]) : [],
    grandTotal: Number(r.grand_total) || 0,
    cogsTotal: Number(r.cogs_total) || 0,
    paymentMethod: (r.payment_method as PaymentMethod) || 'Cash',
    paymentStatus: (r.payment_status as PaymentStatus) || 'Pending',
    amountReceived: Number(r.amount_received) || 0,
    balanceDue: Number(r.balance_due) || 0,
    createdAt: String(r.created_at || ''),
  };
}

function mapInvoiceRow(r: Record<string, unknown>): Invoice {
  return {
    id: String(r.id),
    saleId: String(r.sale_id || ''),
    invoiceNumber: String(r.invoice_number || ''),
    invoiceDate: String(r.invoice_date || ''),
    customerId: String(r.customer_id || ''),
    customerName: String(r.customer_name || ''),
    customerPhone: String(r.customer_phone || ''),
    items: Array.isArray(r.items) ? (r.items as SaleItem[]) : [],
    grandTotal: Number(r.grand_total) || 0,
    paymentMethod: (r.payment_method as PaymentMethod) || 'Cash',
    paymentStatus: (r.payment_status as PaymentStatus) || 'Pending',
    amountPaid: Number(r.amount_paid) || 0,
    balanceDue: Number(r.balance_due) || 0,
    storeAddressSnapshot: String(r.store_address_snapshot || ''),
    createdAt: String(r.created_at || ''),
  };
}

function mapMovementRow(r: Record<string, unknown>): StockMovement {
  return {
    id: String(r.id),
    productId: String(r.product_id || ''),
    productName: String(r.product_name || ''),
    type: r.type === 'out' ? 'out' : 'in',
    qty: Number(r.qty) || 0,
    reason: String(r.reason || ''),
    refNumber: String(r.ref_number || ''),
    date: String(r.date || ''),
    createdAt: String(r.created_at || ''),
  };
}

function mapPaymentRow(r: Record<string, unknown>): PaymentRecord {
  return {
    id: String(r.id),
    entityType: r.entity_type === 'supplier' ? 'supplier' : 'customer',
    entityId: String(r.entity_id || ''),
    purchaseId: r.purchase_id ? String(r.purchase_id) : undefined,
    saleId: r.sale_id ? String(r.sale_id) : undefined,
    invoiceNumber: String(r.invoice_number || ''),
    amount: Number(r.amount) || 0,
    method: (r.method as PaymentMethod) || 'Cash',
    date: String(r.date || ''),
    note: String(r.note || ''),
    createdAt: String(r.created_at || ''),
  };
}

function mapExpenseRow(r: Record<string, unknown>): Expense {
  return {
    id: String(r.id),
    category: String(r.category || ''),
    amount: Number(r.amount) || 0,
    date: String(r.date || ''),
    note: String(r.note || ''),
    createdAt: String(r.created_at || ''),
  };
}

function mapRepairRow(r: Record<string, unknown>): RepairJob {
  return {
    id: String(r.id),
    jobNumber: String(r.job_number || ''),
    customerName: String(r.customer_name || ''),
    customerPhone: String(r.customer_phone || ''),
    deviceBrand: String(r.device_brand || ''),
    deviceModel: String(r.device_model || ''),
    serialNumber: String(r.serial_number || ''),
    issue: String(r.issue || ''),
    diagnosis: String(r.diagnosis || ''),
    status: (r.status as RepairJob['status']) || 'Received',
    estimatedCost: Number(r.estimated_cost) || 0,
    finalCost: Number(r.final_cost) || 0,
    advancePaid: Number(r.advance_paid) || 0,
    paymentStatus: (r.payment_status as PaymentStatus) || 'Pending',
    receivedDate: String(r.received_date || ''),
    expectedDate: r.expected_date ? String(r.expected_date) : '',
    deliveredDate: r.delivered_date ? String(r.delivered_date) : '',
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  };
}

// ── Auth Helpers ───────────────────────────────────────────────────────────────

export async function checkIsSupabaseAdmin(): Promise<{ isAdmin: boolean; email: string | null }> {
  const client = supabase;
  if (!client) return { isAdmin: false, email: null };
  const { data: userData } = await client.auth.getUser();
  const user = userData?.user;
  if (!user) return { isAdmin: false, email: null };

  const { data, error } = await client
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error || !data) {
    return { isAdmin: false, email: user.email || null };
  }
  return { isAdmin: true, email: user.email || null };
}

export async function signInSupabaseAdmin(email: string, password: string): Promise<string> {
  const client = requireClient();
  const cleanEmail = email.trim();
  if (!cleanEmail || !password) {
    throw new Error('Please enter both email and password.');
  }
  const { data, error } = await client.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });
  if (error || !data.user) {
    throw new Error(error?.message || 'Invalid email or password.');
  }

  const { data: adminRow, error: adminErr } = await client
    .from('admin_users')
    .select('user_id')
    .eq('user_id', data.user.id)
    .maybeSingle();

  if (adminErr || !adminRow) {
    await client.auth.signOut();
    throw new Error('This account is not listed in admin_users.');
  }
  return data.user.email || cleanEmail;
}

export async function signOutSupabaseAdmin(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

// ── Load Snapshot ──────────────────────────────────────────────────────────────

const BASE_SETTINGS: AppSettings = {
  storeAddress: DEFAULT_STORE_ADDRESS,
  storeHours: DEFAULT_STORE_HOURS,
  lowStockThreshold: 3,
  demoSeeded: 'cleared',
  demoBizSeeded: 'cleared',
  billingInvoiceStockClearedV1: 'done',
  lastBackupAt: null,
};

export async function sbLoadAllData(isAdmin: boolean): Promise<AppDataSnapshot> {
  const client = requireClient();

  const productQuery = isAdmin
    ? client.from('products').select('*').order('created_at', { ascending: false })
    : client.from('storefront_products').select('*').order('created_at', { ascending: false });

  const mediaQuery = client.from('product_media').select('*').order('created_at', { ascending: true });
  const settingsQuery = isAdmin
    ? client.from('settings').select('*')
    : client.from('settings').select('*').in('key', ['storeAddress', 'storeHours']);

  const [prodRes, mediaRes, setRes] = await Promise.all([productQuery, mediaQuery, settingsQuery]);
  throwIfError(prodRes.error, 'Failed to load products.');
  throwIfError(mediaRes.error, 'Failed to load product media.');
  throwIfError(setRes.error, 'Failed to load settings.');

  const products = ((prodRes.data || []) as Record<string, unknown>[]).map(mapProductRow);
  const stockOnlyIds = new Set(products.filter((p) => p.stockOnly).map((p) => p.id));
  const rawMediaRows = (mediaRes.data || []) as Record<string, unknown>[];

  const signedUrlMap = new Map<string, string>();
  if (isAdmin && stockOnlyIds.size > 0) {
    const privatePaths: string[] = [];
    for (const row of rawMediaRows) {
      if (!stockOnlyIds.has(String(row.product_id))) continue;
      if (row.storage_path) privatePaths.push(String(row.storage_path));
      if (row.thumb_path) privatePaths.push(String(row.thumb_path));
    }
    if (privatePaths.length > 0) {
      const { data: signedList } = await client.storage
        .from(PRIVATE_MEDIA_BUCKET)
        .createSignedUrls(privatePaths, 3600);
      for (const entry of signedList || []) {
        if (entry?.path && entry?.signedUrl) {
          signedUrlMap.set(entry.path, entry.signedUrl);
        }
      }
    }
  }

  const mediaByProduct = new Map<string, ProductMedia[]>();
  for (const row of rawMediaRows) {
    const useSigned = stockOnlyIds.has(String(row.product_id)) ? signedUrlMap : undefined;
    const item = mapMediaRow(row, useSigned);
    const list = mediaByProduct.get(item.productId) || [];
    list.push(item);
    mediaByProduct.set(item.productId, list);
  }

  const settings: AppSettings = { ...BASE_SETTINGS };
  for (const row of (setRes.data || []) as Array<{ key: keyof AppSettings; value: unknown }>) {
    (settings as unknown as Record<string, unknown>)[row.key] = row.value;
  }

  if (!isAdmin) {
    return {
      products,
      mediaByProduct,
      customers: [],
      suppliers: [],
      purchases: [],
      sales: [],
      invoices: [],
      stockMovements: [],
      payments: [],
      expenses: [],
      repairs: [],
      settings,
    };
  }

  const [custRes, supRes, purRes, saleRes, invRes, movRes, payRes, expRes, repRes] = await Promise.all([
    client.from('customers').select('*').order('name', { ascending: true }),
    client.from('suppliers').select('*').order('name', { ascending: true }),
    client.from('purchases').select('*').order('purchase_date', { ascending: false }),
    client.from('sales').select('*').order('sale_date', { ascending: false }),
    client.from('invoices').select('*').order('created_at', { ascending: false }),
    client.from('stock_movements').select('*').order('created_at', { ascending: false }),
    client.from('payments').select('*').order('date', { ascending: false }),
    client.from('expenses').select('*').order('date', { ascending: false }),
    client.from('repairs').select('*').order('created_at', { ascending: false }),
  ]);

  throwIfError(custRes.error, 'Failed to load customers.');
  throwIfError(supRes.error, 'Failed to load suppliers.');
  throwIfError(purRes.error, 'Failed to load purchases.');
  throwIfError(saleRes.error, 'Failed to load sales.');
  throwIfError(invRes.error, 'Failed to load invoices.');
  throwIfError(movRes.error, 'Failed to load stock movements.');
  throwIfError(payRes.error, 'Failed to load payments.');
  throwIfError(expRes.error, 'Failed to load expenses.');
  throwIfError(repRes.error, 'Failed to load repair jobs.');

  return {
    products,
    mediaByProduct,
    customers: ((custRes.data || []) as Record<string, unknown>[]).map(mapCustomerRow),
    suppliers: ((supRes.data || []) as Record<string, unknown>[]).map(mapSupplierRow),
    purchases: ((purRes.data || []) as Record<string, unknown>[]).map(mapPurchaseRow),
    sales: ((saleRes.data || []) as Record<string, unknown>[]).map(mapSaleRow),
    invoices: ((invRes.data || []) as Record<string, unknown>[]).map(mapInvoiceRow),
    stockMovements: ((movRes.data || []) as Record<string, unknown>[]).map(mapMovementRow),
    payments: ((payRes.data || []) as Record<string, unknown>[]).map(mapPaymentRow),
    expenses: ((expRes.data || []) as Record<string, unknown>[]).map(mapExpenseRow),
    repairs: ((repRes.data || []) as Record<string, unknown>[]).map(mapRepairRow),
    settings,
  };
}

// ── Settings ───────────────────────────────────────────────────────────────────

export async function sbSaveSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('settings')
    .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  throwIfError(error, 'Failed to save setting.');
}

// ── Products & Media ───────────────────────────────────────────────────────────

export async function sbSaveProduct(input: SaveProductInput, stagedMedia: ProductMedia[]): Promise<void> {
  const client = requireClient();
  const isEdit = Boolean(input.id);
  const now = new Date().toISOString();
  const targetConfig = normalizeConfigKey(input);

  const { data: existingRows, error: listErr } = await client.from('products').select('*');
  throwIfError(listErr, 'Failed to read existing products.');
  const existingProducts = ((existingRows || []) as Record<string, unknown>[]).map(mapProductRow);

  if (!isEdit && existingProducts.length >= MAX_PRODUCTS) {
    throw new Error(`Maximum limit of ${MAX_PRODUCTS} laptop products reached.`);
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
  const productId = isEdit && input.id ? input.id : uid('prod');
  const stock = Math.max(0, Math.floor(Number(input.stock) || 0));

  const productPayload = {
    id: productId,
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
    hsn_code: (input.hsnCode || '8471').trim() || '8471',
    purchase_price: Math.max(0, Number(input.purchasePrice) || 0),
    selling_price: Math.max(0, Number(input.sellingPrice) || 0),
    stock,
    featured: Boolean(input.featured),
    description: (input.description || '').trim(),
    video_url: existing?.videoUrl ? getProductVideoUrl({ brand: '', model: '', videoUrl: existing.videoUrl }) : null,
    stock_only: input.stockOnly !== undefined ? Boolean(input.stockOnly) : Boolean(existing?.stockOnly),
    created_at: existing ? existing.createdAt : now,
    updated_at: now,
  };

  const { error: upsertErr } = await client.from('products').upsert(productPayload, { onConflict: 'id' });
  throwIfError(upsertErr, 'Failed to save product.');

  // Sync media metadata + Storage bucket objects
  const { data: oldMediaRows, error: oldMediaErr } = await client
    .from('product_media')
    .select('*')
    .eq('product_id', productId);
  throwIfError(oldMediaErr, 'Failed to check existing media.');

  const keptIds = new Set(stagedMedia.map((m) => m.id));
  const removedPaths: string[] = [];
  for (const old of (oldMediaRows || []) as Record<string, unknown>[]) {
    if (!keptIds.has(String(old.id))) {
      if (old.storage_path) removedPaths.push(String(old.storage_path));
      if (old.thumb_path) removedPaths.push(String(old.thumb_path));
      await client.from('product_media').delete().eq('id', String(old.id));
    }
  }
  if (removedPaths.length > 0) {
    await Promise.all([
      client.storage.from(MEDIA_BUCKET).remove(removedPaths),
      client.storage.from(PRIVATE_MEDIA_BUCKET).remove(removedPaths),
    ]);
  }

  const targetBucket = bucketForProduct(productPayload.stock_only);
  const oldBucket = existing ? bucketForProduct(existing.stockOnly) : targetBucket;

  // Move existing media between public and private buckets when a laptop toggles stockOnly.
  if (existing && oldBucket !== targetBucket) {
    for (const old of (oldMediaRows || []) as Record<string, unknown>[]) {
      if (!keptIds.has(String(old.id))) continue;
      for (const field of ['storage_path', 'thumb_path'] as const) {
        const p = old[field] ? String(old[field]) : null;
        if (!p) continue;
        const { data: fileData } = await client.storage.from(oldBucket).download(p);
        if (fileData) {
          const moveMime = normalizeAllowedMime(fileData.type || (old.mime_type ? String(old.mime_type) : ''));
          const { error: moveUpErr } = await client.storage.from(targetBucket).upload(p, fileData, {
            contentType: moveMime,
            upsert: true,
          });
          if (!moveUpErr) {
            await client.storage.from(oldBucket).remove([p]);
          }
        }
      }
    }
  }

  for (const m of stagedMedia) {
    const mediaId = m.id || uid('med');
    let storagePath = m.storagePath || null;
    let thumbPath = m.thumbPath || null;

    if (m.blob instanceof Blob && !storagePath) {
      if (m.blob.size > MAX_VIDEO_BYTES) {
        throw new Error(`Media "${m.name}" exceeds the 50 MB upload limit.`);
      }
      const safeProdId = safeStorageSegment(productId, 'product ID');
      const safeMediaId = safeStorageSegment(mediaId, 'media ID');
      const safeMime = normalizeAllowedMime(m.blob.type || m.mimeType);
      const ext = extFromMime(safeMime);
      storagePath = `${safeProdId}/${safeMediaId}.${ext}`;
      const { error: upErr } = await client.storage.from(targetBucket).upload(storagePath, m.blob, {
        contentType: safeMime,
        upsert: true,
      });
      throwIfError(upErr, 'Failed to upload product media.');
    }

    if (m.thumbBlob instanceof Blob && !thumbPath) {
      const safeProdId = safeStorageSegment(productId, 'product ID');
      const safeMediaId = safeStorageSegment(mediaId, 'media ID');
      const safeThumbMime = normalizeAllowedMime(m.thumbBlob.type || 'image/webp');
      const thumbExt = extFromMime(safeThumbMime);
      thumbPath = `${safeProdId}/${safeMediaId}_thumb.${thumbExt}`;
      const { error: thumbErr } = await client.storage.from(targetBucket).upload(thumbPath, m.thumbBlob, {
        contentType: safeThumbMime,
        upsert: true,
      });
      throwIfError(thumbErr, 'Failed to upload product thumbnail.');
    }

    if (!storagePath) continue;

    const { error: medErr } = await client.from('product_media').upsert(
      {
        id: mediaId,
        product_id: productId,
        kind: m.kind,
        name: m.name,
        mime_type: m.mimeType,
        size: m.size,
        width: m.width || null,
        height: m.height || null,
        storage_path: storagePath,
        thumb_path: thumbPath,
        created_at: m.createdAt || now,
      },
      { onConflict: 'id' }
    );
    throwIfError(medErr, 'Failed to save media record.');
  }

  const displayName =
    `${productPayload.brand} ${productPayload.model}`.trim() ||
    productPayload.processor ||
    'Untitled Laptop';

  if (!isEdit && stock > 0) {
    const { error: movErr } = await client.from('stock_movements').insert({
      id: uid('mov'),
      product_id: productId,
      product_name: displayName,
      type: 'in',
      qty: stock,
      reason: 'Opening Stock',
      ref_number: 'CATALOG-ADD',
      date: todayISO(),
      created_at: now,
    });
    throwIfError(movErr, 'Product saved, but failed to log opening stock movement.');
  } else if (isEdit && existing && existing.stock !== stock) {
    const diff = stock - existing.stock;
    const { error: movErr } = await client.from('stock_movements').insert({
      id: uid('mov'),
      product_id: productId,
      product_name: displayName,
      type: diff > 0 ? 'in' : 'out',
      qty: Math.abs(diff),
      reason: 'Product Edit Adjustment',
      ref_number: 'CATALOG-EDIT',
      date: todayISO(),
      created_at: now,
    });
    throwIfError(movErr, 'Product saved, but failed to log stock adjustment movement.');
  }
}

export async function sbDeleteProduct(productId: string): Promise<void> {
  const client = requireClient();
  const { data: mediaRows } = await client
    .from('product_media')
    .select('storage_path, thumb_path')
    .eq('product_id', productId);

  const paths: string[] = [];
  for (const row of (mediaRows || []) as Array<{ storage_path?: string; thumb_path?: string }>) {
    if (row.storage_path) paths.push(row.storage_path);
    if (row.thumb_path) paths.push(row.thumb_path);
  }
  if (paths.length > 0) {
    await Promise.all([
      client.storage.from(MEDIA_BUCKET).remove(paths),
      client.storage.from(PRIVATE_MEDIA_BUCKET).remove(paths),
    ]);
  }

  const { error } = await client.from('products').delete().eq('id', productId);
  throwIfError(error, 'Failed to delete product.');
}

// ── Suppliers & Purchases ──────────────────────────────────────────────────────

export async function sbSaveSupplier(data: { id?: string | null; name: string; phone: string; address: string }): Promise<void> {
  if (!data.name.trim()) throw new Error('Supplier name is required.');
  if (!data.phone.trim()) throw new Error('Supplier phone is required.');
  const client = requireClient();
  const now = new Date().toISOString();
  const { error } = await client.from('suppliers').upsert(
    {
      id: data.id || uid('sup'),
      name: data.name.trim(),
      phone: data.phone.trim(),
      address: (data.address || '').trim(),
      created_at: now,
      updated_at: now,
    },
    { onConflict: 'id' }
  );
  throwIfError(error, 'Failed to save supplier.');
}

export async function sbSavePurchase(input: SavePurchaseInput): Promise<void> {
  const client = requireClient();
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

  const { data: allPurRows } = await client.from('purchases').select('*');
  const allPurchases = ((allPurRows || []) as Record<string, unknown>[]).map(mapPurchaseRow);
  const existingPurchase = isEdit && input.id ? allPurchases.find((p) => p.id === input.id) : undefined;
  const invDup = allPurchases.find(
    (p) => p.id !== input.id && p.invoiceNumber.trim().toLowerCase() === input.invoiceNumber.trim().toLowerCase()
  );
  if (invDup) {
    throw new Error(`Purchase invoice number "${input.invoiceNumber}" already exists.`);
  }

  const { data: supRows } = await client.from('suppliers').select('*');
  const allSuppliers = ((supRows || []) as Record<string, unknown>[]).map(mapSupplierRow);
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
  const { error: supErr } = await client.from('suppliers').upsert(
    {
      id: supplier.id,
      name: supplier.name,
      phone: supplier.phone,
      address: supplier.address || '',
      created_at: supplier.createdAt,
      updated_at: now,
    },
    { onConflict: 'id' }
  );
  throwIfError(supErr, 'Failed to save supplier.');

  // Verify target product exists BEFORE reversing stock on the old product.
  const { data: targetRow, error: targetErr } = await client
    .from('products')
    .select('*')
    .eq('id', input.productId)
    .maybeSingle();
  throwIfError(targetErr, 'Failed to load target product.');
  if (!targetRow) throw new Error('Selected laptop product was not found.');

  const targetProd = mapProductRow(targetRow as Record<string, unknown>);
  const stockDelta =
    existingPurchase && existingPurchase.productId === targetProd.id ? qty - existingPurchase.qty : qty;

  if (targetProd.stock + stockDelta < 0) {
    throw new Error('Stock cannot go below 0.');
  }

  if (existingPurchase && existingPurchase.productId !== input.productId) {
    const { data: oldProdRow } = await client.from('products').select('*').eq('id', existingPurchase.productId).maybeSingle();
    if (oldProdRow) {
      const oldProd = mapProductRow(oldProdRow as Record<string, unknown>);
      if (oldProd.stock - existingPurchase.qty < 0) {
        throw new Error(`Cannot switch product on purchase: "${oldProd.brand} ${oldProd.model}" stock would become negative.`);
      }
      const { error: revProdErr } = await client
        .from('products')
        .update({ stock: oldProd.stock - existingPurchase.qty, updated_at: now })
        .eq('id', oldProd.id);
      throwIfError(revProdErr, 'Failed to reverse stock on previous product.');
      const { error: revMovErr } = await client.from('stock_movements').insert({
        id: uid('mov'),
        product_id: oldProd.id,
        product_name: `${oldProd.brand} ${oldProd.model}`,
        type: 'out',
        qty: existingPurchase.qty,
        reason: 'Purchase Edit Reversal',
        ref_number: existingPurchase.invoiceNumber,
        date: input.purchaseDate,
        created_at: now,
      });
      throwIfError(revMovErr, 'Failed to record stock reversal movement.');
    }
  }

  const { error: prodUpErr } = await client
    .from('products')
    .update({
      stock: targetProd.stock + stockDelta,
      ...(input.updateProductPrice ? { purchase_price: unitPrice } : {}),
      updated_at: now,
    })
    .eq('id', targetProd.id);
  throwIfError(prodUpErr, 'Failed to update product stock.');

  const purchaseId = existingPurchase ? existingPurchase.id : uid('pur');
  const { error: purErr } = await client.from('purchases').upsert(
    {
      id: purchaseId,
      invoice_number: input.invoiceNumber.trim(),
      supplier_id: supplier.id,
      supplier_name: supplier.name,
      supplier_contact: supplier.phone,
      product_id: targetProd.id,
      product_name: `${targetProd.brand} ${targetProd.model}`,
      product_snapshot: `${targetProd.brand} ${targetProd.model} (${targetProd.processor}, ${targetProd.ram}, ${targetProd.storage})`,
      qty,
      unit_price: unitPrice,
      total_amount: totalAmount,
      payment_status: computedStatus,
      amount_paid: amountPaid,
      payment_method: input.paymentMethod,
      purchase_date: input.purchaseDate,
      created_at: existingPurchase ? existingPurchase.createdAt : now,
      updated_at: now,
    },
    { onConflict: 'id' }
  );
  throwIfError(purErr, 'Failed to save purchase.');

  if (stockDelta !== 0) {
    const { error: movErr } = await client.from('stock_movements').insert({
      id: uid('mov'),
      product_id: targetProd.id,
      product_name: `${targetProd.brand} ${targetProd.model}`,
      type: stockDelta > 0 ? 'in' : 'out',
      qty: Math.abs(stockDelta),
      reason: isEdit ? 'Purchase Edited' : 'Purchase Stock-In',
      ref_number: input.invoiceNumber.trim(),
      date: input.purchaseDate,
      created_at: now,
    });
    throwIfError(movErr, 'Purchase saved, but failed to log stock movement.');
  }

  if (!isEdit && amountPaid > 0) {
    const { error: payErr } = await client.from('payments').insert({
      id: uid('pay'),
      entity_type: 'supplier',
      entity_id: supplier.id,
      purchase_id: purchaseId,
      invoice_number: input.invoiceNumber.trim(),
      amount: amountPaid,
      method: input.paymentMethod,
      date: input.purchaseDate,
      note: 'Initial purchase payment',
      created_at: now,
    });
    throwIfError(payErr, 'Purchase saved, but failed to log initial payment.');
  }
}

export async function sbDeletePurchase(purchaseId: string): Promise<void> {
  const client = requireClient();
  const now = new Date().toISOString();
  const { data: purRow } = await client.from('purchases').select('*').eq('id', purchaseId).maybeSingle();
  if (!purRow) throw new Error('Purchase record not found.');
  const purchase = mapPurchaseRow(purRow as Record<string, unknown>);

  const { data: prodRow } = await client.from('products').select('*').eq('id', purchase.productId).maybeSingle();
  if (prodRow) {
    const prod = mapProductRow(prodRow as Record<string, unknown>);
    if (prod.stock - purchase.qty < 0) {
      throw new Error(
        `Cannot delete purchase ${purchase.invoiceNumber}: reversing ${purchase.qty} units would make "${prod.brand} ${prod.model}" stock negative.`
      );
    }
    const { error: prodErr } = await client.from('products').update({ stock: prod.stock - purchase.qty, updated_at: now }).eq('id', prod.id);
    throwIfError(prodErr, 'Failed to reverse product stock for purchase.');
    const { error: movErr } = await client.from('stock_movements').insert({
      id: uid('mov'),
      product_id: prod.id,
      product_name: `${prod.brand} ${prod.model}`,
      type: 'out',
      qty: purchase.qty,
      reason: 'Purchase Deleted Reversal',
      ref_number: purchase.invoiceNumber,
      date: todayISO(),
      created_at: now,
    });
    throwIfError(movErr, 'Failed to log purchase deletion reversal.');
  }

  const { error } = await client.from('purchases').delete().eq('id', purchaseId);
  throwIfError(error, 'Failed to delete purchase.');
}

export async function sbAdjustStock(params: {
  productId: string;
  direction: 'in' | 'out';
  qty: number;
  reason: string;
  date: string;
  note: string;
}): Promise<void> {
  const client = requireClient();
  const q = Math.floor(Number(params.qty) || 0);
  if (q <= 0) throw new Error('Adjustment quantity must be greater than 0.');
  const delta = params.direction === 'in' ? q : -q;
  const now = new Date().toISOString();

  const { data: prodRow } = await client.from('products').select('*').eq('id', params.productId).maybeSingle();
  if (!prodRow) throw new Error('Product not found.');
  const prod = mapProductRow(prodRow as Record<string, unknown>);
  if (prod.stock + delta < 0) {
    throw new Error(`Cannot reduce stock by ${q}. Only ${prod.stock} units available for ${prod.brand} ${prod.model}.`);
  }

  const { error } = await client
    .from('products')
    .update({ stock: prod.stock + delta, updated_at: now })
    .eq('id', prod.id);
  throwIfError(error, 'Failed to adjust stock.');

  const { error: movErr } = await client.from('stock_movements').insert({
    id: uid('mov'),
    product_id: prod.id,
    product_name: `${prod.brand} ${prod.model}`,
    type: params.direction,
    qty: q,
    reason: params.note ? `${params.reason}: ${params.note}` : params.reason,
    ref_number: 'MANUAL-ADJ',
    date: params.date || todayISO(),
    created_at: now,
  });
  throwIfError(movErr, 'Stock updated, but failed to log stock movement.');
}

// ── Sales & Invoices ───────────────────────────────────────────────────────────

export async function sbCreateSale(input: CreateSaleInput): Promise<string> {
  if (!input.items.length) throw new Error('Please add at least one laptop to the invoice.');
  if (!input.customerName.trim()) throw new Error('Customer name is required.');
  if (!isValidIndianMobile(input.customerPhone)) {
    throw new Error('Please enter a valid 10-digit Indian mobile number.');
  }
  const client = requireClient();
  const now = new Date().toISOString();

  const requestedByProd = new Map<string, number>();
  for (const line of input.items) {
    const q = Math.floor(Number(line.qty) || 0);
    if (q <= 0) throw new Error('Item quantity must be at least 1.');
    requestedByProd.set(line.productId, (requestedByProd.get(line.productId) || 0) + q);
  }

  const liveProducts = new Map<string, Product>();
  for (const [productId, totalReq] of requestedByProd.entries()) {
    const { data: prodRow } = await client.from('products').select('*').eq('id', productId).maybeSingle();
    if (!prodRow) throw new Error('One of the selected laptops no longer exists.');
    const prod = mapProductRow(prodRow as Record<string, unknown>);
    if (prod.stock < totalReq) {
      throw new Error(`Insufficient stock for ${prod.brand} ${prod.model}. Available: ${prod.stock}, Requested: ${totalReq}.`);
    }
    liveProducts.set(productId, prod);
  }

  const { data: existingInvRows } = await client.from('invoices').select('invoice_number');
  const usedNumbers = new Set(
    ((existingInvRows || []) as Array<{ invoice_number?: string }>).map((i) =>
      String(i.invoice_number || '').trim().toLowerCase()
    )
  );

  let invoiceNumber = (input.customBillNumber || '').trim();
  if (invoiceNumber) {
    if (usedNumbers.has(invoiceNumber.toLowerCase())) {
      throw new Error(`Bill / Invoice number "${invoiceNumber}" already exists.`);
    }
  } else {
    const year = (input.saleDate || todayISO()).slice(0, 4);
    let seq = usedNumbers.size + 1;
    invoiceNumber = `MC-${year}-${String(seq).padStart(4, '0')}`;
    while (usedNumbers.has(invoiceNumber.toLowerCase())) {
      seq += 1;
      invoiceNumber = `MC-${year}-${String(seq).padStart(4, '0')}`;
    }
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
  const { data: existingCust } = await client.from('customers').select('*').eq('phone', cleanPhone).maybeSingle();
  const customerId = existingCust ? String(existingCust.id) : uid('cust');
  const { error: custErr } = await client.from('customers').upsert(
    {
      id: customerId,
      name: input.customerName.trim(),
      phone: cleanPhone,
      created_at: existingCust ? String(existingCust.created_at || now) : now,
      updated_at: now,
    },
    { onConflict: 'id' }
  );
  throwIfError(custErr, 'Failed to save customer.');

  const saleId = uid('sale');
  const invoiceId = uid('inv');

  const { error: saleErr } = await client.from('sales').insert({
    id: saleId,
    invoice_id: invoiceId,
    invoice_number: invoiceNumber,
    customer_id: customerId,
    customer_name: input.customerName.trim(),
    customer_phone: cleanPhone,
    sale_date: input.saleDate,
    items: finalizedItems,
    grand_total: grandTotal,
    cogs_total: cogsTotal,
    payment_method: input.paymentMethod,
    payment_status: finalStatus,
    amount_received: amountReceived,
    balance_due: balanceDue,
    created_at: now,
  });
  throwIfError(saleErr, 'Failed to record sale.');

  const { error: invErr } = await client.from('invoices').insert({
    id: invoiceId,
    sale_id: saleId,
    invoice_number: invoiceNumber,
    invoice_date: input.saleDate,
    customer_id: customerId,
    customer_name: input.customerName.trim(),
    customer_phone: cleanPhone,
    items: finalizedItems,
    grand_total: grandTotal,
    payment_method: input.paymentMethod,
    payment_status: finalStatus,
    amount_paid: amountReceived,
    balance_due: balanceDue,
    store_address_snapshot: input.storeAddress,
    created_at: now,
  });
  if (invErr) {
    await client.from('sales').delete().eq('id', saleId);
    throwIfError(invErr, 'Failed to create invoice.');
  }

  for (const prod of liveProducts.values()) {
    const { error: stockErr } = await client.from('products').update({ stock: prod.stock, updated_at: now }).eq('id', prod.id);
    throwIfError(stockErr, `Invoice created, but failed to update stock for ${prod.brand} ${prod.model}.`);
  }

  for (const item of finalizedItems) {
    const { error: movErr } = await client.from('stock_movements').insert({
      id: uid('mov'),
      product_id: item.productId,
      product_name: item.productName,
      type: 'out',
      qty: item.qty,
      reason: `Sale to ${input.customerName.trim()}`,
      ref_number: invoiceNumber,
      date: input.saleDate,
      created_at: now,
    });
    throwIfError(movErr, 'Invoice created, but failed to log stock movement.');
  }

  if (amountReceived > 0) {
    const { error: payErr } = await client.from('payments').insert({
      id: uid('pay'),
      entity_type: 'customer',
      entity_id: customerId,
      sale_id: saleId,
      invoice_number: invoiceNumber,
      amount: amountReceived,
      method: input.paymentMethod,
      date: input.saleDate,
      note: 'Sale receipt',
      created_at: now,
    });
    throwIfError(payErr, 'Invoice created, but failed to log payment record.');
  }

  return invoiceId;
}

export async function sbRecordSupplierPayment(params: {
  supplierId: string;
  purchaseId: string;
  amount: number;
  date: string;
  method: PaymentMethod;
}): Promise<void> {
  const payAmt = Math.max(0, Number(params.amount) || 0);
  if (payAmt <= 0) throw new Error('Payment amount must be greater than 0.');
  const client = requireClient();
  const now = new Date().toISOString();

  const { data: purRow } = await client.from('purchases').select('*').eq('id', params.purchaseId).maybeSingle();
  if (!purRow) throw new Error('Purchase record not found.');
  const purchase = mapPurchaseRow(purRow as Record<string, unknown>);
  const pending = Math.max(0, purchase.totalAmount - (purchase.amountPaid || 0));
  if (payAmt > pending) {
    throw new Error(`Payment exceeds pending balance (${formatINR(pending)}).`);
  }

  const nextPaid = (purchase.amountPaid || 0) + payAmt;
  const { error } = await client
    .from('purchases')
    .update({
      amount_paid: nextPaid,
      payment_status: nextPaid >= purchase.totalAmount ? 'Paid' : 'Partial',
      updated_at: now,
    })
    .eq('id', purchase.id);
  throwIfError(error, 'Failed to update purchase payment.');

  const { error: payErr } = await client.from('payments').insert({
    id: uid('pay'),
    entity_type: 'supplier',
    entity_id: params.supplierId,
    purchase_id: purchase.id,
    invoice_number: purchase.invoiceNumber,
    amount: payAmt,
    method: params.method,
    date: params.date,
    note: 'Balance settlement',
    created_at: now,
  });
  throwIfError(payErr, 'Purchase balance updated, but failed to log payment record.');
}

export async function sbUpdateCustomer(id: string, name: string, phone: string): Promise<void> {
  if (!name.trim()) throw new Error('Customer name is required.');
  if (!isValidIndianMobile(phone)) throw new Error('Please enter a valid 10-digit Indian mobile number.');
  const client = requireClient();
  const { error } = await client
    .from('customers')
    .update({ name: name.trim(), phone: phone.trim(), updated_at: new Date().toISOString() })
    .eq('id', id);
  throwIfError(error, 'Failed to update customer.');
}

export async function sbAddExpense(params: { category: string; amount: number; date: string; note: string }): Promise<void> {
  const amt = Math.max(0, Number(params.amount) || 0);
  if (!params.category.trim()) throw new Error('Expense category is required.');
  if (amt <= 0) throw new Error('Expense amount must be greater than 0.');
  const client = requireClient();
  const { error } = await client.from('expenses').insert({
    id: uid('exp'),
    category: params.category.trim(),
    amount: amt,
    date: params.date || todayISO(),
    note: (params.note || '').trim(),
    created_at: new Date().toISOString(),
  });
  throwIfError(error, 'Failed to add expense.');
}

// ── Repairs ────────────────────────────────────────────────────────────────────

export async function sbSaveRepair(
  input: Omit<RepairJob, 'id' | 'jobNumber' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<RepairJob> {
  const client = requireClient();
  const now = new Date().toISOString();

  let existing: RepairJob | undefined;
  if (input.id) {
    const { data: exRow } = await client.from('repairs').select('*').eq('id', input.id).maybeSingle();
    if (exRow) existing = mapRepairRow(exRow as Record<string, unknown>);
  }

  let jobNumber = existing?.jobNumber || '';
  if (!jobNumber) {
    const { data: allRows } = await client.from('repairs').select('job_number');
    const nextNum =
      ((allRows || []) as Array<{ job_number?: string }>).reduce((max, r) => {
        const m = String(r.job_number || '').match(/(\d+)$/);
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

  const { error } = await client.from('repairs').upsert(
    {
      id: record.id,
      job_number: record.jobNumber,
      customer_name: record.customerName,
      customer_phone: record.customerPhone,
      device_brand: record.deviceBrand,
      device_model: record.deviceModel,
      serial_number: record.serialNumber,
      issue: record.issue,
      diagnosis: record.diagnosis,
      status: record.status,
      estimated_cost: record.estimatedCost,
      final_cost: record.finalCost,
      advance_paid: record.advancePaid,
      payment_status: record.paymentStatus,
      received_date: record.receivedDate,
      expected_date: record.expectedDate || null,
      delivered_date: record.deliveredDate || null,
      created_at: record.createdAt,
      updated_at: record.updatedAt,
    },
    { onConflict: 'id' }
  );
  throwIfError(error, 'Failed to save repair job.');
  return record;
}

export async function sbDeleteRepair(repairId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('repairs').delete().eq('id', repairId);
  throwIfError(error, 'Failed to delete repair job.');
}

// ── Cleanup & Backups ──────────────────────────────────────────────────────────

async function assertAdminWriteAccess(): Promise<void> {
  const { isAdmin, email } = await checkIsSupabaseAdmin();
  if (!isAdmin) {
    throw new Error(
      email
        ? `Account "${email}" is not listed in public.admin_users. Add it in Supabase SQL Editor and sign in again.`
        : 'You must be signed in as an admin to clear Supabase records.'
    );
  }
}

async function clearTableRows(client: NonNullable<typeof supabase>, table: string): Promise<number> {
  const { error, count } = await client
    .from(table)
    .delete({ count: 'exact' })
    .not('id', 'is', null);
  throwIfError(error, `Failed to clear ${table}.`);

  const { count: remaining, error: checkErr } = await client
    .from(table)
    .select('id', { count: 'exact', head: true });
  throwIfError(checkErr, `Failed to verify ${table} was cleared.`);
  if ((remaining || 0) > 0) {
    throw new Error(
      `Could not delete ${remaining} record(s) from "${table}". Check your Supabase DELETE RLS policy and admin_users entry.`
    );
  }
  return count || 0;
}

export async function sbClearDashboardData(): Promise<{ deletedRows: number }> {
  const client = requireClient();
  await assertAdminWriteAccess();
  const tables = ['payments', 'invoices', 'sales', 'purchases', 'expenses', 'stock_movements', 'customers', 'suppliers'];
  let deletedRows = 0;
  for (const t of tables) {
    deletedRows += await clearTableRows(client, t);
  }
  return { deletedRows };
}

export async function sbClearBillingInvoiceStockData(): Promise<{
  deletedRows: number;
  deletedStockOnlyProducts: number;
  resetDisplayProducts: number;
}> {
  const client = requireClient();
  await assertAdminWriteAccess();

  // Check purchase FK links before deleting any tables so we never leave the database half-cleared.
  const { data: stockOnlyRows, error: stockErr } = await client
    .from('products')
    .select('id, brand, model')
    .eq('stock_only', true);
  throwIfError(stockErr, 'Failed to load stock-only laptops.');

  const stockOnly = (stockOnlyRows || []) as Array<{ id: string; brand?: string; model?: string }>;
  const stockOnlyIds = stockOnly.map((r) => r.id);
  if (stockOnlyIds.length > 0) {
    const { data: linkedPurchases, error: linkedErr } = await client
      .from('purchases')
      .select('id, product_id')
      .in('product_id', stockOnlyIds)
      .limit(10);
    throwIfError(linkedErr, 'Failed to check purchase references for stock-only laptops.');
    if (linkedPurchases && linkedPurchases.length > 0) {
      const linkedIds = new Set((linkedPurchases as Array<{ product_id: string }>).map((p) => String(p.product_id)));
      const sampleNames = stockOnly
        .filter((r) => linkedIds.has(r.id))
        .slice(0, 3)
        .map((r) => `${r.brand || ''} ${r.model || ''}`.trim() || r.id)
        .join(', ');
      throw new Error(
        `Cannot delete stock-only laptop(s) (${sampleNames}) because purchase records still link to them. Click "Delete dashboard data" first to clear purchases, then click "Clear billing, invoice & stock".`
      );
    }
  }

  let deletedRows = 0;
  for (const t of ['payments', 'invoices', 'sales', 'stock_movements', 'customers']) {
    deletedRows += await clearTableRows(client, t);
  }

  let deletedStockOnlyProducts = 0;
  for (const id of stockOnlyIds) {
    await sbDeleteProduct(id);
    deletedStockOnlyProducts += 1;
  }

  const { error: resetErr, count: resetCount } = await client
    .from('products')
    .update({ stock: 0, updated_at: new Date().toISOString() }, { count: 'exact' })
    .eq('stock_only', false);
  throwIfError(resetErr, 'Failed to reset Display laptop stock.');

  return {
    deletedRows,
    deletedStockOnlyProducts,
    resetDisplayProducts: resetCount || 0,
  };
}

export async function sbExportExcelZipBackup(includeMedia: boolean): Promise<{
  blob: Blob;
  filename: string;
  mediaCount: number;
}> {
  const snap = await sbLoadAllData(true);
  const mediaIndex: Array<{
    id: string;
    productId: string;
    kind: 'image' | 'video';
    name: string;
    mimeType: string;
    size: number;
    width: number | null;
    height: number | null;
    zipPath: string;
    thumbZipPath: string | null;
    createdAt: string;
  }> = [];
  const mediaFiles: Array<{ zipPath: string; blob: Blob }> = [];

  if (includeMedia) {
    for (const arr of snap.mediaByProduct.values()) {
      for (const m of arr) {
        let zipPath = '';
        let thumbZipPath: string | null = null;

        if (m.url && isSameSupabaseOrigin(m.url)) {
          try {
            const resp = await fetch(m.url);
            if (resp.ok) {
              const rawBlob = await resp.blob();
              const safeMime = m.mimeType || rawBlob.type || 'image/jpeg';
              zipPath = buildMediaZipPath(m.productId, m.id, safeMime, false);
              mediaFiles.push({ zipPath, blob: rawBlob });
            }
          } catch {
            zipPath = '';
          }
        }

        if (m.thumbUrl && isSameSupabaseOrigin(m.thumbUrl)) {
          try {
            const resp = await fetch(m.thumbUrl);
            if (resp.ok) {
              const tBlob = await resp.blob();
              const safeThumbMime = tBlob.type || 'image/webp';
              thumbZipPath = buildMediaZipPath(m.productId, m.id, safeThumbMime, true);
              mediaFiles.push({ zipPath: thumbZipPath, blob: tBlob });
            }
          } catch {
            thumbZipPath = null;
          }
        }

        if (zipPath) {
          mediaIndex.push({
            id: m.id,
            productId: m.productId,
            kind: m.kind,
            name: m.name,
            mimeType: m.mimeType,
            size: m.size,
            width: m.width || null,
            height: m.height || null,
            zipPath,
            thumbZipPath,
            createdAt: m.createdAt || '',
          });
        }
      }
    }
  }

  const sheets = buildSnapshotSheets(snap, mediaIndex, includeMedia);
  const xlsxBlob = await buildXlsxBlob(sheets);
  const dateTag = todayISO();

  await sbSaveSetting('lastBackupAt', new Date().toISOString());

  if (includeMedia) {
    const zipBlob = await packageExcelBackupZip(xlsxBlob, mediaFiles);
    return {
      blob: zipBlob,
      filename: `max-computer-backup-${dateTag}.zip`,
      mediaCount: mediaIndex.length,
    };
  }

  return {
    blob: xlsxBlob,
    filename: `max-computer-backup-${dateTag}.xlsx`,
    mediaCount: 0,
  };
}

export async function sbApplyBackupRestore(parsed: BackupImportPreview['parsed']): Promise<{ mediaCount: number }> {
  const client = requireClient();
  const s = parsed.stores;
  const now = new Date().toISOString();

  await assertAdminWriteAccess();

  // Pre-validate all backup media BEFORE wiping any database table to prevent partial data loss.
  const products = (Array.isArray(s.products) ? s.products : []) as Record<string, unknown>[];
  const validProductIds = new Set(products.map((p) => String(p.id || '')).filter(Boolean));
  const rawMedia = (Array.isArray(s.media) ? s.media : []) as Record<string, unknown>[];
  const preparedMedia: Array<{
    mediaId: string;
    productId: string;
    kind: 'image' | 'video';
    name: string;
    blob: Blob;
    mimeType: string;
    thumbBlob: Blob | null;
    thumbMimeType: string | null;
    width: number | null;
    height: number | null;
    createdAt: string;
  }> = [];

  for (const m of rawMedia) {
    let blob: Blob | null = null;
    if (m.blob instanceof Blob) {
      blob = m.blob;
    } else if (typeof m.blob === 'string') {
      blob = await base64ToBlob(m.blob);
    }
    if (!blob) continue;

    const productId = safeStorageSegment(m.productId, 'backup product ID');
    if (!validProductIds.has(productId)) continue;
    const mediaId = safeStorageSegment(m.id || uid('med'), 'backup media ID');
    if (blob.size > MAX_VIDEO_BYTES) {
      throw new Error(`Backup media "${String(m.name || mediaId)}" exceeds the 50 MB limit.`);
    }
    const mimeType = normalizeAllowedMime(blob.type || String(m.mimeType || ''));

    let thumbBlob: Blob | null = null;
    let thumbMimeType: string | null = null;
    if (m.thumbBlob instanceof Blob) {
      thumbBlob = m.thumbBlob;
    } else if (typeof m.thumbBlob === 'string') {
      thumbBlob = await base64ToBlob(m.thumbBlob);
    }
    if (thumbBlob) {
      if (thumbBlob.size > MAX_VIDEO_BYTES) {
        throw new Error(`Backup thumbnail for "${String(m.name || mediaId)}" exceeds the 50 MB limit.`);
      }
      thumbMimeType = normalizeAllowedMime(thumbBlob.type);
    }

    preparedMedia.push({
      mediaId,
      productId,
      kind: m.kind === 'video' ? 'video' : 'image',
      name: String(m.name || 'media').slice(0, 180),
      blob,
      mimeType,
      thumbBlob,
      thumbMimeType,
      width: m.width != null ? Number(m.width) : null,
      height: m.height != null ? Number(m.height) : null,
      createdAt: String(m.createdAt || now),
    });
  }

  // Clear dependent tables first
  for (const t of ['payments', 'invoices', 'sales', 'purchases', 'expenses', 'stock_movements', 'repairs', 'product_media', 'customers', 'suppliers', 'products']) {
    await clearTableRows(client, t);
  }

  if (products.length > 0) {
    const mapped = products.map((p) => ({
      id: String(p.id),
      brand: String(p.brand || ''),
      model: String(p.model || ''),
      processor: String(p.processor || ''),
      ram: String(p.ram || ''),
      storage: String(p.storage || ''),
      graphics: String(p.graphics || ''),
      display: String(p.display || ''),
      os: String(p.os || ''),
      condition: p.condition === 'New' ? 'New' : 'Used',
      warranty: String(p.warranty || ''),
      hsn_code: String(p.hsnCode || '8471'),
      purchase_price: Math.max(0, Number(p.purchasePrice) || 0),
      selling_price: Math.max(0, Number(p.sellingPrice) || 0),
      stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
      featured: Boolean(p.featured),
      description: String(p.description || ''),
      video_url: typeof p.videoUrl === 'string' ? getProductVideoUrl({ brand: '', model: '', videoUrl: p.videoUrl }) : null,
      stock_only: Boolean(p.stockOnly),
      created_at: String(p.createdAt || now),
      updated_at: String(p.updatedAt || now),
    }));
    const { error } = await client.from('products').upsert(mapped, { onConflict: 'id' });
    throwIfError(error, 'Failed to restore products.');
  }

  const customers = (Array.isArray(s.customers) ? s.customers : []) as Record<string, unknown>[];
  if (customers.length > 0) {
    const { error } = await client.from('customers').upsert(
      customers.map((c) => ({
        id: String(c.id),
        name: String(c.name || ''),
        phone: String(c.phone || ''),
        created_at: String(c.createdAt || now),
        updated_at: String(c.updatedAt || now),
      })),
      { onConflict: 'id' }
    );
    throwIfError(error, 'Failed to restore customers.');
  }

  const suppliers = (Array.isArray(s.suppliers) ? s.suppliers : []) as Record<string, unknown>[];
  if (suppliers.length > 0) {
    const { error } = await client.from('suppliers').upsert(
      suppliers.map((sup) => ({
        id: String(sup.id),
        name: String(sup.name || ''),
        phone: String(sup.phone || ''),
        address: String(sup.address || ''),
        created_at: String(sup.createdAt || now),
        updated_at: String(sup.updatedAt || now),
      })),
      { onConflict: 'id' }
    );
    throwIfError(error, 'Failed to restore suppliers.');
  }

  const purchases = (Array.isArray(s.purchases) ? s.purchases : []) as Record<string, unknown>[];
  if (purchases.length > 0) {
    const { error } = await client.from('purchases').upsert(
      purchases.map((p) => ({
        id: String(p.id),
        invoice_number: String(p.invoiceNumber || ''),
        supplier_id: String(p.supplierId || ''),
        supplier_name: String(p.supplierName || ''),
        supplier_contact: String(p.supplierContact || ''),
        product_id: String(p.productId || ''),
        product_name: String(p.productName || ''),
        product_snapshot: String(p.productSnapshot || ''),
        qty: Math.max(1, Number(p.qty) || 1),
        unit_price: Math.max(0, Number(p.unitPrice) || 0),
        total_amount: Math.max(0, Number(p.totalAmount) || 0),
        payment_status: String(p.paymentStatus || 'Pending'),
        amount_paid: Math.max(0, Number(p.amountPaid) || 0),
        payment_method: String(p.paymentMethod || 'Cash'),
        purchase_date: String(p.purchaseDate || todayISO()),
        created_at: String(p.createdAt || now),
        updated_at: String(p.updatedAt || now),
      })),
      { onConflict: 'id' }
    );
    throwIfError(error, 'Failed to restore purchases.');
  }

  const sales = (Array.isArray(s.sales) ? s.sales : []) as Record<string, unknown>[];
  if (sales.length > 0) {
    const { error } = await client.from('sales').upsert(
      sales.map((sl) => ({
        id: String(sl.id),
        invoice_id: String(sl.invoiceId || ''),
        invoice_number: String(sl.invoiceNumber || ''),
        customer_id: String(sl.customerId || ''),
        customer_name: String(sl.customerName || ''),
        customer_phone: String(sl.customerPhone || ''),
        sale_date: String(sl.saleDate || todayISO()),
        items: Array.isArray(sl.items) ? sl.items : [],
        grand_total: Math.max(0, Number(sl.grandTotal) || 0),
        cogs_total: Math.max(0, Number(sl.cogsTotal) || 0),
        payment_method: String(sl.paymentMethod || 'Cash'),
        payment_status: String(sl.paymentStatus || 'Pending'),
        amount_received: Math.max(0, Number(sl.amountReceived) || 0),
        balance_due: Math.max(0, Number(sl.balanceDue) || 0),
        created_at: String(sl.createdAt || now),
      })),
      { onConflict: 'id' }
    );
    throwIfError(error, 'Failed to restore sales.');
  }

  const invoices = (Array.isArray(s.invoices) ? s.invoices : []) as Record<string, unknown>[];
  if (invoices.length > 0) {
    const { error } = await client.from('invoices').upsert(
      invoices.map((inv) => ({
        id: String(inv.id),
        sale_id: String(inv.saleId || ''),
        invoice_number: String(inv.invoiceNumber || ''),
        invoice_date: String(inv.invoiceDate || todayISO()),
        customer_id: String(inv.customerId || ''),
        customer_name: String(inv.customerName || ''),
        customer_phone: String(inv.customerPhone || ''),
        items: Array.isArray(inv.items) ? inv.items : [],
        grand_total: Math.max(0, Number(inv.grandTotal) || 0),
        payment_method: String(inv.paymentMethod || 'Cash'),
        payment_status: String(inv.paymentStatus || 'Pending'),
        amount_paid: Math.max(0, Number(inv.amountPaid) || 0),
        balance_due: Math.max(0, Number(inv.balanceDue) || 0),
        store_address_snapshot: String(inv.storeAddressSnapshot || ''),
        created_at: String(inv.createdAt || now),
      })),
      { onConflict: 'id' }
    );
    throwIfError(error, 'Failed to restore invoices.');
  }

  const stockMoves = (Array.isArray(s.stockMovements) ? s.stockMovements : []) as Record<string, unknown>[];
  if (stockMoves.length > 0) {
    const { error } = await client.from('stock_movements').upsert(
      stockMoves.map((m) => ({
        id: String(m.id),
        product_id: String(m.productId || ''),
        product_name: String(m.productName || ''),
        type: m.type === 'out' ? 'out' : 'in',
        qty: Math.max(1, Number(m.qty) || 1),
        reason: String(m.reason || ''),
        ref_number: String(m.refNumber || ''),
        date: String(m.date || todayISO()),
        created_at: String(m.createdAt || now),
      })),
      { onConflict: 'id' }
    );
    throwIfError(error, 'Failed to restore stock movements.');
  }

  const payments = (Array.isArray(s.payments) ? s.payments : []) as Record<string, unknown>[];
  if (payments.length > 0) {
    const { error } = await client.from('payments').upsert(
      payments.map((p) => ({
        id: String(p.id),
        entity_type: p.entityType === 'supplier' ? 'supplier' : 'customer',
        entity_id: String(p.entityId || ''),
        purchase_id: p.purchaseId ? String(p.purchaseId) : null,
        sale_id: p.saleId ? String(p.saleId) : null,
        invoice_number: String(p.invoiceNumber || ''),
        amount: Math.max(0.01, Number(p.amount) || 0),
        method: String(p.method || 'Cash'),
        date: String(p.date || todayISO()),
        note: String(p.note || ''),
        created_at: String(p.createdAt || now),
      })),
      { onConflict: 'id' }
    );
    throwIfError(error, 'Failed to restore payments.');
  }

  const expenses = (Array.isArray(s.expenses) ? s.expenses : []) as Record<string, unknown>[];
  if (expenses.length > 0) {
    const { error } = await client.from('expenses').upsert(
      expenses.map((e) => ({
        id: String(e.id),
        category: String(e.category || ''),
        amount: Math.max(0.01, Number(e.amount) || 0),
        date: String(e.date || todayISO()),
        note: String(e.note || ''),
        created_at: String(e.createdAt || now),
      })),
      { onConflict: 'id' }
    );
    throwIfError(error, 'Failed to restore expenses.');
  }

  const repairs = (Array.isArray(s.repairs) ? s.repairs : []) as Record<string, unknown>[];
  if (repairs.length > 0) {
    const { error } = await client.from('repairs').upsert(
      repairs.map((r) => ({
        id: String(r.id),
        job_number: String(r.jobNumber || 'REP-0001'),
        customer_name: String(r.customerName || ''),
        customer_phone: String(r.customerPhone || ''),
        device_brand: String(r.deviceBrand || ''),
        device_model: String(r.deviceModel || ''),
        serial_number: String(r.serialNumber || ''),
        issue: String(r.issue || ''),
        diagnosis: String(r.diagnosis || ''),
        status: String(r.status || 'Received'),
        estimated_cost: Math.max(0, Number(r.estimatedCost) || 0),
        final_cost: Math.max(0, Number(r.finalCost) || 0),
        advance_paid: Math.max(0, Number(r.advancePaid) || 0),
        payment_status: String(r.paymentStatus || 'Pending'),
        received_date: String(r.receivedDate || todayISO()),
        expected_date: r.expectedDate ? String(r.expectedDate) : null,
        delivered_date: r.deliveredDate ? String(r.deliveredDate) : null,
        created_at: String(r.createdAt || now),
        updated_at: String(r.updatedAt || now),
      })),
      { onConflict: 'id' }
    );
    throwIfError(error, 'Failed to restore repairs.');
  }

  const settingsRows = (Array.isArray(s.settings) ? s.settings : []) as Record<string, unknown>[];
  for (const row of settingsRows) {
    const key = String(row.key || '');
    if (key === 'storeAddress' || key === 'storeHours') {
      if (typeof row.value === 'string') {
        await client.from('settings').upsert({ key, value: row.value.trim(), updated_at: now }, { onConflict: 'key' });
      }
    } else if (key === 'lowStockThreshold') {
      const n = Number(row.value);
      if (Number.isFinite(n)) {
        const clamped = Math.max(1, Math.min(50, Math.round(n)));
        await client.from('settings').upsert({ key, value: clamped, updated_at: now }, { onConflict: 'key' });
      }
    }
  }

  // Upload pre-validated media blobs to public or private bucket matching product visibility
  const stockOnlyById = new Map(products.map((p) => [String(p.id), Boolean(p.stockOnly)]));
  let uploadedCount = 0;
  for (const item of preparedMedia) {
    const destBucket = bucketForProduct(stockOnlyById.get(item.productId));
    const ext = extFromMime(item.mimeType);
    const storagePath = `${item.productId}/${item.mediaId}.${ext}`;
    const { error: upErr } = await client.storage.from(destBucket).upload(storagePath, item.blob, {
      contentType: item.mimeType,
      upsert: true,
    });
    throwIfError(upErr, 'Failed to restore media file.');

    let thumbPath: string | null = null;
    if (item.thumbBlob && item.thumbMimeType) {
      const tExt = extFromMime(item.thumbMimeType);
      thumbPath = `${item.productId}/${item.mediaId}_thumb.${tExt}`;
      const { error: thumbErr } = await client.storage.from(destBucket).upload(thumbPath, item.thumbBlob, {
        contentType: item.thumbMimeType,
        upsert: true,
      });
      throwIfError(thumbErr, 'Failed to restore media thumbnail.');
    }

    const { error: medErr } = await client.from('product_media').upsert(
      {
        id: item.mediaId,
        product_id: item.productId,
        kind: item.kind,
        name: item.name,
        mime_type: item.mimeType,
        size: item.blob.size,
        width: item.width,
        height: item.height,
        storage_path: storagePath,
        thumb_path: thumbPath,
        created_at: item.createdAt,
      },
      { onConflict: 'id' }
    );
    throwIfError(medErr, 'Failed to restore media metadata.');
    uploadedCount += 1;
  }

  return { mediaCount: uploadedCount };
}
