// src/game/combat/CombatTypes.ts
// COMPREHENSIVE COMBAT SYSTEM TYPES FOR ARENA X (PHASE 4)

import { AttackType, HitReactionType, PlayerId } from '../../types';

export type AttackHeight = 'HIGH' | 'MID' | 'LOW';
export type { AttackType, HitReactionType };

export type CombatFighterState =
  | 'IDLE'
  | 'WALK_FWD'
  | 'WALK_BWD'
  | 'RUN'
  | 'DASH_FWD'
  | 'DASH_BWD'
  | 'DODGE_LEFT'
  | 'DODGE_RIGHT'
  | 'BACKSTEP'
  | 'DUCK'
  | 'CROUCH_WALK'
  | 'JUMP'
  | 'FALL'
  | 'LAND'
  | 'CROUCH'
  | 'ATTACKING'
  | 'CHARGING'
  | 'SURGE'
  | 'CINEMATIC_ULTIMATE'
  | 'BLOCK'
  | 'PARRY'
  | 'CLINCH'
  | 'COUNTER'
  | 'GUARD_STUN'
  | 'GUARD_BREAK'
  | 'HIT_STAGGER'
  | 'KNOCKBACK'
  | 'KNOCKDOWN'
  | 'THROWN'
  | 'GET_UP'
  | 'RECOVERY'
  | 'VICTORY'
  | 'DEFEAT';

export interface AttackConfigData {
  id: AttackType;
  name: string;
  damage: number;
  chipDamageRatio: number; // Percentage of damage dealt through block (0.0 to 0.2)
  startupFrames: number;
  activeFrames: number;
  recoveryFrames: number;
  totalDuration: number;   // In seconds
  reach: number;          // Horizontal distance from character center
  heightOffset: number;   // Vertical distance from ground (negative is up)
  radius: number;         // Circle collision radius
  height: AttackHeight;
  knockback: number;
  verticalKnockback: number; // Upward pop for uppercut / launch attacks
  hitStun: number;        // Hit stun duration in seconds
  guardStun: number;      // Guard stun duration in seconds
  guardDamage: number;    // Depletion to defender's guard meter
  impactSound: 'PUNCH' | 'KICK' | 'HEAVY' | 'SPECIAL';
  isAirAttack?: boolean;
  canCancelIntoSpecial?: boolean;
  // Continuous 5-phase timing (normalized 0..1 progress thresholds) & combat metadata
  anticipationEnd?: number;   // default ~0.22
  activeStart?: number;       // default ~0.22
  activeEnd?: number;         // default ~0.55
  followThroughEnd?: number;  // default ~0.75
  staminaCost?: number;
  hitReaction?: HitReactionType;
  isSweep?: boolean;
  isGrapple?: boolean;
  isCounter?: boolean;
  isWeaponAttack?: boolean;
}

export interface HitboxInstance {
  owner: PlayerId;
  type: AttackType;
  x: number;
  y: number;
  radius: number;
  damage: number;
  knockback: number;
  verticalKnockback: number;
  height: AttackHeight;
  hitStun: number;
  guardStun: number;
  guardDamage: number;
  chipDamageRatio: number;
  impactSound: 'PUNCH' | 'KICK' | 'HEAVY' | 'SPECIAL';
  facing: 1 | -1;
}

export interface HurtboxInstance {
  owner: PlayerId;
  x: number;
  y: number;
  width: number;
  height: number;
  isInvulnerable: boolean;
}

export interface HitResolutionResult {
  hitConnected: boolean;
  isBlocked: boolean;
  isGuardBreak: boolean;
  isKnockdown: boolean;
  isHeadHit?: boolean;
  isFirstStrike?: boolean;
  isParried?: boolean;
  isCounterHit?: boolean;
  hitReaction?: HitReactionType;
  comboScalingApplied?: number;
  damageDealt: number;
  hitbox: HitboxInstance;
  impactX: number;
  impactY: number;
  hitFreezeTime: number;
  screenShakeIntensity: number;
  screenShakeDuration: number;
  shakeDirX?: number;
  shakeDirY?: number;
}

export interface DefenseContext {
  defenderState: CombatFighterState | string;
  defenderFacing: 1 | -1;
  attackerFacing?: 1 | -1;
  isCrouching?: boolean;
  isParrying?: boolean;
  parryActiveTime?: number;
  isDodging?: boolean;
  dodgeProgress?: number;
  guardMeter?: number;
}

export interface DefenseEvaluationResult {
  outcome: 'HIT' | 'BLOCKED' | 'GUARD_BREAK' | 'PARRIED' | 'EVADED';
  isBlocked: boolean;
  isParried: boolean;
  isEvaded: boolean;
  isGuardBreak: boolean;
  counterWindowOpened: boolean;
  reason?: string;
}

export interface HitResolutionOptions {
  isParrying?: boolean;
  parryTimer?: number;
  isDodging?: boolean;
  dodgeProgress?: number;
  comboHitCount?: number;
  comboScaling?: number;
  isCounterHit?: boolean;
}
