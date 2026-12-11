// src/game/modes/ArcadeConfig.ts
import { FighterId } from '../characters/RosterConfig';
import { StageId } from '../stages/StageConfig';
import { AIDifficulty } from '../ai/FighterAIController';

export interface ArcadeStageSpec {
  stageNumber: number;
  opponentId: FighterId;
  stageId: StageId;
  difficulty: AIDifficulty;
  subtitle: string;
  bonusCoins: number;
  bonusXp: number;
  isBoss?: boolean;
  bossHealthMultiplier?: number;
}

export const ARCADE_LADDER: ArcadeStageSpec[] = [
  {
    stageNumber: 1,
    opponentId: 'SHADOW',
    stageId: 'SHADOW_SUNSET',
    difficulty: 'EASY',
    subtitle: 'Twilight Initiation',
    bonusCoins: 60,
    bonusXp: 80,
  },
  {
    stageNumber: 2,
    opponentId: 'BLAZE',
    stageId: 'VOLCANIC_BATTLEFIELD',
    difficulty: 'EASY',
    subtitle: 'Infernal Pit',
    bonusCoins: 80,
    bonusXp: 110,
  },
  {
    stageNumber: 3,
    opponentId: 'FROST',
    stageId: 'FROZEN_WASTELAND',
    difficulty: 'NORMAL',
    subtitle: 'Glacial Summit',
    bonusCoins: 100,
    bonusXp: 150,
  },
  {
    stageNumber: 4,
    opponentId: 'VOLT',
    stageId: 'NEON_CITY',
    difficulty: 'NORMAL',
    subtitle: 'Sector 7 Blackout',
    bonusCoins: 120,
    bonusXp: 190,
  },
  {
    stageNumber: 5,
    opponentId: 'TERRA',
    stageId: 'ANCIENT_TEMPLE',
    difficulty: 'NORMAL',
    subtitle: 'Sanctuary Trial',
    bonusCoins: 140,
    bonusXp: 230,
  },
  {
    stageNumber: 6,
    opponentId: 'RONIN',
    stageId: 'MYSTIC_FOREST',
    difficulty: 'HARD',
    subtitle: 'Blade of the Grove',
    bonusCoins: 180,
    bonusXp: 280,
  },
  {
    stageNumber: 7,
    opponentId: 'REAPER',
    stageId: 'CYBERPUNK_ROOFTOP',
    difficulty: 'HARD',
    subtitle: 'Phantom Ascent',
    bonusCoins: 220,
    bonusXp: 340,
  },
  {
    stageNumber: 8,
    opponentId: 'ZENITH',
    stageId: 'SHADOW_SUNSET',
    difficulty: 'HARD',
    subtitle: 'FINAL BOSS • Solar Eclipse',
    bonusCoins: 500,
    bonusXp: 650,
    isBoss: true,
    bossHealthMultiplier: 1.15,
  },
];
