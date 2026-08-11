/**
 * Pre-analysis candidate scoring. Cheap heuristic to rank candidates before
 * running expensive indicator analysis. Scores 0-1.
 */

import type { Candidate } from './scanner.js';

export interface CandidateScore {
  candidate: Candidate;
  score: number;
  breakdown: {
    volumeScore: number;
    momentumScore: number;
    liquidityScore: number;
    ageScore: number;
  };
}

/**
 * Score a candidate on [0, 1] using lightweight heuristics.
 * Higher = more worth analyzing with indicators.
 */
export function scoreCandidate(candidate: Candidate): CandidateScore {
  const volumeScore = computeVolumeScore(candidate.volume24h);
  const momentumScore = computeMomentumScore(candidate.priceChange1h, candidate.priceChange24h);
  const liquidityScore = computeLiquidityScore(candidate.liquidityUsd);
  const ageScore = computeAgeScore(candidate.pairCreatedAt);

  const score =
    volumeScore * 0.35 +
    momentumScore * 0.30 +
    liquidityScore * 0.20 +
    ageScore * 0.15;

  return {
    candidate,
    score: Math.min(Math.max(score, 0), 1),
    breakdown: { volumeScore, momentumScore, liquidityScore, ageScore },
  };
}

/**
 * Score and rank candidates. Returns only those above the threshold, sorted best-first.
 */
export function rankCandidates(candidates: Candidate[], threshold: number = 0.4): CandidateScore[] {
  return candidates
    .map(scoreCandidate)
    .filter((s) => s.score >= threshold)
    .sort((a, b) => b.score - a.score);
}

function computeVolumeScore(volume24h?: number): number {
  if (volume24h == null || volume24h <= 0) return 0.1;
  if (volume24h >= 1_000_000) return 1.0;
  if (volume24h >= 500_000) return 0.85;
  if (volume24h >= 100_000) return 0.7;
  if (volume24h >= 50_000) return 0.5;
  if (volume24h >= 10_000) return 0.3;
  return 0.15;
}

function computeMomentumScore(priceChange1h?: number, priceChange24h?: number): number {
  const h1 = priceChange1h ?? 0;
  const h24 = priceChange24h ?? 0;

  // Strong positive 1h momentum is the best signal
  let score = 0;
  if (h1 > 50) score = 1.0;
  else if (h1 > 20) score = 0.85;
  else if (h1 > 10) score = 0.7;
  else if (h1 > 5) score = 0.55;
  else if (h1 > 0) score = 0.35;
  else score = 0.1;

  // Bonus if 24h is also positive but not extreme (avoid buying after 500% pump)
  if (h24 > 0 && h24 < 200) score = Math.min(score + 0.1, 1.0);
  // Penalty if 24h is extreme (already pumped too much)
  if (h24 > 500) score *= 0.5;

  return score;
}

function computeLiquidityScore(liquidityUsd?: number): number {
  if (liquidityUsd == null) return 0.3;
  if (liquidityUsd >= 100_000) return 1.0;
  if (liquidityUsd >= 50_000) return 0.8;
  if (liquidityUsd >= 10_000) return 0.5;
  if (liquidityUsd >= 5_000) return 0.25;
  return 0;
}

function computeAgeScore(pairCreatedAt?: number): number {
  if (pairCreatedAt == null) return 0.3;
  const ageMinutes = (Date.now() - pairCreatedAt) / 60_000;
  // Sweet spot: 5 minutes to 2 hours old
  if (ageMinutes >= 5 && ageMinutes <= 120) return 1.0;
  if (ageMinutes < 5) return 0.5; // too fresh, might rug
  if (ageMinutes <= 360) return 0.7; // 2-6 hours, still ok
  if (ageMinutes <= 1440) return 0.4; // 6-24 hours
  return 0.15; // older than 24h
}
