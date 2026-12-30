import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Upload, Film, X, Laptop, Search } from 'lucide-react';
import type { AppDataSnapshot, ConfirmOptions, Product, ProductCondition, ProductMedia } from '../../types';
import { MAX_PRODUCTS, formatINR, uid } from '../../lib/format';
import { deleteProduct, saveProduct } from '../../lib/db';
import { compressImageToBlobs, validateVideoFile } from '../../lib/media';
import { getStaggerDelayMs } from '../../lib/motion';
import {
  Modal,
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
  data: AppDataSnapshot;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type: 'success' | 'error' | 'warning' | 'info') => void;
  onConfirm: (opts: ConfirmOptions) => Promise<boolean>;
}

const emptyForm = {
  id: '',
  brand: '',
  model: '',
  processor: '',
  ram: '',
  storage: '',
  graphics: '',
  display: '',
  os: '',
  condition: 'New' as ProductCondition,
  warranty: '',
  hsnCode: '8471',
  purchasePrice: '',
  sellingPrice: '',
  featured: false,
  description: '',
};

export const ProductsView: React.FC<Props> = ({ data, onRefresh, onNotify, onConfirm }) => {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [stagedMedia, setStagedMedia] = useState<ProductMedia[]>([]);
  const [formError, setFormError] = useState('');
  const [mediaError, setMediaError] = useState('');
  const [saving, setSaving] = useState(false);

  const imgInputRef = useRef<HTMLInputElement>(null);
  const vidInputRef = useRef<HTMLInputElement>(null);

  const displayProducts = useMemo(
    () => data.products.filter((p) => !p.stockOnly),
    [data.products]
  );

  const atLimit = data.products.length >= MAX_PRODUCTS;
  const pct = Math.min(100, Math.round((displayProducts.length / MAX_PRODUCTS) * 100));

  const thumbState = useMemo(() => {
    const map = new Map<string, string>();
    const toRevoke: string[] = [];
    for (const p of displayProducts) {
      const m = (data.mediaByProduct.get(p.id) || []).find((x) => x.kind === 'image');
      if (!m) continue;
      if (m.thumbUrl || m.url) {
        map.set(p.id, (m.thumbUrl || m.url)!);
      } else if (m.thumbBlob || m.blob) {
        const objUrl = URL.createObjectURL((m.thumbBlob || m.blob)!);
        map.set(p.id, objUrl);
        toRevoke.push(objUrl);
      }
    }
    return { map, toRevoke };
  }, [displayProducts, data.mediaByProduct]);
  const thumbUrls = thumbState.map;

  useEffect(() => {
    return () => {
      thumbState.toRevoke.forEach((u) => { try { URL.revokeObjectURL(u); } catch { /* noop */ } });
    };
  }, [thumbState]);

  const stagedUrls = useMemo(() => {
    return stagedMedia.map((m) => {
      if (m.thumbUrl || m.url) {
        return { id: m.id, kind: m.kind, url: (m.thumbUrl || m.url)!, isObjectUrl: false };
      }
      const blob = m.thumbBlob || m.blob;
      return { id: m.id, kind: m.kind, url: blob ? URL.createObjectURL(blob) : '', isObjectUrl: Boolean(blob) };
    }).filter((u) => Boolean(u.url));
  }, [stagedMedia]);

  useEffect(() => {
    return () => {
      stagedUrls.forEach((u) => {
        if (u.isObjectUrl) {
          try { URL.revokeObjectURL(u.url); } catch { /* noop */ }
        }
      });
    };
  }, [stagedUrls]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return displayProducts;
    return displayProducts.filter((p) =>
      `${p.brand} ${p.model} ${p.processor} ${p.ram} ${p.storage} ${p.graphics} ${p.display} ${p.os} ${p.warranty} ${p.condition}`
        .toLowerCase()
        .includes(q)
    );
  }, [displayProducts, search]);

  const openAdd = () => {
    if (atLimit) {
      onNotify('Maximum limit of 25 laptop products reached.', 'error');
      return;
    }
    setForm(emptyForm);
    setStagedMedia([]);
    setFormError('');
    setMediaError('');
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setForm({
      id: p.id,
      brand: p.brand,
      model: p.model,
      processor: p.processor,
      ram: p.ram,
      storage: p.storage,
      graphics: p.graphics,
      display: p.display,
      os: p.os,
      condition: p.condition,
      warranty: p.warranty,
      hsnCode: p.hsnCode || '8471',
      purchasePrice: String(p.purchasePrice),
      sellingPrice: String(p.sellingPrice),
      featured: Boolean(p.featured),
      description: p.description || '',
    });
    setStagedMedia([...(data.mediaByProduct.get(p.id) || [])]);
    setFormError('');
    setMediaError('');
    setModalOpen(true);
  };

  const handleImageFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setMediaError('');
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      try {
        const processed = await compressImageToBlobs(file);
        setStagedMedia((prev) => [...prev, { id: uid('med'), productId: form.id || '', ...processed }]);
      } catch (err) {
        setMediaError(err instanceof Error ? err.message : 'Image upload failed.');
      }
    }
    e.target.value = '';
  };

  const handleVideoFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    setMediaError('');
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      try {
        const processed = validateVideoFile(file);
        setStagedMedia((prev) => [...prev, { id: uid('med'), productId: form.id || '', ...processed }]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Video upload failed.';
        setMediaError(msg);
        onNotify(msg, 'error');
      }
    }
    e.target.value = '';
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const detailKeys: Array<keyof typeof form> = [
      'brand',
      'model',
      'processor',
      'ram',
      'storage',
      'graphics',
      'display',
      'os',
      'warranty',
      'description',
    ];
    const hasAnyDetail =
      detailKeys.some((k) => String(form[k]).trim().length > 0) ||
      (Number(form.sellingPrice) || 0) > 0 ||
      stagedMedia.length > 0;
    if (!hasAnyDetail) {
      const msg = 'Please fill in at least one laptop detail before saving.';
      setFormError(msg);
      onNotify(msg, 'error');
      return;
    }

    const sellingPrice = Math.max(0, Number(form.sellingPrice) || 0);
    const purchasePrice = Math.max(0, Number(form.purchasePrice) || 0);
    const existing = form.id ? data.products.find((p) => p.id === form.id) : undefined;
    const preservedStock = existing ? Math.max(0, Math.floor(Number(existing.stock) || 0)) : 0;

    setSaving(true);
    try {
      await saveProduct(
        {
          id: form.id || null,
          brand: form.brand,
          model: form.model,
          processor: form.processor,
          ram: form.ram,
          storage: form.storage,
          graphics: form.graphics,
          display: form.display,
          os: form.os,
          condition: form.condition,
          warranty: form.warranty,
          hsnCode: form.hsnCode || '8471',
          purchasePrice,
          sellingPrice,
          stock: preservedStock,
          featured: form.featured,
          description: form.description,
          stockOnly: false,
        },
        stagedMedia
      );
      await onRefresh();
      setModalOpen(false);
      onNotify(form.id ? 'Product updated.' : 'Product added to Display.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save product.';
      setFormError(msg);
      onNotify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Product) => {
    const label =
      `${p.brand} ${p.model}`.trim() ||
      p.processor ||
      p.ram ||
      p.storage ||
      p.graphics ||
      p.display ||
      p.os ||
      p.warranty ||
      'Untitled Laptop';
    const hasSales = data.sales.some((s) => (s.items || []).some((i) => i.productId === p.id));
    const hasPurchases = data.purchases.some((x) => x.productId === p.id);
    const msg =
      hasSales || hasPurchases
        ? `"${label}" has purchase or sales history. Deleting will free 1 catalog slot while keeping past invoices intact with snapshots.`
        : `Delete "${label}" and all attached media?`;
    const ok = await onConfirm({ title: 'Delete laptop product?', message: msg, okLabel: 'Delete product' });
    if (!ok) return;
    try {
      await deleteProduct(p.id);
      await onRefresh();
      onNotify('Product deleted. Catalog slot freed.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="animate-fade-in flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Display</h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage unique laptop listings, photos, videos, and pricing (limit: 25 models).
          </p>
        </div>
        <button type="button" onClick={openAdd} disabled={atLimit} className={btnPrimaryCls}>
          <Plus className="h-4 w-4" />
          Add product
        </button>
      </div>

      {/* Capacity Meter */}
      <div className="animate-card-in smooth-kpi rounded-xl border border-white/10 bg-[#0A0D14] p-5" style={{ animationDelay: '60ms' }}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <p className="text-sm text-slate-200">
            Catalog capacity:{' '}
            <strong className="font-mono text-white tabular-nums">
              {displayProducts.length}/{MAX_PRODUCTS}
            </strong>
            <span className="text-slate-500"> · Display models only (managed separately from Stock).</span>
          </p>
          {atLimit && (
            <span className="animate-banner-in text-xs font-medium text-red-400">Maximum 25 models reached</span>
          )}
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className={`animate-meter-grow meter-shimmer h-full rounded-full transition-all duration-500 ${atLimit ? 'bg-[#DC1422]' : 'bg-[#D4FF24]'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Search */}
      <div className="animate-fade-in relative max-w-md" style={{ animationDelay: '110ms' }}>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search products by brand, model, CPU..."
          className={`${inputCls} pl-10`}
        />
      </div>

      {/* Table */}
      <div className="animate-card-in rounded-xl border border-white/10 bg-[#0A0D14] overflow-hidden" style={{ animationDelay: '150ms' }}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse">
            <thead>
              <tr>
                <th className={tableThCls}>Photo</th>
                <th className={tableThCls}>Brand &amp; Model</th>
                <th className={tableThCls}>Specs</th>
                <th className={tableThCls}>Condition</th>
                <th className={`${tableThCls} text-right`}>Purchase</th>
                <th className={`${tableThCls} text-right`}>Selling</th>
                <th className={tableThCls}>Featured</th>
                <th className={`${tableThCls} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length ? (
                filtered.map((p, idx) => {
                  const thumb = thumbUrls.get(p.id);
                  const mediaCount = (data.mediaByProduct.get(p.id) || []).length;
                  return (
                    <tr
                      key={p.id}
                      style={{ animationDelay: `${getStaggerDelayMs(idx, 30, 360)}ms` }}
                      className="animate-row-in table-row-smooth group hover:bg-white/[0.03]"
                    >
                      <td className={tableTdCls}>
                        <div className="h-10 w-14 overflow-hidden rounded-md border border-white/10 bg-[#06080E] flex items-center justify-center">
                          {thumb ? (
                            <img src={thumb} alt={p.model} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110" />
                          ) : (
                            <Laptop className="h-4 w-4 text-slate-400 transition-transform duration-300 group-hover:scale-110" />
                          )}
                        </div>
                      </td>
                      <td className={tableTdCls}>
                        <p className="font-medium text-white">{`${p.brand} ${p.model}`.trim() || 'Untitled Laptop'}</p>
                        <p className="text-xs text-slate-500 font-mono">
                          {mediaCount} media · HSN {p.hsnCode || '8471'}
                        </p>
                      </td>
                      <td className={`${tableTdCls} text-xs text-slate-400`}>
                        <div>
                          {[p.processor, p.ram, p.storage, p.graphics].filter(Boolean).join(' · ') ||
                            (!p.display && !p.os && !p.warranty ? '—' : '')}
                        </div>
                        {(p.display || p.os || p.warranty) && (
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {[p.display, p.os, p.warranty].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className={`${tableTdCls} text-xs`}>{p.condition}</td>
                      <td className={`${tableTdCls} text-right font-mono text-xs tabular-nums`}>
                        {formatINR(p.purchasePrice)}
                      </td>
                      <td className={`${tableTdCls} text-right font-mono font-semibold text-white tabular-nums`}>
                        {formatINR(p.sellingPrice)}
                      </td>
                      <td className={`${tableTdCls} text-xs text-slate-400`}>{p.featured ? 'Yes' : 'No'}</td>
                      <td className={`${tableTdCls} text-right`}>
                        <div className="inline-flex items-center gap-2">
                          <button type="button" onClick={() => openEdit(p)} className={`${btnSecondaryCls} px-3 py-1.5 text-xs`}>
                            Edit
                          </button>
                          <button type="button" onClick={() => handleDelete(p)} className={btnDangerOutlineCls}>
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="animate-fade-in px-5 py-10 text-center text-sm text-slate-500">
                    No matching products found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      <Modal
        open={modalOpen}
        title={form.id ? `Edit ${`${form.brand} ${form.model}`.trim() || 'Laptop Product'}` : 'Add Laptop Product'}
        onClose={() => setModalOpen(false)}
        maxWidth="xl"
      >
        <form onSubmit={handleSave} noValidate className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Brand</label>
              <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="e.g. ASUS, Lenovo, Apple" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Model Name</label>
              <input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="e.g. ROG Strix G16" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Processor</label>
              <input value={form.processor} onChange={(e) => setForm({ ...form, processor: e.target.value })} placeholder="e.g. Intel Core i7-13650HX" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>RAM</label>
              <input value={form.ram} onChange={(e) => setForm({ ...form, ram: e.target.value })} placeholder="e.g. 16GB DDR5" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Storage</label>
              <input value={form.storage} onChange={(e) => setForm({ ...form, storage: e.target.value })} placeholder="e.g. 1TB NVMe SSD" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Graphics Card</label>
              <input value={form.graphics} onChange={(e) => setForm({ ...form, graphics: e.target.value })} placeholder="e.g. NVIDIA RTX 4060 8GB" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Display</label>
              <input value={form.display} onChange={(e) => setForm({ ...form, display: e.target.value })} placeholder='e.g. 16" FHD+ 165Hz' className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Operating System</label>
              <input value={form.os} onChange={(e) => setForm({ ...form, os: e.target.value })} placeholder="e.g. Windows 11 Home" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Condition</label>
              <select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value as ProductCondition })} className={inputCls}>
                <option value="New">New</option>
                <option value="Used">Used</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Warranty</label>
              <input value={form.warranty} onChange={(e) => setForm({ ...form, warranty: e.target.value })} placeholder="e.g. 1 Year Brand Warranty" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>HSN Code</label>
              <input value={form.hsnCode} onChange={(e) => setForm({ ...form, hsnCode: e.target.value })} placeholder="8471" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Purchase Price (₹, admin only)</label>
              <input type="number" min={0} step={1} value={form.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })} placeholder="0" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Selling Price (₹)</label>
              <input type="number" min={0} step={1} value={form.sellingPrice} onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })} placeholder="e.g. 65000" className={inputCls} />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={form.featured}
              onChange={(e) => setForm({ ...form, featured: e.target.checked })}
              className="h-4 w-4 rounded border-white/20 accent-[#D4FF24]"
            />
            Feature on public storefront hero and featured tab
          </label>

          <div>
            <label className={labelCls}>Description</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Highlight ports, thermals, battery, and included accessories..."
              className={inputCls}
            />
          </div>

          {/* Media Uploader */}
          <div className="rounded-xl border border-dashed border-white/15 bg-[#06080E] p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <input ref={imgInputRef} type="file" accept="image/*" multiple hidden onChange={handleImageFiles} />
              <button type="button" onClick={() => imgInputRef.current?.click()} className={btnSecondaryCls}>
                <Upload className="h-3.5 w-3.5" />
                Upload images
              </button>
              <input ref={vidInputRef} type="file" accept="video/mp4,video/webm,video/ogg,video/quicktime" multiple hidden onChange={handleVideoFiles} />
              <button type="button" onClick={() => vidInputRef.current?.click()} className={btnSecondaryCls}>
                <Film className="h-3.5 w-3.5" />
                Upload video
              </button>
              <span className="text-xs text-slate-500">Images auto-compress to 1600px · Videos up to 50 MB</span>
            </div>

            {mediaError && <p className="text-xs font-medium text-red-400">{mediaError}</p>}

            {stagedUrls.length > 0 ? (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                {stagedUrls.map((u, idx) => (
                  <div
                    key={u.id}
                    style={{ animationDelay: `${getStaggerDelayMs(idx, 35, 240)}ms` }}
                    className="animate-card-in group relative aspect-[4/3] overflow-hidden rounded-lg border border-white/10 bg-[#030407]"
                  >
                    {u.kind === 'video' ? (
                      <video src={u.url} muted className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                    ) : (
                      <img src={u.url} alt={`Preview ${idx + 1}`} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                    )}
                    <button
                      type="button"
                      onClick={() => setStagedMedia((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove media"
                      className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#DC1422] text-white cursor-pointer transition-transform duration-200 hover:scale-110 active:scale-95"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No photos or videos attached yet.</p>
            )}
          </div>

          {formError && <p className="text-xs font-medium text-red-400">{formError}</p>}

          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <button type="button" onClick={() => setModalOpen(false)} className={btnGhostCls}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : 'Save product'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
