import type { AspectRatioId } from '@guangxia/shared'

export interface ImageDimensions {
  width: number
  height: number
  ratio: number // width / height
}

const dimensionsCache = new Map<string, ImageDimensions>()

export function recordImageDimensions(
  url: string | undefined,
  width: number,
  height: number,
): ImageDimensions | null {
  if (!url || width <= 0 || height <= 0) return null
  const entry: ImageDimensions = {
    width,
    height,
    ratio: width / height,
  }
  dimensionsCache.set(url, entry)
  return entry
}

export function getCachedImageDimensions(
  url: string | undefined,
): ImageDimensions | undefined {
  if (!url) return undefined
  return dimensionsCache.get(url)
}

export function getCachedImageRatio(url: string | undefined): number | undefined {
  return getCachedImageDimensions(url)?.ratio
}

export function formatRatioLabel(width: number, height: number): string {
  if (width <= 0 || height <= 0) return ''
  const r = width / height
  if (Math.abs(r - 1) <= 0.06) return '1:1'
  if (Math.abs(r - 0.75) <= 0.06) return '3:4'
  if (Math.abs(r - 1.333) <= 0.08) return '4:3'
  if (Math.abs(r - 0.5625) <= 0.06) return '9:16'
  if (Math.abs(r - 1.777) <= 0.1) return '16:9'
  if (Math.abs(r - 0.667) <= 0.05) return '2:3'
  if (Math.abs(r - 1.5) <= 0.06) return '3:2'
  return r < 1 ? `1:${(1 / r).toFixed(1)}` : `${r.toFixed(1)}:1`
}

export function inferAspectRatioId(ratio: number | undefined): AspectRatioId {
  if (!ratio || !Number.isFinite(ratio)) return '3:4'
  if (ratio >= 1.55) return '16:9'
  if (ratio >= 1.15) return '4:3'
  if (ratio >= 0.9 && ratio <= 1.1) return '1:1'
  if (ratio <= 0.63) return '9:16'
  return '3:4'
}
