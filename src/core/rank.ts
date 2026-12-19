import type { Locale, RankTierId } from './types';

export interface RankTierInfo {
  id: RankTierId;
  minElo: number;
  color: string;
  bg: string;
  labelVi: string;
  labelEn: string;
  icon: string;
}

export const RANK_TIERS: readonly RankTierInfo[] = [
  { id: 'bronze', minElo: 0, color: '#d97706', bg: 'rgba(217,119,6,0.16)', labelVi: 'Đồng', labelEn: 'Bronze', icon: '🥉' },
  { id: 'silver', minElo: 900, color: '#cbd5e1', bg: 'rgba(203,213,225,0.16)', labelVi: 'Bạc', labelEn: 'Silver', icon: '🥈' },
  { id: 'gold', minElo: 1100, color: '#facc15', bg: 'rgba(250,204,21,0.16)', labelVi: 'Vàng', labelEn: 'Gold', icon: '🥇' },
  { id: 'platinum', minElo: 1300, color: '#22d3ee', bg: 'rgba(34,211,238,0.16)', labelVi: 'Bạch Kim', labelEn: 'Platinum', icon: '💠' },
  { id: 'diamond', minElo: 1500, color: '#60a5fa', bg: 'rgba(96,165,250,0.18)', labelVi: 'Kim Cương', labelEn: 'Diamond', icon: '💎' },
  { id: 'master', minElo: 1700, color: '#c084fc', bg: 'rgba(192,132,252,0.18)', labelVi: 'Cao Thủ', labelEn: 'Master', icon: '👑' },
  { id: 'grandmaster', minElo: 1900, color: '#fb7185', bg: 'rgba(251,113,133,0.2)', labelVi: 'Đại Cao Thủ', labelEn: 'Grandmaster', icon: '🔥' },
];

export function getRankTier(elo: number): RankTierInfo {
  let current = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (elo >= tier.minElo) current = tier;
  }
  return current;
}

export function formatRankLabel(elo: number, locale: Locale): string {
  const tier = getRankTier(elo);
  return `${tier.icon} ${locale === 'en' ? tier.labelEn : tier.labelVi} (${elo})`;
}

/** Standard ELO rating delta for a 1v1 match (outcome: 1 = win, 0 = loss, 0.5 = draw). */
export function computeEloDelta(
  playerElo: number,
  opponentElo: number,
  outcome: 0 | 0.5 | 1,
  gamesPlayed = 10,
): number {
  const k = gamesPlayed < 30 ? 32 : 24;
  const expected = 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
  return Math.round(k * (outcome - expected));
}
