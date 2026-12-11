// src/game/combat/CombatEngine.ts
// COMPREHENSIVE COMBAT LOGIC, 5-PHASE FRAME DATA, DEFENSE, PARRY, DODGE & HIT REACTIONS

import {
  AttackConfigData,
  AttackHeight,
  AttackType,
  DefenseContext,
  DefenseEvaluationResult,
  HitboxInstance,
  HitReactionType,
  HitResolutionOptions,
  HitResolutionResult,
  HurtboxInstance,
} from './CombatTypes';
import { ComboEngine } from './ComboEngine';

export interface GrappleAttemptResult {
  success: boolean;
  distance: number;
  reason?: string;
}

const UNGRAPPLEABLE_STATES = new Set<string>([
  'DEFEAT',
  'VICTORY',
  'KNOCKDOWN',
  'THROWN',
  'GET_UP',
  'DODGE_LEFT',
  'DODGE_RIGHT',
  'BACKSTEP',
  'CLINCH',
  'CINEMATIC_ULTIMATE',
]);

const ATTACKING_STATES = new Set<string>([
  'ATTACKING',
  'PUNCH_LEFT',
  'PUNCH_RIGHT',
  'PUNCH_LIGHT',
  'PUNCH_HEAVY',
  'PUNCH_FORWARD',
  'UPPERCUT',
  'COMBO_PUNCH',
  'KICK_FRONT',
  'KICK_LIGHT',
  'KICK_HEAVY',
  'KICK_HIGH',
  'KICK_LOW',
  'ROUNDHOUSE',
  'JUMP_PUNCH',
  'JUMP_KICK',
  'SPECIAL',
]);

interface PhaseTiming {
  anticipationEnd: number;
  activeStart: number;
  activeEnd: number;
  followThroughEnd: number;
}

const DEFAULT_TIMING: Record<'FAST' | 'MEDIUM' | 'HEAVY' | 'AIR' | 'GRAPPLE' | 'PROJECTILE' | 'ULTIMATE', PhaseTiming> = {
  FAST: { anticipationEnd: 0.18, activeStart: 0.20, activeEnd: 0.52, followThroughEnd: 0.72 },
  MEDIUM: { anticipationEnd: 0.22, activeStart: 0.24, activeEnd: 0.54, followThroughEnd: 0.76 },
  HEAVY: { anticipationEnd: 0.26, activeStart: 0.28, activeEnd: 0.56, followThroughEnd: 0.78 },
  AIR: { anticipationEnd: 0.16, activeStart: 0.18, activeEnd: 0.62, followThroughEnd: 0.80 },
  GRAPPLE: { anticipationEnd: 0.20, activeStart: 0.22, activeEnd: 0.50, followThroughEnd: 0.75 },
  PROJECTILE: { anticipationEnd: 0.22, activeStart: 0.24, activeEnd: 0.58, followThroughEnd: 0.80 },
  ULTIMATE: { anticipationEnd: 0.25, activeStart: 0.28, activeEnd: 0.62, followThroughEnd: 0.84 },
};

function makeAttackConfig(
  id: AttackType,
  name: string,
  tier: keyof typeof DEFAULT_TIMING,
  spec: {
    damage: number;
    chipDamageRatio: number;
    startupFrames: number;
    activeFrames: number;
    recoveryFrames: number;
    totalDuration: number;
    reach: number;
    heightOffset: number;
    radius: number;
    height: AttackHeight;
    knockback: number;
    verticalKnockback?: number;
    hitStun: number;
    guardStun: number;
    guardDamage: number;
    impactSound: 'PUNCH' | 'KICK' | 'HEAVY' | 'SPECIAL';
    staminaCost: number;
    hitReaction: HitReactionType;
    isAirAttack?: boolean;
    canCancelIntoSpecial?: boolean;
    isSweep?: boolean;
    isGrapple?: boolean;
    isCounter?: boolean;
    isWeaponAttack?: boolean;
    timing?: Partial<PhaseTiming>;
  }
): AttackConfigData {
  const baseTiming = DEFAULT_TIMING[tier];
  return {
    id,
    name,
    damage: spec.damage,
    chipDamageRatio: spec.chipDamageRatio,
    startupFrames: spec.startupFrames,
    activeFrames: spec.activeFrames,
    recoveryFrames: spec.recoveryFrames,
    totalDuration: spec.totalDuration,
    reach: spec.reach,
    heightOffset: spec.heightOffset,
    radius: spec.radius,
    height: spec.height,
    knockback: spec.knockback,
    verticalKnockback: spec.verticalKnockback ?? 0,
    hitStun: spec.hitStun,
    guardStun: spec.guardStun,
    guardDamage: spec.guardDamage,
    impactSound: spec.impactSound,
    isAirAttack: spec.isAirAttack,
    canCancelIntoSpecial: spec.canCancelIntoSpecial,
    anticipationEnd: spec.timing?.anticipationEnd ?? baseTiming.anticipationEnd,
    activeStart: spec.timing?.activeStart ?? baseTiming.activeStart,
    activeEnd: spec.timing?.activeEnd ?? baseTiming.activeEnd,
    followThroughEnd: spec.timing?.followThroughEnd ?? baseTiming.followThroughEnd,
    staminaCost: spec.staminaCost,
    hitReaction: spec.hitReaction,
    isSweep: spec.isSweep,
    isGrapple: spec.isGrapple,
    isCounter: spec.isCounter,
    isWeaponAttack: spec.isWeaponAttack,
  };
}

export class CombatEngine {
  public static readonly GRAPPLE_MAX_RANGE = 115;
  public static readonly PERFECT_PARRY_WINDOW = 0.18;
  public static readonly DODGE_IFRAME_START = 0;
  public static readonly DODGE_IFRAME_END = 0.72;
  public static readonly COUNTER_HIT_MULTIPLIER = 1.2;

  // Centralized, configurable attack frame data & 5-phase timing attributes
  public static readonly ATTACK_CONFIGS: Record<AttackType, AttackConfigData> = {
    // 1. Expanded & Legacy Punches
    JAB: makeAttackConfig('JAB', 'Quick Jab', 'FAST', {
      damage: 7, chipDamageRatio: 0, startupFrames: 1, activeFrames: 1, recoveryFrames: 1,
      totalDuration: 0.20, reach: 215, heightOffset: -145, radius: 90, height: 'HIGH',
      knockback: 95, hitStun: 0.22, guardStun: 0.14, guardDamage: 9, impactSound: 'PUNCH',
      staminaCost: 0, hitReaction: 'LIGHT_HEAD', canCancelIntoSpecial: true,
    }),
    CROSS: makeAttackConfig('CROSS', 'Rear Cross', 'FAST', {
      damage: 11, chipDamageRatio: 0.04, startupFrames: 1, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.25, reach: 235, heightOffset: -142, radius: 100, height: 'HIGH',
      knockback: 135, hitStun: 0.26, guardStun: 0.18, guardDamage: 14, impactSound: 'PUNCH',
      staminaCost: 4, hitReaction: 'LIGHT_HEAD', canCancelIntoSpecial: true,
    }),
    LEFT_HOOK: makeAttackConfig('LEFT_HOOK', 'Lead Hook', 'MEDIUM', {
      damage: 14, chipDamageRatio: 0.06, startupFrames: 2, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.30, reach: 225, heightOffset: -145, radius: 108, height: 'HIGH',
      knockback: 170, hitStun: 0.32, guardStun: 0.22, guardDamage: 18, impactSound: 'HEAVY',
      staminaCost: 8, hitReaction: 'HEAVY_HEAD', canCancelIntoSpecial: true,
    }),
    RIGHT_HOOK: makeAttackConfig('RIGHT_HOOK', 'Power Rear Hook', 'MEDIUM', {
      damage: 16, chipDamageRatio: 0.08, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.33, reach: 230, heightOffset: -145, radius: 112, height: 'HIGH',
      knockback: 195, hitStun: 0.34, guardStun: 0.24, guardDamage: 20, impactSound: 'HEAVY',
      staminaCost: 10, hitReaction: 'HEAVY_HEAD', canCancelIntoSpecial: true,
    }),
    BODY_PUNCH: makeAttackConfig('BODY_PUNCH', 'Rib Breaker Body Hook', 'MEDIUM', {
      damage: 13, chipDamageRatio: 0.05, startupFrames: 1, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.28, reach: 220, heightOffset: -105, radius: 105, height: 'MID',
      knockback: 145, hitStun: 0.30, guardStun: 0.20, guardDamage: 18, impactSound: 'PUNCH',
      staminaCost: 6, hitReaction: 'BODY_GUT', canCancelIntoSpecial: true,
    }),
    DOUBLE_PUNCH: makeAttackConfig('DOUBLE_PUNCH', 'Twin Palm Combo', 'MEDIUM', {
      damage: 17, chipDamageRatio: 0.08, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.34, reach: 240, heightOffset: -135, radius: 110, height: 'MID',
      knockback: 200, hitStun: 0.34, guardStun: 0.24, guardDamage: 20, impactSound: 'HEAVY',
      staminaCost: 10, hitReaction: 'BODY_GUT', canCancelIntoSpecial: true,
    }),
    BACKFIST: makeAttackConfig('BACKFIST', 'Snap Backfist', 'FAST', {
      damage: 10, chipDamageRatio: 0.04, startupFrames: 1, activeFrames: 1, recoveryFrames: 1,
      totalDuration: 0.23, reach: 225, heightOffset: -150, radius: 98, height: 'HIGH',
      knockback: 120, hitStun: 0.24, guardStun: 0.17, guardDamage: 13, impactSound: 'PUNCH',
      staminaCost: 4, hitReaction: 'LIGHT_HEAD', canCancelIntoSpecial: true,
    }),
    SPINNING_BACKFIST: makeAttackConfig('SPINNING_BACKFIST', 'Spinning Backfist', 'HEAVY', {
      damage: 20, chipDamageRatio: 0.12, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.40, reach: 255, heightOffset: -145, radius: 120, height: 'HIGH',
      knockback: 250, hitStun: 0.40, guardStun: 0.28, guardDamage: 26, impactSound: 'HEAVY',
      staminaCost: 16, hitReaction: 'HEAVY_HEAD', canCancelIntoSpecial: true,
    }),
    ELBOW_STRIKE: makeAttackConfig('ELBOW_STRIKE', 'Close Muay Elbow', 'FAST', {
      damage: 15, chipDamageRatio: 0.08, startupFrames: 1, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.27, reach: 185, heightOffset: -145, radius: 98, height: 'HIGH',
      knockback: 165, hitStun: 0.32, guardStun: 0.22, guardDamage: 22, impactSound: 'HEAVY',
      staminaCost: 8, hitReaction: 'HEAVY_HEAD', canCancelIntoSpecial: true,
    }),
    PUNCH_LEFT: makeAttackConfig('PUNCH_LEFT', 'Light Jab Left', 'FAST', {
      damage: 8, chipDamageRatio: 0, startupFrames: 1, activeFrames: 1, recoveryFrames: 1,
      totalDuration: 0.22, reach: 220, heightOffset: -140, radius: 95, height: 'HIGH',
      knockback: 110, hitStun: 0.22, guardStun: 0.16, guardDamage: 10, impactSound: 'PUNCH',
      staminaCost: 0, hitReaction: 'LIGHT_HEAD', canCancelIntoSpecial: true,
    }),
    PUNCH_RIGHT: makeAttackConfig('PUNCH_RIGHT', 'Light Jab Right', 'FAST', {
      damage: 8, chipDamageRatio: 0, startupFrames: 1, activeFrames: 1, recoveryFrames: 1,
      totalDuration: 0.22, reach: 220, heightOffset: -140, radius: 95, height: 'HIGH',
      knockback: 110, hitStun: 0.22, guardStun: 0.16, guardDamage: 10, impactSound: 'PUNCH',
      staminaCost: 0, hitReaction: 'LIGHT_HEAD', canCancelIntoSpecial: true,
    }),
    PUNCH_LIGHT: makeAttackConfig('PUNCH_LIGHT', 'Light Jab', 'FAST', {
      damage: 8, chipDamageRatio: 0, startupFrames: 1, activeFrames: 1, recoveryFrames: 1,
      totalDuration: 0.22, reach: 220, heightOffset: -140, radius: 95, height: 'HIGH',
      knockback: 110, hitStun: 0.22, guardStun: 0.16, guardDamage: 10, impactSound: 'PUNCH',
      staminaCost: 0, hitReaction: 'LIGHT_HEAD', canCancelIntoSpecial: true,
    }),
    PUNCH_HEAVY: makeAttackConfig('PUNCH_HEAVY', 'Heavy Straight', 'HEAVY', {
      damage: 16, chipDamageRatio: 0.10, startupFrames: 2, activeFrames: 1, recoveryFrames: 2,
      totalDuration: 0.35, reach: 260, heightOffset: -140, radius: 120, height: 'MID',
      knockback: 220, hitStun: 0.35, guardStun: 0.26, guardDamage: 22, impactSound: 'HEAVY',
      staminaCost: 14, hitReaction: 'BODY_GUT', canCancelIntoSpecial: true,
    }),
    PUNCH_FORWARD: makeAttackConfig('PUNCH_FORWARD', 'Forward Strike', 'MEDIUM', {
      damage: 14, chipDamageRatio: 0.08, startupFrames: 2, activeFrames: 1, recoveryFrames: 2,
      totalDuration: 0.32, reach: 250, heightOffset: -140, radius: 110, height: 'MID',
      knockback: 200, hitStun: 0.32, guardStun: 0.24, guardDamage: 20, impactSound: 'PUNCH',
      staminaCost: 8, hitReaction: 'BODY_GUT',
    }),
    UPPERCUT: makeAttackConfig('UPPERCUT', 'Rising Uppercut', 'HEAVY', {
      damage: 18, chipDamageRatio: 0.12, startupFrames: 1, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.38, reach: 210, heightOffset: -180, radius: 115, height: 'HIGH',
      knockback: 160, verticalKnockback: -340, hitStun: 0.45, guardStun: 0.28, guardDamage: 25,
      impactSound: 'HEAVY', staminaCost: 16, hitReaction: 'LAUNCH_UP',
    }),
    COMBO_PUNCH: makeAttackConfig('COMBO_PUNCH', 'Combo Punch Flurry', 'MEDIUM', {
      damage: 20, chipDamageRatio: 0.12, startupFrames: 1, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.38, reach: 230, heightOffset: -140, radius: 110, height: 'MID',
      knockback: 240, hitStun: 0.40, guardStun: 0.28, guardDamage: 26, impactSound: 'HEAVY',
      staminaCost: 12, hitReaction: 'BODY_GUT',
    }),

    // 2. Expanded & Legacy Kicks
    SIDE_KICK: makeAttackConfig('SIDE_KICK', 'Thrusting Side Kick', 'MEDIUM', {
      damage: 15, chipDamageRatio: 0.08, startupFrames: 1, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.32, reach: 265, heightOffset: -120, radius: 110, height: 'MID',
      knockback: 220, hitStun: 0.34, guardStun: 0.24, guardDamage: 20, impactSound: 'KICK',
      staminaCost: 10, hitReaction: 'BODY_GUT',
    }),
    HOOK_KICK: makeAttackConfig('HOOK_KICK', 'Whip Hook Kick', 'HEAVY', {
      damage: 20, chipDamageRatio: 0.10, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.40, reach: 265, heightOffset: -185, radius: 118, height: 'HIGH',
      knockback: 250, verticalKnockback: -140, hitStun: 0.40, guardStun: 0.28, guardDamage: 26,
      impactSound: 'HEAVY', staminaCost: 16, hitReaction: 'HEAVY_HEAD',
    }),
    AXE_KICK: makeAttackConfig('AXE_KICK', 'Overhead Axe Kick', 'HEAVY', {
      damage: 22, chipDamageRatio: 0.14, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.44, reach: 245, heightOffset: -175, radius: 120, height: 'HIGH',
      knockback: 210, hitStun: 0.44, guardStun: 0.32, guardDamage: 32, impactSound: 'HEAVY',
      staminaCost: 18, hitReaction: 'HEAVY_HEAD',
    }),
    SPINNING_HEEL_KICK: makeAttackConfig('SPINNING_HEEL_KICK', 'Spinning Heel Kick', 'HEAVY', {
      damage: 24, chipDamageRatio: 0.14, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.46, reach: 275, heightOffset: -175, radius: 125, height: 'HIGH',
      knockback: 290, verticalKnockback: -200, hitStun: 0.46, guardStun: 0.32, guardDamage: 32,
      impactSound: 'HEAVY', staminaCost: 20, hitReaction: 'HEAVY_HEAD',
    }),
    BACK_KICK: makeAttackConfig('BACK_KICK', 'Spinning Back Kick', 'HEAVY', {
      damage: 21, chipDamageRatio: 0.12, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.40, reach: 265, heightOffset: -125, radius: 118, height: 'MID',
      knockback: 275, hitStun: 0.42, guardStun: 0.28, guardDamage: 28, impactSound: 'HEAVY',
      staminaCost: 16, hitReaction: 'BODY_GUT',
    }),
    FLYING_KICK: makeAttackConfig('FLYING_KICK', 'Flying Dragon Kick', 'HEAVY', {
      damage: 22, chipDamageRatio: 0.12, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.42, reach: 290, heightOffset: -140, radius: 120, height: 'HIGH',
      knockback: 285, verticalKnockback: -160, hitStun: 0.42, guardStun: 0.28, guardDamage: 28,
      impactSound: 'HEAVY', staminaCost: 18, hitReaction: 'HEAVY_HEAD', isAirAttack: true,
    }),
    DOUBLE_KICK: makeAttackConfig('DOUBLE_KICK', 'Twin Snap Kick', 'MEDIUM', {
      damage: 18, chipDamageRatio: 0.08, startupFrames: 1, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.36, reach: 255, heightOffset: -140, radius: 112, height: 'HIGH',
      knockback: 215, hitStun: 0.36, guardStun: 0.24, guardDamage: 22, impactSound: 'KICK',
      staminaCost: 12, hitReaction: 'HEAVY_HEAD',
    }),
    KICK_FRONT: makeAttackConfig('KICK_FRONT', 'Front Kick', 'FAST', {
      damage: 10, chipDamageRatio: 0, startupFrames: 1, activeFrames: 1, recoveryFrames: 1,
      totalDuration: 0.24, reach: 230, heightOffset: -130, radius: 100, height: 'MID',
      knockback: 130, hitStun: 0.24, guardStun: 0.18, guardDamage: 12, impactSound: 'KICK',
      staminaCost: 2, hitReaction: 'BODY_GUT', canCancelIntoSpecial: true,
    }),
    KICK_LIGHT: makeAttackConfig('KICK_LIGHT', 'Light Snap Kick', 'FAST', {
      damage: 10, chipDamageRatio: 0, startupFrames: 1, activeFrames: 1, recoveryFrames: 1,
      totalDuration: 0.24, reach: 230, heightOffset: -130, radius: 100, height: 'MID',
      knockback: 130, hitStun: 0.24, guardStun: 0.18, guardDamage: 12, impactSound: 'KICK',
      staminaCost: 0, hitReaction: 'BODY_GUT', canCancelIntoSpecial: true,
    }),
    KICK_HEAVY: makeAttackConfig('KICK_HEAVY', 'Heavy Thrust Kick', 'HEAVY', {
      damage: 18, chipDamageRatio: 0.10, startupFrames: 1, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.36, reach: 270, heightOffset: -130, radius: 120, height: 'MID',
      knockback: 250, hitStun: 0.38, guardStun: 0.28, guardDamage: 25, impactSound: 'HEAVY',
      staminaCost: 16, hitReaction: 'BODY_GUT',
    }),
    KICK_HIGH: makeAttackConfig('KICK_HIGH', 'High Crescent Kick', 'HEAVY', {
      damage: 22, chipDamageRatio: 0.12, startupFrames: 2, activeFrames: 1, recoveryFrames: 2,
      totalDuration: 0.42, reach: 260, heightOffset: -190, radius: 115, height: 'HIGH',
      knockback: 280, verticalKnockback: -180, hitStun: 0.42, guardStun: 0.30, guardDamage: 30,
      impactSound: 'HEAVY', staminaCost: 16, hitReaction: 'HEAVY_HEAD',
    }),
    KICK_LOW: makeAttackConfig('KICK_LOW', 'Low Shin Kick', 'FAST', {
      damage: 12, chipDamageRatio: 0, startupFrames: 1, activeFrames: 1, recoveryFrames: 1,
      totalDuration: 0.28, reach: 220, heightOffset: -45, radius: 95, height: 'LOW',
      knockback: 140, hitStun: 0.30, guardStun: 0.20, guardDamage: 15, impactSound: 'KICK',
      staminaCost: 4, hitReaction: 'LOW_BUCKLE',
    }),
    ROUNDHOUSE: makeAttackConfig('ROUNDHOUSE', 'Spinning Roundhouse', 'HEAVY', {
      damage: 24, chipDamageRatio: 0.14, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.46, reach: 280, heightOffset: -140, radius: 130, height: 'HIGH',
      knockback: 300, verticalKnockback: -240, hitStun: 0.46, guardStun: 0.32, guardDamage: 32,
      impactSound: 'HEAVY', staminaCost: 18, hitReaction: 'HEAVY_HEAD',
    }),

    // 3. Air Attacks
    JUMP_PUNCH: makeAttackConfig('JUMP_PUNCH', 'Jumping Hammerfist', 'AIR', {
      damage: 12, chipDamageRatio: 0.05, startupFrames: 1, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.28, reach: 200, heightOffset: -120, radius: 95, height: 'HIGH',
      knockback: 140, hitStun: 0.30, guardStun: 0.22, guardDamage: 16, impactSound: 'PUNCH',
      staminaCost: 6, hitReaction: 'HEAVY_HEAD', isAirAttack: true,
    }),
    JUMP_KICK: makeAttackConfig('JUMP_KICK', 'Jumping Thrust Kick', 'AIR', {
      damage: 15, chipDamageRatio: 0.08, startupFrames: 1, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.32, reach: 230, heightOffset: -110, radius: 105, height: 'HIGH',
      knockback: 180, hitStun: 0.34, guardStun: 0.26, guardDamage: 20, impactSound: 'KICK',
      staminaCost: 8, hitReaction: 'HEAVY_HEAD', isAirAttack: true,
    }),

    // 4. Knees, Sweeps, Grapples & Counters
    KNEE_STRIKE: makeAttackConfig('KNEE_STRIKE', 'Clinch Knee Strike', 'FAST', {
      damage: 16, chipDamageRatio: 0.08, startupFrames: 1, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.29, reach: 175, heightOffset: -105, radius: 98, height: 'MID',
      knockback: 190, hitStun: 0.34, guardStun: 0.24, guardDamage: 22, impactSound: 'HEAVY',
      staminaCost: 10, hitReaction: 'BODY_GUT',
    }),
    FLYING_KNEE: makeAttackConfig('FLYING_KNEE', 'Flying Tiger Knee', 'HEAVY', {
      damage: 22, chipDamageRatio: 0.12, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.38, reach: 250, heightOffset: -155, radius: 115, height: 'HIGH',
      knockback: 265, verticalKnockback: -190, hitStun: 0.42, guardStun: 0.28, guardDamage: 28,
      impactSound: 'HEAVY', staminaCost: 18, hitReaction: 'HEAVY_HEAD', isAirAttack: true,
    }),
    SWEEP: makeAttackConfig('SWEEP', 'Leg Trip Sweep', 'MEDIUM', {
      damage: 14, chipDamageRatio: 0, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.36, reach: 235, heightOffset: -35, radius: 105, height: 'LOW',
      knockback: 150, verticalKnockback: -140, hitStun: 0.42, guardStun: 0.22, guardDamage: 18,
      impactSound: 'KICK', staminaCost: 12, hitReaction: 'LOW_BUCKLE', isSweep: true,
    }),
    TAKEDOWN: makeAttackConfig('TAKEDOWN', 'Double-Leg Takedown', 'GRAPPLE', {
      damage: 20, chipDamageRatio: 0, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.46, reach: 115, heightOffset: -90, radius: 100, height: 'MID',
      knockback: 240, verticalKnockback: -160, hitStun: 0.50, guardStun: 0.30, guardDamage: 30,
      impactSound: 'HEAVY', staminaCost: 18, hitReaction: 'THROWN', isGrapple: true,
    }),
    CLINCH_GRAB: makeAttackConfig('CLINCH_GRAB', 'Collar Tie Clinch', 'GRAPPLE', {
      damage: 8, chipDamageRatio: 0, startupFrames: 1, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.32, reach: 115, heightOffset: -135, radius: 95, height: 'MID',
      knockback: 60, hitStun: 0.45, guardStun: 0.20, guardDamage: 20, impactSound: 'PUNCH',
      staminaCost: 14, hitReaction: 'THROWN', isGrapple: true,
    }),
    PUSH_AWAY: makeAttackConfig('PUSH_AWAY', 'Clinch Shove Break', 'GRAPPLE', {
      damage: 6, chipDamageRatio: 0, startupFrames: 1, activeFrames: 1, recoveryFrames: 1,
      totalDuration: 0.26, reach: 115, heightOffset: -120, radius: 95, height: 'MID',
      knockback: 260, hitStun: 0.28, guardStun: 0.20, guardDamage: 15, impactSound: 'PUNCH',
      staminaCost: 10, hitReaction: 'KNOCKBACK', isGrapple: true,
    }),
    THROW: makeAttackConfig('THROW', 'Judo Shoulder Throw', 'GRAPPLE', {
      damage: 24, chipDamageRatio: 0, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.48, reach: 115, heightOffset: -120, radius: 100, height: 'MID',
      knockback: 310, verticalKnockback: -220, hitStun: 0.55, guardStun: 0.30, guardDamage: 35,
      impactSound: 'HEAVY', staminaCost: 18, hitReaction: 'THROWN', isGrapple: true,
    }),
    COUNTER_PUNCH: makeAttackConfig('COUNTER_PUNCH', 'Parry Riposte Punch', 'FAST', {
      damage: 19, chipDamageRatio: 0.10, startupFrames: 1, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.26, reach: 245, heightOffset: -140, radius: 115, height: 'HIGH',
      knockback: 230, hitStun: 0.42, guardStun: 0.26, guardDamage: 24, impactSound: 'HEAVY',
      staminaCost: 8, hitReaction: 'COUNTER_STAGGER', isCounter: true, canCancelIntoSpecial: true,
    }),
    COUNTER_KICK: makeAttackConfig('COUNTER_KICK', 'Parry Counter Kick', 'FAST', {
      damage: 21, chipDamageRatio: 0.12, startupFrames: 1, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.30, reach: 265, heightOffset: -135, radius: 120, height: 'MID',
      knockback: 270, hitStun: 0.44, guardStun: 0.28, guardDamage: 26, impactSound: 'HEAVY',
      staminaCost: 10, hitReaction: 'COUNTER_STAGGER', isCounter: true, canCancelIntoSpecial: true,
    }),

    // 5. Special Attacks & Projectiles
    SPECIAL: makeAttackConfig('SPECIAL', 'Crimson Dragon / Shadow Surge', 'HEAVY', {
      damage: 32, chipDamageRatio: 0.18, startupFrames: 2, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.45, reach: 300, heightOffset: -140, radius: 140, height: 'MID',
      knockback: 340, verticalKnockback: -180, hitStun: 0.52, guardStun: 0.38, guardDamage: 45,
      impactSound: 'SPECIAL', staminaCost: 18, hitReaction: 'KNOCKBACK',
    }),
    CRIMSON_FIREBALL: makeAttackConfig('CRIMSON_FIREBALL', 'Crimson Dragon Fireball', 'PROJECTILE', {
      damage: 28, chipDamageRatio: 0.15, startupFrames: 1, activeFrames: 60, recoveryFrames: 1,
      totalDuration: 2.0, reach: 0, heightOffset: 0, radius: 40, height: 'MID',
      knockback: 260, verticalKnockback: -120, hitStun: 0.48, guardStun: 0.35, guardDamage: 38,
      impactSound: 'SPECIAL', staminaCost: 16, hitReaction: 'KNOCKBACK',
    }),
    SHADOW_SHURIKEN: makeAttackConfig('SHADOW_SHURIKEN', 'Shadow Energy Shuriken', 'PROJECTILE', {
      damage: 28, chipDamageRatio: 0.15, startupFrames: 1, activeFrames: 60, recoveryFrames: 1,
      totalDuration: 2.0, reach: 0, heightOffset: 0, radius: 40, height: 'MID',
      knockback: 260, verticalKnockback: -120, hitStun: 0.48, guardStun: 0.35, guardDamage: 38,
      impactSound: 'SPECIAL', staminaCost: 16, hitReaction: 'KNOCKBACK',
    }),

    // 6. Kai Specials
    ENERGY_PUNCH: makeAttackConfig('ENERGY_PUNCH', 'Energy Punch', 'MEDIUM', {
      damage: 26, chipDamageRatio: 0.15, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.38, reach: 280, heightOffset: -140, radius: 125, height: 'MID',
      knockback: 320, verticalKnockback: -60, hitStun: 0.45, guardStun: 0.32, guardDamage: 40,
      impactSound: 'SPECIAL', staminaCost: 16, hitReaction: 'KNOCKBACK',
    }),
    BLUE_WAVE: makeAttackConfig('BLUE_WAVE', 'Blue Wave Projectile', 'PROJECTILE', {
      damage: 24, chipDamageRatio: 0.14, startupFrames: 2, activeFrames: 60, recoveryFrames: 1,
      totalDuration: 1.8, reach: 0, heightOffset: 0, radius: 42, height: 'MID',
      knockback: 280, verticalKnockback: -80, hitStun: 0.44, guardStun: 0.30, guardDamage: 35,
      impactSound: 'SPECIAL', staminaCost: 15, hitReaction: 'KNOCKBACK',
    }),
    FLASH_DASH: makeAttackConfig('FLASH_DASH', 'Flash Dash', 'FAST', {
      damage: 20, chipDamageRatio: 0.12, startupFrames: 1, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.30, reach: 300, heightOffset: -140, radius: 120, height: 'MID',
      knockback: 290, hitStun: 0.40, guardStun: 0.28, guardDamage: 32, impactSound: 'SPECIAL',
      staminaCost: 15, hitReaction: 'KNOCKBACK',
    }),
    SKY_BREAKER: makeAttackConfig('SKY_BREAKER', 'Sky Breaker Anti-Air', 'HEAVY', {
      damage: 28, chipDamageRatio: 0.16, startupFrames: 1, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.42, reach: 240, heightOffset: -220, radius: 130, height: 'HIGH',
      knockback: 240, verticalKnockback: -320, hitStun: 0.50, guardStun: 0.35, guardDamage: 42,
      impactSound: 'SPECIAL', staminaCost: 18, hitReaction: 'LAUNCH_UP',
    }),
    ULTIMATE_CELESTIAL_BURST: makeAttackConfig('ULTIMATE_CELESTIAL_BURST', 'Celestial Burst Ultimate', 'ULTIMATE', {
      damage: 65, chipDamageRatio: 0.25, startupFrames: 3, activeFrames: 4, recoveryFrames: 3,
      totalDuration: 0.85, reach: 360, heightOffset: -150, radius: 180, height: 'MID',
      knockback: 460, verticalKnockback: -260, hitStun: 0.80, guardStun: 0.55, guardDamage: 80,
      impactSound: 'SPECIAL', staminaCost: 20, hitReaction: 'KNOCKDOWN',
    }),

    // 7. Shadow Specials
    SHADOW_STRIKE: makeAttackConfig('SHADOW_STRIKE', 'Shadow Strike', 'MEDIUM', {
      damage: 26, chipDamageRatio: 0.15, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.38, reach: 280, heightOffset: -140, radius: 125, height: 'MID',
      knockback: 320, verticalKnockback: -60, hitStun: 0.45, guardStun: 0.32, guardDamage: 40,
      impactSound: 'SPECIAL', staminaCost: 16, hitReaction: 'KNOCKBACK', isWeaponAttack: true,
    }),
    DARK_ORB: makeAttackConfig('DARK_ORB', 'Dark Orb Projectile', 'PROJECTILE', {
      damage: 24, chipDamageRatio: 0.14, startupFrames: 2, activeFrames: 60, recoveryFrames: 1,
      totalDuration: 1.8, reach: 0, heightOffset: 0, radius: 42, height: 'MID',
      knockback: 280, verticalKnockback: -80, hitStun: 0.44, guardStun: 0.30, guardDamage: 35,
      impactSound: 'SPECIAL', staminaCost: 15, hitReaction: 'KNOCKBACK',
    }),
    PHANTOM_DASH: makeAttackConfig('PHANTOM_DASH', 'Phantom Dash', 'FAST', {
      damage: 20, chipDamageRatio: 0.12, startupFrames: 1, activeFrames: 2, recoveryFrames: 1,
      totalDuration: 0.30, reach: 300, heightOffset: -140, radius: 120, height: 'MID',
      knockback: 290, hitStun: 0.40, guardStun: 0.28, guardDamage: 32, impactSound: 'SPECIAL',
      staminaCost: 15, hitReaction: 'KNOCKBACK', isWeaponAttack: true,
    }),
    VOID_IMPACT: makeAttackConfig('VOID_IMPACT', 'Void Impact Shockwave', 'HEAVY', {
      damage: 28, chipDamageRatio: 0.16, startupFrames: 2, activeFrames: 2, recoveryFrames: 2,
      totalDuration: 0.45, reach: 290, heightOffset: -60, radius: 140, height: 'LOW',
      knockback: 300, verticalKnockback: -280, hitStun: 0.50, guardStun: 0.35, guardDamage: 42,
      impactSound: 'SPECIAL', staminaCost: 18, hitReaction: 'LOW_BUCKLE',
    }),
    ULTIMATE_ECLIPSE_DOMINION: makeAttackConfig('ULTIMATE_ECLIPSE_DOMINION', 'Eclipse Dominion Ultimate', 'ULTIMATE', {
      damage: 65, chipDamageRatio: 0.25, startupFrames: 3, activeFrames: 4, recoveryFrames: 3,
      totalDuration: 0.85, reach: 360, heightOffset: -150, radius: 180, height: 'MID',
      knockback: 460, verticalKnockback: -260, hitStun: 0.80, guardStun: 0.55, guardDamage: 80,
      impactSound: 'SPECIAL', staminaCost: 20, hitReaction: 'KNOCKDOWN', isWeaponAttack: true,
    }),
  };

  /** Evaluates standard 2D fighting game Circle vs Rectangle collision. */
  public static checkCircleVsRect(
    cx: number,
    cy: number,
    radius: number,
    rx: number,
    ry: number,
    rw: number,
    rh: number
  ): boolean {
    const closestX = Math.max(rx, Math.min(cx, rx + rw));
    const closestY = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy <= radius * radius;
  }

  /** Returns true if attacker and defender are grounded and within close grapple range (<= 115px). */
  public static canInitiateGrapple(
    attackerX: number,
    defenderX: number,
    isAttackerGrounded: boolean,
    isDefenderGrounded: boolean
  ): boolean {
    if (!isAttackerGrounded || !isDefenderGrounded) return false;
    return Math.abs(defenderX - attackerX) <= CombatEngine.GRAPPLE_MAX_RANGE;
  }

  /**
   * Resolves a grapple/clinch attempt enforcing <= 115px close grapple range
   * and a grounded, non-invulnerable defender.
   */
  public static resolveGrappleAttempt(
    attackerX: number,
    defenderX: number,
    defenderState: string,
    defenderIsGrounded: boolean,
    defenderIsInvulnerable = false
  ): GrappleAttemptResult {
    const distance = Math.abs(defenderX - attackerX);
    if (distance > CombatEngine.GRAPPLE_MAX_RANGE) {
      return { success: false, distance, reason: 'OUT_OF_RANGE' };
    }
    if (!defenderIsGrounded) {
      return { success: false, distance, reason: 'DEFENDER_AIRBORNE' };
    }
    if (defenderIsInvulnerable || UNGRAPPLEABLE_STATES.has(defenderState)) {
      return { success: false, distance, reason: 'DEFENDER_INVULNERABLE' };
    }
    return { success: true, distance };
  }

  /**
   * Evaluates High/Low guard rules:
   * - Standing block blocks HIGH & MID, pierced by LOW.
   * - Crouching block blocks LOW & MID, pierced by HIGH/overhead.
   * - Defender must face the attacker.
   */
  public static evaluateGuard(
    hitbox: HitboxInstance,
    isBlocking: boolean,
    isDefenderCrouching: boolean,
    defenderFacing: 1 | -1,
    attackerFacing: 1 | -1
  ): { isBlocked: boolean; blockFailReason?: string } {
    if (!isBlocking) {
      return { isBlocked: false, blockFailReason: 'NOT_BLOCKING' };
    }

    if (defenderFacing === attackerFacing) {
      return { isBlocked: false, blockFailReason: 'WRONG_DIRECTION' };
    }

    if (hitbox.height === 'LOW') {
      if (!isDefenderCrouching) {
        return { isBlocked: false, blockFailReason: 'LOW_PIERCES_STAND_GUARD' };
      }
      return { isBlocked: true };
    }

    if (hitbox.height === 'HIGH') {
      if (isDefenderCrouching) {
        return { isBlocked: false, blockFailReason: 'HIGH_OVERHEAD_PIERCES_CROUCH_GUARD' };
      }
      return { isBlocked: true };
    }

    return { isBlocked: true };
  }

  /**
   * Unified defense evaluator covering perfect-timing parries, directional dodge i-frames,
   * ducking under high strikes, High/Mid/Low guard rules, and guard breaks.
   */
  public static evaluateDefense(
    hitbox: HitboxInstance,
    context: DefenseContext
  ): DefenseEvaluationResult {
    const attackerFacing = context.attackerFacing ?? hitbox.facing;
    const facingAttacker = context.defenderFacing !== attackerFacing;

    // 1. Perfect-timing parry window check
    if (context.defenderState === 'PARRY' || context.isParrying) {
      const withinTimingWindow =
        context.parryActiveTime === undefined ||
        context.parryActiveTime <= CombatEngine.PERFECT_PARRY_WINDOW;
      const isActiveParry = context.isParrying !== false && withinTimingWindow && facingAttacker;

      if (isActiveParry) {
        return {
          outcome: 'PARRIED',
          isBlocked: false,
          isParried: true,
          isEvaded: false,
          isGuardBreak: false,
          counterWindowOpened: true,
          reason: 'PERFECT_PARRY',
        };
      }
    }

    // 2. Directional dodge i-frames (active evade phase only)
    if (
      context.defenderState === 'DODGE_LEFT' ||
      context.defenderState === 'DODGE_RIGHT' ||
      context.defenderState === 'BACKSTEP'
    ) {
      const progress = context.dodgeProgress;
      const progressInWindow =
        progress === undefined ||
        (progress >= CombatEngine.DODGE_IFRAME_START && progress < CombatEngine.DODGE_IFRAME_END);
      const activeDodge = context.isDodging !== false && progressInWindow;

      if (activeDodge) {
        return {
          outcome: 'EVADED',
          isBlocked: false,
          isParried: false,
          isEvaded: true,
          isGuardBreak: false,
          counterWindowOpened: false,
          reason: 'DODGE_IFRAMES',
        };
      }
    }

    // 3. Duck evasion: ducks under HIGH standing punches and kicks
    if (context.defenderState === 'DUCK' && hitbox.height === 'HIGH') {
      const cfg = CombatEngine.ATTACK_CONFIGS[hitbox.type];
      if (!cfg?.isAirAttack) {
        return {
          outcome: 'EVADED',
          isBlocked: false,
          isParried: false,
          isEvaded: true,
          isGuardBreak: false,
          counterWindowOpened: false,
          reason: 'DUCK_EVADES_HIGH',
        };
      }
    }

    // 4. High / Mid / Low Guard & Guard Break check
    const isBlocking = context.defenderState === 'BLOCK';
    const guardRes = this.evaluateGuard(
      hitbox,
      isBlocking,
      !!context.isCrouching,
      context.defenderFacing,
      attackerFacing
    );

    if (guardRes.isBlocked) {
      const guardMeter = context.guardMeter ?? 100;
      if (guardMeter - hitbox.guardDamage <= 0) {
        return {
          outcome: 'GUARD_BREAK',
          isBlocked: false,
          isParried: false,
          isEvaded: false,
          isGuardBreak: true,
          counterWindowOpened: false,
          reason: 'GUARD_METER_DEPLETED',
        };
      }
      return {
        outcome: 'BLOCKED',
        isBlocked: true,
        isParried: false,
        isEvaded: false,
        isGuardBreak: false,
        counterWindowOpened: false,
      };
    }

    return {
      outcome: 'HIT',
      isBlocked: false,
      isParried: false,
      isEvaded: false,
      isGuardBreak: false,
      counterWindowOpened: false,
      reason: guardRes.blockFailReason,
    };
  }

  /** Determines the canonical hit reaction for an attack hit. */
  private static resolveHitReaction(hitbox: HitboxInstance): HitReactionType {
    const cfg = CombatEngine.ATTACK_CONFIGS[hitbox.type];
    if (cfg?.hitReaction) {
      return cfg.hitReaction;
    }
    if (hitbox.type === 'UPPERCUT' || hitbox.verticalKnockback <= -250) {
      return 'LAUNCH_UP';
    }
    if (hitbox.type === 'THROW' || hitbox.type === 'TAKEDOWN') {
      return 'THROWN';
    }
    if (hitbox.height === 'LOW') {
      return 'LOW_BUCKLE';
    }
    if (hitbox.type === 'BODY_PUNCH') {
      return 'BODY_GUT';
    }
    if (hitbox.height === 'HIGH') {
      return hitbox.damage >= 14 ? 'HEAVY_HEAD' : 'LIGHT_HEAD';
    }
    return 'BODY_GUT';
  }

  /**
   * Full resolution of an attack connecting with an opponent (defense, parry, dodge,
   * guard break, tiered hitstop, head-hit bonus, combo scaling, and hit reactions).
   */
  public static resolveAttackHit(
    hitbox: HitboxInstance,
    hurtbox: HurtboxInstance,
    defenderState: string,
    isDefenderCrouching: boolean,
    defenderFacing: 1 | -1,
    defenderGuardMeter: number,
    options: HitResolutionOptions & { defenderAttackState?: string; comboCount?: number } = {}
  ): HitResolutionResult {
    // 1. Invulnerability check (wake-up or defeat)
    if (hurtbox.isInvulnerable) {
      return {
        hitConnected: false,
        isBlocked: false,
        isGuardBreak: false,
        isKnockdown: false,
        isParried: false,
        damageDealt: 0,
        hitbox,
        impactX: hitbox.x,
        impactY: hitbox.y,
        hitFreezeTime: 0,
        screenShakeIntensity: 0,
        screenShakeDuration: 0,
      };
    }

    // 2. Unified defense evaluation (Parry -> Dodge/Duck -> Guard/Guard Break)
    const defense = this.evaluateDefense(hitbox, {
      defenderState,
      defenderFacing,
      attackerFacing: hitbox.facing,
      isCrouching: isDefenderCrouching,
      isParrying: options.isParrying,
      parryActiveTime: options.parryTimer,
      isDodging: options.isDodging,
      dodgeProgress: options.dodgeProgress,
      guardMeter: defenderGuardMeter,
    });

    if (defense.isParried) {
      return {
        hitConnected: false,
        isBlocked: false,
        isGuardBreak: false,
        isKnockdown: false,
        isParried: true,
        isCounterHit: false,
        hitReaction: 'COUNTER_STAGGER',
        damageDealt: 0,
        hitbox,
        impactX: hitbox.x,
        impactY: hitbox.y,
        hitFreezeTime: 0.11,
        screenShakeIntensity: 6,
        screenShakeDuration: 0.14,
        shakeDirX: -hitbox.facing,
        shakeDirY: 0,
      };
    }

    if (defense.isEvaded) {
      return {
        hitConnected: false,
        isBlocked: false,
        isGuardBreak: false,
        isKnockdown: false,
        isParried: false,
        damageDealt: 0,
        hitbox,
        impactX: hitbox.x,
        impactY: hitbox.y,
        hitFreezeTime: 0,
        screenShakeIntensity: 0,
        screenShakeDuration: 0,
      };
    }

    if (defense.isBlocked || defense.isGuardBreak) {
      const isGuardBreak = defense.isGuardBreak;
      const chipDmg = isGuardBreak
        ? hitbox.damage
        : Math.max(1, Math.round(hitbox.damage * hitbox.chipDamageRatio));

      return {
        hitConnected: true,
        isBlocked: !isGuardBreak,
        isGuardBreak,
        isKnockdown: false,
        isParried: false,
        hitReaction: isGuardBreak ? 'COUNTER_STAGGER' : 'GUARD_IMPACT',
        damageDealt: chipDmg,
        hitbox,
        impactX: hitbox.x,
        impactY: hitbox.y,
        hitFreezeTime: isGuardBreak ? 0.15 : 0.06,
        screenShakeIntensity: isGuardBreak ? 16 : 4,
        screenShakeDuration: isGuardBreak ? 0.32 : 0.12,
        shakeDirX: hitbox.facing,
        shakeDirY: 0.2,
      };
    }

    // 3. Clean Hit Resolution (Tiered Hit-Stop, Scaling & Hit Reaction)
    const isUltimate = hitbox.type?.startsWith('ULTIMATE');
    const isSpecial =
      hitbox.type === 'SPECIAL' ||
      hitbox.type === 'SKY_BREAKER' ||
      hitbox.type === 'VOID_IMPACT' ||
      hitbox.type === 'ENERGY_PUNCH' ||
      hitbox.type === 'FLASH_DASH' ||
      hitbox.type === 'SHADOW_STRIKE' ||
      hitbox.type === 'PHANTOM_DASH';
    const isHeavy =
      isSpecial ||
      hitbox.damage >= 16 ||
      hitbox.type === 'UPPERCUT' ||
      hitbox.type === 'ROUNDHOUSE' ||
      hitbox.type === 'PUNCH_HEAVY' ||
      hitbox.type === 'KICK_HEAVY' ||
      hitbox.type === 'KICK_HIGH';
    const isMedium = !isHeavy && (hitbox.damage >= 10 || hitbox.type.includes('FORWARD'));

    const isKnockdown =
      (isHeavy && (hitbox.verticalKnockback < -150 || hitbox.knockback >= 240)) ||
      Boolean(CombatEngine.ATTACK_CONFIGS[hitbox.type]?.isSweep);

    let hitFreezeTime = 0.05;
    let screenShakeIntensity = 5;
    let screenShakeDuration = 0.12;

    if (isUltimate) {
      hitFreezeTime = 0.28;
      screenShakeIntensity = 28;
      screenShakeDuration = 0.55;
    } else if (isSpecial) {
      hitFreezeTime = 0.16;
      screenShakeIntensity = 22;
      screenShakeDuration = 0.35;
    } else if (isHeavy) {
      hitFreezeTime = 0.13;
      screenShakeIntensity = 16;
      screenShakeDuration = 0.26;
    } else if (isMedium) {
      hitFreezeTime = 0.08;
      screenShakeIntensity = 9;
      screenShakeDuration = 0.18;
    }

    const isUppercut = hitbox.type === 'UPPERCUT' || hitbox.verticalKnockback < -180;
    const shakeDirX = isUppercut ? hitbox.facing * 0.35 : hitbox.facing;
    const shakeDirY = isUppercut ? -1.0 : 0.3;

    const isDefenderAttacking =
      ATTACKING_STATES.has(defenderState) ||
      Object.prototype.hasOwnProperty.call(CombatEngine.ATTACK_CONFIGS, defenderState) ||
      (typeof options.defenderAttackState === 'string' &&
        options.defenderAttackState.length > 0 &&
        options.defenderAttackState !== 'IDLE' &&
        options.defenderAttackState !== 'NONE');
    const isCounterHit = Boolean(options.isCounterHit || isDefenderAttacking);

    const headBoundaryY = hurtbox.y + hurtbox.height * 0.32;
    const isHeadHit = hitbox.height === 'HIGH' || hitbox.y <= headBoundaryY;
    const headAdjustedDamage = isHeadHit ? Math.round(hitbox.damage * 1.25) : hitbox.damage;
    const counterAdjustedDamage = isCounterHit
      ? Math.round(headAdjustedDamage * CombatEngine.COUNTER_HIT_MULTIPLIER)
      : headAdjustedDamage;
    const hitIndex = options.comboCount ?? options.comboHitCount;
    const scaling =
      options.comboScaling ??
      (hitIndex !== undefined ? ComboEngine.getDamageScalingForHit(hitIndex) : 1.0);
    const damageDealt = Math.max(1, Math.round(counterAdjustedDamage * scaling));

    if (isHeadHit) {
      hitFreezeTime = Math.min(0.35, hitFreezeTime + 0.04);
      screenShakeIntensity += 4;
    }
    if (isCounterHit) {
      hitFreezeTime = Math.min(0.35, hitFreezeTime + 0.03);
    }

    return {
      hitConnected: true,
      isBlocked: false,
      isGuardBreak: false,
      isKnockdown,
      isHeadHit,
      isParried: false,
      isCounterHit,
      hitReaction: this.resolveHitReaction(hitbox),
      comboScalingApplied: scaling,
      damageDealt,
      hitbox,
      impactX: hitbox.x,
      impactY: hitbox.y,
      hitFreezeTime,
      screenShakeIntensity,
      screenShakeDuration,
      shakeDirX,
      shakeDirY,
    };
  }
}
