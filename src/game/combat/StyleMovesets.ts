// src/game/combat/StyleMovesets.ts
// FIGHTING STYLE MOVESET DEFINITIONS FOR ALL 7 MARTIAL ARTS DISCIPLINES

import { AttackType, FightingStyleId } from '../../types';
import { ComboId } from './ComboEngine';

export interface StyleMoveset {
  style: FightingStyleId;
  lightPunch: AttackType;
  heavyPunch: AttackType;
  forwardPunch: AttackType;
  crouchPunch: AttackType;
  lightKick: AttackType;
  heavyKick: AttackType;
  highKick: AttackType;
  lowKick: AttackType;
  roundhouse: AttackType;
  closeStrike: AttackType;
  counterAttack: AttackType;
  preferredCombos: ComboId[];
  weaponEnabled: boolean;
}

/**
 * Provides distinct combat moveset mappings per FightingStyleId so roster fighters
 * express authentic martial arts techniques (Boxing, Muay Thai, Taekwondo, Karate, etc.).
 */
export class StyleMovesets {
  public static readonly MOVESETS: Record<FightingStyleId, StyleMoveset> = {
    KARATE: {
      style: 'KARATE',
      lightPunch: 'JAB',
      heavyPunch: 'PUNCH_HEAVY',
      forwardPunch: 'PUNCH_FORWARD',
      crouchPunch: 'UPPERCUT',
      lightKick: 'KICK_FRONT',
      heavyKick: 'SIDE_KICK',
      highKick: 'KICK_HIGH',
      lowKick: 'KICK_LOW',
      roundhouse: 'ROUNDHOUSE',
      closeStrike: 'ELBOW_STRIKE',
      counterAttack: 'COUNTER_PUNCH',
      preferredCombos: ['A', 'C', 'D'],
      weaponEnabled: false,
    },
    TAEKWONDO: {
      style: 'TAEKWONDO',
      lightPunch: 'JAB',
      heavyPunch: 'BACKFIST',
      forwardPunch: 'CROSS',
      crouchPunch: 'UPPERCUT',
      lightKick: 'SIDE_KICK',
      heavyKick: 'AXE_KICK',
      highKick: 'HOOK_KICK',
      lowKick: 'KICK_LOW',
      roundhouse: 'SPINNING_HEEL_KICK',
      closeStrike: 'DOUBLE_KICK',
      counterAttack: 'COUNTER_KICK',
      preferredCombos: ['C', 'E', 'F'],
      weaponEnabled: false,
    },
    BOXING: {
      style: 'BOXING',
      lightPunch: 'JAB',
      heavyPunch: 'RIGHT_HOOK',
      forwardPunch: 'CROSS',
      crouchPunch: 'UPPERCUT',
      lightKick: 'BODY_PUNCH',
      heavyKick: 'LEFT_HOOK',
      highKick: 'DOUBLE_PUNCH',
      lowKick: 'KICK_LOW',
      roundhouse: 'COMBO_PUNCH',
      closeStrike: 'BODY_PUNCH',
      counterAttack: 'COUNTER_PUNCH',
      preferredCombos: ['A', 'B', 'D'],
      weaponEnabled: false,
    },
    MUAY_THAI: {
      style: 'MUAY_THAI',
      lightPunch: 'JAB',
      heavyPunch: 'ELBOW_STRIKE',
      forwardPunch: 'CROSS',
      crouchPunch: 'UPPERCUT',
      lightKick: 'KICK_LOW',
      heavyKick: 'ROUNDHOUSE',
      highKick: 'FLYING_KNEE',
      lowKick: 'SWEEP',
      roundhouse: 'ROUNDHOUSE',
      closeStrike: 'KNEE_STRIKE',
      counterAttack: 'COUNTER_PUNCH',
      preferredCombos: ['B', 'D', 'E'],
      weaponEnabled: false,
    },
    KUNG_FU: {
      style: 'KUNG_FU',
      lightPunch: 'PUNCH_LEFT',
      heavyPunch: 'SPINNING_BACKFIST',
      forwardPunch: 'DOUBLE_PUNCH',
      crouchPunch: 'UPPERCUT',
      lightKick: 'KICK_LIGHT',
      heavyKick: 'FLYING_KICK',
      highKick: 'KICK_HIGH',
      lowKick: 'SWEEP',
      roundhouse: 'BACK_KICK',
      closeStrike: 'ELBOW_STRIKE',
      counterAttack: 'COUNTER_PUNCH',
      preferredCombos: ['A', 'C', 'F'],
      weaponEnabled: false,
    },
    KICKBOXING: {
      style: 'KICKBOXING',
      lightPunch: 'JAB',
      heavyPunch: 'LEFT_HOOK',
      forwardPunch: 'CROSS',
      crouchPunch: 'BODY_PUNCH',
      lightKick: 'KICK_LOW',
      heavyKick: 'KICK_HEAVY',
      highKick: 'KICK_HIGH',
      lowKick: 'KICK_LOW',
      roundhouse: 'ROUNDHOUSE',
      closeStrike: 'KNEE_STRIKE',
      counterAttack: 'COUNTER_KICK',
      preferredCombos: ['A', 'B', 'E'],
      weaponEnabled: false,
    },
    WEAPON_SPECIALIST: {
      style: 'WEAPON_SPECIALIST',
      lightPunch: 'BACKFIST',
      heavyPunch: 'PUNCH_HEAVY',
      forwardPunch: 'PUNCH_FORWARD',
      crouchPunch: 'UPPERCUT',
      lightKick: 'KICK_LIGHT',
      heavyKick: 'KICK_HEAVY',
      highKick: 'KICK_HIGH',
      lowKick: 'SWEEP',
      roundhouse: 'SPINNING_HEEL_KICK',
      closeStrike: 'ELBOW_STRIKE',
      counterAttack: 'COUNTER_PUNCH',
      preferredCombos: ['C', 'D', 'F'],
      weaponEnabled: true,
    },
  };

  /** Returns the moveset configuration for the given fighting style (defaults to KARATE). */
  public static getMoveset(style: FightingStyleId): StyleMoveset {
    return this.MOVESETS[style] ?? this.MOVESETS.KARATE;
  }

  /** Returns a deduplicated list of all AttackType IDs associated with the given style. */
  public static getAllAttacks(style: FightingStyleId): AttackType[] {
    const ms = this.getMoveset(style);
    return Array.from(
      new Set<AttackType>([
        ms.lightPunch,
        ms.heavyPunch,
        ms.forwardPunch,
        ms.crouchPunch,
        ms.lightKick,
        ms.heavyKick,
        ms.highKick,
        ms.lowKick,
        ms.roundhouse,
        ms.closeStrike,
        ms.counterAttack,
      ])
    );
  }
}
