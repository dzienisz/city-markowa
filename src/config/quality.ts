export type QualityTier = 'low' | 'medium' | 'high';

export interface QualityProfile {
  tier: QualityTier;
  label: string;
  isMobile: boolean;
  maxDpr: number;
  useBloom: boolean;
  csmCascades: number;
  shadowMapSize: number;
  shadowMaxFar: number;
  terrainTexSize: number;
  terrainSegs: number;
  maxTrees: number;
  maxShrubs: number;
  maxGrass: number;
  maxCrops: number;
}

const STORAGE_KEY = 'markowa3d_quality_v1';

const PROFILES: Record<QualityTier, Omit<QualityProfile, 'isMobile'>> = {
  low: {
    tier: 'low',
    label: 'Niska (Tel.)',
    maxDpr: 1.25,
    useBloom: false,
    csmCascades: 1,
    shadowMapSize: 1024,
    shadowMaxFar: 140,
    terrainTexSize: 2048,
    terrainSegs: 180,
    maxTrees: 4200,
    maxShrubs: 800,
    maxGrass: 3500,
    maxCrops: 4500,
  },
  medium: {
    tier: 'medium',
    label: 'Średnia',
    maxDpr: 1.5,
    useBloom: false,
    csmCascades: 2,
    shadowMapSize: 1024,
    shadowMaxFar: 210,
    terrainTexSize: 4096,
    terrainSegs: 260,
    maxTrees: 9600,
    maxShrubs: 1600,
    maxGrass: 9500,
    maxCrops: 10000,
  },
  high: {
    tier: 'high',
    label: 'Wysoka',
    maxDpr: 2.0,
    useBloom: true,
    csmCascades: 3,
    shadowMapSize: 1536,
    shadowMaxFar: 280,
    terrainTexSize: 4096,
    terrainSegs: 300,
    maxTrees: 9600,
    maxShrubs: 2200,
    maxGrass: 16200,
    maxCrops: 16000,
  },
};

export function detectIsMobile(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    window.innerWidth <= 820 ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  );
}

export function loadQualityProfile(): QualityProfile {
  const isMobile = detectIsMobile();
  let tier: QualityTier = isMobile ? 'low' : 'medium';
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as QualityTier | null;
    if (saved === 'low' || saved === 'medium' || saved === 'high') {
      tier = saved;
    }
  } catch {
    // ignore storage errors
  }
  return { ...PROFILES[tier], isMobile };
}

export function saveQualityTier(tier: QualityTier): void {
  try {
    localStorage.setItem(STORAGE_KEY, tier);
  } catch {
    // ignore
  }
}

export function nextQualityTier(tier: QualityTier): QualityTier {
  if (tier === 'low') return 'medium';
  if (tier === 'medium') return 'high';
  return 'low';
}
