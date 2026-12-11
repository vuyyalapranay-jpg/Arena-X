// src/game/ai/FighterAIController.ts
// Autonomous Fighting Game AI Opponent with 5 Personalities, Stamina Awareness,
// Opponent Animation/Recovery Adaptation, and Anti-Spam Attack Variety

import { FighterInputs } from '../../types';
import { AnimeFighter2D } from '../2d/AnimeFighter2D';

export type AIDifficulty = 'EASY' | 'NORMAL' | 'HARD';
export type AIPersonality = 'AGGRESSIVE' | 'DEFENSIVE' | 'TECHNICAL' | 'BALANCED' | 'EXPERT';

interface PersonalityProfile {
  aggression: number;
  blockChance: number;
  parryChance: number;
  dodgeChance: number;
  punishChance: number;
  grappleChance: number;
  hesitationChance: number;
  reactionBias: number; // multiplier on reaction latency (lower = faster)
}

type AttackOptionId =
  | 'PUNCH_LIGHT'
  | 'PUNCH_HEAVY'
  | 'UPPERCUT'
  | 'KICK_LIGHT'
  | 'KICK_HEAVY'
  | 'KICK_LOW'
  | 'GRAPPLE'
  | 'SPECIAL';

const PERSONALITY_PROFILES: Record<AIPersonality, PersonalityProfile> = {
  AGGRESSIVE: {
    aggression: 0.86,
    blockChance: 0.30,
    parryChance: 0.08,
    dodgeChance: 0.14,
    punishChance: 0.85,
    grappleChance: 0.25,
    hesitationChance: 0.06,
    reactionBias: 1.0,
  },
  DEFENSIVE: {
    aggression: 0.22,
    blockChance: 0.85,
    parryChance: 0.28,
    dodgeChance: 0.36,
    punishChance: 0.55,
    grappleChance: 0.10,
    hesitationChance: 0.35,
    reactionBias: 0.85,
  },
  TECHNICAL: {
    aggression: 0.58,
    blockChance: 0.78,
    parryChance: 0.30,
    dodgeChance: 0.30,
    punishChance: 0.90,
    grappleChance: 0.22,
    hesitationChance: 0.15,
    reactionBias: 0.75,
  },
  BALANCED: {
    aggression: 0.50,
    blockChance: 0.58,
    parryChance: 0.16,
    dodgeChance: 0.20,
    punishChance: 0.70,
    grappleChance: 0.18,
    hesitationChance: 0.20,
    reactionBias: 0.95,
  },
  EXPERT: {
    aggression: 0.72,
    blockChance: 0.86,
    parryChance: 0.36,
    dodgeChance: 0.32,
    punishChance: 0.95,
    grappleChance: 0.26,
    hesitationChance: 0.08,
    reactionBias: 0.65,
  },
};

export class FighterAIController {
  public difficulty: AIDifficulty;
  public personality: AIPersonality;
  public enabled = true;

  private decisionTimer = 0;
  private currentInputs: FighterInputs;
  private attackCooldown = 0;
  private hesitationTimer = 0;
  private opponentAttackDuration = 0;
  private lastOpponentAttack: string | null = null;
  private recentAttacks: AttackOptionId[] = [];

  constructor(difficulty: AIDifficulty = 'NORMAL', personality: AIPersonality = 'BALANCED') {
    this.difficulty = difficulty;
    this.personality = personality;
    this.currentInputs = this.emptyInputs();
  }

  public setPersonality(personality: AIPersonality): void {
    this.personality = personality;
  }

  public getPersonality(): AIPersonality {
    return this.personality;
  }

  public reset(): void {
    this.decisionTimer = 0;
    this.attackCooldown = 0;
    this.hesitationTimer = 0;
    this.opponentAttackDuration = 0;
    this.lastOpponentAttack = null;
    this.recentAttacks = [];
    this.currentInputs = this.emptyInputs();
  }

  public emptyInputs(): FighterInputs {
    return {
      moveLeft: false,
      moveRight: false,
      jump: false,
      crouch: false,
      punch: false,
      punchLight: false,
      punchHeavy: false,
      kick: false,
      kickLight: false,
      kickHeavy: false,
      block: false,
      run: false,
      dodgeLeft: false,
      dodgeRight: false,
      backstep: false,
      dashFwd: false,
      grapple: false,
      parry: false,
      charge: false,
      special: false,
      ultimate: false,
    };
  }

  /**
   * Evaluates opponent state, distance, stamina, and combat timing to compute fighter inputs.
   */
  public update(self: AnimeFighter2D, opponent: AnimeFighter2D, dt: number): FighterInputs {
    if (!this.enabled) return this.emptyInputs();

    this.decisionTimer -= dt;
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.hesitationTimer = Math.max(0, this.hesitationTimer - dt);

    if (opponent.currentAttackType !== null) {
      if (this.lastOpponentAttack === opponent.currentAttackType) {
        this.opponentAttackDuration += dt;
      } else {
        this.lastOpponentAttack = opponent.currentAttackType;
        this.opponentAttackDuration = dt;
      }
    } else {
      this.lastOpponentAttack = null;
      this.opponentAttackDuration = 0;
    }

    const decisionInterval =
      this.difficulty === 'HARD' ? 0.16 : this.difficulty === 'NORMAL' ? 0.25 : 0.40;

    if (this.decisionTimer <= 0) {
      this.decisionTimer = decisionInterval;
      this.currentInputs = this.evaluateAction(self, opponent);
    }

    return this.currentInputs;
  }

  /**
   * Executes a single tactical decision cycle considering personality, distance,
   * stamina budget, opponent animation/recovery, and anti-spam attack variety.
   */
  public evaluateAction(self: AnimeFighter2D, opponent: AnimeFighter2D): FighterInputs {
    const inputs = this.emptyInputs();
    const profile = PERSONALITY_PROFILES[this.personality] ?? PERSONALITY_PROFILES.BALANCED;

    const dx = opponent.x - self.x;
    const distance = Math.abs(dx);
    const dirToOpponent: 1 | -1 = dx >= 0 ? 1 : -1;

    const diffMultiplier =
      this.difficulty === 'HARD' ? 1.15 : this.difficulty === 'NORMAL' ? 1.0 : 0.72;
    const baseReaction =
      this.difficulty === 'HARD' ? 0.14 : this.difficulty === 'NORMAL' ? 0.24 : 0.38;
    const reactionLatency = baseReaction * profile.reactionBias;

    const selfStamina = self.stamina ?? 100;
    const isLowStamina = selfStamina <= 15;

    // ==============================================================
    // 1. DEFENSIVE REACTION TO ACTIVE INCOMING ATTACK
    // ==============================================================
    const oppAtk = opponent.currentAttackType;
    const observedOppDuration = Math.max(this.opponentAttackDuration, opponent.attackTimer ?? 0);
    if (oppAtk !== null && distance < 350 && observedOppDuration >= reactionLatency) {
      const isLowIncoming = oppAtk.includes('LOW') || oppAtk === 'SWEEP' || oppAtk === 'VOID_IMPACT';
      const defendProb = Math.min(0.95, profile.blockChance * diffMultiplier);

      if (Math.random() < defendProb) {
        if (!isLowIncoming && !isLowStamina && Math.random() < profile.parryChance) {
          inputs.parry = true;
          return inputs;
        }
        if (!isLowStamina && Math.random() < profile.dodgeChance * 0.5) {
          inputs.backstep = true;
          return inputs;
        }
        inputs.block = true;
        if (isLowIncoming) {
          inputs.crouch = true;
        }
        return inputs;
      }
    }

    // ==============================================================
    // 2. STAMINA CONSERVATION (Exhausted AI recovers instead of burning heavy stamina)
    // ==============================================================
    if (isLowStamina) {
      if (distance < 190 && Math.random() < 0.45) {
        inputs.block = true;
      } else if (distance > 300) {
        if (dirToOpponent === 1) inputs.moveRight = true;
        else inputs.moveLeft = true;
      }
      return inputs;
    }

    // ==============================================================
    // 3. PUNISH OPPONENT RECOVERY / STAGGER / GUARD BREAK
    // ==============================================================
    const isOppVulnerable =
      opponent.state === 'GUARD_BREAK' ||
      opponent.state === 'RECOVERY' ||
      opponent.state === 'HIT_STAGGER' ||
      opponent.state === 'GET_UP';

    if (isOppVulnerable && distance <= 290) {
      if (Math.random() < profile.punishChance) {
        return this.selectDiverseAttack(inputs, self, distance, dirToOpponent, profile, true);
      }
    }

    // ==============================================================
    // 4. ANTI-AIR AGAINST JUMPING OPPONENT
    // ==============================================================
    if (!opponent.isGrounded && opponent.jumpOffsetY < -60 && distance < 260) {
      if (Math.random() < profile.aggression && selfStamina >= 20) {
        inputs.crouch = true;
        inputs.punch = true;
        inputs.punchHeavy = true;
        this.recordAttackChoice('UPPERCUT');
        return inputs;
      }
      inputs.block = true;
      return inputs;
    }

    // ==============================================================
    // 5. LONG RANGE (> 380px): APPROACH OR ZONE (Never whiff melee/grapple)
    // ==============================================================
    if (distance > 380) {
      if (self.superMeter >= 30 && selfStamina >= 20 && Math.random() < 0.25) {
        inputs.special = true;
        this.recordAttackChoice('SPECIAL');
        return inputs;
      }
      if (dirToOpponent === 1) inputs.moveRight = true;
      else inputs.moveLeft = true;
      if (distance > 520 && selfStamina >= 45 && profile.aggression >= 0.55) {
        inputs.run = true;
      }
      return inputs;
    }

    // ==============================================================
    // 6. ULTIMATE FINISHER WHEN METER IS FULL
    // ==============================================================
    if (self.superMeter >= 100 && selfStamina >= 25 && distance < 360 && self.isGrounded) {
      if (Math.random() < 0.45 * profile.aggression) {
        inputs.ultimate = true;
        inputs.special = true;
        this.recordAttackChoice('SPECIAL');
        return inputs;
      }
    }

    // ==============================================================
    // 7. MID & CLOSE RANGE TACTICAL ENGAGEMENT
    // ==============================================================
    const effectiveAggression = Math.min(0.92, profile.aggression * diffMultiplier);

    if (Math.random() < effectiveAggression) {
      return this.selectDiverseAttack(inputs, self, distance, dirToOpponent, profile, false);
    }

    // Tactical spacing or guard
    if (this.personality === 'DEFENSIVE' && distance < 220 && Math.random() < 0.5) {
      inputs.block = true;
      return inputs;
    }

    if (distance < 240 && Math.random() < profile.dodgeChance) {
      inputs.backstep = true;
      return inputs;
    }

    // Step backward or forward to maintain preferred spacing
    if (distance < 160) {
      if (dirToOpponent === 1) inputs.moveLeft = true;
      else inputs.moveRight = true;
    } else if (distance > 250) {
      if (dirToOpponent === 1) inputs.moveRight = true;
      else inputs.moveLeft = true;
    } else {
      inputs.block = this.personality === 'DEFENSIVE';
    }

    return inputs;
  }

  private selectDiverseAttack(
    inputs: FighterInputs,
    self: AnimeFighter2D,
    distance: number,
    dirToOpponent: 1 | -1,
    profile: PersonalityProfile,
    preferPunish: boolean
  ): FighterInputs {
    const stamina = self.stamina ?? 100;
    const candidates: AttackOptionId[] = ['PUNCH_LIGHT', 'KICK_LIGHT'];

    if (distance <= 240) {
      candidates.push('KICK_LOW');
    }
    if (stamina >= 18) {
      candidates.push('PUNCH_HEAVY', 'KICK_HEAVY');
      if (distance <= 220) {
        candidates.push('UPPERCUT');
      }
    }
    if (distance <= 115 && stamina >= 20 && Math.random() < profile.grappleChance + (preferPunish ? 0.2 : 0)) {
      candidates.push('GRAPPLE');
    }
    if (self.superMeter >= 30 && stamina >= 20) {
      candidates.push('SPECIAL');
    }

    // Anti-spam filtering: avoid repeating the exact previous attack when alternatives exist
    const last = this.recentAttacks[this.recentAttacks.length - 1] ?? null;
    const prev = this.recentAttacks[this.recentAttacks.length - 2] ?? null;

    let filtered = candidates.filter((c) => !(c === last && c === prev));
    const nonImmediate = filtered.filter((c) => c !== last);
    if (nonImmediate.length > 0) {
      filtered = nonImmediate;
    }

    const chosen = filtered[Math.floor(Math.random() * filtered.length)] ?? 'PUNCH_LIGHT';
    this.recordAttackChoice(chosen);

    switch (chosen) {
      case 'GRAPPLE':
        inputs.grapple = true;
        break;
      case 'SPECIAL':
        inputs.special = true;
        break;
      case 'PUNCH_HEAVY':
        inputs.punch = true;
        inputs.punchHeavy = true;
        break;
      case 'UPPERCUT':
        inputs.crouch = true;
        inputs.punch = true;
        inputs.punchLight = true;
        break;
      case 'KICK_HEAVY':
        inputs.kick = true;
        inputs.kickHeavy = true;
        break;
      case 'KICK_LOW':
        inputs.crouch = true;
        inputs.kick = true;
        inputs.kickLight = true;
        break;
      case 'KICK_LIGHT':
        inputs.kick = true;
        inputs.kickLight = true;
        break;
      case 'PUNCH_LIGHT':
      default:
        if (distance > 180) {
          if (dirToOpponent === 1) inputs.moveRight = true;
          else inputs.moveLeft = true;
        }
        inputs.punch = true;
        inputs.punchLight = true;
        break;
    }

    return inputs;
  }

  private recordAttackChoice(choice: AttackOptionId): void {
    this.recentAttacks.push(choice);
    if (this.recentAttacks.length > 6) {
      this.recentAttacks.shift();
    }
  }
}
