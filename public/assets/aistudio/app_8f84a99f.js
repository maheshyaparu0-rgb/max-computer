/* ==========================================================================
   MAX COMPUTER – Laptop Showcase & Business Dashboard (app.js)
   Pure Vanilla JavaScript + IndexedDB (maxComputerDB)
   ========================================================================== */

(() => {
  'use strict';

  const DB_NAME = 'maxComputerDB';
  const DB_VERSION = 1;
  const MAX_PRODUCTS = 25;
  const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB per video
  const STORE_PHONE = '+91 9595933909';
  const STORE_PHONE_ALT = '+91 8329606757';
  const STORE_WA_NUMBER = '919595933909';

  const STORES = [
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
    'settings',
    'counters'
  ];

  // ------------------------------------------------------------------------
  // App State
  // ------------------------------------------------------------------------
  const state = {
    currentRoute: 'home',
    isAdminUnlocked: false,
    pendingAdminRoute: null,
    products: [],
    mediaByProduct: new Map(), // productId -> media[]
    customers: [],
    suppliers: [],
    purchases: [],
    sales: [],
    invoices: [],
    stockMovements: [],
    payments: [],
    expenses: [],
    settings: {
      adminPin: '1234',
      storeAddress: 'Raj Mohammed Complex, 1st Floor, Shop 303, Shree Nagar, Nanded',
      storeHours: 'Mon – Sat: 10:00 AM – 8:30 PM | Sun: 11:00 AM – 6:00 PM',
      lowStockThreshold: 3,
      demoSeeded: 'pending',
      lastBackupAt: null
    },
    saleCart: [],
    editingProductMedia: [], // staged media items inside product form modal
    charts: {},
    activeInvoiceId: null
  };

  // ------------------------------------------------------------------------
  // Utility Helpers (XSS Escaping, Indian Formatting, Dates, Amount in Words)
  // ------------------------------------------------------------------------
  function escapeHtml(val) {
    if (val === null || val === undefined) return '';
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatINR(amount) {
    const num = Number(amount) || 0;
    const abs = Math.abs(num);
    const formatted = new Intl.NumberFormat('en-IN', {
      maximumFractionDigits: 0
    }).format(Math.round(abs));
    return (num < 0 ? '-₹' : '₹') + formatted;
  }

  function formatDateDDMMYYYY(dateInput) {
    if (!dateInput) return '-';
    const d = typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)
      ? new Date(dateInput + 'T00:00:00')
      : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return String(dateInput);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  function todayISO() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
  }

  function isValidIndianMobile(phone) {
    return /^[6-9]\d{9}$/.test(String(phone || '').trim());
  }

  function amountToIndianWords(num) {
    const n = Math.round(Math.abs(Number(num) || 0));
    if (n === 0) return 'Rupees Zero Only';
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
      'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

    function twoDigits(v) {
      if (v < 20) return ones[v];
      return tens[Math.floor(v / 10)] + (v % 10 ? ' ' + ones[v % 10] : '');
    }

    function threeDigits(v) {
      const h = Math.floor(v / 100);
      const rem = v % 100;
      return (h ? ones[h] + ' Hundred' + (rem ? ' ' : '') : '') + (rem ? twoDigits(rem) : '');
    }

    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const rest = n % 1000;

    const parts = [];
    if (crore) parts.push(`${twoDigits(crore)} Crore`);
    if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
    if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
    if (rest) parts.push(threeDigits(rest));
    return `Rupees ${parts.join(' ').trim()} Only`;
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', 'status');
    toast.innerHTML = `<span>${escapeHtml(message)}</span>`;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn btn-ghost btn-sm';
    close.style.color = '#94a3b8';
    close.style.padding = '0.1rem 0.35rem';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Dismiss notification');
    close.addEventListener('click', () => toast.remove());
    toast.appendChild(close);
    container.appendChild(toast);
    setTimeout(() => {
      if (toast.isConnected) toast.remove();
    }, 4500);
  }

  // Object URL Registry (prevents memory leaks across re-renders)
  const ObjectURLs = {
    scopes: new Map(),
    create(scope, blob) {
      if (!blob) return '';
      const url = URL.createObjectURL(blob);
      if (!this.scopes.has(scope)) this.scopes.set(scope, []);
      this.scopes.get(scope).push(url);
      return url;
    },
    revokeScope(scope) {
      const list = this.scopes.get(scope);
      if (!list) return;
      for (const url of list) {
        try { URL.revokeObjectURL(url); } catch (_) { /* noop */ }
      }
      this.scopes.set(scope, []);
    }
  };

  // ------------------------------------------------------------------------
  // IndexedDB Wrapper (maxComputerDB)
  // ------------------------------------------------------------------------
  const DB = {
    db: null,

    async open() {
      if (this.db) return this.db;
      return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (ev) => {
          const db = ev.target.result;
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
        req.onerror = () => reject(this.normalizeError(req.error));
      });
    },

    normalizeError(err) {
      if (err && (err.name === 'QuotaExceededError' || /quota/i.test(err.message || ''))) {
        return new Error('Browser storage is full. Delete unused media or export a backup.');
      }
      if (err && err.name === 'ConstraintError') {
        return new Error('Duplicate record detected (such as an existing invoice number).');
      }
      return err instanceof Error ? err : new Error(String(err || 'Database write failed.'));
    },

    reqToPromise(req) {
      return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(this.normalizeError(req.error));
      });
    },

    async getAll(storeName) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(this.normalizeError(req.error));
      });
    },

    async runTransaction(storeNames, mode, fn) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeNames, mode);
        let result;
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
            reject(this.normalizeError(tx.error));
          }
        };
        tx.onabort = () => {
          if (!settled) {
            settled = true;
            reject(this.normalizeError(tx.error || new Error('Transaction rolled back.')));
          }
        };

        Promise.resolve()
          .then(() => fn(tx, (name) => tx.objectStore(name)))
          .then((res) => {
            result = res;
          })
          .catch((err) => {
            if (!settled) {
              settled = true;
              try { tx.abort(); } catch (_) { /* noop */ }
              reject(this.normalizeError(err));
            }
          });
      });
    }
  };

  // ------------------------------------------------------------------------
  // Media Processing (Canvas Compression + Thumbnails + Video Validation)
  // ------------------------------------------------------------------------
  async function compressImageToBlobs(file) {
    if (!file.type.startsWith('image/')) {
      throw new Error(`Unsupported image file: ${file.name}`);
    }
    const img = await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(`Could not decode image: ${file.name}`));
      };
      image.src = url;
    });

    const renderScaled = (maxDim, quality) => {
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      return new Promise((res) => {
        canvas.toBlob(
          (blob) => {
            if (blob) return res({ blob, width, height });
            canvas.toBlob((jpegBlob) => res({ blob: jpegBlob, width, height }), 'image/jpeg', quality);
          },
          'image/webp',
          quality
        );
      });
    };

    const main = await renderScaled(1600, 0.8);
    const thumb = await renderScaled(420, 0.72);
    return {
      kind: 'image',
      name: file.name,
      mimeType: main.blob.type || 'image/jpeg',
      size: main.blob.size,
      width: main.width,
      height: main.height,
      blob: main.blob,
      thumbBlob: thumb.blob
    };
  }

  function validateVideoFile(file) {
    const allowed = ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime'];
    if (!allowed.includes(file.type)) {
      throw new Error(`Unsupported video format (${file.name}). Please upload MP4, WebM, OGG, or MOV.`);
    }
    if (file.size > MAX_VIDEO_BYTES) {
      throw new Error(`Video "${file.name}" is ${formatBytes(file.size)}, which exceeds the 50 MB limit.`);
    }
    return {
      kind: 'video',
      name: file.name,
      mimeType: file.type,
      size: file.size,
      blob: file,
      thumbBlob: null
    };
  }

  // Generate crisp procedural demo laptop image Blobs for seeded showcase items
  async function generateDemoLaptopImage(brand, model, accentA, accentB) {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 960, 600);
    grad.addColorStop(0, '#05060f');
    grad.addColorStop(0.55, '#111836');
    grad.addColorStop(1, '#09152b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 960, 600);

    // Subtle neon glow rings
    ctx.strokeStyle = accentA;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.arc(760, 140, 180, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = accentB;
    ctx.beginPath();
    ctx.arc(200, 480, 160, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Stylized Laptop Silhouette
    ctx.fillStyle = '#0c1226';
    ctx.strokeStyle = accentA;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(210, 95, 540, 320, 18);
    ctx.fill();
    ctx.stroke();

    const screenGrad = ctx.createLinearGradient(230, 115, 730, 395);
    screenGrad.addColorStop(0, accentA);
    screenGrad.addColorStop(1, accentB);
    ctx.fillStyle = screenGrad;
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.roundRect(230, 115, 500, 280, 10);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Screen text
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(brand.toUpperCase(), 480, 235);
    ctx.font = '600 22px Inter, sans-serif';
    ctx.fillStyle = '#e0f2fe';
    ctx.fillText(model, 480, 278);

    // Base deck
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(185, 420);
    ctx.lineTo(775, 420);
    ctx.lineTo(835, 485);
    ctx.lineTo(125, 485);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = accentB;
    ctx.lineWidth = 3;
    ctx.stroke();

    // RGB Bar
    const barGrad = ctx.createLinearGradient(125, 485, 835, 485);
    barGrad.addColorStop(0, '#a855f7');
    barGrad.addColorStop(0.5, '#2563ff');
    barGrad.addColorStop(1, '#22d3ee');
    ctx.fillStyle = barGrad;
    ctx.fillRect(125, 485, 710, 8);

    const mainBlob = await new Promise((r) => canvas.toBlob((b) => r(b), 'image/webp', 0.85));
    // Thumbnail
    const tCanvas = document.createElement('canvas');
    tCanvas.width = 420;
    tCanvas.height = 263;
    tCanvas.getContext('2d').drawImage(canvas, 0, 0, 420, 263);
    const thumbBlob = await new Promise((r) => tCanvas.toBlob((b) => r(b), 'image/webp', 0.75));
    return { mainBlob, thumbBlob };
  }

  // ------------------------------------------------------------------------
  // Business Rules & Atomic Data Layer (Single Source of Truth)
  // ------------------------------------------------------------------------
  const BusinessService = {
    normalizeConfigKey(p) {
      return [p.brand, p.model, p.processor, p.ram, p.storage]
        .map((x) => String(x || '').trim().toLowerCase().replace(/\s+/g, ' '))
        .join('|');
    },

    async loadAll() {
      const [
        products, media, customers, suppliers, purchases,
        sales, invoices, stockMovements, payments, expenses, settingsRows
      ] = await Promise.all(STORES.slice(0, 11).map((s) => DB.getAll(s)));

      state.products = products.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      state.mediaByProduct = new Map();
      for (const m of media) {
        if (!state.mediaByProduct.has(m.productId)) state.mediaByProduct.set(m.productId, []);
        state.mediaByProduct.get(m.productId).push(m);
      }
      state.customers = customers.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      state.suppliers = suppliers.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      state.purchases = purchases.sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || ''));
      state.sales = sales.sort((a, b) => (b.saleDate || '').localeCompare(a.saleDate || ''));
      state.invoices = invoices.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      state.stockMovements = stockMovements.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      state.payments = payments.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      state.expenses = expenses.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

      for (const row of settingsRows) {
        state.settings[row.key] = row.value;
      }
      if (state.settings.storeAddress === 'Shop No. 12, Tech Plaza, Main Road, Pune, Maharashtra 411001') {
        state.settings.storeAddress = 'Raj Mohammed Complex, 1st Floor, Shop 303, Shree Nagar, Nanded';
        await this.saveSetting('storeAddress', state.settings.storeAddress);
      }
    },

    async saveSetting(key, value) {
      await DB.runTransaction(['settings'], 'readwrite', async (_, store) => {
        await DB.reqToPromise(store('settings').put({ key, value }));
      });
      state.settings[key] = value;
    },

    async saveProduct(productData, stagedMediaList) {
      const isEdit = Boolean(productData.id);
      const now = new Date().toISOString();
      const targetConfig = this.normalizeConfigKey(productData);

      await DB.runTransaction(['products', 'media', 'stockMovements'], 'readwrite', async (_, store) => {
        const prodStore = store('products');
        const mediaStore = store('media');
        const moveStore = store('stockMovements');

        const existingProducts = await DB.reqToPromise(prodStore.getAll());
        if (!isEdit && existingProducts.length >= MAX_PRODUCTS) {
          throw new Error('Maximum limit of 25 laptop products reached.');
        }

        const duplicate = existingProducts.find(
          (p) => p.id !== productData.id && this.normalizeConfigKey(p) === targetConfig
        );
        if (duplicate) {
          throw new Error(`Duplicate laptop configuration detected: ${duplicate.brand} ${duplicate.model} (${duplicate.processor}, ${duplicate.ram}, ${duplicate.storage}).`);
        }

        const existing = isEdit ? existingProducts.find((p) => p.id === productData.id) : null;
        const product = {
          id: isEdit ? productData.id : uid('prod'),
          brand: productData.brand.trim(),
          model: productData.model.trim(),
          processor: productData.processor.trim(),
          ram: productData.ram.trim(),
          storage: productData.storage.trim(),
          graphics: productData.graphics.trim(),
          display: productData.display.trim(),
          os: productData.os.trim(),
          condition: productData.condition,
          warranty: productData.warranty.trim(),
          hsnCode: (productData.hsnCode || '8471').trim() || '8471',
          purchasePrice: Math.max(0, Number(productData.purchasePrice) || 0),
          sellingPrice: Math.max(0, Number(productData.sellingPrice) || 0),
          stock: Math.max(0, Math.floor(Number(productData.stock) || 0)),
          featured: Boolean(productData.featured),
          description: (productData.description || '').trim(),
          isDemo: existing ? Boolean(existing.isDemo) : false,
          createdAt: existing ? existing.createdAt : now,
          updatedAt: now
        };

        await DB.reqToPromise(prodStore.put(product));

        // Sync media records for this product
        const allMedia = await DB.reqToPromise(mediaStore.index('productId').getAll(product.id));
        const keptIds = new Set(stagedMediaList.map((m) => m.id));
        for (const oldM of allMedia) {
          if (!keptIds.has(oldM.id)) {
            await DB.reqToPromise(mediaStore.delete(oldM.id));
          }
        }
        for (const m of stagedMediaList) {
          await DB.reqToPromise(mediaStore.put({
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
            createdAt: m.createdAt || now
          }));
        }

        // Log opening stock if new product starts with stock > 0, or delta on manual edit
        if (!isEdit && product.stock > 0) {
          await DB.reqToPromise(moveStore.put({
            id: uid('mov'),
            productId: product.id,
            productName: `${product.brand} ${product.model}`,
            type: 'in',
            qty: product.stock,
            reason: 'Opening Stock',
            refNumber: 'CATALOG-ADD',
            date: todayISO(),
            createdAt: now
          }));
        } else if (isEdit && existing && existing.stock !== product.stock) {
          const diff = product.stock - existing.stock;
          await DB.reqToPromise(moveStore.put({
            id: uid('mov'),
            productId: product.id,
            productName: `${product.brand} ${product.model}`,
            type: diff > 0 ? 'in' : 'out',
            qty: Math.abs(diff),
            reason: 'Product Edit Adjustment',
            refNumber: 'CATALOG-EDIT',
            date: todayISO(),
            createdAt: now
          }));
        }
      });

      await this.loadAll();
    },

    async deleteProduct(productId) {
      await DB.runTransaction(['products', 'media'], 'readwrite', async (_, store) => {
        await DB.reqToPromise(store('products').delete(productId));
        const mediaRows = await DB.reqToPromise(store('media').index('productId').getAll(productId));
        for (const m of mediaRows) {
          await DB.reqToPromise(store('media').delete(m.id));
        }
      });
      await this.loadAll();
    },

    async savePurchase(input) {
      const isEdit = Boolean(input.id);
      const now = new Date().toISOString();
      const qty = Math.floor(Number(input.qty) || 0);
      const unitPrice = Math.max(0, Number(input.unitPrice) || 0);
      if (qty <= 0) throw new Error('Purchase quantity must be at least 1.');

      const totalAmount = qty * unitPrice;
      let amountPaid = 0;
      if (input.paymentStatus === 'Paid') amountPaid = totalAmount;
      else if (input.paymentStatus === 'Partial') {
        amountPaid = Math.min(totalAmount, Math.max(0, Number(input.amountPaid) || 0));
      }
      const computedStatus = amountPaid >= totalAmount ? 'Paid' : amountPaid > 0 ? 'Partial' : 'Pending';

      await DB.runTransaction(
        ['purchases', 'products', 'suppliers', 'stockMovements', 'payments'],
        'readwrite',
        async (_, store) => {
          const purStore = store('purchases');
          const prodStore = store('products');
          const supStore = store('suppliers');
          const moveStore = store('stockMovements');
          const payStore = store('payments');

          const existingPurchase = isEdit ? await DB.reqToPromise(purStore.get(input.id)) : null;

          // Unique invoice check
          const allPurchases = await DB.reqToPromise(purStore.getAll());
          const invDup = allPurchases.find(
            (p) => p.id !== input.id && p.invoiceNumber.trim().toLowerCase() === input.invoiceNumber.trim().toLowerCase()
          );
          if (invDup) {
            throw new Error(`Purchase invoice number "${input.invoiceNumber}" already exists.`);
          }

          // Supplier lookup or create
          let supplierId = input.supplierId || '';
          const allSuppliers = await DB.reqToPromise(supStore.getAll());
          let supplier = supplierId
            ? allSuppliers.find((s) => s.id === supplierId)
            : allSuppliers.find((s) => s.name.trim().toLowerCase() === input.supplierName.trim().toLowerCase());

          if (!supplier) {
            supplier = {
              id: uid('sup'),
              name: input.supplierName.trim(),
              phone: input.supplierContact.trim(),
              address: '',
              createdAt: now
            };
            await DB.reqToPromise(supStore.put(supplier));
          } else {
            supplier.name = input.supplierName.trim();
            supplier.phone = input.supplierContact.trim() || supplier.phone;
            await DB.reqToPromise(supStore.put(supplier));
          }

          // Reverse previous stock if editing
          if (existingPurchase) {
            const oldProd = await DB.reqToPromise(prodStore.get(existingPurchase.productId));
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
                await DB.reqToPromise(prodStore.put(oldProd));
                await DB.reqToPromise(moveStore.put({
                  id: uid('mov'),
                  productId: oldProd.id,
                  productName: `${oldProd.brand} ${oldProd.model}`,
                  type: 'out',
                  qty: existingPurchase.qty,
                  reason: 'Purchase Edit Reversal',
                  refNumber: existingPurchase.invoiceNumber,
                  date: input.purchaseDate,
                  createdAt: now
                }));
              }
            }
          }

          const targetProd = await DB.reqToPromise(prodStore.get(input.productId));
          if (!targetProd) throw new Error('Selected laptop product was not found.');

          const stockDelta = existingPurchase && existingPurchase.productId === targetProd.id
            ? qty - existingPurchase.qty
            : qty;

          if (targetProd.stock + stockDelta < 0) {
            throw new Error('Stock cannot go below 0.');
          }
          targetProd.stock += stockDelta;
          if (input.updateProductPrice) {
            targetProd.purchasePrice = unitPrice;
          }
          targetProd.updatedAt = now;
          await DB.reqToPromise(prodStore.put(targetProd));

          const productSnapshot = `${targetProd.brand} ${targetProd.model} (${targetProd.processor}, ${targetProd.ram}, ${targetProd.storage})`;
          const purchaseRecord = {
            id: isEdit ? existingPurchase.id : uid('pur'),
            invoiceNumber: input.invoiceNumber.trim(),
            supplierId: supplier.id,
            supplierName: supplier.name,
            supplierContact: supplier.phone,
            productId: targetProd.id,
            productName: `${targetProd.brand} ${targetProd.model}`,
            productSnapshot,
            qty,
            unitPrice,
            totalAmount,
            paymentStatus: computedStatus,
            amountPaid,
            paymentMethod: input.paymentMethod,
            purchaseDate: input.purchaseDate,
            createdAt: existingPurchase ? existingPurchase.createdAt : now,
            updatedAt: now
          };
          await DB.reqToPromise(purStore.put(purchaseRecord));

          if (stockDelta !== 0) {
            await DB.reqToPromise(moveStore.put({
              id: uid('mov'),
              productId: targetProd.id,
              productName: `${targetProd.brand} ${targetProd.model}`,
              type: stockDelta > 0 ? 'in' : 'out',
              qty: Math.abs(stockDelta),
              reason: isEdit ? 'Purchase Edited' : 'Purchase Stock-In',
              refNumber: purchaseRecord.invoiceNumber,
              date: input.purchaseDate,
              createdAt: now
            }));
          }

          if (!isEdit && amountPaid > 0) {
            await DB.reqToPromise(payStore.put({
              id: uid('pay'),
              entityType: 'supplier',
              entityId: supplier.id,
              purchaseId: purchaseRecord.id,
              invoiceNumber: purchaseRecord.invoiceNumber,
              amount: amountPaid,
              method: input.paymentMethod,
              date: input.purchaseDate,
              note: 'Initial purchase payment',
              createdAt: now
            }));
          }
        }
      );

      await this.loadAll();
    },

    async deletePurchase(purchaseId) {
      const now = new Date().toISOString();
      await DB.runTransaction(['purchases', 'products', 'stockMovements'], 'readwrite', async (_, store) => {
        const purStore = store('purchases');
        const prodStore = store('products');
        const moveStore = store('stockMovements');

        const purchase = await DB.reqToPromise(purStore.get(purchaseId));
        if (!purchase) throw new Error('Purchase record not found.');

        const prod = await DB.reqToPromise(prodStore.get(purchase.productId));
        if (prod) {
          if (prod.stock - purchase.qty < 0) {
            throw new Error(`Cannot delete purchase ${purchase.invoiceNumber}: reversing ${purchase.qty} units would make "${prod.brand} ${prod.model}" stock negative.`);
          }
          prod.stock -= purchase.qty;
          prod.updatedAt = now;
          await DB.reqToPromise(prodStore.put(prod));

          await DB.reqToPromise(moveStore.put({
            id: uid('mov'),
            productId: prod.id,
            productName: `${prod.brand} ${prod.model}`,
            type: 'out',
            qty: purchase.qty,
            reason: 'Purchase Deleted Reversal',
            refNumber: purchase.invoiceNumber,
            date: todayISO(),
            createdAt: now
          }));
        }

        await DB.reqToPromise(purStore.delete(purchaseId));
      });
      await this.loadAll();
    },

    async adjustStock({ productId, direction, qty, reason, date, note }) {
      const q = Math.floor(Number(qty) || 0);
      if (q <= 0) throw new Error('Adjustment quantity must be greater than 0.');
      const delta = direction === 'in' ? q : -q;
      const now = new Date().toISOString();

      await DB.runTransaction(['products', 'stockMovements'], 'readwrite', async (_, store) => {
        const prodStore = store('products');
        const prod = await DB.reqToPromise(prodStore.get(productId));
        if (!prod) throw new Error('Product not found.');
        if (prod.stock + delta < 0) {
          throw new Error(`Cannot reduce stock by ${q}. Only ${prod.stock} units available for ${prod.brand} ${prod.model}.`);
        }
        prod.stock += delta;
        prod.updatedAt = now;
        await DB.reqToPromise(prodStore.put(prod));

        await DB.reqToPromise(store('stockMovements').put({
          id: uid('mov'),
          productId: prod.id,
          productName: `${prod.brand} ${prod.model}`,
          type: direction,
          qty: q,
          reason: note ? `${reason}: ${note}` : reason,
          refNumber: 'MANUAL-ADJ',
          date: date || todayISO(),
          createdAt: now
        }));
      });
      await this.loadAll();
    },

    async createSale(salePayload) {
      const { customerName, customerPhone, saleDate, customBillNumber, paymentMethod, paymentStatus, amountReceivedInput, items } = salePayload;
      if (!items || items.length === 0) throw new Error('Please add at least one laptop to the invoice.');
      if (!customerName.trim()) throw new Error('Customer name is required.');
      if (!isValidIndianMobile(customerPhone)) throw new Error('Please enter a valid 10-digit Indian mobile number.');

      const now = new Date().toISOString();
      let createdInvoiceId = null;

      await DB.runTransaction(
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

          // Aggregate requested qty per product to block overselling across multiple lines
          const requestedByProd = new Map();
          for (const line of items) {
            const q = Math.floor(Number(line.qty) || 0);
            if (q <= 0) throw new Error('Item quantity must be at least 1.');
            requestedByProd.set(line.productId, (requestedByProd.get(line.productId) || 0) + q);
          }

          const liveProducts = new Map();
          for (const [productId, totalReq] of requestedByProd.entries()) {
            const prod = await DB.reqToPromise(prodStore.get(productId));
            if (!prod) throw new Error('One of the selected laptops no longer exists.');
            if (prod.stock < totalReq) {
              throw new Error(`Insufficient stock for ${prod.brand} ${prod.model}. Available: ${prod.stock}, Requested: ${totalReq}.`);
            }
            liveProducts.set(productId, prod);
          }

          // Sequential or custom Bill / Invoice number inside the same transaction
          const existingInvoices = await DB.reqToPromise(invStore.getAll());
          const usedNumbers = new Set(existingInvoices.map((i) => String(i.invoiceNumber || '').trim().toLowerCase()));
          let invoiceNumber = (customBillNumber || '').trim();
          if (invoiceNumber) {
            if (usedNumbers.has(invoiceNumber.toLowerCase())) {
              throw new Error(`Bill / Invoice number "${invoiceNumber}" already exists.`);
            }
          } else {
            const year = (saleDate || todayISO()).slice(0, 4);
            const counterKey = `invoice_${year}`;
            const counterRow = (await DB.reqToPromise(counterStore.get(counterKey))) || { key: counterKey, seq: 0 };
            let nextSeq = (counterRow.seq || 0) + 1;
            invoiceNumber = `MC-${year}-${String(nextSeq).padStart(4, '0')}`;
            while (usedNumbers.has(invoiceNumber.toLowerCase())) {
              nextSeq += 1;
              invoiceNumber = `MC-${year}-${String(nextSeq).padStart(4, '0')}`;
            }
            await DB.reqToPromise(counterStore.put({ key: counterKey, seq: nextSeq }));
          }

          // Build line items & deduct stock
          let grandTotal = 0;
          let cogsTotal = 0;
          const finalizedItems = [];

          for (const line of items) {
            const prod = liveProducts.get(line.productId);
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
                warranty: prod.warranty
              },
              serialNumber: (line.serialNumber || '').trim(),
              hsnCode: (line.hsnCode || prod.hsnCode || '8471').trim() || '8471',
              qty: q,
              unitPrice,
              purchasePriceSnapshot: Number(prod.purchasePrice) || 0,
              lineTotal
            });

            await DB.reqToPromise(moveStore.put({
              id: uid('mov'),
              productId: prod.id,
              productName: `${prod.brand} ${prod.model}`,
              type: 'out',
              qty: q,
              reason: `Sale to ${customerName.trim()}`,
              refNumber: invoiceNumber,
              date: saleDate,
              createdAt: now
            }));
          }

          for (const prod of liveProducts.values()) {
            await DB.reqToPromise(prodStore.put(prod));
          }

          // Payment calculations
          let amountReceived = 0;
          if (paymentStatus === 'Paid') amountReceived = grandTotal;
          else if (paymentStatus === 'Partial') {
            amountReceived = Math.min(grandTotal, Math.max(0, Number(amountReceivedInput) || 0));
          }
          const finalStatus = amountReceived >= grandTotal ? 'Paid' : amountReceived > 0 ? 'Partial' : 'Pending';
          const balanceDue = Math.max(0, grandTotal - amountReceived);

          // Create or update customer by 10-digit phone
          const cleanPhone = customerPhone.trim();
          const allCustomers = await DB.reqToPromise(custStore.getAll());
          let customer = allCustomers.find((c) => c.phone === cleanPhone);
          if (!customer) {
            customer = {
              id: uid('cust'),
              name: customerName.trim(),
              phone: cleanPhone,
              createdAt: now,
              updatedAt: now
            };
          } else {
            customer.name = customerName.trim();
            customer.updatedAt = now;
          }
          await DB.reqToPromise(custStore.put(customer));

          const saleId = uid('sale');
          const invoiceId = uid('inv');
          createdInvoiceId = invoiceId;

          const saleRecord = {
            id: saleId,
            invoiceId,
            invoiceNumber,
            customerId: customer.id,
            customerName: customer.name,
            customerPhone: customer.phone,
            saleDate,
            items: finalizedItems,
            grandTotal,
            cogsTotal,
            paymentMethod,
            paymentStatus: finalStatus,
            amountReceived,
            balanceDue,
            createdAt: now
          };

          const invoiceRecord = {
            id: invoiceId,
            saleId,
            invoiceNumber,
            invoiceDate: saleDate,
            customerId: customer.id,
            customerName: customer.name,
            customerPhone: customer.phone,
            items: finalizedItems,
            grandTotal,
            paymentMethod,
            paymentStatus: finalStatus,
            amountPaid: amountReceived,
            balanceDue,
            storeAddressSnapshot: state.settings.storeAddress,
            createdAt: now
          };

          await DB.reqToPromise(saleStore.put(saleRecord));
          await DB.reqToPromise(invStore.put(invoiceRecord));

          if (amountReceived > 0) {
            await DB.reqToPromise(payStore.put({
              id: uid('pay'),
              entityType: 'customer',
              entityId: customer.id,
              saleId,
              invoiceNumber,
              amount: amountReceived,
              method: paymentMethod,
              date: saleDate,
              note: 'Sale receipt',
              createdAt: now
            }));
          }
        }
      );

      await this.loadAll();
      return createdInvoiceId;
    },

    async recordSupplierPayment({ supplierId, purchaseId, amount, date, method }) {
      const payAmt = Math.max(0, Number(amount) || 0);
      if (payAmt <= 0) throw new Error('Payment amount must be greater than 0.');
      const now = new Date().toISOString();

      await DB.runTransaction(['purchases', 'payments'], 'readwrite', async (_, store) => {
        const purStore = store('purchases');
        const purchase = await DB.reqToPromise(purStore.get(purchaseId));
        if (!purchase) throw new Error('Purchase record not found.');

        const pending = Math.max(0, purchase.totalAmount - (purchase.amountPaid || 0));
        if (payAmt > pending) {
          throw new Error(`Payment exceeds pending balance (${formatINR(pending)}).`);
        }

        purchase.amountPaid = (purchase.amountPaid || 0) + payAmt;
        purchase.paymentStatus = purchase.amountPaid >= purchase.totalAmount ? 'Paid' : 'Partial';
        purchase.updatedAt = now;
        await DB.reqToPromise(purStore.put(purchase));

        await DB.reqToPromise(store('payments').put({
          id: uid('pay'),
          entityType: 'supplier',
          entityId: supplierId,
          purchaseId: purchase.id,
          invoiceNumber: purchase.invoiceNumber,
          amount: payAmt,
          method,
          date,
          note: 'Balance settlement',
          createdAt: now
        }));
      });
      await this.loadAll();
    },

    async saveSupplier(data) {
      const now = new Date().toISOString();
      await DB.runTransaction(['suppliers'], 'readwrite', async (_, store) => {
        await DB.reqToPromise(store('suppliers').put({
          id: data.id || uid('sup'),
          name: data.name.trim(),
          phone: data.phone.trim(),
          address: (data.address || '').trim(),
          createdAt: data.createdAt || now,
          updatedAt: now
        }));
      });
      await this.loadAll();
    },

    async updateCustomer(id, name, phone) {
      if (!isValidIndianMobile(phone)) throw new Error('Please enter a valid 10-digit Indian mobile number.');
      await DB.runTransaction(['customers'], 'readwrite', async (_, store) => {
        const custStore = store('customers');
        const c = await DB.reqToPromise(custStore.get(id));
        if (!c) throw new Error('Customer not found.');
        c.name = name.trim();
        c.phone = phone.trim();
        c.updatedAt = new Date().toISOString();
        await DB.reqToPromise(custStore.put(c));
      });
      await this.loadAll();
    },

    async addExpense({ category, amount, date, note }) {
      const amt = Math.max(0, Number(amount) || 0);
      if (amt <= 0) throw new Error('Expense amount must be greater than 0.');
      await DB.runTransaction(['expenses'], 'readwrite', async (_, store) => {
        await DB.reqToPromise(store('expenses').put({
          id: uid('exp'),
          category: category.trim(),
          amount: amt,
          date,
          note: (note || '').trim(),
          createdAt: new Date().toISOString()
        }));
      });
      await this.loadAll();
    },

    async seedDemoLaptopsIfNeeded(force = false) {
      const shouldSeedProducts = force || (state.settings.demoSeeded !== 'done' && state.settings.demoSeeded !== 'cleared' && state.products.length === 0);
      const shouldSeedBiz = force || (state.settings.demoSeeded !== 'cleared' && state.settings.demoBizSeeded !== 'done' && state.purchases.length === 0 && state.sales.length === 0);

      if (!shouldSeedProducts && !shouldSeedBiz) {
        return;
      }

      const demoSpecs = [
        {
          brand: 'ASUS', model: 'ROG Strix G16 (2025)', processor: 'Intel Core i7-13650HX',
          ram: '16GB DDR5', storage: '1TB NVMe SSD', graphics: 'NVIDIA RTX 4060 8GB',
          display: '16" FHD+ 165Hz', os: 'Windows 11 Home', condition: 'New',
          warranty: '1 Year ASUS India Warranty', purchasePrice: 108000, sellingPrice: 124990,
          stock: 5, featured: true, colors: ['#8b5cf6', '#22d3ee'],
          description: 'Tri-fan ROG Intelligent Cooling, MUX Switch, per-key RGB keyboard, ideal for AAA gaming & 3D rendering.'
        },
        {
          brand: 'Lenovo', model: 'Legion Slim 5', processor: 'AMD Ryzen 7 7840HS',
          ram: '16GB DDR5', storage: '1TB NVMe SSD', graphics: 'NVIDIA RTX 4060 8GB',
          display: '16" WQXGA 165Hz', os: 'Windows 11 Home', condition: 'New',
          warranty: '1 Year Legion Ultimate Support', purchasePrice: 102000, sellingPrice: 118500,
          stock: 4, featured: true, colors: ['#2563ff', '#a855f7'],
          description: 'Slim aluminum chassis with crisp 2.5K 100% sRGB display and Legion ColdFront thermal system.'
        },
        {
          brand: 'HP', model: 'Victus 15 Gaming', processor: 'Intel Core i5-13420H',
          ram: '16GB DDR4', storage: '512GB NVMe SSD', graphics: 'NVIDIA RTX 4050 6GB',
          display: '15.6" FHD 144Hz', os: 'Windows 11 Home', condition: 'New',
          warranty: '1 Year HP Onsite Warranty', purchasePrice: 64000, sellingPrice: 74990,
          stock: 7, featured: false, colors: ['#22d3ee', '#2563ff'],
          description: 'Best-value 144Hz gaming laptop with upgraded dual-channel RAM and B&O tuned audio.'
        },
        {
          brand: 'Apple', model: 'MacBook Air M3', processor: 'Apple M3 8-Core',
          ram: '16GB Unified', storage: '512GB SSD', graphics: '10-Core Apple GPU',
          display: '13.6" Liquid Retina', os: 'macOS Sequoia', condition: 'New',
          warranty: '1 Year Apple Care India', purchasePrice: 112000, sellingPrice: 126900,
          stock: 3, featured: true, colors: ['#a855f7', '#ec4899'],
          description: 'Silent fanless ultrabook with up to 18 hours battery life, MagSafe 3, and dual external display support.'
        },
        {
          brand: 'Dell', model: 'Latitude 7430 Business', processor: 'Intel Core i7-1265U',
          ram: '16GB DDR4', storage: '512GB NVMe SSD', graphics: 'Intel Iris Xe',
          display: '14" FHD Anti-Glare', os: 'Windows 11 Pro', condition: 'Used',
          warranty: '6 Months MAX COMPUTER Warranty', purchasePrice: 38000, sellingPrice: 46500,
          stock: 2, featured: false, colors: ['#2563ff', '#22d3ee'],
          description: 'Grade-A corporate certified pre-owned ultrabook with backlit keyboard, Thunderbolt 4 & fresh battery test.'
        },
        {
          brand: 'Acer', model: 'Nitro V 15', processor: 'AMD Ryzen 5 7535HS',
          ram: '16GB DDR5', storage: '512GB NVMe SSD', graphics: 'NVIDIA RTX 3050 6GB',
          display: '15.6" FHD 144Hz', os: 'Windows 11 Home', condition: 'New',
          warranty: '1 Year Acer India Warranty', purchasePrice: 53000, sellingPrice: 61990,
          stock: 6, featured: false, colors: ['#ec4899', '#8b5cf6'],
          description: 'Budget powerhouse with DDR5 memory, Wi-Fi 6, and dual-fan cooling for students and creators.'
        },
        {
          brand: 'MSI', model: 'Katana 15 B13V', processor: 'Intel Core i7-13620H',
          ram: '16GB DDR5', storage: '1TB NVMe SSD', graphics: 'NVIDIA RTX 4070 8GB',
          display: '15.6" FHD 144Hz', os: 'Windows 11 Home', condition: 'New',
          warranty: '2 Years MSI India Warranty', purchasePrice: 115000, sellingPrice: 132000,
          stock: 2, featured: true, colors: ['#ec4899', '#2563ff'],
          description: 'High-FPS RTX 4070 gaming rig with Cooler Boost 5 shared-pipe architecture and 4-zone RGB keyboard.'
        },
        {
          brand: 'Lenovo', model: 'ThinkPad X1 Carbon Gen 10', processor: 'Intel Core i7-1260P',
          ram: '16GB LPDDR5', storage: '512GB NVMe SSD', graphics: 'Intel Iris Xe',
          display: '14" WUXGA IPS', os: 'Windows 11 Pro', condition: 'Used',
          warranty: '6 Months MAX COMPUTER Warranty', purchasePrice: 48000, sellingPrice: 59990,
          stock: 3, featured: false, colors: ['#8b5cf6', '#2563ff'],
          description: 'Ultra-light carbon-fiber business flagship with legendary ThinkPad keyboard and Dolby Atmos speakers.'
        }
      ];

      // Pre-generate image blobs outside IDB transaction (canvas ops are async)
      const generated = [];
      if (shouldSeedProducts) {
        for (let i = 0; i < demoSpecs.length; i++) {
          const spec = demoSpecs[i];
          const { mainBlob, thumbBlob } = await generateDemoLaptopImage(spec.brand, spec.model, spec.colors[0], spec.colors[1]);
          generated.push({ spec, mainBlob, thumbBlob, idx: i });
        }
      }

      const nowBase = Date.now();
      const today = todayISO();
      const dMinus = (days) => {
        const dt = new Date();
        dt.setDate(dt.getDate() - days);
        return dt.toISOString().slice(0, 10);
      };

      await DB.runTransaction(
        ['products', 'media', 'suppliers', 'purchases', 'customers', 'sales', 'invoices', 'payments', 'expenses', 'stockMovements', 'counters', 'settings'],
        'readwrite',
        async (_, store) => {
          const prodStore = store('products');
          const mediaStore = store('media');
          const supStore = store('suppliers');
          const purStore = store('purchases');
          const custStore = store('customers');
          const saleStore = store('sales');
          const invStore = store('invoices');
          const payStore = store('payments');
          const expStore = store('expenses');
          const moveStore = store('stockMovements');
          const counterStore = store('counters');
          const setStore = store('settings');

          let existingProducts = await DB.reqToPromise(prodStore.getAll());
          if (shouldSeedProducts) {
            const existingKeys = new Set(existingProducts.map((p) => this.normalizeConfigKey(p)));
            let slotsLeft = Math.max(0, MAX_PRODUCTS - existingProducts.length);

            for (const item of generated) {
              if (slotsLeft <= 0) break;
              const s = item.spec;
              if (existingKeys.has(this.normalizeConfigKey(s))) continue;
              slotsLeft -= 1;
              const pid = uid('prod');
              const createdAt = new Date(nowBase - (generated.length - item.idx) * 3600 * 1000).toISOString();

              const prodRec = {
                id: pid,
                brand: s.brand,
                model: s.model,
                processor: s.processor,
                ram: s.ram,
                storage: s.storage,
                graphics: s.graphics,
                display: s.display,
                os: s.os,
                condition: s.condition,
                warranty: s.warranty,
                hsnCode: s.hsnCode || '8471',
                purchasePrice: s.purchasePrice,
                sellingPrice: s.sellingPrice,
                stock: s.stock,
                featured: s.featured,
                description: s.description,
                isDemo: true,
                createdAt,
                updatedAt: createdAt
              };
              await DB.reqToPromise(prodStore.put(prodRec));
              existingProducts.push(prodRec);

              await DB.reqToPromise(mediaStore.put({
                id: uid('med'),
                productId: pid,
                kind: 'image',
                name: `${s.brand}-${s.model}.webp`,
                mimeType: 'image/webp',
                size: item.mainBlob.size,
                width: 960,
                height: 600,
                blob: item.mainBlob,
                thumbBlob: item.thumbBlob,
                createdAt
              }));

              await DB.reqToPromise(moveStore.put({
                id: uid('mov'),
                productId: pid,
                productName: `${s.brand} ${s.model}`,
                type: 'in',
                qty: s.stock,
                reason: 'Demo Catalog Seed',
                refNumber: 'DEMO-INIT',
                date: dMinus(25),
                isDemo: true,
                createdAt
              }));
            }
            await DB.reqToPromise(setStore.put({ key: 'demoSeeded', value: 'done' }));
          }

          // Seed dummy suppliers, purchases, customers, sales, invoices, payments & expenses
          if (shouldSeedBiz && existingProducts.length >= 3) {
            const p0 = existingProducts[0];
            const p1 = existingProducts[1];
            const p2 = existingProducts[2];
            const p3 = existingProducts[3] || existingProducts[0];

            const suppliers = [
              { id: uid('sup'), name: 'TechSource India Pvt Ltd', phone: '9820112233', address: 'Lamington Road, Mumbai', isDemo: true, createdAt: new Date(nowBase - 20 * 86400000).toISOString() },
              { id: uid('sup'), name: 'Apex IT Distributors', phone: '9811445566', address: 'Nehru Place, New Delhi', isDemo: true, createdAt: new Date(nowBase - 15 * 86400000).toISOString() },
              { id: uid('sup'), name: 'Prime Laptop Wholesale', phone: '9765009988', address: 'Tilak Road, Pune', isDemo: true, createdAt: new Date(nowBase - 10 * 86400000).toISOString() }
            ];
            for (const s of suppliers) await DB.reqToPromise(supStore.put(s));

            const existingPurInvs = new Set((await DB.reqToPromise(purStore.getAll())).map((x) => x.invoiceNumber));
            const dummyPurchases = [
              { sup: suppliers[0], prod: p0, qty: 2, unitPrice: p0.purchasePrice, inv: `DEMO-PUR-${Date.now().toString().slice(-4)}1`, status: 'Paid', paidRatio: 1, method: 'Bank Transfer', date: dMinus(18) },
              { sup: suppliers[1], prod: p2, qty: 3, unitPrice: p2.purchasePrice, inv: `DEMO-PUR-${Date.now().toString().slice(-4)}2`, status: 'Partial', paidRatio: 0.5, method: 'UPI', date: dMinus(9) },
              { sup: suppliers[2], prod: p1, qty: 2, unitPrice: p1.purchasePrice, inv: `DEMO-PUR-${Date.now().toString().slice(-4)}3`, status: 'Pending', paidRatio: 0, method: 'Bank Transfer', date: dMinus(3) }
            ];

            for (const dp of dummyPurchases) {
              if (existingPurInvs.has(dp.inv)) continue;
              const purId = uid('pur');
              const totalAmount = dp.qty * dp.unitPrice;
              const amountPaid = Math.round(totalAmount * dp.paidRatio);
              await DB.reqToPromise(purStore.put({
                id: purId,
                invoiceNumber: dp.inv,
                supplierId: dp.sup.id,
                supplierName: dp.sup.name,
                supplierContact: dp.sup.phone,
                productId: dp.prod.id,
                productName: `${dp.prod.brand} ${dp.prod.model}`,
                productSnapshot: `${dp.prod.brand} ${dp.prod.model} (${dp.prod.processor}, ${dp.prod.ram}, ${dp.prod.storage})`,
                qty: dp.qty,
                unitPrice: dp.unitPrice,
                totalAmount,
                paymentStatus: dp.status,
                amountPaid,
                paymentMethod: dp.method,
                purchaseDate: dp.date,
                isDemo: true,
                createdAt: new Date().toISOString()
              }));
              if (amountPaid > 0) {
                await DB.reqToPromise(payStore.put({
                  id: uid('pay'),
                  entityType: 'supplier',
                  entityId: dp.sup.id,
                  purchaseId: purId,
                  invoiceNumber: dp.inv,
                  amount: amountPaid,
                  method: dp.method,
                  date: dp.date,
                  note: 'Demo supplier payment',
                  isDemo: true,
                  createdAt: new Date().toISOString()
                }));
              }
            }

            const customers = [
              { id: uid('cust'), name: 'Aarav Mehta', phone: '9823456780', isDemo: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
              { id: uid('cust'), name: 'Priya Deshmukh', phone: '9765432109', isDemo: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
              { id: uid('cust'), name: 'Rohan Kulkarni', phone: '9890112234', isDemo: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
              { id: uid('cust'), name: 'Sneha Nair', phone: '9845098765', isDemo: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
            ];
            for (const c of customers) await DB.reqToPromise(custStore.put(c));

            const year = today.slice(0, 4);
            const counterKey = `invoice_${year}`;
            const counterRow = (await DB.reqToPromise(counterStore.get(counterKey))) || { key: counterKey, seq: 0 };
            let seq = counterRow.seq || 0;
            const usedInvNums = new Set((await DB.reqToPromise(invStore.getAll())).map((i) => i.invoiceNumber));

            const dummySales = [
              { cust: customers[0], prod: p2, qty: 2, date: dMinus(34), method: 'UPI', status: 'Paid', paidRatio: 1, serial: 'SN-HP-4410' },
              { cust: customers[1], prod: p0, qty: 1, date: dMinus(6), method: 'Card', status: 'Paid', paidRatio: 1, serial: 'SN-ROG-8821' },
              { cust: customers[2], prod: p3, qty: 1, date: dMinus(2), method: 'Bank Transfer', status: 'Partial', paidRatio: 0.7, serial: 'SN-APL-2093' },
              { cust: customers[3], prod: p1, qty: 1, date: today, method: 'UPI', status: 'Paid', paidRatio: 1, serial: 'SN-LNV-5517' }
            ];

            for (const ds of dummySales) {
              seq += 1;
              let invNo = `MC-${year}-${String(seq).padStart(4, '0')}`;
              while (usedInvNums.has(invNo)) {
                seq += 1;
                invNo = `MC-${year}-${String(seq).padStart(4, '0')}`;
              }
              usedInvNums.add(invNo);

              const saleId = uid('sale');
              const invId = uid('inv');
              const lineTotal = ds.qty * ds.prod.sellingPrice;
              const cogsTotal = ds.qty * ds.prod.purchasePrice;
              const amountPaid = Math.round(lineTotal * ds.paidRatio);
              const balanceDue = Math.max(0, lineTotal - amountPaid);

              const items = [{
                productId: ds.prod.id,
                brand: ds.prod.brand,
                model: ds.prod.model,
                productName: `${ds.prod.brand} ${ds.prod.model}`,
                specs: {
                  processor: ds.prod.processor,
                  ram: ds.prod.ram,
                  storage: ds.prod.storage,
                  graphics: ds.prod.graphics,
                  display: ds.prod.display,
                  os: ds.prod.os,
                  warranty: ds.prod.warranty
                },
                serialNumber: ds.serial,
                hsnCode: ds.prod.hsnCode || '8471',
                qty: ds.qty,
                unitPrice: ds.prod.sellingPrice,
                purchasePriceSnapshot: ds.prod.purchasePrice,
                lineTotal
              }];

              await DB.reqToPromise(saleStore.put({
                id: saleId,
                invoiceId: invId,
                invoiceNumber: invNo,
                customerId: ds.cust.id,
                customerName: ds.cust.name,
                customerPhone: ds.cust.phone,
                saleDate: ds.date,
                items,
                grandTotal: lineTotal,
                cogsTotal,
                paymentMethod: ds.method,
                paymentStatus: ds.status,
                amountReceived: amountPaid,
                balanceDue,
                isDemo: true,
                createdAt: new Date().toISOString()
              }));

              await DB.reqToPromise(invStore.put({
                id: invId,
                saleId,
                invoiceNumber: invNo,
                invoiceDate: ds.date,
                customerId: ds.cust.id,
                customerName: ds.cust.name,
                customerPhone: ds.cust.phone,
                items,
                grandTotal: lineTotal,
                paymentMethod: ds.method,
                paymentStatus: ds.status,
                amountPaid,
                balanceDue,
                storeAddressSnapshot: state.settings.storeAddress,
                isDemo: true,
                createdAt: new Date().toISOString()
              }));

              await DB.reqToPromise(moveStore.put({
                id: uid('mov'),
                productId: ds.prod.id,
                productName: `${ds.prod.brand} ${ds.prod.model}`,
                type: 'out',
                qty: ds.qty,
                reason: `Demo Sale to ${ds.cust.name}`,
                refNumber: invNo,
                date: ds.date,
                isDemo: true,
                createdAt: new Date().toISOString()
              }));

              if (amountPaid > 0) {
                await DB.reqToPromise(payStore.put({
                  id: uid('pay'),
                  entityType: 'customer',
                  entityId: ds.cust.id,
                  saleId,
                  invoiceNumber: invNo,
                  amount: amountPaid,
                  method: ds.method,
                  date: ds.date,
                  note: 'Demo sale receipt',
                  isDemo: true,
                  createdAt: new Date().toISOString()
                }));
              }
            }

            await DB.reqToPromise(counterStore.put({ key: counterKey, seq }));

            await DB.reqToPromise(expStore.put({
              id: uid('exp'),
              category: 'Shop Rent',
              amount: 22000,
              date: dMinus(5),
              note: 'Monthly showroom rent (Demo)',
              isDemo: true,
              createdAt: new Date().toISOString()
            }));
            await DB.reqToPromise(expStore.put({
              id: uid('exp'),
              category: 'Logistics & Courier',
              amount: 3500,
              date: dMinus(2),
              note: 'Laptop transit insurance & delivery (Demo)',
              isDemo: true,
              createdAt: new Date().toISOString()
            }));

            await DB.reqToPromise(setStore.put({ key: 'demoBizSeeded', value: 'done' }));
          }
        }
      );

      await this.loadAll();
    },

    async clearDemoData() {
      const demoProdIds = new Set(state.products.filter((p) => p.isDemo).map((p) => p.id));
      await DB.runTransaction(
        ['products', 'media', 'suppliers', 'purchases', 'customers', 'sales', 'invoices', 'payments', 'expenses', 'stockMovements', 'settings'],
        'readwrite',
        async (_, store) => {
          for (const pid of demoProdIds) {
            await DB.reqToPromise(store('products').delete(pid));
            const mediaRows = await DB.reqToPromise(store('media').index('productId').getAll(pid));
            for (const m of mediaRows) {
              await DB.reqToPromise(store('media').delete(m.id));
            }
          }
          for (const sName of ['suppliers', 'purchases', 'customers', 'sales', 'invoices', 'payments', 'expenses', 'stockMovements']) {
            const rows = await DB.reqToPromise(store(sName).getAll());
            for (const row of rows) {
              if (row.isDemo) await DB.reqToPromise(store(sName).delete(row.id));
            }
          }
          await DB.reqToPromise(store('settings').put({ key: 'demoSeeded', value: 'cleared' }));
          await DB.reqToPromise(store('settings').put({ key: 'demoBizSeeded', value: 'cleared' }));
        }
      );
      await this.loadAll();
    }
  };

  // ------------------------------------------------------------------------
  // Dashboard KPIs & Metrics
  // ------------------------------------------------------------------------
  function computeMetrics() {
    const threshold = Number(state.settings.lowStockThreshold) || 3;
    const totalProducts = state.products.length;
    const totalStockUnits = state.products.reduce((acc, p) => acc + (Number(p.stock) || 0), 0);
    const lowStockProducts = state.products.filter((p) => (Number(p.stock) || 0) <= threshold);

    const totalPurchasesAmount = state.purchases.reduce((acc, p) => acc + (Number(p.totalAmount) || 0), 0);
    const totalSalesAmount = state.sales.reduce((acc, s) => acc + (Number(s.grandTotal) || 0), 0);
    const revenueReceived = state.sales.reduce((acc, s) => acc + (Number(s.amountReceived) || 0), 0);
    const pendingReceivables = state.sales.reduce((acc, s) => acc + Math.max(0, (Number(s.grandTotal) || 0) - (Number(s.amountReceived) || 0)), 0);

    const totalManualExpenses = state.expenses.reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
    const expensesTotal = totalPurchasesAmount + totalManualExpenses;

    const cogsTotal = state.sales.reduce((acc, s) => acc + (Number(s.cogsTotal) || 0), 0);
    const grossProfit = totalSalesAmount - cogsTotal;
    const netEstimatedProfit = revenueReceived - expensesTotal;

    const today = todayISO();
    const currentMonth = today.slice(0, 7);
    const todaySales = state.sales
      .filter((s) => s.saleDate === today)
      .reduce((acc, s) => acc + (Number(s.grandTotal) || 0), 0);
    const monthlySales = state.sales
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
      monthlySales
    };
  }

  // ------------------------------------------------------------------------
  // Modals & Confirm Helper
  // ------------------------------------------------------------------------
  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.hidden = false;
    const focusTarget = el.querySelector('input:not([type="hidden"]), select, textarea, button:not(.modal-close)');
    if (focusTarget) setTimeout(() => focusTarget.focus(), 30);
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.hidden = true;
    if (id === 'productDetailModal') ObjectURLs.revokeScope('detailModal');
    if (id === 'productFormModal') ObjectURLs.revokeScope('productForm');
  }

  function confirmDialog({ title = 'Confirm Action', message, okLabel = 'Confirm', danger = true }) {
    return new Promise((resolve) => {
      document.getElementById('confirmModalTitle').textContent = title;
      document.getElementById('confirmModalMessage').textContent = message;
      const okBtn = document.getElementById('confirmOkBtn');
      const cancelBtn = document.getElementById('confirmCancelBtn');
      okBtn.textContent = okLabel;
      okBtn.className = danger ? 'btn btn-danger' : 'btn btn-glow';

      const cleanup = (ans) => {
        okBtn.removeEventListener('click', onOk);
        cancelBtn.removeEventListener('click', onCancel);
        closeModal('confirmModal');
        resolve(ans);
      };
      const onOk = () => cleanup(true);
      const onCancel = () => cleanup(false);

      okBtn.addEventListener('click', onOk);
      cancelBtn.addEventListener('click', onCancel);
      openModal('confirmModal');
    });
  }

  // ------------------------------------------------------------------------
  // Navigation & Admin PIN Auth
  // ------------------------------------------------------------------------
  function updateAuthUI() {
    const authBtn = document.getElementById('adminAuthLabel');
    const badge = document.getElementById('adminLockBadge');
    const logoutBtn = document.getElementById('sidebarLogoutBtn');

    if (state.isAdminUnlocked) {
      authBtn.textContent = 'Admin Unlocked';
      badge.textContent = '🔓 Unlocked';
      badge.classList.add('unlocked');
      logoutBtn.hidden = false;
    } else {
      authBtn.textContent = 'Admin Login';
      badge.textContent = '🔒 Locked';
      badge.classList.remove('unlocked');
      logoutBtn.hidden = true;
    }
  }

  function navigateTo(route) {
    if (route !== 'home' && !state.isAdminUnlocked) {
      state.pendingAdminRoute = route;
      document.getElementById('adminPinInput').value = '';
      document.getElementById('adminPinError').textContent = '';
      openModal('adminPinModal');
      return;
    }

    state.currentRoute = route;
    document.querySelectorAll('.view-section').forEach((sec) => {
      const isMatch = sec.id === `view-${route}`;
      sec.hidden = !isMatch;
      sec.classList.toggle('active', isMatch);
    });

    document.querySelectorAll('.sidebar-nav .nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.route === route);
    });

    // Close mobile sidebar drawer
    document.getElementById('appSidebar').classList.remove('open');
    document.getElementById('sidebarBackdrop').hidden = true;
    document.getElementById('sidebarToggleBtn').setAttribute('aria-expanded', 'false');

    renderCurrentView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function updateGlobalCountersUI() {
    const count = state.products.length;
    const pct = Math.min(100, Math.round((count / MAX_PRODUCTS) * 100));
    const slotText = `${count}/${MAX_PRODUCTS}`;
    document.getElementById('sidebarProductCount').textContent = slotText;
    document.getElementById('sidebarSlotText').textContent = slotText;
    const bar = document.getElementById('sidebarSlotBar');
    bar.style.width = `${pct}%`;
    bar.classList.toggle('full', count >= MAX_PRODUCTS);

    const defaultNandedAddr = 'Raj Mohammed Complex, 1st Floor, Shop 303, Shree Nagar, Nanded';
    document.getElementById('publicStoreAddress').textContent = state.settings.storeAddress;
    const mapCap = document.getElementById('mapPlaceholderAddress');
    if (mapCap) mapCap.textContent = state.settings.storeAddress;
    document.getElementById('publicStoreHours').textContent = state.settings.storeHours;
    const isDefaultNanded = state.settings.storeAddress === defaultNandedAddr;
    document.getElementById('storeMapExternalLink').href = isDefaultNanded
      ? 'https://www.google.com/maps/search/?api=1&query=19.178444,77.304611'
      : `https://maps.google.com/?q=${encodeURIComponent('MAX COMPUTER ' + state.settings.storeAddress)}`;
  }

  // ------------------------------------------------------------------------
  // 1. HOME SHOWCASE RENDERING
  // ------------------------------------------------------------------------
  let cardObserver = null;
  function observeProductCards() {
    if (cardObserver) cardObserver.disconnect();
    const cards = document.querySelectorAll('.product-card');
    if (!('IntersectionObserver' in window)) {
      cards.forEach((c) => c.classList.add('in-view'));
      return;
    }
    cardObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            cardObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.06 }
    );
    cards.forEach((c) => cardObserver.observe(c));
  }

  function populateShowcaseFilterOptions() {
    const fillSelect = (id, label, values) => {
      const sel = document.getElementById(id);
      const prev = sel.value;
      sel.innerHTML = `<option value="">${escapeHtml(label)}</option>` +
        [...values].sort().map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
      if ([...values].includes(prev)) sel.value = prev;
    };

    fillSelect('filterBrand', 'All Brands', new Set(state.products.map((p) => p.brand).filter(Boolean)));
    fillSelect('filterProcessor', 'All Processors', new Set(state.products.map((p) => p.processor).filter(Boolean)));
    fillSelect('filterRam', 'All RAM', new Set(state.products.map((p) => p.ram).filter(Boolean)));
    fillSelect('filterStorage', 'All Storage', new Set(state.products.map((p) => p.storage).filter(Boolean)));
  }

  function getStockBadge(stock) {
    const s = Number(stock) || 0;
    const threshold = Number(state.settings.lowStockThreshold) || 3;
    if (s <= 0) return '<span class="badge badge-out-stock">Out of Stock</span>';
    if (s <= threshold) return `<span class="badge badge-low-stock">Low Stock (${s})</span>`;
    return `<span class="badge badge-in-stock">In Stock (${s})</span>`;
  }

  function getProductThumbSrc(productId) {
    const mediaList = state.mediaByProduct.get(productId) || [];
    const img = mediaList.find((m) => m.kind === 'image');
    if (img && (img.thumbBlob || img.blob)) {
      return ObjectURLs.create('showcase', img.thumbBlob || img.blob);
    }
    return '';
  }

  function renderProductCardHTML(p, extraBadge = '', idx = 0) {
    const thumbUrl = getProductThumbSrc(p.id);
    const waText = encodeURIComponent(
      `Hi MAX COMPUTER, I am interested in ${p.brand} ${p.model} (${p.processor}, ${p.ram}, ${p.storage}) listed at ${formatINR(p.sellingPrice)}. Please share availability.`
    );
    const condClass = p.condition === 'Used' ? 'badge-used' : 'badge-new';
    const mediaHtml = thumbUrl
      ? `<img src="${thumbUrl}" alt="${escapeHtml(p.brand + ' ' + p.model)}" loading="lazy" />`
      : `<div style="color:#94a3b8;font-family:var(--font-mono);font-size:0.85rem;text-align:center;padding:1rem;">💻 ${escapeHtml(p.brand)}<br/>${escapeHtml(p.model)}</div>`;

    return `
      <article class="product-card" data-product-id="${escapeHtml(p.id)}" style="--card-i:${Math.min(idx, 8)}">
        <div class="product-card-media">
          ${mediaHtml}
          <div class="card-badges-top">
            <span class="badge ${condClass}">${escapeHtml((p.condition || 'New').toUpperCase())}</span>
            <div style="display:flex;gap:0.3rem;flex-wrap:wrap;justify-content:flex-end;">
              ${p.featured ? '<span class="badge badge-featured">FEATURED</span>' : ''}
              ${extraBadge}
            </div>
          </div>
        </div>
        <div class="product-brand-line">
          <span>${String(idx + 1).padStart(2, '0')} &bull; ${escapeHtml(p.brand)}</span>
          ${getStockBadge(p.stock)}
        </div>
        <h3 class="product-title">${escapeHtml(p.model)}</h3>
        <div class="spec-chips">
          <span class="spec-chip">${escapeHtml(p.processor)}</span>
          <span class="spec-chip">${escapeHtml(p.ram)}</span>
          <span class="spec-chip">${escapeHtml(p.storage)}</span>
          <span class="spec-chip">${escapeHtml(p.graphics)}</span>
          <span class="spec-chip">${escapeHtml(p.display)}</span>
          <span class="spec-chip">${escapeHtml(p.os)}</span>
        </div>
        <div class="product-meta-row">
          <span>🛡️ ${escapeHtml(p.warranty)}</span>
        </div>
        <div class="product-price-row">
          <div class="product-price">${formatINR(p.sellingPrice)}</div>
          <small class="muted-text">Incl. store check</small>
        </div>
        <div class="product-card-actions">
          <button type="button" class="btn btn-sm view-detail-btn" data-id="${escapeHtml(p.id)}">Inspect ↗</button>
          <a href="tel:+919595933909" class="btn btn-outline-dark btn-sm" title="Call +91 9595933909" aria-label="Call store about ${escapeHtml(p.model)}">📞</a>
          <a href="https://wa.me/${STORE_WA_NUMBER}?text=${waText}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm" title="WhatsApp inquiry" aria-label="WhatsApp about ${escapeHtml(p.model)}">💬</a>
        </div>
      </article>
    `;
  }

  function renderShowcase() {
    ObjectURLs.revokeScope('showcase');
    populateShowcaseFilterOptions();

    const totalModels = state.products.length;
    const readyUnits = state.products.reduce((acc, p) => acc + (Number(p.stock) || 0), 0);
    document.getElementById('heroTotalModels').textContent = String(totalModels);
    document.getElementById('heroReadyUnits').textContent = String(readyUnits);

    const hasDemo = state.products.some((p) => p.isDemo);
    document.getElementById('clearDemoDataHomeBtn').hidden = !hasDemo;

    const q = document.getElementById('showcaseSearch').value.trim().toLowerCase();
    const fBrand = document.getElementById('filterBrand').value;
    const fProc = document.getElementById('filterProcessor').value;
    const fRam = document.getElementById('filterRam').value;
    const fStorage = document.getElementById('filterStorage').value;
    const minP = Number(document.getElementById('filterMinPrice').value) || 0;
    const maxP = Number(document.getElementById('filterMaxPrice').value) || Infinity;

    const isFiltered = Boolean(q || fBrand || fProc || fRam || fStorage || minP > 0 || maxP < Infinity);

    const filtered = state.products.filter((p) => {
      if (fBrand && p.brand !== fBrand) return false;
      if (fProc && p.processor !== fProc) return false;
      if (fRam && p.ram !== fRam) return false;
      if (fStorage && p.storage !== fStorage) return false;
      if (p.sellingPrice < minP || p.sellingPrice > maxP) return false;
      if (q) {
        const hay = [p.brand, p.model, p.processor, p.ram, p.storage, p.graphics, p.display, p.os, p.condition, p.description]
          .join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    document.getElementById('showcaseResultCount').textContent =
      `${filtered.length} of ${state.products.length} laptop${state.products.length === 1 ? '' : 's'} shown`;

    const filteredSec = document.getElementById('showcaseFilteredSection');
    const filteredGrid = document.getElementById('showcaseFilteredGrid');
    const featuredSec = document.getElementById('showcaseFeaturedSection');
    const latestSec = document.getElementById('showcaseLatestSection');
    const bestSec = document.getElementById('showcaseBestSection');

    if (isFiltered) {
      filteredSec.hidden = false;
      featuredSec.hidden = true;
      latestSec.hidden = true;
      bestSec.hidden = true;
      filteredGrid.innerHTML = filtered.length
        ? filtered.map((p, idx) => renderProductCardHTML(p, '', idx)).join('')
        : `<div class="empty-state" style="grid-column:1/-1;"><div class="empty-state-icon">🔍</div><p>No laptops match your active filters.</p></div>`;
    } else {
      filteredSec.hidden = true;
      featuredSec.hidden = false;
      latestSec.hidden = false;
      bestSec.hidden = false;

      // Featured
      const featured = state.products.filter((p) => p.featured);
      document.getElementById('showcaseFeaturedGrid').innerHTML = featured.length
        ? featured.map((p, idx) => renderProductCardHTML(p, '', idx)).join('')
        : `<div class="empty-state" style="grid-column:1/-1;"><p>No featured laptops marked yet.</p></div>`;

      // Latest Arrivals
      const latest = [...state.products].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      document.getElementById('showcaseLatestGrid').innerHTML = latest.length
        ? latest.map((p, idx) => renderProductCardHTML(p, '', idx)).join('')
        : `<div class="empty-state" style="grid-column:1/-1;"><p>No laptops in catalog yet.</p></div>`;

      // Best-Selling Laptops (computed from sales data)
      const soldCounts = new Map();
      for (const s of state.sales) {
        for (const item of (s.items || [])) {
          soldCounts.set(item.productId, (soldCounts.get(item.productId) || 0) + (Number(item.qty) || 0));
        }
      }
      const bestSelling = [...state.products]
        .filter((p) => (soldCounts.get(p.id) || 0) > 0)
        .sort((a, b) => (soldCounts.get(b.id) || 0) - (soldCounts.get(a.id) || 0))
        .slice(0, 6);

      document.getElementById('showcaseBestGrid').innerHTML = bestSelling.length
        ? bestSelling.map((p, idx) => renderProductCardHTML(p, `<span class="badge badge-in-stock">${soldCounts.get(p.id)} Sold</span>`, idx)).join('')
        : `<div class="empty-state" style="grid-column:1/-1;"><div class="empty-state-icon">📈</div><p>Best-sellers will appear automatically here once store sales are recorded.</p></div>`;
    }

    observeProductCards();
  }

  function openProductDetailModal(productId) {
    const p = state.products.find((x) => x.id === productId);
    if (!p) return;
    ObjectURLs.revokeScope('detailModal');

    const mediaList = state.mediaByProduct.get(p.id) || [];
    const mediaUrls = mediaList.map((m) => ({
      ...m,
      url: ObjectURLs.create('detailModal', m.blob),
      thumbUrl: m.thumbBlob ? ObjectURLs.create('detailModal', m.thumbBlob) : null
    }));

    const waText = encodeURIComponent(
      `Hi MAX COMPUTER, I would like to buy / inquire about ${p.brand} ${p.model} (${p.processor}, ${p.ram}, ${p.storage}) priced at ${formatINR(p.sellingPrice)}.`
    );

    const firstMedia = mediaUrls[0];
    const renderMainStage = (item) => {
      if (!item) {
        return `<div style="color:#94a3b8;text-align:center;padding:2rem;font-family:var(--font-display);">💻 ${escapeHtml(p.brand)} ${escapeHtml(p.model)}</div>`;
      }
      if (item.kind === 'video') {
        return `<video src="${item.url}" controls playsinline></video>`;
      }
      return `<img src="${item.url}" alt="${escapeHtml(p.brand + ' ' + p.model)}" />`;
    };

    document.getElementById('detailModalTitle').textContent = `${p.brand} ${p.model}`;
    document.getElementById('productDetailBody').innerHTML = `
      <div class="detail-layout">
        <div>
          <div id="detailMainStage" class="detail-main-stage">${renderMainStage(firstMedia)}</div>
          <div class="detail-thumbs" id="detailThumbsRow">
            ${mediaUrls.map((m, idx) => `
              <button type="button" class="detail-thumb-btn ${idx === 0 ? 'active' : ''}" data-media-idx="${idx}" aria-label="View media ${idx + 1}">
                ${m.kind === 'video'
                  ? '<span style="color:#22d3ee;font-size:1.2rem;">🎬</span>'
                  : `<img src="${m.thumbUrl || m.url}" alt="Thumbnail ${idx + 1}" />`}
              </button>
            `).join('')}
          </div>
        </div>
        <div>
          <div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;margin-bottom:0.65rem;">
            <span class="badge ${p.condition === 'Used' ? 'badge-used' : 'badge-new'}">${escapeHtml(p.condition)}</span>
            ${getStockBadge(p.stock)}
            ${p.featured ? '<span class="badge badge-featured">FEATURED</span>' : ''}
          </div>
          <div class="product-price" style="font-size:1.75rem;margin-bottom:0.5rem;">${formatINR(p.sellingPrice)}</div>
          <p class="muted-text" style="margin-top:0;">${escapeHtml(p.description || 'Verified laptop checked by MAX COMPUTER engineers.')}</p>
          <table class="spec-table">
            <tr><th>Brand</th><td>${escapeHtml(p.brand)}</td></tr>
            <tr><th>Model</th><td>${escapeHtml(p.model)}</td></tr>
            <tr><th>Processor</th><td>${escapeHtml(p.processor)}</td></tr>
            <tr><th>RAM</th><td>${escapeHtml(p.ram)}</td></tr>
            <tr><th>Storage</th><td>${escapeHtml(p.storage)}</td></tr>
            <tr><th>Graphics</th><td>${escapeHtml(p.graphics)}</td></tr>
            <tr><th>Display</th><td>${escapeHtml(p.display)}</td></tr>
            <tr><th>Operating System</th><td>${escapeHtml(p.os)}</td></tr>
            <tr><th>Warranty</th><td>${escapeHtml(p.warranty)}</td></tr>
            <tr><th>HSN Code</th><td>${escapeHtml(p.hsnCode || '8471')}</td></tr>
          </table>
          <div class="btn-row" style="margin-top:1rem;">
            <a href="tel:+919595933909" class="btn btn-glow">📞 ${STORE_PHONE}</a>
            <a href="tel:+918329606757" class="btn btn-outline-dark">📞 ${STORE_PHONE_ALT}</a>
            <a href="https://wa.me/${STORE_WA_NUMBER}?text=${waText}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp">💬 WhatsApp Inquiry</a>
          </div>
        </div>
      </div>
    `;

    document.querySelectorAll('#detailThumbsRow .detail-thumb-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.mediaIdx);
        document.querySelectorAll('#detailThumbsRow .detail-thumb-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('detailMainStage').innerHTML = renderMainStage(mediaUrls[idx]);
      });
    });

    openModal('productDetailModal');
  }

  // ------------------------------------------------------------------------
  // 2. ADMIN DASHBOARD & CHARTS
  // ------------------------------------------------------------------------
  function animateCounter(el, targetVal, formatter) {
    if (!el) return;
    const duration = 420;
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = formatter(targetVal * eased);
      if (t < 1) requestAnimationFrame(step);
      else el.textContent = formatter(targetVal);
    };
    requestAnimationFrame(step);
  }

  function destroyChart(key) {
    if (state.charts[key]) {
      state.charts[key].destroy();
      delete state.charts[key];
    }
  }

  function renderDashboard() {
    const m = computeMetrics();
    document.getElementById('kpiProducts').textContent = `${m.totalProducts}/${MAX_PRODUCTS}`;
    animateCounter(document.getElementById('kpiStockUnits'), m.totalStockUnits, (v) => String(Math.round(v)));
    animateCounter(document.getElementById('kpiPurchases'), m.totalPurchasesAmount, formatINR);
    document.getElementById('kpiPurchasesCount').textContent = `${state.purchases.length} purchase bill${state.purchases.length === 1 ? '' : 's'}`;
    animateCounter(document.getElementById('kpiSales'), m.totalSalesAmount, formatINR);
    document.getElementById('kpiSalesCount').textContent = `${state.sales.length} sales invoice${state.sales.length === 1 ? '' : 's'}`;
    animateCounter(document.getElementById('kpiRevenue'), m.revenueReceived, formatINR);
    document.getElementById('kpiPendingReceivables').textContent = `Pending receivables: ${formatINR(m.pendingReceivables)}`;
    animateCounter(document.getElementById('kpiExpenses'), m.expensesTotal, formatINR);
    document.getElementById('kpiExpensesSub').textContent = `Purchases + ${formatINR(m.totalManualExpenses)} manual`;
    animateCounter(document.getElementById('kpiGrossProfit'), m.grossProfit, formatINR);
    animateCounter(document.getElementById('kpiNetProfit'), m.netEstimatedProfit, formatINR);
    animateCounter(document.getElementById('kpiTodaySales'), m.todaySales, formatINR);
    document.getElementById('kpiTodaySalesDate').textContent = formatDateDDMMYYYY(todayISO());
    animateCounter(document.getElementById('kpiMonthSales'), m.monthlySales, formatINR);

    document.getElementById('dashThresholdVal').textContent = String(m.threshold);

    const banner = document.getElementById('dashboardLowStockBanner');
    if (m.lowStockProducts.length > 0) {
      banner.hidden = false;
      banner.innerHTML = `<span>⚠️ <strong>Low-Stock Alert:</strong> ${m.lowStockProducts.length} laptop model(s) are at or below ${m.threshold} units.</span>
        <button type="button" class="btn btn-sm btn-outline-dark" data-goto="stock">Review Stock</button>`;
    } else {
      banner.hidden = true;
    }

    // Low-stock list
    const lowListEl = document.getElementById('dashLowStockList');
    lowListEl.innerHTML = m.lowStockProducts.length
      ? m.lowStockProducts.map((p) => `
          <div class="compact-list-item">
            <span><strong>${escapeHtml(p.brand)} ${escapeHtml(p.model)}</strong></span>
            ${getStockBadge(p.stock)}
          </div>
        `).join('')
      : '<p class="muted-text">All products are comfortably stocked.</p>';

    // Manual expenses list
    const expListEl = document.getElementById('dashManualExpensesList');
    expListEl.innerHTML = state.expenses.length
      ? state.expenses.slice(0, 5).map((e) => `
          <div class="compact-list-item">
            <div>
              <strong>${escapeHtml(e.category)}</strong>
              <div class="muted-text" style="font-size:0.76rem;">${formatDateDDMMYYYY(e.date)}${e.note ? ' • ' + escapeHtml(e.note) : ''}</div>
            </div>
            <strong>${formatINR(e.amount)}</strong>
          </div>
        `).join('')
      : '<p class="muted-text">No manual expenses added (rent, transport, etc.).</p>';

    // Recent Transactions (Sales + Purchases combined)
    const txs = [
      ...state.sales.map((s) => ({
        date: s.saleDate,
        createdAt: s.createdAt,
        type: 'Sale',
        ref: s.invoiceNumber,
        party: s.customerName,
        summary: (s.items || []).map((i) => `${i.productName} ×${i.qty}`).join(', '),
        amount: s.grandTotal,
        status: s.paymentStatus
      })),
      ...state.purchases.map((p) => ({
        date: p.purchaseDate,
        createdAt: p.createdAt,
        type: 'Purchase',
        ref: p.invoiceNumber,
        party: p.supplierName,
        summary: `${p.productName} ×${p.qty}`,
        amount: p.totalAmount,
        status: p.paymentStatus
      }))
    ].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 12);

    document.getElementById('dashRecentTxBody').innerHTML = txs.length
      ? txs.map((t) => `
          <tr>
            <td>${formatDateDDMMYYYY(t.date)}</td>
            <td><span class="badge ${t.type === 'Sale' ? 'badge-in-stock' : 'badge-used'}">${t.type}</span></td>
            <td><code>${escapeHtml(t.ref)}</code></td>
            <td>${escapeHtml(t.party)}</td>
            <td>${escapeHtml(t.summary)}</td>
            <td><strong>${formatINR(t.amount)}</strong></td>
            <td>${escapeHtml(t.status)}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="7" class="muted-text" style="text-align:center;">No transactions recorded yet.</td></tr>';

    renderDashboardCharts(m);
  }

  function renderDashboardCharts(m) {
    if (typeof window.Chart === 'undefined') return;

    // 1. Monthly Sales vs Purchases (Last 6 months)
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    const salesMonthly = months.map((ym) => state.sales.filter((s) => (s.saleDate || '').startsWith(ym)).reduce((a, s) => a + s.grandTotal, 0));
    const purMonthly = months.map((ym) => state.purchases.filter((p) => (p.purchaseDate || '').startsWith(ym)).reduce((a, p) => a + p.totalAmount, 0));

    destroyChart('salesVsPurchases');
    state.charts.salesVsPurchases = new window.Chart(document.getElementById('chartSalesVsPurchases'), {
      type: 'bar',
      data: {
        labels: months.map((ym) => `${ym.slice(5)}/${ym.slice(0, 4)}`),
        datasets: [
          { label: 'Sales (₹)', data: salesMonthly, backgroundColor: '#2563ff', borderRadius: 6 },
          { label: 'Purchases (₹)', data: purMonthly, backgroundColor: '#a855f7', borderRadius: 6 }
        ]
      },
      options: { responsive: true, maintainAspectRatio: false }
    });

    // 2. Revenue vs Expenses vs Profit
    destroyChart('revExpProfit');
    state.charts.revExpProfit = new window.Chart(document.getElementById('chartRevExpProfit'), {
      type: 'bar',
      data: {
        labels: ['Revenue Received', 'Expenses', 'Gross Profit', 'Net Profit'],
        datasets: [{
          label: 'INR (₹)',
          data: [m.revenueReceived, m.expensesTotal, m.grossProfit, m.netEstimatedProfit],
          backgroundColor: ['#2563ff', '#ec4899', '#8b5cf6', '#22d3ee'],
          borderRadius: 6
        }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
    });

    // 3. Stock by Brand (Doughnut)
    const brandMap = new Map();
    for (const p of state.products) {
      brandMap.set(p.brand, (brandMap.get(p.brand) || 0) + (Number(p.stock) || 0));
    }
    destroyChart('stockByBrand');
    state.charts.stockByBrand = new window.Chart(document.getElementById('chartStockByBrand'), {
      type: 'doughnut',
      data: {
        labels: [...brandMap.keys()],
        datasets: [{
          data: [...brandMap.values()],
          backgroundColor: ['#8b5cf6', '#2563ff', '#22d3ee', '#ec4899', '#10b981', '#f59e0b', '#6366f1']
        }]
      },
      options: { responsive: true, maintainAspectRatio: false }
    });

    // 4. Top Selling Models
    const modelSales = new Map();
    for (const s of state.sales) {
      for (const item of (s.items || [])) {
        modelSales.set(item.productName, (modelSales.get(item.productName) || 0) + item.qty);
      }
    }
    const sortedModels = [...modelSales.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    destroyChart('topModels');
    state.charts.topModels = new window.Chart(document.getElementById('chartTopModels'), {
      type: 'bar',
      data: {
        labels: sortedModels.length ? sortedModels.map((x) => x[0]) : ['No Sales Yet'],
        datasets: [{
          label: 'Units Sold',
          data: sortedModels.length ? sortedModels.map((x) => x[1]) : [0],
          backgroundColor: '#22d3ee',
          borderRadius: 6
        }]
      },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false }
    });
  }

  // ------------------------------------------------------------------------
  // 3. PRODUCTS MANAGEMENT (25-Product Hard Limit + Media Blobs)
  // ------------------------------------------------------------------------
  function renderProductsAdmin() {
    ObjectURLs.revokeScope('adminProducts');
    const count = state.products.length;
    const atLimit = count >= MAX_PRODUCTS;

    document.getElementById('productCountDisplay').textContent = `${count}/${MAX_PRODUCTS}`;
    const bar = document.getElementById('productCountBar');
    bar.style.width = `${Math.min(100, Math.round((count / MAX_PRODUCTS) * 100))}%`;
    bar.classList.toggle('full', atLimit);

    document.getElementById('addProductBtn').disabled = atLimit;
    document.getElementById('productLimitWarning').hidden = !atLimit;

    const q = document.getElementById('adminProductSearch').value.trim().toLowerCase();
    const list = state.products.filter((p) => {
      if (!q) return true;
      return `${p.brand} ${p.model} ${p.processor} ${p.ram} ${p.storage} ${p.condition}`.toLowerCase().includes(q);
    });

    const tbody = document.getElementById('adminProductsBody');
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="muted-text" style="text-align:center;">No matching products found.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map((p) => {
      const mediaList = state.mediaByProduct.get(p.id) || [];
      const firstImg = mediaList.find((m) => m.kind === 'image');
      const thumbUrl = firstImg ? ObjectURLs.create('adminProducts', firstImg.thumbBlob || firstImg.blob) : '';
      return `
        <tr>
          <td>${thumbUrl ? `<img class="table-thumb" src="${thumbUrl}" alt="" />` : '<span class="table-thumb" style="display:inline-flex;align-items:center;justify-content:center;color:#fff;">💻</span>'}</td>
          <td>
            <strong>${escapeHtml(p.brand)} ${escapeHtml(p.model)}</strong>
            <div class="muted-text" style="font-size:0.75rem;">${mediaList.length} media file(s) • HSN: <code>${escapeHtml(p.hsnCode || '8471')}</code></div>
          </td>
          <td>${escapeHtml(p.processor)} • ${escapeHtml(p.ram)} • ${escapeHtml(p.storage)}</td>
          <td><span class="badge ${p.condition === 'Used' ? 'badge-used' : 'badge-new'}">${escapeHtml(p.condition)}</span></td>
          <td>${formatINR(p.purchasePrice)}</td>
          <td><strong>${formatINR(p.sellingPrice)}</strong></td>
          <td>${getStockBadge(p.stock)}</td>
          <td>${p.featured ? '⭐ Yes' : 'No'}</td>
          <td>
            <div class="table-actions">
              <button type="button" class="btn btn-outline-dark btn-sm edit-prod-btn" data-id="${escapeHtml(p.id)}">Edit</button>
              <button type="button" class="btn btn-danger-outline btn-sm del-prod-btn" data-id="${escapeHtml(p.id)}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function renderStagedMediaPreview() {
    ObjectURLs.revokeScope('productForm');
    const container = document.getElementById('prodMediaPreview');
    if (!state.editingProductMedia.length) {
      container.innerHTML = '<p class="muted-text" style="grid-column:1/-1;margin:0;">No photos or videos attached yet.</p>';
      return;
    }
    container.innerHTML = state.editingProductMedia.map((m, idx) => {
      const url = ObjectURLs.create('productForm', m.thumbBlob || m.blob);
      return `
        <div class="media-preview-item">
          ${m.kind === 'video'
            ? `<video src="${ObjectURLs.create('productForm', m.blob)}" muted></video>`
            : `<img src="${url}" alt="Upload preview ${idx + 1}" />`}
          <button type="button" class="media-remove-btn" data-idx="${idx}" aria-label="Remove media">×</button>
        </div>
      `;
    }).join('');
  }

  function openProductFormModal(productId = null) {
    if (!productId && state.products.length >= MAX_PRODUCTS) {
      showToast('Maximum limit of 25 laptop products reached.', 'error');
      return;
    }
    const form = document.getElementById('productForm');
    form.reset();
    document.querySelectorAll('#productForm .inline-error').forEach((e) => { e.textContent = ''; });
    document.getElementById('productFormGlobalError').hidden = true;
    document.getElementById('prodMediaError').hidden = true;

    if (productId) {
      const p = state.products.find((x) => x.id === productId);
      if (!p) return;
      document.getElementById('productFormTitle').textContent = `Edit Laptop – ${p.brand} ${p.model}`;
      document.getElementById('prodId').value = p.id;
      document.getElementById('prodBrand').value = p.brand;
      document.getElementById('prodModel').value = p.model;
      document.getElementById('prodProcessor').value = p.processor;
      document.getElementById('prodRam').value = p.ram;
      document.getElementById('prodStorage').value = p.storage;
      document.getElementById('prodGraphics').value = p.graphics;
      document.getElementById('prodDisplay').value = p.display;
      document.getElementById('prodOs').value = p.os;
      document.getElementById('prodCondition').value = p.condition;
      document.getElementById('prodWarranty').value = p.warranty;
      document.getElementById('prodHsnCode').value = p.hsnCode || '8471';
      document.getElementById('prodPurchasePrice').value = p.purchasePrice;
      document.getElementById('prodSellingPrice').value = p.sellingPrice;
      document.getElementById('prodStock').value = p.stock;
      document.getElementById('prodFeatured').checked = Boolean(p.featured);
      document.getElementById('prodDescription').value = p.description || '';
      state.editingProductMedia = [...(state.mediaByProduct.get(p.id) || [])];
    } else {
      document.getElementById('productFormTitle').textContent = 'Add Laptop Product';
      document.getElementById('prodId').value = '';
      document.getElementById('prodHsnCode').value = '8471';
      document.getElementById('prodStock').value = 1;
      state.editingProductMedia = [];
    }
    renderStagedMediaPreview();
    openModal('productFormModal');
  }

  // ------------------------------------------------------------------------
  // 4. PURCHASES MANAGEMENT
  // ------------------------------------------------------------------------
  function renderPurchasesView() {
    const supFilter = document.getElementById('purchaseSupplierFilter');
    const prevSup = supFilter.value;
    supFilter.innerHTML = '<option value="">All Suppliers</option>' +
      state.suppliers.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('');
    if (prevSup) supFilter.value = prevSup;

    const q = document.getElementById('purchaseSearch').value.trim().toLowerCase();
    const fSup = supFilter.value;
    const fStatus = document.getElementById('purchaseStatusFilter').value;
    const dFrom = document.getElementById('purchaseDateFrom').value;
    const dTo = document.getElementById('purchaseDateTo').value;

    const list = state.purchases.filter((p) => {
      if (fSup && p.supplierId !== fSup) return false;
      if (fStatus && p.paymentStatus !== fStatus) return false;
      if (dFrom && p.purchaseDate < dFrom) return false;
      if (dTo && p.purchaseDate > dTo) return false;
      if (q && !`${p.invoiceNumber} ${p.supplierName} ${p.productName}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const tbody = document.getElementById('purchasesTableBody');
    tbody.innerHTML = list.length
      ? list.map((p) => `
          <tr>
            <td>${formatDateDDMMYYYY(p.purchaseDate)}</td>
            <td><code>${escapeHtml(p.invoiceNumber)}</code></td>
            <td>${escapeHtml(p.supplierName)}</td>
            <td>${escapeHtml(p.productName)}</td>
            <td>${p.qty}</td>
            <td>${formatINR(p.unitPrice)}</td>
            <td><strong>${formatINR(p.totalAmount)}</strong></td>
            <td>${formatINR(p.amountPaid)} <span class="badge ${p.paymentStatus === 'Paid' ? 'badge-in-stock' : p.paymentStatus === 'Partial' ? 'badge-low-stock' : 'badge-out-stock'}">${escapeHtml(p.paymentStatus)}</span></td>
            <td>
              <div class="table-actions">
                <button type="button" class="btn btn-outline-dark btn-sm edit-pur-btn" data-id="${escapeHtml(p.id)}">Edit</button>
                <button type="button" class="btn btn-danger-outline btn-sm del-pur-btn" data-id="${escapeHtml(p.id)}">Delete</button>
              </div>
            </td>
          </tr>
        `).join('')
      : '<tr><td colspan="9" class="muted-text" style="text-align:center;">No purchases match the filters.</td></tr>';
  }

  function openPurchaseModal(purchaseId = null) {
    if (!state.products.length) {
      showToast('Please add at least one laptop product first before recording a purchase.', 'warning');
      return;
    }
    const form = document.getElementById('purchaseForm');
    form.reset();
    document.getElementById('purchaseFormError').hidden = true;

    const supSel = document.getElementById('purSupplierSelect');
    supSel.innerHTML = '<option value="">-- Create New Supplier --</option>' +
      state.suppliers.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${escapeHtml(s.phone)})</option>`).join('');

    const prodSel = document.getElementById('purProductSelect');
    prodSel.innerHTML = state.products.map((p) =>
      `<option value="${escapeHtml(p.id)}">${escapeHtml(p.brand)} ${escapeHtml(p.model)} (${escapeHtml(p.ram)} / ${escapeHtml(p.storage)})</option>`
    ).join('');

    if (purchaseId) {
      const pur = state.purchases.find((x) => x.id === purchaseId);
      if (!pur) return;
      document.getElementById('purchaseFormTitle').textContent = `Edit Purchase – ${pur.invoiceNumber}`;
      document.getElementById('purId').value = pur.id;
      supSel.value = pur.supplierId || '';
      document.getElementById('purSupplierName').value = pur.supplierName;
      document.getElementById('purSupplierContact').value = pur.supplierContact;
      document.getElementById('purDate').value = pur.purchaseDate;
      prodSel.value = pur.productId;
      document.getElementById('purInvoiceNumber').value = pur.invoiceNumber;
      document.getElementById('purQty').value = pur.qty;
      document.getElementById('purUnitPrice').value = pur.unitPrice;
      document.getElementById('purPaymentMethod').value = pur.paymentMethod;
      document.getElementById('purPaymentStatus').value = pur.paymentStatus;
      document.getElementById('purAmountPaid').value = pur.amountPaid || 0;
    } else {
      document.getElementById('purchaseFormTitle').textContent = 'Add Laptop Purchase';
      document.getElementById('purId').value = '';
      document.getElementById('purDate').value = todayISO();
      const firstProd = state.products[0];
      if (firstProd) document.getElementById('purUnitPrice').value = firstProd.purchasePrice || 0;
    }

    syncPurchaseCalculations();
    openModal('purchaseFormModal');
  }

  function syncPurchaseCalculations() {
    const qty = Number(document.getElementById('purQty').value) || 0;
    const unit = Number(document.getElementById('purUnitPrice').value) || 0;
    document.getElementById('purTotalAmount').value = formatINR(qty * unit);
    const status = document.getElementById('purPaymentStatus').value;
    document.getElementById('purAmountPaidWrap').hidden = status !== 'Partial';
  }

  // ------------------------------------------------------------------------
  // 5. STOCK MANAGEMENT
  // ------------------------------------------------------------------------
  function renderStockView() {
    const threshold = Number(state.settings.lowStockThreshold) || 3;
    const totalUnits = state.products.reduce((a, p) => a + (Number(p.stock) || 0), 0);
    const costValue = state.products.reduce((a, p) => a + (Number(p.stock) || 0) * (Number(p.purchasePrice) || 0), 0);
    const sellValue = state.products.reduce((a, p) => a + (Number(p.stock) || 0) * (Number(p.sellingPrice) || 0), 0);

    document.getElementById('stockTotalUnits').textContent = String(totalUnits);
    document.getElementById('stockCostValue').textContent = formatINR(costValue);
    document.getElementById('stockSellValue').textContent = formatINR(sellValue);

    const lowOrOut = state.products.filter((p) => p.stock <= threshold);
    const banner = document.getElementById('stockAlertBanner');
    if (lowOrOut.length) {
      banner.hidden = false;
      banner.innerHTML = `<span>⚠️ <strong>Attention:</strong> ${lowOrOut.length} product(s) are Low Stock or Out of Stock (threshold ≤ ${threshold} units).</span>`;
    } else {
      banner.hidden = true;
    }

    document.getElementById('stockInventoryBody').innerHTML = state.products.length
      ? state.products.map((p) => `
          <tr>
            <td>${escapeHtml(p.brand)}</td>
            <td><strong>${escapeHtml(p.model)}</strong></td>
            <td><strong>${p.stock}</strong></td>
            <td>${getStockBadge(p.stock)}</td>
            <td>${formatINR(p.stock * p.purchasePrice)}</td>
            <td>${formatINR(p.stock * p.sellingPrice)}</td>
            <td><button type="button" class="btn btn-outline-dark btn-sm prod-history-btn" data-id="${escapeHtml(p.id)}">View History</button></td>
          </tr>
        `).join('')
      : '<tr><td colspan="7" class="muted-text" style="text-align:center;">No products in inventory.</td></tr>';

    const dirFilter = document.getElementById('stockMovementTypeFilter').value;
    const moves = state.stockMovements.filter((m) => !dirFilter || m.type === dirFilter);
    document.getElementById('stockMovementsBody').innerHTML = moves.length
      ? moves.map((m) => `
          <tr>
            <td>${formatDateDDMMYYYY(m.date)}</td>
            <td><span class="badge ${m.type === 'in' ? 'badge-in-stock' : 'badge-out-stock'}">${m.type === 'in' ? 'Stock In (+)' : 'Stock Out (−)'}</span></td>
            <td>${escapeHtml(m.productName)}</td>
            <td><strong>${m.type === 'in' ? '+' : '−'}${m.qty}</strong></td>
            <td>${escapeHtml(m.reason)} ${m.refNumber ? `<code>${escapeHtml(m.refNumber)}</code>` : ''}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="5" class="muted-text" style="text-align:center;">No stock movements recorded yet.</td></tr>';
  }

  function showProductHistoryModal(productId) {
    const p = state.products.find((x) => x.id === productId);
    const purList = state.purchases.filter((x) => x.productId === productId);
    const saleList = state.sales.filter((s) => (s.items || []).some((i) => i.productId === productId));

    document.getElementById('infoModalTitle').textContent = `History – ${p ? p.brand + ' ' + p.model : 'Product'}`;
    document.getElementById('infoModalBody').innerHTML = `
      <h4>Purchase History (${purList.length})</h4>
      ${purList.length ? `<ul class="compact-list">${purList.map((x) =>
        `<li class="compact-list-item"><span>${formatDateDDMMYYYY(x.purchaseDate)} • <code>${escapeHtml(x.invoiceNumber)}</code> • ${escapeHtml(x.supplierName)}</span><strong>+${x.qty} @ ${formatINR(x.unitPrice)}</strong></li>`
      ).join('')}</ul>` : '<p class="muted-text">No purchases recorded for this model.</p>'}
      <hr class="divider" />
      <h4>Sales History (${saleList.length})</h4>
      ${saleList.length ? `<ul class="compact-list">${saleList.map((s) => {
        const line = s.items.find((i) => i.productId === productId);
        return `<li class="compact-list-item"><span>${formatDateDDMMYYYY(s.saleDate)} • <code>${escapeHtml(s.invoiceNumber)}</code> • ${escapeHtml(s.customerName)}</span><strong>−${line ? line.qty : 0} @ ${formatINR(line ? line.unitPrice : 0)}</strong></li>`;
      }).join('')}</ul>` : '<p class="muted-text">No sales recorded for this model.</p>'}
    `;
    openModal('infoModal');
  }

  // ------------------------------------------------------------------------
  // 6. SALES MANAGEMENT (Multi-Item Cart POS)
  // ------------------------------------------------------------------------
  function renderSalesView() {
    const available = state.products.filter((p) => p.stock > 0);
    const prodSel = document.getElementById('saleProductSelect');
    prodSel.innerHTML = available.length
      ? '<option value="">Select available laptop...</option>' + available.map((p) =>
          `<option value="${escapeHtml(p.id)}">${escapeHtml(p.brand)} ${escapeHtml(p.model)} — ${formatINR(p.sellingPrice)} (Stock: ${p.stock})</option>`
        ).join('')
      : '<option value="">No laptops with stock > 0 available</option>';

    const custSel = document.getElementById('saleExistingCustomer');
    custSel.innerHTML = '<option value="">-- New / Enter Manually --</option>' +
      state.customers.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${escapeHtml(c.phone)})</option>`).join('');

    if (!document.getElementById('saleDate').value) {
      document.getElementById('saleDate').value = todayISO();
    }

    renderSaleCart();
  }

  function renderSaleCart() {
    const tbody = document.getElementById('saleCartBody');
    let totalUnits = 0;
    let grandTotal = 0;

    if (!state.saleCart.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="muted-text" style="text-align:center;">Cart is empty. Select a laptop above to add.</td></tr>';
    } else {
      tbody.innerHTML = state.saleCart.map((line, idx) => {
        const lt = line.qty * line.unitPrice;
        totalUnits += line.qty;
        grandTotal += lt;
        return `
          <tr>
            <td><strong>${escapeHtml(line.productName)}</strong></td>
            <td><code>${escapeHtml(line.hsnCode || '8471')}</code></td>
            <td>${escapeHtml(line.serialNumber || '-')}</td>
            <td>${line.qty}</td>
            <td>${formatINR(line.unitPrice)}</td>
            <td><strong>${formatINR(lt)}</strong></td>
            <td><button type="button" class="btn btn-danger-outline btn-sm remove-cart-btn" data-idx="${idx}">Remove</button></td>
          </tr>
        `;
      }).join('');
    }

    document.getElementById('saleCartItemCount').textContent = String(state.saleCart.length);
    document.getElementById('saleCartUnitCount').textContent = String(totalUnits);
    document.getElementById('saleGrandTotal').textContent = formatINR(grandTotal);
  }

  // ------------------------------------------------------------------------
  // 7. BILLING & INVOICE GENERATION (Print, PDF, WhatsApp)
  // ------------------------------------------------------------------------
  function getInvoiceHsnSummary(inv) {
    const codes = [...new Set((inv.items || []).map((i) => (i.hsnCode || '8471').trim()).filter(Boolean))];
    return codes.length ? codes.join(', ') : '8471';
  }

  function renderInvoicesView() {
    const q = document.getElementById('invoiceSearch').value.trim().toLowerCase();
    const fStatus = document.getElementById('invoiceStatusFilter').value;
    const fMethod = document.getElementById('invoiceMethodFilter').value;

    const list = state.invoices.filter((inv) => {
      if (fStatus && inv.paymentStatus !== fStatus) return false;
      if (fMethod && inv.paymentMethod !== fMethod) return false;
      if (q) {
        const itemNames = (inv.items || []).map((i) => `${i.productName} ${i.hsnCode || '8471'}`).join(' ');
        const hay = `${inv.invoiceNumber} ${inv.customerName} ${inv.customerPhone} ${itemNames} ${formatDateDDMMYYYY(inv.invoiceDate)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    document.getElementById('invoicesTableBody').innerHTML = list.length
      ? list.map((inv) => `
          <tr>
            <td><code>${escapeHtml(inv.invoiceNumber)}</code></td>
            <td>${formatDateDDMMYYYY(inv.invoiceDate)}</td>
            <td><strong>${escapeHtml(inv.customerName)}</strong><div class="muted-text" style="font-size:0.76rem;">${escapeHtml(inv.customerPhone)}</div></td>
            <td>${escapeHtml((inv.items || []).map((i) => `${i.productName} ×${i.qty}`).join(', '))}</td>
            <td><code>${escapeHtml(getInvoiceHsnSummary(inv))}</code></td>
            <td><strong>${formatINR(inv.grandTotal)}</strong></td>
            <td>${formatINR(inv.amountPaid)} / ${formatINR(inv.balanceDue)}</td>
            <td><span class="badge ${inv.paymentStatus === 'Paid' ? 'badge-in-stock' : inv.paymentStatus === 'Partial' ? 'badge-low-stock' : 'badge-out-stock'}">${escapeHtml(inv.paymentStatus)}</span></td>
            <td>
              <button type="button" class="btn btn-glow btn-sm open-inv-btn" data-id="${escapeHtml(inv.id)}">View / Print / PDF</button>
            </td>
          </tr>
        `).join('')
      : '<tr><td colspan="9" class="muted-text" style="text-align:center;">No invoices found.</td></tr>';
  }

  function openInvoiceModal(invoiceId) {
    const inv = state.invoices.find((i) => i.id === invoiceId);
    if (!inv) return;
    state.activeInvoiceId = invoiceId;

    const address = inv.storeAddressSnapshot || state.settings.storeAddress;
    const hsnSummary = getInvoiceHsnSummary(inv);
    document.getElementById('invoicePrintArea').innerHTML = `
      <div class="inv-header">
        <div>
          <img src="logo.png?v=20261215" alt="MAX COMPUTER" class="inv-logo-img" />
          <div>${escapeHtml(address)}</div>
          <div><strong>Contact:</strong> ${STORE_PHONE} | ${STORE_PHONE_ALT}</div>
        </div>
        <div style="text-align:right;">
          <div style="font-family:var(--font-display);font-size:1.15rem;font-weight:800;">INVOICE</div>
          <div><strong>Bill / Invoice No.:</strong> ${escapeHtml(inv.invoiceNumber)}</div>
          <div><strong>Date:</strong> ${formatDateDDMMYYYY(inv.invoiceDate)}</div>
          <div><strong>HSN Code:</strong> ${escapeHtml(hsnSummary)}</div>
        </div>
      </div>

      <div class="inv-meta-grid">
        <div>
          <strong>Billed To:</strong><br/>
          ${escapeHtml(inv.customerName)}<br/>
          Mobile: +91 ${escapeHtml(inv.customerPhone)}
        </div>
        <div>
          <strong>Payment Details:</strong><br/>
          Method: ${escapeHtml(inv.paymentMethod)}<br/>
          Status: <strong>${escapeHtml(inv.paymentStatus)}</strong>
        </div>
      </div>

      <table class="inv-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Product &amp; Specifications</th>
            <th>HSN Code</th>
            <th>Serial #</th>
            <th>Qty</th>
            <th>Unit Price</th>
            <th>Line Total</th>
          </tr>
        </thead>
        <tbody>
          ${(inv.items || []).map((item, idx) => {
            const sp = item.specs || {};
            return `
              <tr>
                <td>${idx + 1}</td>
                <td>
                  <strong>${escapeHtml(item.productName)}</strong><br/>
                  <small>${escapeHtml([sp.processor, sp.ram, sp.storage, sp.graphics, sp.display, sp.os].filter(Boolean).join(' • '))}</small><br/>
                  <small><strong>Warranty:</strong> ${escapeHtml(sp.warranty || 'As per invoice')}</small>
                </td>
                <td>${escapeHtml(item.hsnCode || '8471')}</td>
                <td>${escapeHtml(item.serialNumber || '-')}</td>
                <td>${item.qty}</td>
                <td>${formatINR(item.unitPrice)}</td>
                <td><strong>${formatINR(item.lineTotal)}</strong></td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>

      <div class="inv-totals-row">
        <div class="inv-words-box">
          <strong>Amount in Words:</strong><br/>
          ${escapeHtml(amountToIndianWords(inv.grandTotal))}
        </div>
        <div class="inv-summary-box">
          <div><span>Grand Total:</span><strong>${formatINR(inv.grandTotal)}</strong></div>
          <div><span>Amount Paid:</span><span>${formatINR(inv.amountPaid)}</span></div>
          <div><span>Balance Due:</span><strong>${formatINR(inv.balanceDue)}</strong></div>
        </div>
      </div>

      <div class="inv-footer">
        <div>
          <strong>Terms &amp; Warranty Note:</strong><br/>
          1. Goods once sold are subject to brand / store warranty terms.<br/>
          2. Physical or liquid damage voids warranty.<br/>
          <strong>Thank you for shopping at MAX COMPUTER!</strong>
        </div>
        <div class="inv-sign-box">
          <div>For MAX COMPUTER</div>
          <div class="inv-sign-line">Authorised Signatory</div>
        </div>
      </div>
    `;

    openModal('invoiceModal');
  }

  async function buildInvoicePdfBlob() {
    if (typeof window.html2canvas === 'undefined' || !window.jspdf) {
      throw new Error('PDF libraries are still loading or offline. Use Print Invoice instead.');
    }
    const element = document.getElementById('invoicePrintArea');
    const imgs = [...element.querySelectorAll('img')];
    await Promise.all(imgs.map((img) => (img.complete ? Promise.resolve() : new Promise((res) => { img.onload = res; img.onerror = res; }))));
    const canvas = await window.html2canvas(element, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
    const imgData = canvas.toDataURL('image/png');
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pdfWidth = pdf.internal.pageSize.getWidth() - 16;
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
    pdf.addImage(imgData, 'PNG', 8, 8, pdfWidth, Math.min(pdfHeight, 280));
    return pdf;
  }

  // ------------------------------------------------------------------------
  // 8. CUSTOMERS & SUPPLIERS
  // ------------------------------------------------------------------------
  function renderCustomersView() {
    const q = document.getElementById('customerSearch').value.trim().toLowerCase();
    const list = state.customers.filter((c) => !q || `${c.name} ${c.phone}`.toLowerCase().includes(q));

    document.getElementById('customersTableBody').innerHTML = list.length
      ? list.map((c) => {
          const orders = state.invoices.filter((i) => i.customerId === c.id);
          const totalSpent = orders.reduce((a, i) => a + (Number(i.grandTotal) || 0), 0);
          const lastDate = orders[0] ? formatDateDDMMYYYY(orders[0].invoiceDate) : '-';
          return `
            <tr>
              <td><strong>${escapeHtml(c.name)}</strong></td>
              <td>+91 ${escapeHtml(c.phone)}</td>
              <td>${orders.length}</td>
              <td><strong>${formatINR(totalSpent)}</strong></td>
              <td>${lastDate}</td>
              <td>
                <div class="table-actions">
                  <button type="button" class="btn btn-outline-dark btn-sm view-cust-btn" data-id="${escapeHtml(c.id)}">View Invoices</button>
                  <button type="button" class="btn btn-ghost btn-sm edit-cust-btn" data-id="${escapeHtml(c.id)}">Edit</button>
                </div>
              </td>
            </tr>
          `;
        }).join('')
      : '<tr><td colspan="6" class="muted-text" style="text-align:center;">No customers recorded yet.</td></tr>';
  }

  function renderSuppliersView() {
    const q = document.getElementById('supplierSearch').value.trim().toLowerCase();
    const list = state.suppliers.filter((s) => !q || `${s.name} ${s.phone} ${s.address}`.toLowerCase().includes(q));

    document.getElementById('suppliersTableBody').innerHTML = list.length
      ? list.map((s) => {
          const purs = state.purchases.filter((p) => p.supplierId === s.id);
          const total = purs.reduce((a, p) => a + (Number(p.totalAmount) || 0), 0);
          const paid = purs.reduce((a, p) => a + (Number(p.amountPaid) || 0), 0);
          const pending = Math.max(0, total - paid);
          return `
            <tr>
              <td><strong>${escapeHtml(s.name)}</strong></td>
              <td>${escapeHtml(s.phone)}</td>
              <td>${escapeHtml(s.address || '-')}</td>
              <td>${formatINR(total)}</td>
              <td>${formatINR(paid)}</td>
              <td><strong class="${pending > 0 ? 'text-danger' : ''}">${formatINR(pending)}</strong></td>
              <td>
                <div class="table-actions">
                  <button type="button" class="btn btn-outline-dark btn-sm view-sup-btn" data-id="${escapeHtml(s.id)}">Ledger</button>
                  ${pending > 0 ? `<button type="button" class="btn btn-glow btn-sm pay-sup-btn" data-id="${escapeHtml(s.id)}">Record Payment</button>` : ''}
                </div>
              </td>
            </tr>
          `;
        }).join('')
      : '<tr><td colspan="7" class="muted-text" style="text-align:center;">No suppliers found.</td></tr>';
  }

  // ------------------------------------------------------------------------
  // 9. STORAGE & JSON BACKUP / RESTORE
  // ------------------------------------------------------------------------
  async function refreshStorageEstimate() {
    const usageEl = document.getElementById('storageUsageText');
    const pctEl = document.getElementById('storagePercentText');
    const barEl = document.getElementById('storageProgressBar');
    const persistEl = document.getElementById('storagePersistStatus');

    if (navigator.storage && navigator.storage.estimate) {
      try {
        const est = await navigator.storage.estimate();
        const used = est.usage || 0;
        const quota = est.quota || 0;
        const pct = quota > 0 ? Math.min(100, (used / quota) * 100) : 0;
        usageEl.textContent = `Used ${formatBytes(used)} of ${formatBytes(quota)} estimated browser quota`;
        pctEl.textContent = `${pct.toFixed(2)}%`;
        barEl.style.width = `${Math.max(1, pct)}%`;
      } catch {
        usageEl.textContent = 'Storage estimate unavailable in this browser.';
        pctEl.textContent = '-';
      }
    } else {
      usageEl.textContent = 'navigator.storage.estimate() is not supported by this browser.';
      pctEl.textContent = '-';
    }

    if (navigator.storage && navigator.storage.persisted) {
      try {
        const persisted = await navigator.storage.persisted();
        persistEl.textContent = persisted
          ? '✅ Persistent storage is GRANTED (browser will retain data unless manually cleared).'
          : '⚠️ Persistent storage is NOT yet granted (best-effort mode).';
      } catch {
        persistEl.textContent = 'Persistent storage status unavailable.';
      }
    } else {
      persistEl.textContent = 'navigator.storage.persist() is unsupported in this browser.';
    }
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to encode media blob.'));
      reader.readAsDataURL(blob);
    });
  }

  async function base64ToBlob(dataUrl) {
    const res = await fetch(dataUrl);
    return res.blob();
  }

  async function exportJsonBackup() {
    const includeMedia = document.getElementById('exportIncludeMedia').checked;
    const payload = {
      app: 'MAX COMPUTER',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      includeMedia,
      stores: {}
    };

    for (const storeName of STORES) {
      const rows = await DB.getAll(storeName);
      if (storeName === 'media') {
        if (!includeMedia) {
          payload.stores.media = [];
        } else {
          const encodedMedia = [];
          for (const m of rows) {
            encodedMedia.push({
              ...m,
              blob: m.blob ? await blobToBase64(m.blob) : null,
              thumbBlob: m.thumbBlob ? await blobToBase64(m.thumbBlob) : null
            });
          }
          payload.stores.media = encodedMedia;
        }
      } else {
        payload.stores[storeName] = rows;
      }
    }

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `max-computer-backup-${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    await BusinessService.saveSetting('lastBackupAt', new Date().toISOString());
    showToast('Backup exported successfully!', 'success');
  }

  async function handleImportBackupFile(file) {
    const reportBox = document.getElementById('importReportBox');
    reportBox.hidden = true;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || parsed.app !== 'MAX COMPUTER' || parsed.schemaVersion !== 1 || !parsed.stores) {
        throw new Error('Invalid backup file schema or unsupported version.');
      }
      const products = parsed.stores.products;
      if (!Array.isArray(products)) {
        throw new Error('Corrupted backup: products store is missing or invalid.');
      }
      if (products.length > MAX_PRODUCTS) {
        throw new Error(`Restore rejected: backup contains ${products.length} products, exceeding the hard limit of ${MAX_PRODUCTS}.`);
      }

      const ok = await confirmDialog({
        title: 'Restore Backup & Overwrite Data?',
        message: `This will replace all current MAX COMPUTER records with the backup from ${formatDateDDMMYYYY(parsed.exportedAt)} (${products.length} products). This action cannot be undone.`,
        okLabel: 'Overwrite & Restore'
      });
      if (!ok) return;

      // Decode media blobs before transaction
      const decodedMedia = [];
      for (const m of (parsed.stores.media || [])) {
        decodedMedia.push({
          ...m,
          blob: m.blob ? await base64ToBlob(m.blob) : null,
          thumbBlob: m.thumbBlob ? await base64ToBlob(m.thumbBlob) : null
        });
      }

      await DB.runTransaction(STORES, 'readwrite', async (_, store) => {
        for (const sName of STORES) {
          await DB.reqToPromise(store(sName).clear());
          const rows = sName === 'media' ? decodedMedia : (parsed.stores[sName] || []);
          if (!Array.isArray(rows)) continue;
          for (const row of rows) {
            await DB.reqToPromise(store(sName).put(row));
          }
        }
      });

      await BusinessService.loadAll();
      updateGlobalCountersUI();
      renderCurrentView();

      reportBox.hidden = false;
      reportBox.innerHTML = `✅ <strong>Restore Complete:</strong> Loaded ${state.products.length} products, ${state.purchases.length} purchases, ${state.sales.length} sales, ${state.invoices.length} invoices, and ${decodedMedia.length} media file(s).`;
      showToast('Backup restored successfully!', 'success');
    } catch (err) {
      reportBox.hidden = false;
      reportBox.innerHTML = `<span class="text-danger">❌ <strong>Restore Failed:</strong> ${escapeHtml(err.message)}</span>`;
      showToast(err.message, 'error');
    }
  }

  // ------------------------------------------------------------------------
  // View Dispatcher
  // ------------------------------------------------------------------------
  function renderCurrentView() {
    updateGlobalCountersUI();
    switch (state.currentRoute) {
      case 'home': renderShowcase(); break;
      case 'dashboard': renderDashboard(); break;
      case 'products': renderProductsAdmin(); break;
      case 'purchases': renderPurchasesView(); break;
      case 'stock': renderStockView(); break;
      case 'sales': renderSalesView(); break;
      case 'invoices': renderInvoicesView(); break;
      case 'customers': renderCustomersView(); break;
      case 'suppliers': renderSuppliersView(); break;
      case 'storage': refreshStorageEstimate(); break;
    }
  }

  // ------------------------------------------------------------------------
  // Event Wiring & Initialization
  // ------------------------------------------------------------------------
  function bindEvents() {
    // Sidebar navigation & mobile drawer
    document.querySelectorAll('.sidebar-nav .nav-item').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.route));
    });
    document.getElementById('brandHomeLink').addEventListener('click', (e) => {
      e.preventDefault();
      navigateTo('home');
    });
    document.getElementById('sidebarToggleBtn').addEventListener('click', () => {
      const sb = document.getElementById('appSidebar');
      const open = sb.classList.toggle('open');
      document.getElementById('sidebarBackdrop').hidden = !open;
      document.getElementById('sidebarToggleBtn').setAttribute('aria-expanded', String(open));
    });
    document.getElementById('sidebarBackdrop').addEventListener('click', () => {
      document.getElementById('appSidebar').classList.remove('open');
      document.getElementById('sidebarBackdrop').hidden = true;
    });

    // Global data-goto buttons
    document.addEventListener('click', (e) => {
      const gotoBtn = e.target.closest('[data-goto]');
      if (gotoBtn) navigateTo(gotoBtn.dataset.goto);

      const closeBtn = e.target.closest('[data-close-modal]');
      if (closeBtn) closeModal(closeBtn.dataset.closeModal);
    });

    // Escape closes top open modal
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-overlay:not([hidden])').forEach((m) => closeModal(m.id));
      }
    });

    // Admin Auth
    document.getElementById('adminAuthBtn').addEventListener('click', () => {
      if (state.isAdminUnlocked) {
        navigateTo('dashboard');
      } else {
        state.pendingAdminRoute = 'dashboard';
        document.getElementById('adminPinInput').value = '';
        document.getElementById('adminPinError').textContent = '';
        openModal('adminPinModal');
      }
    });
    document.getElementById('sidebarLogoutBtn').addEventListener('click', () => {
      state.isAdminUnlocked = false;
      updateAuthUI();
      navigateTo('home');
      showToast('Admin area locked.', 'info');
    });
    document.getElementById('adminPinForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const pin = document.getElementById('adminPinInput').value.trim();
      if (pin === String(state.settings.adminPin || '1234')) {
        state.isAdminUnlocked = true;
        updateAuthUI();
        closeModal('adminPinModal');
        const nextRoute = state.pendingAdminRoute || 'dashboard';
        state.pendingAdminRoute = null;
        navigateTo(nextRoute);
        showToast('Admin workspace unlocked.', 'success');
      } else {
        document.getElementById('adminPinError').textContent = 'Incorrect PIN. Default is 1234.';
      }
    });

    // Showcase live search & filters
    ['showcaseSearch', 'filterBrand', 'filterProcessor', 'filterRam', 'filterStorage', 'filterMinPrice', 'filterMaxPrice'].forEach((id) => {
      document.getElementById(id).addEventListener('input', renderShowcase);
      document.getElementById(id).addEventListener('change', renderShowcase);
    });
    document.getElementById('filterPriceRange').addEventListener('input', (e) => {
      const val = Number(e.target.value);
      const isMax = val >= 300000;
      document.getElementById('filterPriceRangeLabel').textContent = isMax ? 'No Limit' : `Up to ${formatINR(val)}`;
      document.getElementById('filterMaxPrice').value = isMax ? '' : String(val);
      renderShowcase();
    });
    document.getElementById('clearShowcaseFiltersBtn').addEventListener('click', () => {
      document.getElementById('showcaseSearch').value = '';
      document.getElementById('filterBrand').value = '';
      document.getElementById('filterProcessor').value = '';
      document.getElementById('filterRam').value = '';
      document.getElementById('filterStorage').value = '';
      document.getElementById('filterMinPrice').value = '';
      document.getElementById('filterMaxPrice').value = '';
      document.getElementById('filterPriceRange').value = '300000';
      document.getElementById('filterPriceRangeLabel').textContent = 'No Limit';
      renderShowcase();
    });
    document.getElementById('clearDemoDataHomeBtn').addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Clear Demo Laptops?',
        message: 'Remove all seeded demo laptops from the showcase and catalog?',
        okLabel: 'Clear Demo Data'
      });
      if (!ok) return;
      await BusinessService.clearDemoData();
      renderCurrentView();
      showToast('Demo laptops removed.', 'success');
    });

    // Showcase detail click delegation
    document.getElementById('view-home').addEventListener('click', (e) => {
      const btn = e.target.closest('.view-detail-btn');
      if (btn) openProductDetailModal(btn.dataset.id);
    });

    // Products Admin
    document.getElementById('addProductBtn').addEventListener('click', () => openProductFormModal(null));
    document.getElementById('adminProductSearch').addEventListener('input', renderProductsAdmin);
    document.getElementById('adminProductsBody').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('.edit-prod-btn');
      if (editBtn) return openProductFormModal(editBtn.dataset.id);

      const delBtn = e.target.closest('.del-prod-btn');
      if (delBtn) {
        const pid = delBtn.dataset.id;
        const p = state.products.find((x) => x.id === pid);
        const hasSales = state.sales.some((s) => (s.items || []).some((i) => i.productId === pid));
        const hasPurchases = state.purchases.some((x) => x.productId === pid);
        const warnText = (hasSales || hasPurchases)
          ? `WARNING: "${p?.brand} ${p?.model}" has existing purchase/sales history. Deleting will free 1 product slot while keeping past invoices & purchase records intact with stored product snapshots.`
          : `Delete "${p?.brand} ${p?.model}" and all attached media?`;
        const ok = await confirmDialog({ title: 'Delete Laptop Product?', message: warnText, okLabel: 'Delete Product' });
        if (!ok) return;
        await BusinessService.deleteProduct(pid);
        renderCurrentView();
        showToast('Product deleted. Catalog slot freed.', 'success');
      }
    });

    // Product Media Upload Buttons
    document.getElementById('uploadImageBtn').addEventListener('click', () => document.getElementById('prodImageInput').click());
    document.getElementById('uploadVideoBtn').addEventListener('click', () => document.getElementById('prodVideoInput').click());

    document.getElementById('prodImageInput').addEventListener('change', async (e) => {
      const errBox = document.getElementById('prodMediaError');
      errBox.hidden = true;
      for (const file of [...e.target.files]) {
        try {
          const item = await compressImageToBlobs(file);
          state.editingProductMedia.push({ id: uid('med'), ...item });
        } catch (err) {
          errBox.textContent = err.message;
          errBox.hidden = false;
        }
      }
      e.target.value = '';
      renderStagedMediaPreview();
    });

    document.getElementById('prodVideoInput').addEventListener('change', (e) => {
      const errBox = document.getElementById('prodMediaError');
      errBox.hidden = true;
      for (const file of [...e.target.files]) {
        try {
          const item = validateVideoFile(file);
          state.editingProductMedia.push({ id: uid('med'), ...item });
        } catch (err) {
          errBox.textContent = err.message;
          errBox.hidden = false;
          showToast(err.message, 'error');
        }
      }
      e.target.value = '';
      renderStagedMediaPreview();
    });

    document.getElementById('prodMediaPreview').addEventListener('click', (e) => {
      const btn = e.target.closest('.media-remove-btn');
      if (!btn) return;
      state.editingProductMedia.splice(Number(btn.dataset.idx), 1);
      renderStagedMediaPreview();
    });

    document.getElementById('productForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const globalErr = document.getElementById('productFormGlobalError');
      globalErr.hidden = true;

      const reqIds = ['prodBrand', 'prodModel', 'prodProcessor', 'prodRam', 'prodStorage', 'prodGraphics', 'prodDisplay', 'prodOs', 'prodWarranty'];
      for (const id of reqIds) {
        if (!document.getElementById(id).value.trim()) {
          globalErr.textContent = 'Please fill all required laptop specification fields.';
          globalErr.hidden = false;
          return;
        }
      }

      try {
        await BusinessService.saveProduct({
          id: document.getElementById('prodId').value || null,
          brand: document.getElementById('prodBrand').value,
          model: document.getElementById('prodModel').value,
          processor: document.getElementById('prodProcessor').value,
          ram: document.getElementById('prodRam').value,
          storage: document.getElementById('prodStorage').value,
          graphics: document.getElementById('prodGraphics').value,
          display: document.getElementById('prodDisplay').value,
          os: document.getElementById('prodOs').value,
          condition: document.getElementById('prodCondition').value,
          warranty: document.getElementById('prodWarranty').value,
          hsnCode: document.getElementById('prodHsnCode').value,
          purchasePrice: document.getElementById('prodPurchasePrice').value,
          sellingPrice: document.getElementById('prodSellingPrice').value,
          stock: document.getElementById('prodStock').value,
          featured: document.getElementById('prodFeatured').checked,
          description: document.getElementById('prodDescription').value
        }, state.editingProductMedia);

        closeModal('productFormModal');
        renderCurrentView();
        showToast('Laptop product saved!', 'success');
      } catch (err) {
        globalErr.textContent = err.message;
        globalErr.hidden = false;
        showToast(err.message, 'error');
      }
    });

    // Purchases
    document.getElementById('openAddPurchaseBtn').addEventListener('click', () => openPurchaseModal(null));
    ['purchaseSearch', 'purchaseSupplierFilter', 'purchaseStatusFilter', 'purchaseDateFrom', 'purchaseDateTo'].forEach((id) => {
      document.getElementById(id).addEventListener('input', renderPurchasesView);
      document.getElementById(id).addEventListener('change', renderPurchasesView);
    });
    document.getElementById('purSupplierSelect').addEventListener('change', (e) => {
      const s = state.suppliers.find((x) => x.id === e.target.value);
      if (s) {
        document.getElementById('purSupplierName').value = s.name;
        document.getElementById('purSupplierContact').value = s.phone;
      }
    });
    document.getElementById('purProductSelect').addEventListener('change', (e) => {
      const p = state.products.find((x) => x.id === e.target.value);
      if (p && !document.getElementById('purId').value) {
        document.getElementById('purUnitPrice').value = p.purchasePrice || 0;
        syncPurchaseCalculations();
      }
    });
    ['purQty', 'purUnitPrice', 'purPaymentStatus'].forEach((id) => {
      document.getElementById(id).addEventListener('input', syncPurchaseCalculations);
      document.getElementById(id).addEventListener('change', syncPurchaseCalculations);
    });
    document.getElementById('purchaseForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('purchaseFormError');
      errBox.hidden = true;
      try {
        await BusinessService.savePurchase({
          id: document.getElementById('purId').value || null,
          supplierId: document.getElementById('purSupplierSelect').value,
          supplierName: document.getElementById('purSupplierName').value,
          supplierContact: document.getElementById('purSupplierContact').value,
          purchaseDate: document.getElementById('purDate').value,
          productId: document.getElementById('purProductSelect').value,
          invoiceNumber: document.getElementById('purInvoiceNumber').value,
          qty: document.getElementById('purQty').value,
          unitPrice: document.getElementById('purUnitPrice').value,
          paymentMethod: document.getElementById('purPaymentMethod').value,
          paymentStatus: document.getElementById('purPaymentStatus').value,
          amountPaid: document.getElementById('purAmountPaid').value,
          updateProductPrice: document.getElementById('purUpdateProductPrice').checked
        });
        closeModal('purchaseFormModal');
        renderCurrentView();
        showToast('Purchase saved & stock updated!', 'success');
      } catch (err) {
        errBox.textContent = err.message;
        errBox.hidden = false;
        showToast(err.message, 'error');
      }
    });
    document.getElementById('purchasesTableBody').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('.edit-pur-btn');
      if (editBtn) return openPurchaseModal(editBtn.dataset.id);
      const delBtn = e.target.closest('.del-pur-btn');
      if (delBtn) {
        const ok = await confirmDialog({
          title: 'Delete Purchase?',
          message: 'Deleting this purchase will deduct the purchased units back from stock (blocked if stock would go below 0).',
          okLabel: 'Delete Purchase'
        });
        if (!ok) return;
        try {
          await BusinessService.deletePurchase(delBtn.dataset.id);
          renderCurrentView();
          showToast('Purchase deleted and stock reversed.', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    });

    // Stock Management
    document.getElementById('stockMovementTypeFilter').addEventListener('change', renderStockView);
    document.getElementById('stockInventoryBody').addEventListener('click', (e) => {
      const btn = e.target.closest('.prod-history-btn');
      if (btn) showProductHistoryModal(btn.dataset.id);
    });
    document.getElementById('openStockAdjustBtn').addEventListener('click', () => {
      if (!state.products.length) return showToast('Add a laptop product first.', 'warning');
      document.getElementById('adjError').hidden = true;
      document.getElementById('adjDate').value = todayISO();
      document.getElementById('adjProductSelect').innerHTML = state.products.map((p) =>
        `<option value="${escapeHtml(p.id)}">${escapeHtml(p.brand)} ${escapeHtml(p.model)} (Current: ${p.stock})</option>`
      ).join('');
      openModal('stockAdjustModal');
    });
    document.getElementById('stockAdjustForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('adjError');
      errBox.hidden = true;
      try {
        await BusinessService.adjustStock({
          productId: document.getElementById('adjProductSelect').value,
          direction: document.getElementById('adjDirection').value,
          qty: document.getElementById('adjQty').value,
          reason: document.getElementById('adjReason').value,
          date: document.getElementById('adjDate').value,
          note: document.getElementById('adjNote').value
        });
        closeModal('stockAdjustModal');
        renderCurrentView();
        showToast('Stock adjusted successfully!', 'success');
      } catch (err) {
        errBox.textContent = err.message;
        errBox.hidden = false;
      }
    });

    // Sales POS
    document.getElementById('saleProductSelect').addEventListener('change', (e) => {
      const p = state.products.find((x) => x.id === e.target.value);
      const hint = document.getElementById('saleStockHint');
      if (p) {
        document.getElementById('saleItemPrice').value = p.sellingPrice;
        document.getElementById('saleItemHsn').value = p.hsnCode || '8471';
        hint.textContent = `Available in stock: ${p.stock} unit(s)`;
      } else {
        hint.textContent = '';
      }
    });
    document.getElementById('addToCartForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const errBox = document.getElementById('saleCartError');
      errBox.hidden = true;
      const pid = document.getElementById('saleProductSelect').value;
      const p = state.products.find((x) => x.id === pid);
      if (!p) return;

      const qty = Math.floor(Number(document.getElementById('saleItemQty').value) || 0);
      const unitPrice = Math.max(0, Number(document.getElementById('saleItemPrice').value) || 0);
      const hsnCode = (document.getElementById('saleItemHsn').value || p.hsnCode || '8471').trim();
      const serial = document.getElementById('saleItemSerial').value.trim();

      const alreadyInCart = state.saleCart.filter((c) => c.productId === pid).reduce((a, c) => a + c.qty, 0);
      if (qty <= 0 || alreadyInCart + qty > p.stock) {
        errBox.textContent = `Insufficient stock for ${p.brand} ${p.model}. Available: ${p.stock}, Already in cart: ${alreadyInCart}.`;
        errBox.hidden = false;
        return;
      }

      state.saleCart.push({
        productId: p.id,
        productName: `${p.brand} ${p.model}`,
        qty,
        unitPrice,
        hsnCode,
        serialNumber: serial
      });
      document.getElementById('saleItemSerial').value = '';
      document.getElementById('saleItemQty').value = 1;
      renderSaleCart();
    });
    document.getElementById('saleCartBody').addEventListener('click', (e) => {
      const btn = e.target.closest('.remove-cart-btn');
      if (!btn) return;
      state.saleCart.splice(Number(btn.dataset.idx), 1);
      renderSaleCart();
    });
    document.getElementById('saleExistingCustomer').addEventListener('change', (e) => {
      const c = state.customers.find((x) => x.id === e.target.value);
      if (c) {
        document.getElementById('saleCustomerName').value = c.name;
        document.getElementById('saleCustomerPhone').value = c.phone;
      }
    });
    document.getElementById('salePaymentStatus').addEventListener('change', (e) => {
      document.getElementById('saleAmountReceivedWrap').hidden = e.target.value !== 'Partial';
    });
    document.getElementById('completeSaleForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const invoiceId = await BusinessService.createSale({
          customerName: document.getElementById('saleCustomerName').value,
          customerPhone: document.getElementById('saleCustomerPhone').value,
          saleDate: document.getElementById('saleDate').value,
          customBillNumber: document.getElementById('saleCustomBillNo').value,
          paymentMethod: document.getElementById('salePaymentMethod').value,
          paymentStatus: document.getElementById('salePaymentStatus').value,
          amountReceivedInput: document.getElementById('saleAmountReceived').value,
          items: state.saleCart
        });
        state.saleCart = [];
        document.getElementById('completeSaleForm').reset();
        document.getElementById('saleDate').value = todayISO();
        document.getElementById('saleAmountReceivedWrap').hidden = true;
        renderCurrentView();
        showToast('Sale completed & invoice generated!', 'success');
        openInvoiceModal(invoiceId);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Invoices
    ['invoiceSearch', 'invoiceStatusFilter', 'invoiceMethodFilter'].forEach((id) => {
      document.getElementById(id).addEventListener('input', renderInvoicesView);
      document.getElementById(id).addEventListener('change', renderInvoicesView);
    });
    document.getElementById('invoicesTableBody').addEventListener('click', (e) => {
      const btn = e.target.closest('.open-inv-btn');
      if (btn) openInvoiceModal(btn.dataset.id);
    });
    document.getElementById('printInvoiceBtn').addEventListener('click', () => window.print());
    document.getElementById('downloadInvoicePdfBtn').addEventListener('click', async () => {
      try {
        const inv = state.invoices.find((i) => i.id === state.activeInvoiceId);
        const pdf = await buildInvoicePdfBlob();
        pdf.save(`${inv ? inv.invoiceNumber : 'MAX-COMPUTER-Invoice'}.pdf`);
        showToast('PDF downloaded!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
    document.getElementById('shareInvoiceWaBtn').addEventListener('click', async () => {
      const inv = state.invoices.find((i) => i.id === state.activeInvoiceId);
      if (!inv) return;
      const msg = `Thank you for shopping at MAX COMPUTER! Bill / Invoice #${inv.invoiceNumber} dated ${formatDateDDMMYYYY(inv.invoiceDate)} for ${formatINR(inv.grandTotal)} (${inv.paymentStatus}). Contact: ${STORE_PHONE} / ${STORE_PHONE_ALT}`;
      try {
        if (navigator.canShare && navigator.share) {
          const pdf = await buildInvoicePdfBlob();
          const file = new File([pdf.output('blob')], `${inv.invoiceNumber}.pdf`, { type: 'application/pdf' });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ title: `MAX COMPUTER Invoice ${inv.invoiceNumber}`, text: msg, files: [file] });
            return;
          }
        }
      } catch (_) { /* Fallback to wa.me link */ }
      window.open(`https://wa.me/91${inv.customerPhone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
    });

    // Customers
    document.getElementById('customerSearch').addEventListener('input', renderCustomersView);
    document.getElementById('customersTableBody').addEventListener('click', (e) => {
      const viewBtn = e.target.closest('.view-cust-btn');
      if (viewBtn) {
        const c = state.customers.find((x) => x.id === viewBtn.dataset.id);
        const invs = state.invoices.filter((i) => i.customerId === viewBtn.dataset.id);
        document.getElementById('infoModalTitle').textContent = `Customer – ${c?.name || ''}`;
        document.getElementById('infoModalBody').innerHTML = `
          <p><strong>Mobile:</strong> +91 ${escapeHtml(c?.phone)}</p>
          <h4>Linked Invoices (${invs.length})</h4>
          ${invs.length ? `<ul class="compact-list">${invs.map((inv) =>
            `<li class="compact-list-item"><span><code>${escapeHtml(inv.invoiceNumber)}</code> • ${formatDateDDMMYYYY(inv.invoiceDate)}</span><strong>${formatINR(inv.grandTotal)} (${escapeHtml(inv.paymentStatus)})</strong></li>`
          ).join('')}</ul>` : '<p class="muted-text">No invoices found.</p>'}
        `;
        openModal('infoModal');
      }
      const editBtn = e.target.closest('.edit-cust-btn');
      if (editBtn) {
        const c = state.customers.find((x) => x.id === editBtn.dataset.id);
        if (!c) return;
        document.getElementById('editCustId').value = c.id;
        document.getElementById('editCustName').value = c.name;
        document.getElementById('editCustPhone').value = c.phone;
        document.getElementById('editCustError').hidden = true;
        openModal('customerEditModal');
      }
    });
    document.getElementById('customerEditForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('editCustError');
      errBox.hidden = true;
      try {
        await BusinessService.updateCustomer(
          document.getElementById('editCustId').value,
          document.getElementById('editCustName').value,
          document.getElementById('editCustPhone').value
        );
        closeModal('customerEditModal');
        renderCustomersView();
        showToast('Customer updated!', 'success');
      } catch (err) {
        errBox.textContent = err.message;
        errBox.hidden = false;
      }
    });

    // Suppliers
    document.getElementById('supplierSearch').addEventListener('input', renderSuppliersView);
    document.getElementById('addSupplierBtn').addEventListener('click', () => {
      document.getElementById('supplierForm').reset();
      document.getElementById('supId').value = '';
      document.getElementById('supplierModalTitle').textContent = 'Add Supplier';
      document.getElementById('supplierFormError').hidden = true;
      openModal('supplierModal');
    });
    document.getElementById('supplierForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await BusinessService.saveSupplier({
          id: document.getElementById('supId').value || null,
          name: document.getElementById('supName').value,
          phone: document.getElementById('supPhone').value,
          address: document.getElementById('supAddress').value
        });
        closeModal('supplierModal');
        renderSuppliersView();
        showToast('Supplier saved!', 'success');
      } catch (err) {
        const box = document.getElementById('supplierFormError');
        box.textContent = err.message;
        box.hidden = false;
      }
    });
    document.getElementById('suppliersTableBody').addEventListener('click', (e) => {
      const viewBtn = e.target.closest('.view-sup-btn');
      if (viewBtn) {
        const s = state.suppliers.find((x) => x.id === viewBtn.dataset.id);
        const purs = state.purchases.filter((p) => p.supplierId === s.id);
        const pays = state.payments.filter((p) => p.entityType === 'supplier' && p.entityId === s.id);
        document.getElementById('infoModalTitle').textContent = `Supplier Ledger – ${s.name}`;
        document.getElementById('infoModalBody').innerHTML = `
          <p><strong>Phone:</strong> ${escapeHtml(s.phone)} | <strong>Address:</strong> ${escapeHtml(s.address || '-')}</p>
          <h4>Purchases (${purs.length})</h4>
          <ul class="compact-list">${purs.map((p) => `<li class="compact-list-item"><span>${formatDateDDMMYYYY(p.purchaseDate)} • <code>${escapeHtml(p.invoiceNumber)}</code> • ${escapeHtml(p.productName)}</span><strong>${formatINR(p.totalAmount)} (Paid: ${formatINR(p.amountPaid)})</strong></li>`).join('') || '<li class="muted-text">None</li>'}</ul>
          <hr class="divider" />
          <h4>Payment Records (${pays.length})</h4>
          <ul class="compact-list">${pays.map((p) => `<li class="compact-list-item"><span>${formatDateDDMMYYYY(p.date)} • <code>${escapeHtml(p.invoiceNumber)}</code> • ${escapeHtml(p.method)}</span><strong>${formatINR(p.amount)}</strong></li>`).join('') || '<li class="muted-text">No payments recorded.</li>'}</ul>
        `;
        openModal('infoModal');
      }
      const payBtn = e.target.closest('.pay-sup-btn');
      if (payBtn) {
        const sid = payBtn.dataset.id;
        const pendingPurs = state.purchases.filter((p) => p.supplierId === sid && p.totalAmount > (p.amountPaid || 0));
        document.getElementById('spSupplierId').value = sid;
        document.getElementById('spDate').value = todayISO();
        document.getElementById('spError').hidden = true;
        document.getElementById('spPurchaseSelect').innerHTML = pendingPurs.map((p) =>
          `<option value="${escapeHtml(p.id)}">${escapeHtml(p.invoiceNumber)} — Pending: ${formatINR(p.totalAmount - (p.amountPaid || 0))}</option>`
        ).join('');
        const firstPending = pendingPurs[0];
        document.getElementById('spAmount').value = firstPending ? firstPending.totalAmount - (firstPending.amountPaid || 0) : 0;
        openModal('supplierPayModal');
      }
    });
    document.getElementById('supplierPayForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('spError');
      errBox.hidden = true;
      try {
        await BusinessService.recordSupplierPayment({
          supplierId: document.getElementById('spSupplierId').value,
          purchaseId: document.getElementById('spPurchaseSelect').value,
          amount: document.getElementById('spAmount').value,
          date: document.getElementById('spDate').value,
          method: document.getElementById('spMethod').value
        });
        closeModal('supplierPayModal');
        renderSuppliersView();
        showToast('Supplier payment recorded!', 'success');
      } catch (err) {
        errBox.textContent = err.message;
        errBox.hidden = false;
      }
    });

    // Manual Expenses & Settings
    const openExpense = () => {
      document.getElementById('expenseForm').reset();
      document.getElementById('expDate').value = todayISO();
      openModal('expenseModal');
    };
    document.getElementById('openExpenseModalBtn').addEventListener('click', openExpense);
    document.getElementById('dashAddExpenseInlineBtn').addEventListener('click', openExpense);
    document.getElementById('expenseForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await BusinessService.addExpense({
          category: document.getElementById('expCategory').value,
          amount: document.getElementById('expAmount').value,
          date: document.getElementById('expDate').value,
          note: document.getElementById('expNote').value
        });
        closeModal('expenseModal');
        renderDashboard();
        showToast('Manual expense recorded!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    const openSettings = () => {
      document.getElementById('setStoreAddress').value = state.settings.storeAddress;
      document.getElementById('setStoreHours').value = state.settings.storeHours;
      document.getElementById('setLowStockThreshold').value = state.settings.lowStockThreshold;
      document.getElementById('setNewPin').value = '';
      document.getElementById('settingsError').hidden = true;
      openModal('settingsModal');
    };
    document.getElementById('openSettingsModalBtn').addEventListener('click', openSettings);
    document.getElementById('storageOpenSettingsBtn').addEventListener('click', openSettings);
    document.getElementById('settingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const newPin = document.getElementById('setNewPin').value.trim();
      if (newPin && !/^\d{4,8}$/.test(newPin)) {
        const err = document.getElementById('settingsError');
        err.textContent = 'Admin PIN must be 4 to 8 digits.';
        err.hidden = false;
        return;
      }
      await BusinessService.saveSetting('storeAddress', document.getElementById('setStoreAddress').value.trim());
      await BusinessService.saveSetting('storeHours', document.getElementById('setStoreHours').value.trim());
      await BusinessService.saveSetting('lowStockThreshold', Math.max(1, Number(document.getElementById('setLowStockThreshold').value) || 3));
      if (newPin) await BusinessService.saveSetting('adminPin', newPin);
      closeModal('settingsModal');
      renderCurrentView();
      showToast('Store & Admin settings saved!', 'success');
    });

    // Storage & Backup
    document.getElementById('refreshStorageEstimateBtn').addEventListener('click', refreshStorageEstimate);
    document.getElementById('requestPersistBtn').addEventListener('click', async () => {
      if (!navigator.storage || !navigator.storage.persist) {
        return showToast('Persistent storage API is unsupported in this browser.', 'warning');
      }
      const granted = await navigator.storage.persist();
      refreshStorageEstimate();
      showToast(granted ? 'Persistent storage granted!' : 'Browser declined persistent storage request.', granted ? 'success' : 'info');
    });
    document.getElementById('exportBackupBtn').addEventListener('click', exportJsonBackup);
    document.getElementById('quickBackupNowBtn').addEventListener('click', exportJsonBackup);
    document.getElementById('importBackupFile').addEventListener('change', (e) => {
      if (e.target.files[0]) handleImportBackupFile(e.target.files[0]);
      e.target.value = '';
    });
    document.getElementById('clearDemoDataBtn').addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Clear Demo Data?', message: 'Delete seeded demo laptops from catalog?', okLabel: 'Clear Demo Data' });
      if (!ok) return;
      await BusinessService.clearDemoData();
      renderCurrentView();
      showToast('Demo data cleared.', 'success');
    });
    document.getElementById('reseedDemoDataBtn').addEventListener('click', async () => {
      await BusinessService.seedDemoLaptopsIfNeeded(true);
      renderCurrentView();
      showToast('Demo laptops added (respecting 25-product limit).', 'success');
    });
  }

  async function initApp() {
    document.getElementById('footerYear').textContent = String(new Date().getFullYear());
    bindEvents();
    try {
      await DB.open();
      await BusinessService.loadAll();
      await BusinessService.seedDemoLaptopsIfNeeded(false);
      updateAuthUI();
      renderCurrentView();
    } catch (err) {
      showToast(`Startup error: ${err.message}`, 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', initApp);
})();
