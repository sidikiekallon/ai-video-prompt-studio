export interface GeneratedAssetRecord {
  filename: string;
  mimeType: string;
  kind: 'video' | 'image';
  label?: string;
}

// Studio runs in Free Access mode with zero credit charge
export const FREE_ACCESS_MODE = true;

export function calculateVideoCreditCost(_params: {
  durationSec: number;
  resolution: string;
  variations: number;
  costMultiplierPct: number;
}): number {
  if (FREE_ACCESS_MODE) return 0;
  return 0;
}

export function calculateImageCreditCost(_params: {
  quality: string;
  variations: number;
  model: string;
  costMultiplierPct: number;
}): number {
  if (FREE_ACCESS_MODE) return 0;
  return 0;
}
