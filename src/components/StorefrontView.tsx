import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  ExternalLink,
  Laptop,
  MapPin,
  MessageCircle,
  Phone,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import heroSilverLaptopImg from '../assets/images/hero_silver_laptop_transparent.png';
import type { AppDataSnapshot, Product } from '../types';
import {
  DARK_LOGO_PATH,
  STORE_COORDS,
  STORE_PHONE,
  STORE_PHONE_ALT,
  formatINR,
  getMapSearchUrl,
  getProductVideoUrl,
  getWhatsAppInquiryUrl,
} from '../lib/format';
import {
  getStaggerDelayMs,
} from '../lib/motion';
import {
  Reveal,
  ScrollProgressBar,
  SlidingTabs,
  SmoothCollapse,
} from './Motion';
import {
  EmptyState,
  btnAccentCls,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from './ui';

interface Props {
  data: AppDataSnapshot;
  isAdminUnlocked: boolean;
  onOpenAdmin: () => void;
  onInspectProduct: (product: Product, startVideo?: boolean) => void;
}

type CatalogTab = 'all' | 'featured' | 'bestsellers' | 'latest';

export const StorefrontView: React.FC<Props> = ({
  data,
  isAdminUnlocked,
  onOpenAdmin,
  onInspectProduct,
}) => {
  const [activeTab, setActiveTab] = useState<CatalogTab>('all');
  const [showFilters, setShowFilters] = useState(false);
  const [search, setSearch] = useState('');
  const [brand, setBrand] = useState('');
  const [condition, setCondition] = useState('');
  const [processor, setProcessor] = useState('');
  const [ram, setRam] = useState('');
  const [storage, setStorage] = useState('');
  const [maxBudget, setMaxBudget] = useState(300000);
  const [hoveredVideoId, setHoveredVideoId] = useState<string | null>(null);

  const thumbState = useMemo(() => {
    const map = new Map<string, string>();
    const toRevoke: string[] = [];
    for (const p of data.products) {
      const mediaList = data.mediaByProduct.get(p.id) || [];
      const firstImg = mediaList.find((m) => m.kind === 'image');
      if (!firstImg) continue;
      if (firstImg.thumbUrl || firstImg.url) {
        map.set(p.id, (firstImg.thumbUrl || firstImg.url)!);
      } else if (firstImg.thumbBlob || firstImg.blob) {
        const objUrl = URL.createObjectURL((firstImg.thumbBlob || firstImg.blob)!);
        map.set(p.id, objUrl);
        toRevoke.push(objUrl);
      }
    }
    return { map, toRevoke };
  }, [data.products, data.mediaByProduct]);
  const thumbUrls = thumbState.map;

  useEffect(() => {
    return () => {
      thumbState.toRevoke.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          /* noop */
        }
      });
    };
  }, [thumbState]);

  const soldCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of data.sales) {
      for (const item of s.items || []) {
        map.set(item.productId, (map.get(item.productId) || 0) + (Number(item.qty) || 0));
      }
    }
    return map;
  }, [data.sales]);

  const displayProducts = useMemo(
    () => data.products.filter((p) => !p.stockOnly),
    [data.products]
  );

  const filterOptions = useMemo(() => {
    const uniq = (fn: (p: Product) => string) => [...new Set(displayProducts.map(fn).filter(Boolean))].sort();
    return {
      brands: uniq((p) => p.brand),
      processors: uniq((p) => p.processor),
      rams: uniq((p) => p.ram),
      storages: uniq((p) => p.storage),
    };
  }, [displayProducts]);

  const filteredProducts = useMemo(() => {
    let list = [...displayProducts];
    if (activeTab === 'featured') {
      list = list.filter((p) => p.featured);
    } else if (activeTab === 'bestsellers') {
      list = list
        .filter((p) => (soldCounts.get(p.id) || 0) > 0)
        .sort((a, b) => (soldCounts.get(b.id) || 0) - (soldCounts.get(a.id) || 0));
    } else if (activeTab === 'latest') {
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    }

    const q = search.trim().toLowerCase();
    return list.filter((p) => {
      if (brand && p.brand !== brand) return false;
      if (condition && p.condition !== condition) return false;
      if (processor && p.processor !== processor) return false;
      if (ram && p.ram !== ram) return false;
      if (storage && p.storage !== storage) return false;
      if (maxBudget < 300000 && p.sellingPrice > maxBudget) return false;
      if (q) {
        const hay = [
          p.brand,
          p.model,
          p.processor,
          p.ram,
          p.storage,
          p.graphics,
          p.display,
          p.os,
          p.condition,
          p.description,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [displayProducts, activeTab, soldCounts, search, brand, condition, processor, ram, storage, maxBudget]);

  const hasActiveFilters = Boolean(search || brand || condition || processor || ram || storage || maxBudget < 300000);

  const resetFilters = () => {
    setSearch('');
    setBrand('');
    setCondition('');
    setProcessor('');
    setRam('');
    setStorage('');
    setMaxBudget(300000);
    setActiveTab('all');
  };

  const scrollToCatalog = (tab?: CatalogTab) => {
    if (tab) setActiveTab(tab);
    const el = document.getElementById('catalog');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-[#030407] text-slate-100">
      {/* Strict 3-Zone Sticky Header */}
      <header className="sticky top-0 z-40 h-16 border-b border-white/10 bg-[#030407]/85 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Brand Logo */}
          <a href="#top" className="inline-flex items-center shrink-0 transition-transform duration-200 hover:scale-[1.02]">
            <img src={DARK_LOGO_PATH} alt="MAX COMPUTER" className="h-7 sm:h-8 w-auto object-contain" />
          </a>

          {/* Zone 2: 4 Single-line Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a
              href="#catalog"
              onClick={(e) => {
                e.preventDefault();
                scrollToCatalog('all');
              }}
              className="nav-link-slide whitespace-nowrap shrink-0 transition-colors duration-200 hover:text-[#D4FF24]"
            >
              Catalog
            </a>
            <button
              type="button"
              onClick={() => scrollToCatalog('featured')}
              className="nav-link-slide whitespace-nowrap shrink-0 transition-colors duration-200 hover:text-[#D4FF24] cursor-pointer"
            >
              Featured
            </button>
            <a href="#showroom" className="nav-link-slide whitespace-nowrap shrink-0 transition-colors duration-200 hover:text-[#D4FF24]">
              Showroom
            </a>
            <a href="#contact" className="nav-link-slide whitespace-nowrap shrink-0 transition-colors duration-200 hover:text-[#D4FF24]">
              Contact
            </a>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button type="button" onClick={onOpenAdmin} className={`${btnPrimaryCls} text-xs px-4 py-2`}>
              {isAdminUnlocked ? 'Open Dashboard' : 'Admin Portal'}
            </button>
          </div>
        </div>
        <ScrollProgressBar />
      </header>

      <main id="top">
        {/* Full-Screen Hero with Angled Silver Laptop */}
        <section className="relative flex min-h-[calc(100svh-4rem)] flex-col justify-center overflow-hidden border-b border-white/10">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="animate-glow-breathe absolute -top-24 right-[6%] h-[520px] w-[620px] rounded-full bg-[#1558C9]/22 blur-[145px]" />
            <div
              className="animate-glow-breathe absolute bottom-8 left-[4%] h-[360px] w-[460px] rounded-full bg-[#D4FF24]/[0.07] blur-[140px]"
              style={{ animationDelay: '-3.5s' }}
            />
          </div>

          <div className="relative mx-auto flex w-full max-w-7xl flex-1 items-center px-4 sm:px-6 lg:px-8 pt-10 pb-8 sm:pt-12 sm:pb-10">
            <div className="grid w-full grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-8 items-center">
              {/* Left Editorial Copy */}
              <div className="lg:col-span-6 flex flex-col items-start gap-7 text-left">
                <h1 className="animate-hero-rise w-full leading-none" style={{ animationDelay: '40ms' }}>
                  <img
                    src={DARK_LOGO_PATH}
                    alt="MAX COMPUTER"
                    className="block w-full max-w-[380px] sm:max-w-[480px] lg:max-w-[580px] h-auto max-h-[172px] object-contain object-left"
                  />
                </h1>

                <p
                  className="animate-hero-rise -mt-9 sm:-mt-10 lg:-mt-[44px] mb-6 font-tagline text-[32px] sm:text-[40px] lg:text-[46px] leading-none font-normal tracking-normal text-slate-300"
                  style={{ animationDelay: '130ms' }}
                >
                  Where quality matters
                </p>

                <div className="animate-hero-rise flex flex-wrap items-center gap-3.5" style={{ animationDelay: '210ms' }}>
                  <button
                    type="button"
                    onClick={() => scrollToCatalog()}
                    className="group inline-flex items-center justify-center gap-2.5 rounded-lg bg-[#D4FF24] px-6 py-3.5 text-[18px] sm:text-[24px] lg:text-[28px] leading-none font-semibold text-[#030407] transition-all duration-200 hover:bg-[#C2EB1A] hover:-translate-y-0.5 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Explore catalog
                    <ArrowRight className="h-5 w-5 sm:h-6 sm:w-6 transition-transform duration-200 group-hover:translate-x-1" />
                  </button>
                  <a
                    href={getWhatsAppInquiryUrl('Hi MAX COMPUTER, I am looking for a laptop recommendation.')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2.5 rounded-lg border border-white/15 bg-[#0E131F] px-6 py-3.5 text-[18px] sm:text-[24px] lg:text-[28px] leading-none font-medium text-slate-100 transition-all duration-200 hover:border-[#1558C9] hover:bg-[#141B2D] hover:-translate-y-0.5 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <MessageCircle className="h-5 w-5 sm:h-6 sm:w-6 text-[#D4FF24]" />
                    WhatsApp desk
                  </a>
                </div>

                <div
                  className="animate-hero-rise flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 text-[18px] sm:text-[24px] lg:text-[28px] leading-snug text-slate-400"
                  style={{ animationDelay: '290ms' }}
                >
                  <a href="#showroom" className="inline-flex items-center gap-2 hover:text-[#D4FF24] transition-colors duration-200">
                    <MapPin className="h-5 w-5 sm:h-6 sm:w-6 shrink-0" />
                    Shree Nagar, Nanded
                  </a>
                  <span aria-hidden="true">·</span>
                  <a
                    href="tel:+919595933909"
                    className="inline-flex items-center gap-2 font-mono tabular-nums hover:text-[#D4FF24] transition-colors duration-200"
                  >
                    <Phone className="h-5 w-5 sm:h-6 sm:w-6 shrink-0" />
                    {STORE_PHONE}
                  </a>
                </div>
              </div>

              {/* Right Transparent Angled Silver Laptop */}
              <div className="lg:col-span-6 flex items-center justify-center lg:justify-end">
                <div className="animate-hero-laptop-in relative w-full max-w-[660px]" style={{ animationDelay: '120ms' }}>
                  <div
                    aria-hidden="true"
                    className="animate-glow-breathe pointer-events-none absolute inset-x-[8%] top-[14%] bottom-[12%] rounded-full bg-[#1558C9]/22 blur-[95px]"
                  />
                  <div className="animate-hero-float">
                    <img
                      src={heroSilverLaptopImg}
                      alt="Silver aluminum laptop angled toward the MAX COMPUTER logo"
                      className="relative w-full h-auto object-contain select-none drop-shadow-[0_26px_48px_rgba(0,0,0,0.68)]"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Catalog Explorer */}
        <section id="catalog" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
          <Reveal className="flex flex-col md:flex-row md:items-end justify-between gap-5">
            <div>
              <p className="text-xs font-medium tracking-wide text-[#D4FF24] mb-1.5">Laptop Catalog</p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">Explore our collection</h2>
              <p className="mt-1.5 text-sm text-slate-400">
                Click any model to inspect photos, walkthrough video, and complete specifications.
              </p>
            </div>

            {/* Segmented Tabs with Smooth Sliding Indicator */}
            <SlidingTabs
              ariaLabel="Catalog filter tabs"
              activeId={activeTab}
              onChange={setActiveTab}
              className="self-start"
              items={[
                { id: 'all', label: 'All models' },
                { id: 'featured', label: 'Featured' },
                { id: 'bestsellers', label: 'Best sellers' },
                { id: 'latest', label: 'Latest' },
              ]}
            />
          </Reveal>

          {/* Search & Filters Toolbar */}
          <Reveal delayMs={70} className="mt-6">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search brand, model, processor, graphics, RAM or storage..."
                  className={`${inputCls} pl-10`}
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  aria-expanded={showFilters}
                  onClick={() => setShowFilters((v) => !v)}
                  className={`${btnSecondaryCls} ${showFilters ? 'border-[#D4FF24]/60 text-[#D4FF24]' : ''}`}
                >
                  <SlidersHorizontal className={`h-4 w-4 transition-transform duration-200 ${showFilters ? 'rotate-90' : ''}`} />
                  Filters
                </button>
                {hasActiveFilters && (
                  <button type="button" onClick={resetFilters} className={`${btnSecondaryCls} animate-fade-in`}>
                    <RotateCcw className="h-4 w-4" />
                    Reset
                  </button>
                )}
              </div>
            </div>

            <SmoothCollapse open={showFilters} className={showFilters ? 'mt-3' : 'mt-0'}>
              <div className="rounded-xl border border-white/10 bg-[#0A0D14] p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  <select value={brand} onChange={(e) => setBrand(e.target.value)} className={inputCls}>
                    <option value="">All brands</option>
                    {filterOptions.brands.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <select value={condition} onChange={(e) => setCondition(e.target.value)} className={inputCls}>
                    <option value="">New &amp; used</option>
                    <option value="New">New</option>
                    <option value="Used">Used (certified)</option>
                  </select>
                  <select value={processor} onChange={(e) => setProcessor(e.target.value)} className={inputCls}>
                    <option value="">All processors</option>
                    {filterOptions.processors.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <select value={ram} onChange={(e) => setRam(e.target.value)} className={inputCls}>
                    <option value="">All RAM</option>
                    {filterOptions.rams.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <select value={storage} onChange={(e) => setStorage(e.target.value)} className={inputCls}>
                    <option value="">All storage</option>
                    {filterOptions.storages.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <span className="text-xs font-medium text-slate-400 min-w-[170px]">
                    Max budget:{' '}
                    <span className="font-mono font-semibold text-[#D4FF24] tabular-nums">
                      {maxBudget >= 300000 ? 'No limit' : formatINR(maxBudget)}
                    </span>
                  </span>
                  <input
                    type="range"
                    min={15000}
                    max={300000}
                    step={5000}
                    value={maxBudget}
                    onChange={(e) => setMaxBudget(Number(e.target.value))}
                    className="flex-1 min-w-[200px] accent-[#D4FF24]"
                  />
                </div>
              </div>
            </SmoothCollapse>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-3">
              <span className="tabular-nums">
                Showing {filteredProducts.length} of {displayProducts.length} laptops
              </span>
            </div>
          </Reveal>

          {/* 3-Column Product Grid */}
          <div className="mt-6">
            {filteredProducts.length ? (
              <div key={activeTab} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredProducts.map((p, index) => {
                  const thumb = thumbUrls.get(p.id);
                  const videoUrl = getProductVideoUrl(p);
                  const hasUploadedVideo = (data.mediaByProduct.get(p.id) || []).some((m) => m.kind === 'video');
                  const sold = soldCounts.get(p.id) || 0;
                  const waText = `Hi MAX COMPUTER, I am interested in ${p.brand} ${p.model} (${p.processor}, ${p.ram}, ${p.storage}) listed at ${formatINR(p.sellingPrice)}. Please share availability.`;

                  return (
                    <article
                      key={p.id}
                      style={{ animationDelay: `${getStaggerDelayMs(index, 50, 350)}ms` }}
                      onMouseEnter={() => {
                        if (videoUrl) setHoveredVideoId(p.id);
                      }}
                      onMouseLeave={() => setHoveredVideoId((cur) => (cur === p.id ? null : cur))}
                      className="group animate-card-in smooth-card flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0A0D14] hover:border-[#D4FF24]/45"
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#06080E]">
                        <button
                          type="button"
                          onClick={() => onInspectProduct(p, false)}
                          className="block h-full w-full cursor-pointer"
                        >
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={`${p.brand} ${p.model}`}
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.05]"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center text-slate-600 transition-colors duration-300 group-hover:text-slate-400">
                              <Laptop className="h-10 w-10 mb-1 transition-transform duration-300 group-hover:scale-110" />
                              <span className="text-xs font-medium">{p.brand}</span>
                            </div>
                          )}
                          {hoveredVideoId === p.id && videoUrl && (
                            <video
                              src={videoUrl}
                              autoPlay
                              muted
                              loop
                              playsInline
                              className="video-preview-fade absolute inset-0 h-full w-full object-cover bg-[#030407]"
                            />
                          )}
                        </button>
                        {(videoUrl || hasUploadedVideo) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onInspectProduct(p, true);
                            }}
                            aria-label={`Play ${p.model} video`}
                            className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-md border border-white/25 bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-[#D4FF24] backdrop-blur-sm transition-colors hover:border-[#D4FF24] hover:bg-black/90 cursor-pointer"
                          >
                            <Play className="h-3 w-3 fill-current" />
                            Video
                          </button>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col p-5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                          <span className="font-medium text-slate-200">{p.brand}</span>
                          <span aria-hidden="true">·</span>
                          <span>{p.condition}</span>
                          {sold > 0 && activeTab === 'bestsellers' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-[#60A5FA] tabular-nums">{sold} sold</span>
                            </>
                          )}
                        </div>

                        <h3 className="mt-1.5 text-base font-semibold tracking-tight text-white">
                          <button
                            type="button"
                            onClick={() => onInspectProduct(p)}
                            className="text-left hover:text-[#D4FF24] transition-colors cursor-pointer"
                          >
                            {p.model}
                          </button>
                        </h3>

                        <p className="mt-1.5 text-xs text-slate-300 leading-relaxed line-clamp-1">
                          {[p.processor, p.ram, p.storage].filter(Boolean).join(' · ') || 'Custom configuration'}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 leading-relaxed line-clamp-1">
                          {[p.graphics, p.display].filter(Boolean).join(' · ')}
                        </p>

                        <div className="mt-auto pt-4">
                          <div className="flex items-baseline justify-between gap-2 border-t border-white/10 pt-3.5">
                            <span className="font-mono text-lg font-semibold text-[#D4FF24] tabular-nums">
                              {formatINR(p.sellingPrice)}
                            </span>
                            <span className="text-[11px] text-slate-400 truncate max-w-[140px]" title={p.warranty}>
                              {p.warranty}
                            </span>
                          </div>

                          <div className="mt-3.5 grid grid-cols-[1fr_auto_auto] gap-2">
                            <button
                              type="button"
                              onClick={() => onInspectProduct(p)}
                              className={`${btnAccentCls} h-9 px-3.5 text-xs`}
                            >
                              Inspect specs
                            </button>
                            <a
                              href="tel:+919595933909"
                              aria-label={`Call about ${p.model}`}
                              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-[#0E131F] text-slate-100 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-[#1558C9] hover:bg-[#141B2D] active:scale-[0.97] cursor-pointer"
                            >
                              <Phone className="h-4 w-4" />
                            </a>
                            <a
                              href={getWhatsAppInquiryUrl(waText)}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`WhatsApp about ${p.model}`}
                              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-[#0E131F] text-[#D4FF24] transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-[#D4FF24]/60 hover:bg-[#141B2D] active:scale-[0.97] cursor-pointer"
                            >
                              <MessageCircle className="h-4 w-4" />
                            </a>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                title={displayProducts.length === 0 ? 'No laptops listed yet' : 'No matching laptops found'}
                description={
                  displayProducts.length === 0
                    ? 'Add laptops from the Admin Display section to showcase them here.'
                    : activeTab === 'bestsellers'
                      ? 'Best-selling models appear here once store invoices are recorded.'
                      : 'Try adjusting your search query or clearing the active filters.'
                }
                action={
                  displayProducts.length === 0 ? (
                    <button type="button" onClick={onOpenAdmin} className={btnSecondaryCls}>
                      Open Admin Portal
                    </button>
                  ) : (
                    <button type="button" onClick={resetFilters} className={btnSecondaryCls}>
                      Clear filters
                    </button>
                  )
                }
              />
            )}
          </div>
        </section>

        {/* Showroom & Map */}
        <section id="showroom" className="border-t border-white/10 bg-[#06080E]">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <Reveal className="lg:col-span-5 flex flex-col justify-between gap-6">
                <div>
                  <p className="text-xs font-medium tracking-wide text-[#D4FF24] mb-1.5">Showroom &amp; Service Desk</p>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                    Visit MAX COMPUTER in Nanded
                  </h2>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-400">
                    Compare displays side by side, test keyboards and thermals hands-on, and get direct configuration advice from our team.
                  </p>
                </div>

                <div className="smooth-kpi space-y-4 rounded-xl border border-white/10 bg-[#0A0D14] p-5">
                  <div className="flex items-start gap-3">
                    <MapPin className="h-4 w-4 text-[#D4FF24] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-medium text-slate-400">Address</p>
                      <p className="mt-0.5 text-sm font-medium text-white leading-snug">
                        {data.settings.storeAddress}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 border-t border-white/[0.06] pt-4">
                    <Clock className="h-4 w-4 text-[#D4FF24] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-medium text-slate-400">Opening hours</p>
                      <p className="mt-0.5 text-sm text-slate-200 leading-snug">{data.settings.storeHours}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 border-t border-white/[0.06] pt-4">
                    <Phone className="h-4 w-4 text-[#D4FF24] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-medium text-slate-400">Direct lines</p>
                      <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-sm font-semibold text-white tabular-nums">
                        <a href="tel:+919595933909" className="hover:text-[#D4FF24] transition-colors">
                          {STORE_PHONE}
                        </a>
                        <a href="tel:+918329606757" className="hover:text-[#D4FF24] transition-colors">
                          {STORE_PHONE_ALT}
                        </a>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap gap-3">
                    <a
                      href={getMapSearchUrl(data.settings.storeAddress)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={btnPrimaryCls}
                    >
                      Open in Google Maps
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <a href="tel:+919595933909" className={btnSecondaryCls}>
                      Call showroom
                    </a>
                  </div>
                  <p className="font-mono text-[11px] text-slate-500 tabular-nums">{STORE_COORDS}</p>
                </div>
              </Reveal>

              <Reveal delayMs={110} variant="scale" className="lg:col-span-7 overflow-hidden rounded-xl border border-white/10 bg-[#0A0D14] min-h-[340px]">
                <iframe
                  title="MAX COMPUTER showroom location map"
                  src="https://maps.google.com/maps?q=19.178444,77.304611&z=17&output=embed"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  allowFullScreen
                  className="h-full min-h-[340px] w-full border-0"
                />
              </Reveal>
            </div>
          </div>
        </section>
      </main>

      {/* Midnight Black Footer */}
      <footer id="contact" className="border-t border-white/10 bg-[#030407]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            <Reveal className="md:col-span-5 space-y-3">
              <img src={DARK_LOGO_PATH} alt="MAX COMPUTER" className="h-8 w-auto object-contain" />
              <p className="max-w-sm text-sm leading-relaxed text-slate-400">
                Your trusted laptop destination in Nanded for gaming rigs, creator machines, business ultrabooks, and everyday computing.
              </p>
            </Reveal>

            <Reveal delayMs={70} className="md:col-span-3 space-y-2.5 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Storefront</p>
              <ul className="space-y-2 text-slate-300">
                <li>
                  <a
                    href="#catalog"
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToCatalog('all');
                    }}
                    className="hover:text-[#D4FF24] transition-colors"
                  >
                    All Laptops
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => scrollToCatalog('featured')}
                    className="hover:text-[#D4FF24] transition-colors cursor-pointer"
                  >
                    Featured Picks
                  </button>
                </li>
                <li>
                  <a href="#showroom" className="hover:text-[#D4FF24] transition-colors">
                    Showroom Map
                  </a>
                </li>
                <li>
                  <button type="button" onClick={onOpenAdmin} className="hover:text-[#D4FF24] transition-colors cursor-pointer">
                    Admin Portal
                  </button>
                </li>
              </ul>
            </Reveal>

            <Reveal delayMs={140} className="md:col-span-4 space-y-2.5 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Direct Contact</p>
              <ul className="space-y-2 text-slate-300">
                <li>
                  <a href="tel:+919595933909" className="font-mono tabular-nums hover:text-[#D4FF24] transition-colors">
                    {STORE_PHONE}
                  </a>
                </li>
                <li>
                  <a href="tel:+918329606757" className="font-mono tabular-nums hover:text-[#D4FF24] transition-colors">
                    {STORE_PHONE_ALT}
                  </a>
                </li>
                <li>
                  <a
                    href={getWhatsAppInquiryUrl('Hi MAX COMPUTER, I would like to inquire about a laptop.')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 hover:text-[#D4FF24] transition-colors"
                  >
                    <MessageCircle className="h-3.5 w-3.5 text-[#D4FF24]" />
                    WhatsApp Support
                  </a>
                </li>
                <li className="text-xs text-slate-400 leading-relaxed pt-1">{data.settings.storeAddress}</li>
              </ul>
            </Reveal>
          </div>

          <div className="mt-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-t border-white/10 pt-6 text-xs text-slate-500">
            <p>© {new Date().getFullYear()} MAX COMPUTER. All rights reserved.</p>
            <p>All prices displayed in Indian Rupees (INR).</p>
          </div>
        </div>
      </footer>
    </div>
  );
};
