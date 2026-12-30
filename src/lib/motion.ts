/**
 * Pure animation math helpers (compositor-friendly, zero DOM coupling).
 */

export const MAX_STAGGER_DELAY_MS = 420;
export const DEFAULT_STAGGER_STEP_MS = 45;

/**
 * Returns a clamped staggered entrance delay in milliseconds for card/row indexes
 * so large grids never feel sluggish waiting for late items.
 */
export function getStaggerDelayMs(
  index: number,
  stepMs: number = DEFAULT_STAGGER_STEP_MS,
  maxDelayMs: number = MAX_STAGGER_DELAY_MS
): number {
  if (!Number.isFinite(index) || index <= 0) return 0;
  const safeStep = Number.isFinite(stepMs) && stepMs > 0 ? stepMs : 0;
  const safeMax = Number.isFinite(maxDelayMs) && maxDelayMs >= 0 ? maxDelayMs : MAX_STAGGER_DELAY_MS;
  return Math.min(Math.round(index * safeStep), safeMax);
}

/**
 * Returns a normalized 0..1 scroll progress ratio for compositor `scaleX(...)` bars.
 */
export function computeScrollProgress(
  scrollY: number,
  scrollHeight: number,
  innerHeight: number
): number {
  const maxScroll = scrollHeight - innerHeight;
  if (!Number.isFinite(maxScroll) || maxScroll <= 0) return 0;
  if (!Number.isFinite(scrollY) || scrollY <= 0) return 0;
  return Math.min(1, Math.max(0, scrollY / maxScroll));
}

/**
 * Computes sliding indicator transform geometry relative to a tab container.
 */
export interface IndicatorRect {
  x: number;
  width: number;
  visible: boolean;
}

export function computeIndicatorRect(
  containerLeft: number,
  targetLeft: number,
  targetWidth: number
): IndicatorRect {
  if (
    !Number.isFinite(containerLeft) ||
    !Number.isFinite(targetLeft) ||
    !Number.isFinite(targetWidth) ||
    targetWidth <= 0
  ) {
    return { x: 0, width: 0, visible: false };
  }
  return {
    x: Math.max(0, Math.round((targetLeft - containerLeft) * 100) / 100),
    width: Math.round(targetWidth * 100) / 100,
    visible: true,
  };
}

/**
 * Resolves effective animation duration respecting user reduced-motion preference.
 */
export function resolveMotionDurationMs(baseMs: number, prefersReducedMotion: boolean): number {
  if (prefersReducedMotion || !Number.isFinite(baseMs) || baseMs <= 0) return 0;
  return Math.round(baseMs);
}
