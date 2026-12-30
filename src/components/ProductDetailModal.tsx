import React, { useEffect, useMemo, useState } from 'react';
import { Phone, MessageCircle, ShieldCheck, Laptop, Play } from 'lucide-react';
import type { Product, ProductMedia } from '../types';
import {
  STORE_PHONE,
  STORE_PHONE_ALT,
  formatINR,
  getProductVideoUrl,
  getWhatsAppInquiryUrl,
} from '../lib/format';
import { Modal, btnAccentCls, btnSecondaryCls } from './ui';

interface Props {
  product: Product | null;
  media: ProductMedia[];
  lowStockThreshold: number;
  initialVideo?: boolean;
  onClose: () => void;
}

export const ProductDetailModal: React.FC<Props> = ({
  product,
  media,
  initialVideo = false,
  onClose,
}) => {
  const [selectedIndex, setSelectedIndex] = useState(0);

  const blobItems = useMemo(() => {
    return media.map((m) => {
      const hasRemoteUrl = Boolean(m.url);
      const url = m.url || (m.blob ? URL.createObjectURL(m.blob) : '');
      const hasRemoteThumb = Boolean(m.thumbUrl);
      const thumbUrl = m.thumbUrl || (m.thumbBlob ? URL.createObjectURL(m.thumbBlob) : null);
      return {
        id: m.id,
        kind: m.kind,
        name: m.name,
        url,
        thumbUrl,
        isObjectUrl: !hasRemoteUrl && Boolean(m.blob),
        isThumbObjectUrl: !hasRemoteThumb && Boolean(m.thumbBlob),
      };
    }).filter((item) => Boolean(item.url));
  }, [media]);

  useEffect(() => {
    return () => {
      for (const u of blobItems) {
        try {
          if (u.isObjectUrl) URL.revokeObjectURL(u.url);
          if (u.isThumbObjectUrl && u.thumbUrl) URL.revokeObjectURL(u.thumbUrl);
        } catch {
          // noop
        }
      }
    };
  }, [blobItems]);

  const mediaUrls = useMemo(() => {
    const items = [...blobItems];
    const catalogVideoUrl = product ? getProductVideoUrl(product) : null;
    if (catalogVideoUrl && !items.some((m) => m.url === catalogVideoUrl)) {
      items.push({
        id: `catalog-video-${product?.id}`,
        kind: 'video',
        name: `${product?.model || 'Laptop'} Showcase Video`,
        url: catalogVideoUrl,
        thumbUrl: null,
        isObjectUrl: false,
        isThumbObjectUrl: false,
      });
    }
    return items;
  }, [blobItems, product]);

  useEffect(() => {
    if (!product) {
      setSelectedIndex(0);
      return;
    }
    if (initialVideo) {
      const vidIdx = mediaUrls.findIndex((m) => m.kind === 'video');
      setSelectedIndex(vidIdx >= 0 ? vidIdx : 0);
    } else {
      setSelectedIndex(0);
    }
  }, [product, initialVideo, mediaUrls.length]);

  if (!product) return null;

  const active = mediaUrls[selectedIndex];
  const waText = `Hi MAX COMPUTER, I would like to inquire about ${product.brand} ${product.model} (${product.processor}, ${product.ram}, ${product.storage}) listed at ${formatINR(product.sellingPrice)}.`;

  const specs = [
    ['Brand', product.brand],
    ['Model', product.model],
    ['Processor', product.processor],
    ['Memory', product.ram],
    ['Storage', product.storage],
    ['Graphics', product.graphics],
    ['Display', product.display],
    ['Operating system', product.os],
    ['Condition', product.condition],
    ['Warranty', product.warranty],
    ['HSN code', product.hsnCode || '8471'],
  ];

  return (
    <Modal
      open={Boolean(product)}
      title={`${product.brand} ${product.model}`}
      onClose={onClose}
      maxWidth="2xl"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-6 space-y-3">
          <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-white/10 bg-[#06080E] flex items-center justify-center">
            {active ? (
              active.kind === 'video' ? (
                <video
                  key={active.url}
                  src={active.url}
                  controls
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  className="animate-media-swap h-full w-full object-contain bg-[#030407]"
                />
              ) : (
                <img
                  key={active.url}
                  src={active.url}
                  alt={`${product.brand} ${product.model}`}
                  className="animate-media-swap h-full w-full object-cover"
                />
              )
            ) : (
              <div className="flex flex-col items-center gap-2 text-slate-600">
                <Laptop className="h-10 w-10" />
                <span className="text-xs font-medium">{product.brand} {product.model}</span>
              </div>
            )}
          </div>

          {mediaUrls.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {mediaUrls.map((m, idx) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  aria-label={m.kind === 'video' ? `Play ${product.model} video` : `View media ${idx + 1}`}
                  className={`h-14 w-20 overflow-hidden rounded-lg border-2 transition-all duration-200 hover:scale-[1.04] active:scale-[0.97] cursor-pointer bg-[#06080E] ${
                    idx === selectedIndex ? 'border-[#D4FF24] shadow-[0_0_12px_rgba(212,255,36,0.22)]' : 'border-white/10 hover:border-white/30'
                  }`}
                >
                  {m.kind === 'video' ? (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 bg-[#030407] text-[10px] font-mono text-[#D4FF24]">
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>VIDEO</span>
                    </div>
                  ) : (
                    <img
                      src={m.thumbUrl || m.url}
                      alt={`${product.model} preview ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-medium text-slate-200">{product.brand}</span>
              <span aria-hidden="true">·</span>
              <span>{product.condition}</span>
            </div>
            <h3 className="mt-1.5 text-2xl font-bold tracking-tight text-white">{product.model}</h3>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#D4FF24] tabular-nums">
              {formatINR(product.sellingPrice)}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              {product.description || 'Verified laptop tested and certified by MAX COMPUTER engineers.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <a
              href={getWhatsAppInquiryUrl(waText)}
              target="_blank"
              rel="noopener noreferrer"
              className={btnAccentCls}
            >
              <MessageCircle className="h-4 w-4" />
              Inquire on WhatsApp
            </a>
            <a href="tel:+919595933909" className={btnSecondaryCls}>
              <Phone className="h-4 w-4" />
              {STORE_PHONE}
            </a>
            <a href="tel:+918329606757" className={btnSecondaryCls}>
              {STORE_PHONE_ALT}
            </a>
          </div>

          <div className="flex items-center gap-2 border-t border-white/10 pt-4 text-xs text-slate-300">
            <ShieldCheck className="h-4 w-4 text-[#D4FF24] shrink-0" />
            <span>{product.warranty}</span>
          </div>

          <div className="overflow-hidden rounded-lg border border-white/10">
            <table className="w-full text-sm">
              <tbody>
                {specs.map(([label, value], i) => (
                  <tr key={label} className={i % 2 === 0 ? 'bg-[#06080E]' : 'bg-[#0E131F]'}>
                    <th className="w-[38%] px-4 py-2.5 text-left text-xs font-medium text-slate-400">
                      {label}
                    </th>
                    <td className="px-4 py-2.5 text-xs font-medium text-slate-100">
                      {value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Modal>
  );
};
