export function mmToCm(mm: number): number {
  return Math.round(mm * 10) / 100
}

export function formatCm(mm: number): string {
  return String(mmToCm(mm))
}

export function cmToMm(cm: number): number {
  return Math.round(cm * 100) / 10
}
