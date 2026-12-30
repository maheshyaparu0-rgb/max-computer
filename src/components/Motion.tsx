import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  computeIndicatorRect,
  computeScrollProgress,
  getStaggerDelayMs,
  type IndicatorRect,
} from '../lib/motion';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

interface RevealProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
  staggerIndex?: number;
  variant?: 'up' | 'fade' | 'scale';
  threshold?: number;
}

/**
 * Viewport-aware reveal wrapper using compositor-only transform/opacity.
 * Falls back immediately to visible if IntersectionObserver is unavailable
 * or if the user prefers reduced motion.
 */
export const Reveal: React.FC<RevealProps> = ({
  children,
  className = '',
  delayMs,
  staggerIndex,
  variant = 'up',
  threshold = 0.08,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const [visible, setVisible] = useState(() => {
    if (reduced) return true;
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return true;
    return false;
  });

  useEffect(() => {
    if (reduced) {
      setVisible(true);
      return;
    }
    const el = ref.current;
    if (!el || visible) return;

    // Immediately reveal elements already within or above the initial viewport
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.96) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold, rootMargin: '0px 0px -32px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [reduced, threshold, visible]);

  const effectiveDelay =
    delayMs !== undefined
      ? delayMs
      : staggerIndex !== undefined
        ? getStaggerDelayMs(staggerIndex)
        : 0;

  const hiddenClass =
    variant === 'scale'
      ? 'opacity-0 scale-[0.96] translate-y-2'
      : variant === 'fade'
        ? 'opacity-0'
        : 'opacity-0 translate-y-5';

  return (
    <div
      ref={ref}
      style={!reduced && effectiveDelay > 0 ? { transitionDelay: `${effectiveDelay}ms` } : undefined}
      className={`reveal-surface ${visible || reduced ? 'reveal-visible' : hiddenClass} ${className}`}
    >
      {children}
    </div>
  );
};

/**
 * Hairline scroll-progress bar rendered via GPU `transform: scaleX(...)`.
 */
export const ScrollProgressBar: React.FC<{ className?: string }> = ({ className = '' }) => {
  const barRef = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (reduced) return;
    let rafId = 0;

    const update = () => {
      rafId = 0;
      const el = barRef.current;
      if (!el) return;
      const progress = computeScrollProgress(
        window.scrollY,
        document.documentElement.scrollHeight,
        window.innerHeight
      );
      el.style.transform = `scaleX(${progress})`;
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [reduced]);

  if (reduced) return null;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden ${className}`}
    >
      <div
        ref={barRef}
        className="h-full w-full origin-left bg-[#D4FF24] will-change-transform"
        style={{ transform: 'scaleX(0)' }}
      />
    </div>
  );
};

interface SlidingTabItem<T extends string> {
  id: T;
  label: string;
}

interface SlidingTabsProps<T extends string> {
  items: Array<SlidingTabItem<T>>;
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
  className?: string;
  variant?: 'pill' | 'underline';
}

/**
 * Accessible segmented tabs with a smooth compositor-animated sliding indicator.
 */
export function SlidingTabs<T extends string>({
  items,
  activeId,
  onChange,
  ariaLabel,
  className = '',
  variant = 'pill',
}: SlidingTabsProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Map<T, HTMLButtonElement>>(new Map());
  const [indicator, setIndicator] = useState<IndicatorRect>({ x: 0, width: 0, visible: false });
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const measure = () => {
      const container = containerRef.current;
      const activeBtn = buttonRefs.current.get(activeId);
      if (!container || !activeBtn) return;
      const cRect = container.getBoundingClientRect();
      const bRect = activeBtn.getBoundingClientRect();
      setIndicator(computeIndicatorRect(cRect.left, bRect.left, bRect.width));
    };

    measure();
    const raf = window.requestAnimationFrame(() => setReady(true));
    window.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
    };
  }, [activeId, items]);

  if (variant === 'underline') {
    return (
      <div
        ref={containerRef}
        role="tablist"
        aria-label={ariaLabel}
        className={`relative flex flex-wrap items-center gap-6 text-sm font-medium ${className}`}
      >
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <button
              key={item.id}
              ref={(el) => {
                if (el) buttonRefs.current.set(item.id, el);
                else buttonRefs.current.delete(item.id);
              }}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(item.id)}
              className={`relative pb-3.5 transition-colors duration-200 cursor-pointer whitespace-nowrap ${
                active ? 'text-[#D4FF24] font-semibold' : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
        {indicator.visible && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-0 left-0 h-[2px] rounded-full bg-[#D4FF24] ${
              ready ? 'sliding-indicator' : ''
            }`}
            style={{
              width: `${indicator.width}px`,
              transform: `translate3d(${indicator.x}px, 0, 0)`,
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`relative inline-flex items-center rounded-lg border border-white/10 bg-[#0A0D14] p-1 ${className}`}
    >
      {indicator.visible && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1 bottom-1 left-0 rounded-md bg-[#D4FF24] ${
            ready ? 'sliding-indicator' : ''
          }`}
          style={{
            width: `${indicator.width}px`,
            transform: `translate3d(${indicator.x}px, 0, 0)`,
          }}
        />
      )}
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            ref={(el) => {
              if (el) buttonRefs.current.set(item.id, el);
              else buttonRefs.current.delete(item.id);
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`relative z-10 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors duration-200 whitespace-nowrap cursor-pointer ${
              active ? 'text-[#030407]' : 'text-slate-400 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Smooth height-less accordion reveal using CSS grid-template-rows.
 */
export const SmoothCollapse: React.FC<{
  open: boolean;
  children: React.ReactNode;
  className?: string;
}> = ({ open, children, className = '' }) => (
  <div
    className={`smooth-collapse ${open ? 'smooth-collapse-open' : 'pointer-events-none'} ${className}`}
    aria-hidden={!open}
  >
    <div className="min-h-0 overflow-hidden">
      <div className={`transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`}>
        {children}
      </div>
    </div>
  </div>
);
