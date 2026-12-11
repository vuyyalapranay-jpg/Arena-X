// src/game/combat/ComboEngine.ts
// COMBO ROUTE RECOGNITION, INPUT BUFFERING, HIT-CONFIRM CANCELLING & DAMAGE SCALING

import { AttackType } from '../../types';

export type ComboId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

export type ComboPrecondition = 'NONE' | 'BLOCK_OR_PARRY' | 'DODGE' | 'JUMP_LAND';

export type ComboInputIntent =
  | 'JAB'
  | 'CROSS'
  | 'HOOK'
  | 'BODY_PUNCH'
  | 'UPPERCUT'
  | 'LOW_KICK'
  | 'HIGH_KICK'
  | 'ROUNDHOUSE'
  | 'BACK_KICK'
  | 'KNEE'
  | 'COUNTER_PUNCH'
  | 'JUMP_KICK'
  | 'LAND'
  | 'LIGHT_PUNCH'
  | 'HEAVY_PUNCH'
  | 'LIGHT_KICK'
  | 'HEAVY_KICK';

export interface ComboRouteDefinition {
  id: ComboId;
  name: string;
  precondition: ComboPrecondition;
  steps: AttackType[];
}

export interface ComboStepContext {
  currentAttack?: AttackType | null;
  hitConfirmed?: boolean;
  attackProgress?: number;
  afterBlockOrParry?: boolean;
  afterDodge?: boolean;
  justLanded?: boolean;
  timestamp?: number;
}

export interface ComboMoveResolution {
  attack: AttackType;
  comboId: ComboId | null;
  stepIndex: number;
  isComboChain: boolean;
}

export interface ComboHitRecord {
  scaledDamage: number;
  scalingFactor: number;
  comboCount: number;
  comboId: ComboId | null;
}

interface BufferedInputEntry {
  intent: ComboInputIntent | AttackType;
  timestamp: number;
}

const INTENT_TO_ATTACK: Record<string, AttackType> = {
  JAB: 'JAB',
  CROSS: 'CROSS',
  HOOK: 'LEFT_HOOK',
  BODY_PUNCH: 'BODY_PUNCH',
  UPPERCUT: 'UPPERCUT',
  LOW_KICK: 'KICK_LOW',
  HIGH_KICK: 'KICK_HIGH',
  ROUNDHOUSE: 'ROUNDHOUSE',
  BACK_KICK: 'BACK_KICK',
  KNEE: 'KNEE_STRIKE',
  COUNTER_PUNCH: 'COUNTER_PUNCH',
  JUMP_KICK: 'JUMP_KICK',
  LIGHT_PUNCH: 'JAB',
  HEAVY_PUNCH: 'PUNCH_HEAVY',
  LIGHT_KICK: 'KICK_LIGHT',
  HEAVY_KICK: 'KICK_HEAVY',
};

const HOOK_SET = new Set<AttackType>(['LEFT_HOOK', 'RIGHT_HOOK']);
const BACK_KICK_SET = new Set<AttackType>(['BACK_KICK', 'SPINNING_HEEL_KICK']);
const FOLLOW_UP_PUNCH_SET = new Set<AttackType>(['CROSS', 'JAB', 'PUNCH_FORWARD']);

/**
 * Manages combo route progression (Combos A-F), input buffering, hit-confirm
 * cancel windows, exponential damage scaling, and interruption resets.
 */
export class ComboEngine {
  public static readonly BUFFER_WINDOW_SEC = 0.22;
  public static readonly MIN_DAMAGE_SCALING = 0.35;
  public static readonly SCALING_DECAY = 0.86;

  public static readonly COMBO_ROUTES: Record<ComboId, ComboRouteDefinition> = {
    A: {
      id: 'A',
      name: 'Classic Boxing-Kick Rush',
      precondition: 'NONE',
      steps: ['JAB', 'CROSS', 'LEFT_HOOK', 'ROUNDHOUSE'],
    },
    B: {
      id: 'B',
      name: 'Low-High Launcher',
      precondition: 'NONE',
      steps: ['KICK_LOW', 'BODY_PUNCH', 'UPPERCUT'],
    },
    C: {
      id: 'C',
      name: 'Spinning Counter Chain',
      precondition: 'NONE',
      steps: ['JAB', 'LEFT_HOOK', 'BACK_KICK'],
    },
    D: {
      id: 'D',
      name: 'Parry Knee Riposte',
      precondition: 'BLOCK_OR_PARRY',
      steps: ['COUNTER_PUNCH', 'KNEE_STRIKE'],
    },
    E: {
      id: 'E',
      name: 'Evasive Hook High-Kick',
      precondition: 'DODGE',
      steps: ['BODY_PUNCH', 'KICK_HIGH'],
    },
    F: {
      id: 'F',
      name: 'Aerial Drop Follow-Up',
      precondition: 'JUMP_LAND',
      steps: ['JUMP_KICK', 'CROSS'],
    },
  };

  public comboCount = 0;
  public activeComboId: ComboId | null = null;
  public stepIndex = 0;
  public currentSequence: AttackType[] = [];
  public hitConfirmed = false;
  public totalScaledDamage = 0;

  private bufferedInput: BufferedInputEntry | null = null;
  private lastHitTimestamp = 0;

  /** Stores an input action for buffered execution within BUFFER_WINDOW_SEC. */
  public bufferInput(intent: ComboInputIntent | AttackType, timestampSeconds = 0): void {
    this.bufferedInput = { intent, timestamp: timestampSeconds };
  }

  /** Returns true if a non-expired buffered input exists at nowSeconds. */
  public hasBufferedInput(nowSeconds = 0): boolean {
    if (!this.bufferedInput) return false;
    return nowSeconds - this.bufferedInput.timestamp <= ComboEngine.BUFFER_WINDOW_SEC;
  }

  /** Consumes and returns the buffered input if still valid, otherwise clears and returns null. */
  public consumeBufferedInput(nowSeconds = 0): ComboInputIntent | AttackType | null {
    if (!this.bufferedInput) return null;
    const isFresh = nowSeconds - this.bufferedInput.timestamp <= ComboEngine.BUFFER_WINDOW_SEC;
    const intent = this.bufferedInput.intent;
    this.bufferedInput = null;
    return isFresh ? intent : null;
  }

  /** Checks whether the current attack can cancel into a follow-up at attackProgress. */
  public canCancel(_attack: AttackType, attackProgress: number, hitConfirmed: boolean): boolean {
    if (!hitConfirmed) return false;
    return attackProgress >= 0.18 && attackProgress <= 0.92;
  }

  /** Computes monotonically decreasing damage scaling for a 1-indexed hit count, floored >= 0.35. */
  public static getDamageScalingForHit(hitIndex: number): number {
    if (hitIndex <= 1) return 1.0;
    const raw = Math.pow(ComboEngine.SCALING_DECAY, hitIndex - 1);
    return Math.max(ComboEngine.MIN_DAMAGE_SCALING, Number(raw.toFixed(4)));
  }

  /** Returns monotonically decreasing damage scaling factor for 1-indexed hit count, floored >= 0.35. */
  public getDamageScaling(hitIndex = this.comboCount + 1): number {
    return ComboEngine.getDamageScalingForHit(hitIndex);
  }

  /** Resolves the next attack from neutral or a hit-confirmed chain across Combos A through F. */
  public resolveNextMove(
    intent: ComboInputIntent | AttackType,
    context: ComboStepContext = {}
  ): ComboMoveResolution | null {
    const current = context.currentAttack ?? null;
    const progress = context.attackProgress ?? 0.45;
    const confirmed = context.hitConfirmed ?? this.hitConfirmed;

    // Neutral / Post-Defense / Post-Dodge openers
    if (!current) {
      if (context.afterBlockOrParry && (intent === 'COUNTER_PUNCH' || intent === 'LIGHT_PUNCH')) {
        return { attack: 'COUNTER_PUNCH', comboId: 'D', stepIndex: 0, isComboChain: false };
      }
      if (context.afterDodge && (intent === 'HOOK' || intent === 'BODY_PUNCH' || intent === 'LEFT_HOOK')) {
        const opener: AttackType = intent === 'BODY_PUNCH' ? 'BODY_PUNCH' : 'LEFT_HOOK';
        return { attack: opener, comboId: 'E', stepIndex: 0, isComboChain: false };
      }
      const mapped = INTENT_TO_ATTACK[intent] ?? (intent as AttackType);
      return { attack: mapped, comboId: null, stepIndex: 0, isComboChain: false };
    }

    if (!this.canCancel(current, progress, confirmed)) {
      return null;
    }

    // Combo F: Jump Kick -> Land -> Follow-up Punch
    if (
      current === 'JUMP_KICK' &&
      context.justLanded &&
      (intent === 'LIGHT_PUNCH' || intent === 'CROSS' || intent === 'JAB' || intent === 'PUNCH_FORWARD')
    ) {
      const followUp: AttackType =
        intent === 'JAB' || intent === 'PUNCH_FORWARD' ? intent : 'CROSS';
      return { attack: followUp, comboId: 'F', stepIndex: 1, isComboChain: true };
    }

    // Combo D: Counter Punch -> Knee Strike
    if (
      current === 'COUNTER_PUNCH' &&
      (intent === 'KNEE' || intent === 'KNEE_STRIKE' || intent === 'LIGHT_KICK')
    ) {
      return { attack: 'KNEE_STRIKE', comboId: 'D', stepIndex: 1, isComboChain: true };
    }

    // Combo E: Dodge -> Body/Hook -> High Kick
    if (
      (current === 'BODY_PUNCH' || HOOK_SET.has(current)) &&
      (this.activeComboId === 'E' || context.afterDodge) &&
      (intent === 'HIGH_KICK' || intent === 'KICK_HIGH' || intent === 'HEAVY_KICK')
    ) {
      return { attack: 'KICK_HIGH', comboId: 'E', stepIndex: 1, isComboChain: true };
    }

    // Combo A & C transitions from JAB / CROSS / HOOK
    if (current === 'JAB') {
      if (intent === 'CROSS' || intent === 'LIGHT_PUNCH') {
        return { attack: 'CROSS', comboId: 'A', stepIndex: 1, isComboChain: true };
      }
      if (intent === 'HOOK' || intent === 'LEFT_HOOK' || intent === 'RIGHT_HOOK' || intent === 'HEAVY_PUNCH') {
        const hook: AttackType = intent === 'RIGHT_HOOK' ? 'RIGHT_HOOK' : 'LEFT_HOOK';
        return { attack: hook, comboId: 'C', stepIndex: 1, isComboChain: true };
      }
    }

    if (
      current === 'CROSS' &&
      (intent === 'HOOK' || intent === 'LEFT_HOOK' || intent === 'RIGHT_HOOK' || intent === 'HEAVY_PUNCH')
    ) {
      const hook: AttackType = intent === 'RIGHT_HOOK' ? 'RIGHT_HOOK' : 'LEFT_HOOK';
      return { attack: hook, comboId: 'A', stepIndex: 2, isComboChain: true };
    }

    if (HOOK_SET.has(current)) {
      if (intent === 'ROUNDHOUSE' || intent === 'HEAVY_KICK') {
        return { attack: 'ROUNDHOUSE', comboId: 'A', stepIndex: 3, isComboChain: true };
      }
      if (intent === 'BACK_KICK' || intent === 'SPINNING_HEEL_KICK') {
        const kick: AttackType = intent === 'SPINNING_HEEL_KICK' ? 'SPINNING_HEEL_KICK' : 'BACK_KICK';
        return { attack: kick, comboId: 'C', stepIndex: 2, isComboChain: true };
      }
      if (intent === 'HIGH_KICK' || intent === 'KICK_HIGH') {
        return { attack: 'KICK_HIGH', comboId: 'E', stepIndex: 1, isComboChain: true };
      }
    }

    // Combo B: Low Kick -> Body Punch -> Uppercut
    if (
      current === 'KICK_LOW' &&
      (intent === 'BODY_PUNCH' || intent === 'LIGHT_PUNCH' || intent === 'PUNCH_FORWARD')
    ) {
      return { attack: 'BODY_PUNCH', comboId: 'B', stepIndex: 1, isComboChain: true };
    }

    if (
      current === 'BODY_PUNCH' &&
      (intent === 'UPPERCUT' || intent === 'HEAVY_PUNCH')
    ) {
      return { attack: 'UPPERCUT', comboId: 'B', stepIndex: 2, isComboChain: true };
    }

    if (
      current === 'BODY_PUNCH' &&
      (intent === 'HIGH_KICK' || intent === 'KICK_HIGH')
    ) {
      return { attack: 'KICK_HIGH', comboId: 'E', stepIndex: 1, isComboChain: true };
    }

    return null;
  }

  /** Records a confirmed hit, updates combo routing/scaling, and returns scaled damage info. */
  public recordHit(
    attack: AttackType,
    baseDamage: number,
    timestampSeconds = 0
  ): ComboHitRecord {
    this.comboCount += 1;
    this.currentSequence.push(attack);
    this.stepIndex = this.currentSequence.length - 1;
    this.hitConfirmed = true;
    this.lastHitTimestamp = timestampSeconds;
    this.activeComboId = this.detectComboId(this.currentSequence);

    const scalingFactor = this.getDamageScaling(this.comboCount);
    const scaledDamage = Math.max(1, Math.round(baseDamage * scalingFactor));
    this.totalScaledDamage += scaledDamage;

    return {
      scaledDamage,
      scalingFactor,
      comboCount: this.comboCount,
      comboId: this.activeComboId,
    };
  }

  /** Resets combo tracking cleanly when interrupted by an opponent hit or timeout. */
  public onInterruptedByHit(): void {
    this.reset();
  }

  /** Resets all combo tracking, cancel state, and buffered inputs. */
  public reset(): void {
    this.comboCount = 0;
    this.activeComboId = null;
    this.stepIndex = 0;
    this.currentSequence = [];
    this.hitConfirmed = false;
    this.totalScaledDamage = 0;
    this.bufferedInput = null;
    this.lastHitTimestamp = 0;
  }

  public getLastHitTimestamp(): number {
    return this.lastHitTimestamp;
  }

  private detectComboId(seq: AttackType[]): ComboId | null {
    if (seq.length < 2) {
      if (seq[0] === 'COUNTER_PUNCH') return 'D';
      return null;
    }

    const [first, second, third, fourth] = seq;
    if (first === 'JAB' && second === 'CROSS') {
      if (!third || HOOK_SET.has(third)) {
        if (!fourth || fourth === 'ROUNDHOUSE') return 'A';
      }
    }
    if (first === 'KICK_LOW' && second === 'BODY_PUNCH') {
      if (!third || third === 'UPPERCUT') return 'B';
    }
    if (first === 'JAB' && HOOK_SET.has(second)) {
      if (!third || BACK_KICK_SET.has(third)) return 'C';
    }
    if (first === 'COUNTER_PUNCH' && second === 'KNEE_STRIKE') {
      return 'D';
    }
    if ((first === 'BODY_PUNCH' || HOOK_SET.has(first)) && second === 'KICK_HIGH') {
      return 'E';
    }
    if (first === 'JUMP_KICK' && FOLLOW_UP_PUNCH_SET.has(second)) {
      return 'F';
    }
    return this.activeComboId;
  }
}
