import type { ChartRenderers } from './chart-draw';

/** The web build and tests have no Skia: charts draw with SVG there. The phone loads charts-skia.native.tsx. */
export const SKIA_CHARTS: ChartRenderers | null = null;
