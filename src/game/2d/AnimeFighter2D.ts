// src/game/2d/AnimeFighter2D.ts
// PHASE 4 ANIME FIGHTER WITH COMPLETE COMBAT STATE MACHINE & COMBAT ENGINE INTEGRATION

import {
  AttackType,
  FightingStyleId,
  FighterInputs,
  FighterState,
  FighterStats,
  HitReactionType,
  PlayerId,
} from '../../types';
import { SpriteCharacterRenderer2D } from './SpriteCharacterRenderer2D';
import { Projectile2D } from './Projectile2D';
import { soundManager } from '../core/SoundManager';
import { AnimationController } from '../animation/AnimationController';
import { CharacterAnimationSet, getFighterAnimationSet } from '../animation/AnimationConfig';
import { FighterId, ROSTER_FIGHTERS } from '../characters/RosterConfig';
import { CombatEngine } from '../combat/CombatEngine';
import { ComboEngine, ComboInputIntent } from '../combat/ComboEngine';
import { StyleMovesets } from '../combat/StyleMovesets';
import { HitboxInstance, HitResolutionResult, HurtboxInstance } from '../combat/CombatTypes';

export interface Hitbox2D extends HitboxInstance {}
export interface Hurtbox2D extends HurtboxInstance {}

export class AnimeFighter2D {
  public id: PlayerId;
  public name: string;
  public appearance: {
    name: string;
    isP1: boolean;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    emissiveColor: string;
    skinColor: string;
    hairColor: string;
  };

  // 2D World Coordinates (Floor at groundY = 560)
  public x: number;
  public readonly groundY = 560;
  public jumpOffsetY = 0; // Negative when airborne, 0 when grounded
  public vx = 0;
  public vy = 0;
  public facing: 1 | -1;

  public get y(): number {
    return this.groundY + this.jumpOffsetY;
  }

  public set y(val: number) {
    this.jumpOffsetY = val - this.groundY;
  }

  public state: FighterState = 'IDLE';
  public currentHealth = 100;
  public maxHealth = 100;
  public guardMeter = 100;
  public readonly maxGuardMeter = 100;
  public stamina = 100;
  public readonly maxStamina = 100;
  public superMeter = 0; // 0 to 100
  public roundsWon = 0;
  public isGrounded = true;
  public fightingStyle: FightingStyleId = 'KARATE';
  public hitReaction: HitReactionType | undefined = undefined;

  // Dedicated Animation Controller & Combo Engine
  public animController: AnimationController;
  public comboEngine: ComboEngine = new ComboEngine();
  public comboTracker: ComboEngine = this.comboEngine;

  // Parry, Dodge, Dash & Grapple States
  public isParrying = false;
  public parryTimer = 0;
  public readonly parryDuration = 0.30;
  public counterWindowTimer = 0;
  public isDodging = false;
  public dodgeTimer = 0;
  public dodgeDuration = 0.32;
  public dodgeProgress = 0;
  public dodgeDir: 1 | -1 = 1;
  public dashTimer = 0;
  public justLandedTimer = 0;
  public afterDodgeTimer = 0;
  public afterBlockOrParryTimer = 0;
  public clinchPartnerId: PlayerId | null = null;
  public clinchTimer = 0;
  public thrownTimer = 0;

  // Input Edge Tracking (double-tap dash, tap-parry vs hold-block, combo press)
  private prevBlockInput = false;
  private blockHeld = false;
  private prevMoveLeft = false;
  private prevMoveRight = false;
  private lastLeftTapTime = -10;
  private lastRightTapTime = -10;
  private prevPunchPressed = false;
  private prevKickPressed = false;
  private punchStepParity = 0;

  // Stamina Constants
  public static readonly STAMINA_COSTS = {
    DODGE: 14,
    DASH: 12,
    PARRY: 6,
    GRAPPLE: 16,
    SPRINT_PER_SEC: 24,
  };
  public static readonly STAMINA_REGEN = {
    IDLE: 28,
    WALK: 18,
    CROUCH: 22,
  };

  // Combat Timers & Attack State
  public currentAttackType: AttackType | null = null;
  public attackTimer = 0;
  public attackDuration = 0;
  public hasHitCurrentAttack = false;
  public canCancelIntoSpecial = false;
  public lastAttackTime = 0;
  public lastAttackKey: string | null = null;

  // Stun, Guard & Damage Timers
  public hitStunTimer = 0;
  public guardStunTimer = 0;
  public guardBreakTimer = 0;
  public knockdownTimer = 0;
  public recoveryTimer = 0;
  public isInvulnerable = false;
  public hitFlashTimer = 0;
  public landTimer = 0;
  public animTime = 0;
  private lastDt = 1 / 60;
  private targetVx = 0;

  // Input Buffering Queue (buffers inputs for 0.18s)
  public bufferedAction: { type: string; timestamp: number } | null = null;

  // Projectile spawned by special attack
  public pendingProjectile: Projectile2D | null = null;

  // Active Combo Tracking
  public comboCount = 0;
  public comboDamage = 0;

  // Phase 5: Super Energy, Charging, Surge & Cinematic Ultimates
  public isCharging = false;
  public isSurging = false;
  public surgeTimer = 0;
  public isCinematic = false;
  public cinematicTimer = 0;
  public afterImageTimer = 0;
  private isFinishing = false;
  private finisherTimer = 0;

  // Constants
  public static readonly MAX_SEPARATION = 760; // Max competitive fighting game engagement distance
  public readonly floorY = 560;
  public readonly minX = 360;
  public readonly maxX = 2040;
  public readonly gravity = 1800; // px / s^2
  public jumpImpulse = -780; // px / s
  public walkSpeed = 280;
  public runSpeed = 480;
  public readonly fighterId: FighterId;

  constructor(id: PlayerId, spawnX: number, facing: 1 | -1, fighterId?: FighterId) {
    this.id = id;
    this.x = spawnX;
    this.jumpOffsetY = 0;
    this.facing = facing;

    const isP1 = id === 'P1';
    const fId: FighterId = fighterId || (isP1 ? 'KAI' : 'SHADOW');
    this.fighterId = fId;
    const profile = ROSTER_FIGHTERS[fId] || ROSTER_FIGHTERS[isP1 ? 'KAI' : 'SHADOW'];

    this.name = profile.name.toUpperCase();
    this.fightingStyle = profile.fightingStyle;
    this.walkSpeed = profile.stats.walkSpeed;
    this.runSpeed = profile.stats.runSpeed;
    this.jumpImpulse = profile.stats.jumpImpulse;
    this.maxHealth = profile.stats.health;
    this.currentHealth = profile.stats.health;

    this.appearance = {
      name: this.name,
      isP1,
      primaryColor: profile.colors.primary,
      secondaryColor: profile.colors.secondary,
      accentColor: profile.colors.accent,
      emissiveColor: profile.colors.emissive,
      skinColor: profile.colors.skin,
      hairColor: profile.colors.hair,
    };

    // Initialize Animation Controller with character-specific animations
    this.animController = new AnimationController(getFighterAnimationSet(fId));
  }

  public reset(spawnX: number, facing: 1 | -1): void {
    this.x = spawnX;
    this.jumpOffsetY = 0;
    this.vx = 0;
    this.vy = 0;
    this.facing = facing;
    this.state = 'IDLE';
    this.currentHealth = this.maxHealth;
    this.guardMeter = this.maxGuardMeter;
    this.stamina = this.maxStamina;
    this.superMeter = 0;
    this.hitReaction = undefined;
    this.isParrying = false;
    this.parryTimer = 0;
    this.counterWindowTimer = 0;
    this.isDodging = false;
    this.dodgeTimer = 0;
    this.dodgeProgress = 0;
    this.dodgeDir = facing;
    this.dashTimer = 0;
    this.justLandedTimer = 0;
    this.afterDodgeTimer = 0;
    this.afterBlockOrParryTimer = 0;
    this.prevBlockInput = false;
    this.blockHeld = false;
    this.prevMoveLeft = false;
    this.prevMoveRight = false;
    this.lastLeftTapTime = -10;
    this.lastRightTapTime = -10;
    this.prevPunchPressed = false;
    this.prevKickPressed = false;
    this.punchStepParity = 0;
    this.clinchPartnerId = null;
    this.clinchTimer = 0;
    this.thrownTimer = 0;
    this.comboCount = 0;
    this.comboDamage = 0;
    this.comboEngine.reset();
    this.isGrounded = true;
    this.currentAttackType = null;
    this.attackTimer = 0;
    this.hasHitCurrentAttack = false;
    this.canCancelIntoSpecial = false;
    this.hitStunTimer = 0;
    this.guardStunTimer = 0;
    this.guardBreakTimer = 0;
    this.knockdownTimer = 0;
    this.recoveryTimer = 0;
    this.isInvulnerable = false;
    this.hitFlashTimer = 0;
    this.landTimer = 0;
    this.animTime = 0;
    this.bufferedAction = null;
    this.pendingProjectile = null;
    this.isCharging = false;
    this.isSurging = false;
    this.surgeTimer = 0;
    this.isCinematic = false;
    this.cinematicTimer = 0;
    this.afterImageTimer = 0;
    this.isFinishing = false;
    this.finisherTimer = 0;
    this.animController.play('idle', true);
  }

  private getAnimKeyForAttack(type: AttackType): keyof CharacterAnimationSet {
    switch (type) {
      case 'JUMP_PUNCH':
        return 'jumpPunch';
      case 'JUMP_KICK':
      case 'FLYING_KICK':
      case 'FLYING_KNEE':
        return 'jumpKick';
      case 'UPPERCUT':
      case 'SKY_BREAKER':
        return 'uppercut';
      case 'PUNCH_FORWARD':
      case 'CROSS':
      case 'FLASH_DASH':
      case 'PHANTOM_DASH':
        return 'punchForward';
      case 'PUNCH_HEAVY':
      case 'LEFT_HOOK':
      case 'RIGHT_HOOK':
      case 'SPINNING_BACKFIST':
      case 'ELBOW_STRIKE':
      case 'ENERGY_PUNCH':
      case 'SHADOW_STRIKE':
      case 'COUNTER_PUNCH':
      case 'TAKEDOWN':
      case 'THROW':
      case 'CLINCH_GRAB':
      case 'PUSH_AWAY':
        return 'punchHeavy';
      case 'COMBO_PUNCH':
      case 'DOUBLE_PUNCH':
        return 'comboPunch';
      case 'KICK_LOW':
      case 'SWEEP':
      case 'VOID_IMPACT':
        return 'kickLow';
      case 'KICK_HIGH':
      case 'HOOK_KICK':
      case 'AXE_KICK':
        return 'kickHigh';
      case 'ROUNDHOUSE':
      case 'SPINNING_HEEL_KICK':
      case 'BACK_KICK':
        return 'roundhouse';
      case 'KICK_HEAVY':
      case 'SIDE_KICK':
      case 'DOUBLE_KICK':
      case 'KNEE_STRIKE':
      case 'COUNTER_KICK':
        return 'kickHeavy';
      case 'KICK_LIGHT':
      case 'KICK_FRONT':
        return 'kickLight';
      case 'SPECIAL':
      case 'BLUE_WAVE':
      case 'DARK_ORB':
      case 'CRIMSON_FIREBALL':
      case 'SHADOW_SHURIKEN':
      case 'ULTIMATE_CELESTIAL_BURST':
      case 'ULTIMATE_ECLIPSE_DOMINION':
        return 'special';
      case 'JAB':
      case 'BODY_PUNCH':
      case 'BACKFIST':
      case 'PUNCH_LEFT':
      case 'PUNCH_RIGHT':
      case 'PUNCH_LIGHT':
      default:
        return 'punchLight';
    }
  }

  private resolveSpecialMove(inputs: FighterInputs): AttackType {
    const isP1 = this.id === 'P1';
    if (inputs.special3) return 'SPECIAL';
    if (inputs.special2) return isP1 ? 'CRIMSON_FIREBALL' : 'SHADOW_SHURIKEN';
    if (inputs.crouch && this.superMeter >= 30) {
      return isP1 ? 'SKY_BREAKER' : 'VOID_IMPACT';
    }
    if ((inputs.moveRight && this.facing === 1) || (inputs.moveLeft && this.facing === -1)) {
      return isP1 ? 'FLASH_DASH' : 'PHANTOM_DASH';
    }
    if (inputs.punchHeavy) {
      return isP1 ? 'ENERGY_PUNCH' : 'SHADOW_STRIKE';
    }
    return isP1 ? 'BLUE_WAVE' : 'DARK_ORB';
  }

  private tryStartAttack(type: AttackType): boolean {
    const cost = CombatEngine.ATTACK_CONFIGS[type]?.staminaCost ?? 0;
    if (this.stamina < cost) return false;
    this.startAttack(type, this.getAnimKeyForAttack(type));
    this.lastAttackTime = performance.now();
    return true;
  }

  private updateInputEdges(inputs: FighterInputs): void {
    this.prevBlockInput = inputs.block;
    this.prevMoveLeft = inputs.moveLeft;
    this.prevMoveRight = inputs.moveRight;
    this.prevPunchPressed = !!(inputs.punch || inputs.punchLight || inputs.punchHeavy);
    this.prevKickPressed = !!(inputs.kick || inputs.kickLight || inputs.kickHeavy);
  }

  public handleInput(inputs: FighterInputs, opponent: AnimeFighter2D): void {
    const now = performance.now();
    const nowSec = now / 1000;
    this.blockHeld = inputs.block;

    const punchPressed = !!(inputs.punch || inputs.punchLight || inputs.punchHeavy);
    const kickPressed = !!(inputs.kick || inputs.kickLight || inputs.kickHeavy);
    const punchEdge = punchPressed && !this.prevPunchPressed;
    const kickEdge = kickPressed && !this.prevKickPressed;
    const leftEdge = inputs.moveLeft && !this.prevMoveLeft;
    const rightEdge = inputs.moveRight && !this.prevMoveRight;

    // 0. CLINCH CLOSE-COMBAT FOLLOW-UPS (Knee, Push Away, Throw, Takedown)
    if (this.state === 'CLINCH') {
      if (kickEdge || (inputs.crouch && inputs.grapple)) {
        const throwMove: AttackType = inputs.crouch ? 'TAKEDOWN' : 'THROW';
        const cfg = CombatEngine.ATTACK_CONFIGS[throwMove];
        if (this.stamina >= (cfg?.staminaCost ?? 18)) {
          this.clinchPartnerId = null;
          this.clinchTimer = 0;
          this.startAttack(throwMove, this.getAnimKeyForAttack(throwMove));
          this.hasHitCurrentAttack = true;
          opponent.clinchPartnerId = null;
          opponent.clinchTimer = 0;
          opponent.hitReaction = 'THROWN';
          opponent.currentHealth = Math.max(0, opponent.currentHealth - (cfg?.damage ?? 20));
          opponent.x += this.facing * 90;
          const sep = Math.abs(opponent.x - this.x);
          if (sep < 64) {
            opponent.x = this.x + this.facing * 64;
          }
          opponent.comboEngine.onInterruptedByHit();
          if (opponent.currentHealth <= 0) {
            opponent.state = 'DEFEAT';
            opponent.thrownTimer = 0;
            opponent.currentAttackType = null;
            opponent.animController.play('defeat', true);
            soundManager.playVoiceLine(opponent.fighterId, 'DEFEAT');
          } else {
            opponent.state = 'THROWN';
            opponent.thrownTimer = 0.48;
          }
          soundManager.playKnockdownImpact();
        }
      } else if (punchEdge) {
        const isPush =
          (this.facing === 1 && inputs.moveLeft) || (this.facing === -1 && inputs.moveRight);
        const clinchAtk: AttackType = isPush ? 'PUSH_AWAY' : 'KNEE_STRIKE';
        if (this.tryStartAttack(clinchAtk)) {
          this.clinchPartnerId = null;
          this.clinchTimer = 0;
          opponent.clinchPartnerId = null;
          opponent.clinchTimer = 0;
          if (opponent.state === 'CLINCH') {
            opponent.state = 'HIT_STAGGER';
            opponent.hitStunTimer = 0.25;
          }
        }
      }
      this.updateInputEdges(inputs);
      return;
    }

    // 1. COMBAT STATE MACHINE GUARDS (Prevent impossible transitions)
    if (
      this.state === 'HIT_STAGGER' ||
      this.state === 'GUARD_STUN' ||
      this.state === 'GUARD_BREAK' ||
      this.state === 'KNOCKBACK' ||
      this.state === 'KNOCKDOWN' ||
      this.state === 'THROWN' ||
      this.state === 'GET_UP' ||
      this.state === 'RECOVERY' ||
      this.state === 'PARRY' ||
      this.state === 'DODGE_LEFT' ||
      this.state === 'DODGE_RIGHT' ||
      this.state === 'BACKSTEP' ||
      this.state === 'DUCK' ||
      this.state === 'DASH_FWD' ||
      this.state === 'DASH_BWD' ||
      this.state === 'DEFEAT' ||
      this.state === 'VICTORY'
    ) {
      // Buffer attack input if pressed near the end of stun/recovery
      if (punchEdge || kickEdge || inputs.special) {
        const intent: ComboInputIntent = inputs.crouch
          ? kickEdge
            ? 'LOW_KICK'
            : 'UPPERCUT'
          : kickEdge
          ? inputs.kickHeavy
            ? 'HEAVY_KICK'
            : 'LIGHT_KICK'
          : inputs.punchHeavy
          ? 'HEAVY_PUNCH'
          : 'LIGHT_PUNCH';
        this.comboEngine.bufferInput(intent, nowSec);
        this.bufferedAction = {
          type: inputs.special ? 'SPECIAL' : punchEdge ? 'PUNCH' : 'KICK',
          timestamp: now,
        };
      }
      this.updateInputEdges(inputs);
      return;
    }

    // 2. AUTO-FACING: Face opponent when neutral (not mid-attack, dodge, or dash)
    if (this.currentAttackType === null && !this.isDodging && this.dashTimer <= 0) {
      const dirToOpponent = opponent.x > this.x ? 1 : -1;
      if (this.facing !== dirToOpponent) {
        this.facing = dirToOpponent;
      }
    }

    // Short-hop jump release damping while ascending
    if (!this.isGrounded && !inputs.jump && this.vy < -280) {
      this.vy = Math.max(this.vy * 0.58, -280);
    }

    // 3. ATTACK CANCELING & COMBO CHAINING
    const isAttacking = this.currentAttackType !== null;

    if (isAttacking && this.currentAttackType !== null) {
      const attackProgress =
        this.attackDuration > 0 ? Math.min(1, Math.max(0, this.attackTimer / this.attackDuration)) : 0;

      // Allow canceling into Special on hit if meter and stamina available
      if (this.canCancelIntoSpecial && (inputs.special || inputs.special2 || inputs.special3) && this.superMeter >= 25) {
        const move = this.resolveSpecialMove(inputs);
        const staminaCost = CombatEngine.ATTACK_CONFIGS[move]?.staminaCost ?? 15;
        if (this.stamina >= staminaCost) {
          this.superMeter -= 25;
          this.startAttack(move, this.getAnimKeyForAttack(move));
          if (move === 'BLUE_WAVE' || move === 'DARK_ORB' || move === 'CRIMSON_FIREBALL' || move === 'SHADOW_SHURIKEN') {
            this.fireSpecialProjectile(move);
          }
        }
        this.updateInputEdges(inputs);
        return;
      }

      // Hit-confirm combo chain via ComboEngine (Routes A-F)
      let intent: ComboInputIntent | null = null;
      if (punchEdge) {
        if (this.currentAttackType === 'JAB') {
          intent = inputs.punchHeavy ? 'HOOK' : 'CROSS';
        } else if (this.currentAttackType === 'CROSS') {
          intent = 'HOOK';
        } else if (this.currentAttackType === 'KICK_LOW') {
          intent = 'BODY_PUNCH';
        } else if (this.currentAttackType === 'BODY_PUNCH') {
          intent = 'UPPERCUT';
        } else if (this.currentAttackType === 'JUMP_KICK' && this.justLandedTimer > 0) {
          intent = 'LIGHT_PUNCH';
        } else {
          intent = inputs.punchHeavy ? 'HEAVY_PUNCH' : 'LIGHT_PUNCH';
        }
      } else if (kickEdge) {
        if (this.currentAttackType === 'LEFT_HOOK' || this.currentAttackType === 'RIGHT_HOOK') {
          const isHoldingBack = (this.facing === 1 && inputs.moveLeft) || (this.facing === -1 && inputs.moveRight);
          intent = isHoldingBack ? 'BACK_KICK' : inputs.kickHeavy ? 'ROUNDHOUSE' : 'HIGH_KICK';
        } else if (this.currentAttackType === 'BODY_PUNCH') {
          intent = 'HIGH_KICK';
        } else if (this.currentAttackType === 'COUNTER_PUNCH') {
          intent = 'KNEE';
        } else {
          intent = inputs.kickHeavy ? 'HEAVY_KICK' : 'LIGHT_KICK';
        }
      }

      const activeIntent =
        intent ?? (this.hasHitCurrentAttack ? (this.comboEngine.consumeBufferedInput(nowSec) as ComboInputIntent | null) : null);

      if (activeIntent) {
        const nextMove = this.comboEngine.resolveNextMove(activeIntent, {
          currentAttack: this.currentAttackType,
          hitConfirmed: this.hasHitCurrentAttack,
          attackProgress,
          afterBlockOrParry: this.afterBlockOrParryTimer > 0,
          afterDodge: this.afterDodgeTimer > 0,
          justLanded: this.justLandedTimer > 0,
        });
        if (nextMove && this.tryStartAttack(nextMove.attack)) {
          this.updateInputEdges(inputs);
          return;
        }
        if (intent) {
          this.comboEngine.bufferInput(intent, nowSec);
        }
      }

      this.updateInputEdges(inputs);
      return;
    }

    // Check buffered input
    if (this.bufferedAction && now - this.bufferedAction.timestamp < 180) {
      const buffered = this.bufferedAction.type;
      this.bufferedAction = null;
      if (buffered === 'SPECIAL' && this.superMeter >= 25) {
        const isP1 = this.id === 'P1';
        const move: AttackType = isP1 ? 'BLUE_WAVE' : 'DARK_ORB';
        const staminaCost = CombatEngine.ATTACK_CONFIGS[move]?.staminaCost ?? 15;
        if (this.stamina >= staminaCost) {
          this.superMeter -= 25;
          this.startAttack(move, this.getAnimKeyForAttack(move));
          this.fireSpecialProjectile(move);
          this.updateInputEdges(inputs);
          return;
        }
      }
    }

    // 3.5 PARRY (explicit inputs.parry only, without blocking guard/movement on low stamina)
    if (inputs.parry && this.isGrounded && this.stamina >= AnimeFighter2D.STAMINA_COSTS.PARRY) {
      this.consumeStamina(AnimeFighter2D.STAMINA_COSTS.PARRY);
      this.state = 'PARRY';
      this.isParrying = true;
      this.parryTimer = 0;
      this.afterBlockOrParryTimer = 0.4;
      this.vx = 0;
      this.animController.play('blockStand', true);
      this.updateInputEdges(inputs);
      return;
    }

    // 3.6 DUCK EVADE (crouch + dodge) & DIRECTIONAL DODGES (DODGE_LEFT, DODGE_RIGHT, BACKSTEP)
    if (this.isGrounded && (inputs.dodgeLeft || inputs.dodgeRight || inputs.backstep)) {
      if (this.stamina < AnimeFighter2D.STAMINA_COSTS.DODGE) {
        this.updateInputEdges(inputs);
        return;
      }
      this.consumeStamina(AnimeFighter2D.STAMINA_COSTS.DODGE);
      this.isDodging = true;
      this.dodgeTimer = 0;
      this.dodgeProgress = 0;
      this.afterDodgeTimer = 0.45;
      if (inputs.crouch) {
        this.state = 'DUCK';
        this.dodgeDuration = 0.28;
        this.dodgeDir = this.facing;
        this.isInvulnerable = false;
        this.vx = 0;
        this.animController.play('crouch', true);
      } else {
        this.dodgeDuration = 0.32;
        if (inputs.dodgeLeft) {
          this.state = 'DODGE_LEFT';
          this.dodgeDir = -1;
          this.vx = -380;
        } else if (inputs.dodgeRight) {
          this.state = 'DODGE_RIGHT';
          this.dodgeDir = 1;
          this.vx = 380;
        } else {
          this.state = 'BACKSTEP';
          this.dodgeDir = (this.facing === 1 ? -1 : 1);
          this.vx = -this.facing * 420;
        }
        soundManager.playDashWhoosh();
      }
      this.updateInputEdges(inputs);
      return;
    }

    // 3.7 FORWARD / BACKWARD DASHES (inputs.dashFwd, double-tap left/right, or Shift+back)
    if (this.isGrounded && !inputs.block && !inputs.crouch && !punchPressed && !kickPressed) {
      let doubleTapDir: 1 | -1 | 0 = 0;
      if (leftEdge) {
        if (nowSec - this.lastLeftTapTime <= 0.24) {
          doubleTapDir = -1;
          this.lastLeftTapTime = -10;
        } else {
          this.lastLeftTapTime = nowSec;
        }
      }
      if (rightEdge) {
        if (nowSec - this.lastRightTapTime <= 0.24) {
          doubleTapDir = 1;
          this.lastRightTapTime = -10;
        } else {
          this.lastRightTapTime = nowSec;
        }
      }

      const wantsDashFwd = inputs.dashFwd || doubleTapDir === this.facing;
      const wantsDashBwd = doubleTapDir !== 0 && doubleTapDir !== this.facing;
      const isHoldingBackWithShift =
        !!inputs.run &&
        ((this.facing === 1 && leftEdge && !inputs.moveRight) ||
          (this.facing === -1 && rightEdge && !inputs.moveLeft));

      if (isHoldingBackWithShift && this.stamina >= AnimeFighter2D.STAMINA_COSTS.DODGE) {
        this.consumeStamina(AnimeFighter2D.STAMINA_COSTS.DODGE);
        this.state = 'BACKSTEP';
        this.isDodging = true;
        this.dodgeTimer = 0;
        this.dodgeDuration = 0.32;
        this.dodgeProgress = 0;
        this.dodgeDir = (this.facing === 1 ? -1 : 1);
        this.afterDodgeTimer = 0.45;
        this.vx = -this.facing * 420;
        soundManager.playDashWhoosh();
        this.updateInputEdges(inputs);
        return;
      }

      if ((wantsDashFwd || wantsDashBwd) && this.stamina >= AnimeFighter2D.STAMINA_COSTS.DASH) {
        this.consumeStamina(AnimeFighter2D.STAMINA_COSTS.DASH);
        const dir: 1 | -1 = wantsDashFwd ? this.facing : (this.facing === 1 ? -1 : 1);
        this.state = wantsDashFwd ? 'DASH_FWD' : 'DASH_BWD';
        this.dashTimer = 0.22;
        this.dodgeDir = dir;
        this.vx = dir * (wantsDashFwd ? 620 : 540);
        this.animController.play(wantsDashFwd ? 'runFwd' : 'walkBwd', true);
        soundManager.playDashWhoosh();
        this.updateInputEdges(inputs);
        return;
      }
    }

    // 3.8 GRAPPLE & CLOSE COMBAT (<= 115px)
    if (inputs.grapple && this.isGrounded) {
      const grappleAttempt = CombatEngine.resolveGrappleAttempt(
        this.x,
        opponent.x,
        opponent.state,
        opponent.isGrounded,
        opponent.isInvulnerable
      );
      if (!grappleAttempt.success || this.stamina < AnimeFighter2D.STAMINA_COSTS.GRAPPLE) {
        this.updateInputEdges(inputs);
        return;
      }

      this.consumeStamina(AnimeFighter2D.STAMINA_COSTS.GRAPPLE);
      const dir = opponent.x >= this.x ? 1 : -1;
      this.facing = dir;
      opponent.facing = dir === 1 ? -1 : 1;

      if (inputs.crouch) {
        // Immediate takedown/throw from close grapple (no orphaned clinchPartnerId)
        const throwType: AttackType = 'THROW';
        const cfg = CombatEngine.ATTACK_CONFIGS[throwType];
        this.clinchPartnerId = null;
        this.startAttack(throwType, this.getAnimKeyForAttack(throwType));
        this.hasHitCurrentAttack = true;
        opponent.clinchPartnerId = null;
        opponent.clinchTimer = 0;
        opponent.hitReaction = 'THROWN';
        opponent.currentHealth = Math.max(0, opponent.currentHealth - (cfg?.damage ?? 24));
        opponent.x += dir * 90;
        opponent.comboEngine.onInterruptedByHit();
        if (opponent.currentHealth <= 0) {
          opponent.state = 'DEFEAT';
          opponent.thrownTimer = 0;
          opponent.currentAttackType = null;
          opponent.animController.play('defeat', true);
          soundManager.playVoiceLine(opponent.fighterId, 'DEFEAT');
        } else {
          opponent.state = 'THROWN';
          opponent.thrownTimer = 0.48;
        }
      } else {
        this.state = 'CLINCH';
        this.clinchPartnerId = opponent.id;
        this.clinchTimer = 0.65;
        this.vx = 0;
        this.currentAttackType = null;
        this.attackTimer = 0;
        this.attackDuration = 0;
        this.hasHitCurrentAttack = false;

        opponent.state = 'CLINCH';
        opponent.clinchPartnerId = this.id;
        opponent.clinchTimer = 0.65;
        opponent.vx = 0;
        opponent.currentAttackType = null;
        opponent.attackTimer = 0;
        opponent.attackDuration = 0;
        opponent.hasHitCurrentAttack = false;
      }

      // Enforce non-overlapping spacing immediately upon clinch lock (>= 60px)
      const minClinchSep = 72;
      const dist = Math.abs(opponent.x - this.x);
      if (dist < minClinchSep) {
        const push = (minClinchSep - dist) * 0.5;
        this.x -= dir * push;
        opponent.x += dir * push;
      }
      this.updateInputEdges(inputs);
      return;
    }

    // 4. ULTIMATE ATTACK EXECUTION (Requires 100% Super Meter & Stamina)
    if ((inputs.ultimate || (inputs.special && this.superMeter >= 100)) && this.isGrounded) {
      if (this.superMeter >= 100) {
        const isP1 = this.id === 'P1';
        const ultType: AttackType = isP1 ? 'ULTIMATE_CELESTIAL_BURST' : 'ULTIMATE_ECLIPSE_DOMINION';
        const staminaCost = CombatEngine.ATTACK_CONFIGS[ultType]?.staminaCost ?? 20;
        if (this.stamina < staminaCost) {
          this.updateInputEdges(inputs);
          return;
        }
        this.superMeter = 0;
        this.startAttack(ultType, 'special');
        this.isCinematic = true;
        this.cinematicTimer = CombatEngine.ATTACK_CONFIGS[ultType]?.totalDuration ?? 0.85;
        soundManager.playUltimateActivation();
        this.updateInputEdges(inputs);
        return;
      }
    }

    // 4.5 ENERGY CHARGING POSE (Hold C)
    if (inputs.charge && this.isGrounded && this.currentAttackType === null) {
      this.isCharging = true;
      this.state = 'CHARGING';
      this.vx = 0;
      this.animController.play('idle');
      soundManager.playEnergyCharge();
      this.updateInputEdges(inputs);
      return;
    } else {
      this.isCharging = false;
      if (this.state === 'CHARGING') {
        this.state = 'IDLE';
      }
    }

    // 4.6 CHARACTER-SPECIFIC SPECIAL ABILITY EXECUTION (Requires 25-30% Super Meter & Stamina)
    if ((inputs.special || inputs.special2 || inputs.special3) && this.superMeter >= 25) {
      const move = this.resolveSpecialMove(inputs);
      const meterCost = move === 'SKY_BREAKER' || move === 'VOID_IMPACT' ? 30 : 25;
      if (this.superMeter >= meterCost) {
        const cost = CombatEngine.ATTACK_CONFIGS[move]?.staminaCost ?? 15;
        if (this.stamina < cost) {
          this.updateInputEdges(inputs);
          return;
        }
        this.superMeter -= meterCost;
        this.startAttack(move, this.getAnimKeyForAttack(move));
        if (move === 'SKY_BREAKER') {
          this.vy = -620;
          this.jumpOffsetY = -5;
          this.isGrounded = false;
        } else if (move === 'FLASH_DASH' || move === 'PHANTOM_DASH') {
          this.x += this.facing * 140;
          soundManager.playDashWhoosh();
        } else if (move === 'BLUE_WAVE' || move === 'DARK_ORB' || move === 'CRIMSON_FIREBALL' || move === 'SHADOW_SHURIKEN') {
          this.fireSpecialProjectile(move);
        }
        this.updateInputEdges(inputs);
        return;
      }
    }

    // 5. AIR COMBAT ATTACKS (Jumping Punch, Jumping Kick, Flying Kick, Flying Knee)
    if (!this.isGrounded) {
      if (punchPressed) {
        this.tryStartAttack('JUMP_PUNCH');
        this.updateInputEdges(inputs);
        return;
      }
      if (kickPressed) {
        const isFwd = (inputs.moveRight && this.facing === 1) || (inputs.moveLeft && this.facing === -1);
        const airKick: AttackType = inputs.crouch
          ? 'FLYING_KNEE'
          : isFwd && inputs.kickHeavy
          ? 'FLYING_KICK'
          : 'JUMP_KICK';
        this.tryStartAttack(airKick);
        this.updateInputEdges(inputs);
        return;
      }
    }

    const styleMoves = StyleMovesets.getMoveset(this.fightingStyle);
    const distToOpp = Math.abs(opponent.x - this.x);
    const isHoldingFwd = (inputs.moveRight && this.facing === 1) || (inputs.moveLeft && this.facing === -1);
    const isHoldingBack = (inputs.moveLeft && this.facing === 1) || (inputs.moveRight && this.facing === -1);

    // 6. GROUND COMBAT ATTACKS — PUNCHES (Counter, Combo, Style Moveset & Directional)
    if (punchPressed) {
      let move: AttackType;

      if (this.counterWindowTimer > 0) {
        move = 'COUNTER_PUNCH';
        this.counterWindowTimer = 0;
      } else if (this.afterDodgeTimer > 0) {
        const evasive = this.comboEngine.resolveNextMove('HOOK', { currentAttack: null, afterDodge: true });
        move = evasive?.attack ?? 'LEFT_HOOK';
        this.afterDodgeTimer = 0;
      } else if (this.justLandedTimer > 0 && this.lastAttackKey === 'jumpKick') {
        const follow = this.comboEngine.resolveNextMove('LIGHT_PUNCH', {
          currentAttack: 'JUMP_KICK',
          hitConfirmed: true,
          justLanded: true,
          attackProgress: 0.65,
        });
        move = follow?.attack ?? 'CROSS';
        this.justLandedTimer = 0;
      } else if (this.afterBlockOrParryTimer > 0) {
        const counterRes = this.comboEngine.resolveNextMove('COUNTER_PUNCH', {
          currentAttack: null,
          afterBlockOrParry: true,
        });
        move = counterRes?.attack ?? 'COUNTER_PUNCH';
        this.afterBlockOrParryTimer = 0;
      } else if (inputs.crouch) {
        move = inputs.punchHeavy ? 'UPPERCUT' : styleMoves.crouchPunch;
      } else if (isHoldingBack) {
        move = inputs.punchHeavy ? 'SPINNING_BACKFIST' : 'BACKFIST';
      } else if (isHoldingFwd) {
        move = inputs.punchHeavy ? styleMoves.heavyPunch : styleMoves.forwardPunch;
      } else if (inputs.punchHeavy || inputs.run) {
        move = styleMoves.heavyPunch;
      } else if (distToOpp <= 115 && styleMoves.closeStrike) {
        move = styleMoves.closeStrike;
      } else {
        const isChain = this.lastAttackKey === 'punchLight' && now - this.lastAttackTime < 320;
        if (isChain) {
          move = this.fightingStyle === 'KUNG_FU' ? 'DOUBLE_PUNCH' : 'COMBO_PUNCH';
        } else {
          this.punchStepParity = (this.punchStepParity + 1) % 2;
          if (styleMoves.lightPunch === 'PUNCH_LEFT') {
            move = this.punchStepParity === 0 ? 'PUNCH_LEFT' : 'PUNCH_RIGHT';
          } else {
            move = styleMoves.lightPunch;
          }
        }
      }

      this.tryStartAttack(move);
      this.updateInputEdges(inputs);
      return;
    }

    // 7. GROUND COMBAT ATTACKS — KICKS (Counter, Style Moveset & Directional)
    if (kickPressed) {
      let move: AttackType;

      if (this.counterWindowTimer > 0) {
        move = 'COUNTER_KICK';
        this.counterWindowTimer = 0;
      } else if (this.afterDodgeTimer > 0) {
        move = 'HOOK_KICK';
        this.afterDodgeTimer = 0;
      } else if (inputs.crouch) {
        move = inputs.kickHeavy ? 'SWEEP' : styleMoves.lowKick;
      } else if (inputs.run) {
        move = styleMoves.roundhouse;
      } else if (isHoldingBack) {
        move = inputs.kickHeavy ? 'SPINNING_HEEL_KICK' : 'BACK_KICK';
      } else if (inputs.kickHeavy) {
        move = isHoldingFwd ? styleMoves.heavyKick : styleMoves.highKick;
      } else if (isHoldingFwd) {
        move = styleMoves.heavyKick;
      } else if (distToOpp <= 115 && (this.fightingStyle === 'MUAY_THAI' || this.fightingStyle === 'KICKBOXING')) {
        move = 'KNEE_STRIKE';
      } else {
        move = styleMoves.lightKick;
      }

      this.tryStartAttack(move);
      this.updateInputEdges(inputs);
      return;
    }

    // 8. DEFENSIVE GUARD (Standing/Crouching Block with slow guarded footwork)
    if (inputs.block && this.isGrounded) {
      this.state = 'BLOCK';
      this.afterBlockOrParryTimer = 0.25;
      const guardWalkSpeed = this.walkSpeed * 0.42;
      if (inputs.moveLeft) {
        const isSeparating = this.x < opponent.x;
        const currentDist = Math.abs(opponent.x - this.x);
        this.vx = isSeparating && currentDist >= AnimeFighter2D.MAX_SEPARATION ? 0 : -guardWalkSpeed;
      } else if (inputs.moveRight) {
        const isSeparating = this.x > opponent.x;
        const currentDist = Math.abs(opponent.x - this.x);
        this.vx = isSeparating && currentDist >= AnimeFighter2D.MAX_SEPARATION ? 0 : guardWalkSpeed;
      } else {
        this.vx = 0;
      }
      if (inputs.crouch) {
        this.animController.play('blockCrouch');
      } else {
        this.animController.play('blockStand');
      }
      this.updateInputEdges(inputs);
      return;
    }

    // 9. JUMP
    if (inputs.jump && this.isGrounded) {
      this.vy = this.jumpImpulse;
      this.isGrounded = false;
      this.state = 'JUMP';
      this.animController.play('jumpStart', true);
      soundManager.playJump();
      this.updateInputEdges(inputs);
      return;
    }

    // 10. CROUCH & CROUCH_WALK
    if (inputs.crouch && this.isGrounded) {
      if (inputs.moveLeft || inputs.moveRight) {
        const crouchSpeed = this.walkSpeed * 0.52;
        const dir = inputs.moveLeft ? -1 : 1;
        const isSeparating = (dir === -1 && this.x < opponent.x) || (dir === 1 && this.x > opponent.x);
        const currentDist = Math.abs(opponent.x - this.x);
        this.vx = isSeparating && currentDist >= AnimeFighter2D.MAX_SEPARATION ? 0 : dir * crouchSpeed;
        this.state = 'CROUCH_WALK';
      } else {
        this.vx = 0;
        this.state = 'CROUCH';
      }
      this.animController.play('crouch');
      this.updateInputEdges(inputs);
      return;
    }

    // 11. LATERAL LOCOMOTION (Walk / Run with smooth momentum & stamina check)
    if (this.isGrounded) {
      const isRunning = !!inputs.run && this.stamina > 2;
      const speed = isRunning ? this.runSpeed : this.walkSpeed;

      if (inputs.moveLeft) {
        const isSeparating = this.x < opponent.x;
        const currentDist = Math.abs(opponent.x - this.x);
        if (isSeparating && currentDist >= AnimeFighter2D.MAX_SEPARATION) {
          this.targetVx = 0;
          this.state = 'IDLE';
          this.animController.play('idle');
        } else {
          this.targetVx = -speed;
          const isFwd = this.facing === -1;
          this.state = isFwd ? (isRunning ? 'RUN' : 'WALK_FWD') : 'WALK_BWD';
          this.animController.play(
            isFwd ? (isRunning ? 'runFwd' : 'walkFwd') : 'walkBwd'
          );
        }
      } else if (inputs.moveRight) {
        const isSeparating = this.x > opponent.x;
        const currentDist = Math.abs(opponent.x - this.x);
        if (isSeparating && currentDist >= AnimeFighter2D.MAX_SEPARATION) {
          this.targetVx = 0;
          this.state = 'IDLE';
          this.animController.play('idle');
        } else {
          this.targetVx = speed;
          const isFwd = this.facing === 1;
          this.state = isFwd ? (isRunning ? 'RUN' : 'WALK_FWD') : 'WALK_BWD';
          this.animController.play(
            isFwd ? (isRunning ? 'runFwd' : 'walkFwd') : 'walkBwd'
          );
        }
      } else {
        this.targetVx = 0;
        this.state = 'IDLE';
        this.animController.play('idle');
      }

      const blend = 1 - Math.exp(-(this.targetVx === 0 ? 18 : 24) * this.lastDt);
      this.vx += (this.targetVx - this.vx) * blend;
      if (Math.abs(this.vx) < 2 && this.targetVx === 0) this.vx = 0;
    } else {
      // In-air lateral drift
      if (inputs.moveLeft) {
        const isSeparating = this.x < opponent.x;
        if (!isSeparating || Math.abs(opponent.x - this.x) < AnimeFighter2D.MAX_SEPARATION) {
          this.vx = -this.walkSpeed * 0.85;
        }
      } else if (inputs.moveRight) {
        const isSeparating = this.x > opponent.x;
        if (!isSeparating || Math.abs(opponent.x - this.x) < AnimeFighter2D.MAX_SEPARATION) {
          this.vx = this.walkSpeed * 0.85;
        }
      }
    }

    this.updateInputEdges(inputs);
  }

  private consumeStamina(cost: number): void {
    this.stamina = Math.max(0, this.stamina - Math.max(0, cost));
  }

  public startAttack(type: AttackType, animKey: keyof CharacterAnimationSet): void {
    const attackCfg = CombatEngine.ATTACK_CONFIGS[type];
    if (attackCfg?.staminaCost) {
      this.consumeStamina(attackCfg.staminaCost);
    }

    this.currentAttackType = type;
    this.state = 'ATTACKING';
    this.attackTimer = 0;
    this.hasHitCurrentAttack = false;
    this.canCancelIntoSpecial = false;
    this.lastAttackKey = animKey as string;

    // Impart authentic martial arts forward step-in lunge during grounded attacks
    if (this.isGrounded) {
      let lungeSpeed = 120;
      if (
        type === 'PUNCH_FORWARD' ||
        type === 'PUNCH_HEAVY' ||
        type === 'CROSS' ||
        type === 'LEFT_HOOK' ||
        type === 'RIGHT_HOOK' ||
        type === 'ENERGY_PUNCH' ||
        type === 'SHADOW_STRIKE'
      ) {
        lungeSpeed = 260;
      } else if (
        type === 'ROUNDHOUSE' ||
        type === 'KICK_HEAVY' ||
        type === 'KICK_HIGH' ||
        type === 'SIDE_KICK' ||
        type === 'HOOK_KICK' ||
        type === 'SPINNING_HEEL_KICK'
      ) {
        lungeSpeed = 240;
      } else if (type === 'KICK_LOW' || type === 'SWEEP' || type === 'VOID_IMPACT') {
        lungeSpeed = 280;
      } else if (type === 'UPPERCUT' || type === 'SKY_BREAKER') {
        lungeSpeed = 165;
      } else if (
        type === 'SPECIAL' ||
        type === 'BLUE_WAVE' ||
        type === 'DARK_ORB' ||
        type === 'CRIMSON_FIREBALL' ||
        type === 'SHADOW_SHURIKEN'
      ) {
        lungeSpeed = 0;
      }
      this.vx = this.facing * lungeSpeed;
    }

    const rawDef = this.animController.play(animKey, true) ? this.animController.currentAnim : null;
    const def = rawDef ?? this.animController.currentAnim;
    const rawDuration = def.framesMax / def.frameRate;
    this.attackDuration = attackCfg?.totalDuration ?? (type.startsWith('ULTIMATE') ? 0.85 : rawDuration);
    if (this.attackDuration > 0 && rawDuration > 0) {
      this.animController.speedMultiplier = rawDuration / this.attackDuration;
    }

    // Audio & Visual trigger
    if (
      type === 'SPECIAL' ||
      type === 'BLUE_WAVE' ||
      type === 'DARK_ORB' ||
      type === 'CRIMSON_FIREBALL' ||
      type === 'SHADOW_SHURIKEN'
    ) {
      soundManager.playProjectileLaunch(this.id === 'P1');
      soundManager.playVoiceLine(this.fighterId, 'SPECIAL');
    } else if (type === 'FLASH_DASH' || type === 'PHANTOM_DASH') {
      soundManager.playDashWhoosh();
    } else if (type === 'ULTIMATE_CELESTIAL_BURST' || type === 'ULTIMATE_ECLIPSE_DOMINION') {
      soundManager.playUltimateActivation();
      soundManager.playVoiceLine(this.fighterId, 'ULTIMATE');
      this.isCinematic = true;
      this.cinematicTimer = this.attackDuration;
    } else if (
      type === 'ENERGY_PUNCH' ||
      type === 'SHADOW_STRIKE' ||
      type === 'SKY_BREAKER' ||
      type === 'VOID_IMPACT'
    ) {
      soundManager.playSpecialAttack();
      soundManager.playVoiceLine(this.fighterId, 'SPECIAL');
    } else if (attackCfg && attackCfg.damage >= 16) {
      if (type.includes('KICK') || type === 'ROUNDHOUSE' || type === 'SWEEP') {
        soundManager.playKickWhoosh(true);
      } else {
        soundManager.playPunchWhoosh(true);
      }
      soundManager.playVoiceLine(this.fighterId, 'ATTACK_HEAVY');
    } else if (type.includes('KICK') || type === 'KNEE_STRIKE') {
      soundManager.playKickWhoosh(false);
      soundManager.playVoiceLine(this.fighterId, 'ATTACK_LIGHT');
    } else {
      soundManager.playPunchWhoosh(false);
      soundManager.playVoiceLine(this.fighterId, 'ATTACK_LIGHT');
    }
  }

  public fireSpecialProjectile(overrideType?: import('./Projectile2D').ProjectileType): void {
    const isP1 = this.id === 'P1';
    const projType = overrideType || (isP1 ? 'BLUE_WAVE' : 'DARK_ORB');
    const customColor =
      this.fighterId !== 'KAI' && this.fighterId !== 'SHADOW'
        ? ROSTER_FIGHTERS[this.fighterId]?.colors.projectile
        : undefined;
    this.pendingProjectile = new Projectile2D(
      this.x + this.facing * 50,
      this.y - 85,
      this.facing,
      this.id,
      projType,
      customColor
    );
  }

  public update(dt: number, opponent: AnimeFighter2D): void {
    this.lastDt = dt;
    this.animTime += dt;
    this.animController.update(dt);

    // Smooth ground friction decay during active grounded attacks
    if (this.currentAttackType !== null && this.isGrounded) {
      this.vx *= Math.exp(-9.5 * dt);
    }

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
    }

    if (this.counterWindowTimer > 0) {
      this.counterWindowTimer = Math.max(0, this.counterWindowTimer - dt);
      if (this.counterWindowTimer <= 0 && this.state === 'COUNTER') {
        this.state = 'IDLE';
        this.animController.play('idle');
      }
    }

    if (this.justLandedTimer > 0) {
      this.justLandedTimer = Math.max(0, this.justLandedTimer - dt);
    }
    if (this.afterDodgeTimer > 0) {
      this.afterDodgeTimer = Math.max(0, this.afterDodgeTimer - dt);
    }
    if (this.afterBlockOrParryTimer > 0) {
      this.afterBlockOrParryTimer = Math.max(0, this.afterBlockOrParryTimer - dt);
    }

    // Keep the execution pose isolated from normal movement, gravity, and
    // recovery state updates until the short cinematic beat has completed.
    if (this.isFinishing) {
      this.finisherTimer -= dt;
      if (this.finisherTimer <= 0) this.playVictory();
      return;
    }

    // 0. Parry, Dodge, Dash, Thrown & Clinch Timers
    if (this.state === 'PARRY') {
      this.parryTimer += dt;
      if (this.parryTimer > 0.16 && this.blockHeld) {
        this.isParrying = false;
        this.parryTimer = 0;
        this.state = 'BLOCK';
        this.afterBlockOrParryTimer = 0.25;
        this.animController.play('blockStand');
      } else {
        if (this.parryTimer > CombatEngine.PERFECT_PARRY_WINDOW) {
          this.isParrying = false;
        }
        if (this.parryTimer >= this.parryDuration) {
          this.isParrying = false;
          this.parryTimer = 0;
          this.state = 'IDLE';
          this.animController.play('idle');
        }
      }
    }

    if (this.isDodging) {
      this.dodgeTimer += dt;
      this.dodgeProgress = this.dodgeDuration > 0 ? Math.min(1, this.dodgeTimer / this.dodgeDuration) : 1;
      if (this.state === 'DUCK') {
        this.isInvulnerable = false;
      } else {
        this.isInvulnerable =
          this.dodgeProgress >= CombatEngine.DODGE_IFRAME_START &&
          this.dodgeProgress < CombatEngine.DODGE_IFRAME_END;
      }
      this.vx *= Math.exp(-6.0 * dt);
      if (this.dodgeTimer >= this.dodgeDuration) {
        this.isDodging = false;
        this.dodgeTimer = 0;
        this.dodgeProgress = 0;
        this.isInvulnerable = false;
        this.vx = 0;
        this.state = 'IDLE';
        this.animController.play('idle');
      }
    }

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.vx *= Math.exp(-7.0 * dt);
      if (this.dashTimer <= 0) {
        this.dashTimer = 0;
        if (this.state === 'DASH_FWD' || this.state === 'DASH_BWD') {
          this.vx = 0;
          this.state = 'IDLE';
          this.animController.play('idle');
        }
      }
    }

    if (this.state === 'THROWN') {
      if (this.currentHealth <= 0) {
        this.thrownTimer = 0;
        this.clinchPartnerId = null;
        this.state = 'DEFEAT';
        this.vx = 0;
        this.currentAttackType = null;
        this.animController.play('defeat', true);
      } else if (this.thrownTimer > 0) {
        this.thrownTimer -= dt;
        this.vx *= Math.exp(-8.0 * dt);
        if (this.thrownTimer <= 0) {
          this.thrownTimer = 0;
          this.clinchPartnerId = null;
          this.state = 'RECOVERY';
          this.recoveryTimer = 0.35;
          this.isInvulnerable = true;
          this.animController.play('getUp', true);
        }
      }
    }

    if (this.state === 'CLINCH') {
      this.clinchTimer -= dt;
      this.vx = 0;
      const partnerStillInClinch =
        opponent.state === 'CLINCH' ||
        opponent.state === 'THROWN' ||
        opponent.currentAttackType === 'THROW' ||
        opponent.currentAttackType === 'TAKEDOWN';
      if (this.clinchTimer <= 0 || !partnerStillInClinch) {
        this.clinchPartnerId = null;
        this.clinchTimer = 0;
        this.currentAttackType = null;
        this.state = 'IDLE';
        this.animController.play('idle');
        if (opponent.clinchPartnerId === this.id) {
          opponent.clinchPartnerId = null;
          if (opponent.state === 'CLINCH') {
            opponent.clinchTimer = 0;
            opponent.currentAttackType = null;
            opponent.state = 'IDLE';
            opponent.animController.play('idle');
          }
        }
      }
    } else if (this.clinchPartnerId !== null && this.state !== 'THROWN') {
      this.clinchPartnerId = null;
    }

    // Stamina drain (sprinting) and recovery (idle / walking / crouching)
    if (this.state === 'RUN') {
      this.consumeStamina(AnimeFighter2D.STAMINA_COSTS.SPRINT_PER_SEC * dt);
      if (this.stamina <= 0) {
        this.state = 'WALK_FWD';
        this.animController.play('walkFwd');
      }
    } else if (
      this.state === 'IDLE' ||
      this.state === 'WALK_FWD' ||
      this.state === 'WALK_BWD' ||
      this.state === 'CROUCH' ||
      this.state === 'CROUCH_WALK'
    ) {
      const regenRate =
        this.state === 'IDLE'
          ? AnimeFighter2D.STAMINA_REGEN.IDLE
          : this.state === 'CROUCH'
          ? AnimeFighter2D.STAMINA_REGEN.CROUCH
          : AnimeFighter2D.STAMINA_REGEN.WALK;
      this.stamina = Math.min(this.maxStamina, this.stamina + regenRate * dt);
    }

    // 0. Energy Charging State (Hold C)
    if (this.isCharging && this.isGrounded) {
      this.superMeter = Math.min(100, this.superMeter + 35 * dt);
      if (this.superMeter >= 100 && !this.isSurging) {
        // Auto-ignite power-up Surge mode upon max charge!
        this.isSurging = true;
        this.surgeTimer = 8.0;
        soundManager.playSurgeActivate();
      }
    }

    // 0.5 Surge Power-Up Processing
    if (this.isSurging) {
      this.surgeTimer -= dt;
      if (this.surgeTimer <= 0) {
        this.isSurging = false;
      }
    }

    // 0.6 Cinematic Ultimate Timer Processing
    if (this.isCinematic) {
      this.cinematicTimer -= dt;
      if (this.cinematicTimer <= 0) {
        this.isCinematic = false;
      }
    }

    // 0.7 After-Image Spawning during Dash attacks
    if (this.currentAttackType === 'FLASH_DASH' || this.currentAttackType === 'PHANTOM_DASH') {
      this.afterImageTimer += dt;
    }

    // 1. Guard Meter Regeneration (Regenerates +20/s when not blocking)
    if (this.state !== 'BLOCK' && this.state !== 'GUARD_STUN' && this.state !== 'GUARD_BREAK') {
      this.guardMeter = Math.min(this.maxGuardMeter, this.guardMeter + 20 * dt);
    }

    // 2. Process Guard Stun & Guard Break
    if (this.guardBreakTimer > 0) {
      this.guardBreakTimer -= dt;
      if (this.guardBreakTimer <= 0) {
        this.guardMeter = 50;
        this.state = 'IDLE';
        this.animController.play('idle');
      }
    } else if (this.guardStunTimer > 0) {
      this.guardStunTimer -= dt;
      if (this.guardStunTimer <= 0) {
        this.state = 'IDLE';
        this.animController.play('idle');
      }
    }

    // 3. Process Hit Stun Recovery
    if (this.hitStunTimer > 0) {
      this.hitStunTimer -= dt;
      if (this.hitStunTimer <= 0) {
        this.state = 'IDLE';
        this.animController.play('idle');
      }
    }

    // 4. Process Knockdown & Wake-Up Recovery
    if (this.knockdownTimer > 0) {
      this.knockdownTimer -= dt;
      if (this.knockdownTimer <= 0) {
        // Transition from flat on ground to getting up with invulnerability
        this.state = 'RECOVERY';
        this.recoveryTimer = 0.35;
        this.isInvulnerable = true;
        this.animController.play('getUp', true);
      }
    } else if (this.recoveryTimer > 0) {
      this.recoveryTimer -= dt;
      if (this.recoveryTimer <= 0) {
        this.isInvulnerable = false;
        this.state = 'IDLE';
        this.animController.play('idle');
      }
    }

    // 5. Process Attack Completion
    if (this.currentAttackType !== null) {
      this.attackTimer += dt;
      if (this.attackTimer >= this.attackDuration) {
        this.currentAttackType = null;
        this.hasHitCurrentAttack = false;
        this.canCancelIntoSpecial = false;
        this.animController.speedMultiplier = 1.0;
        this.state = this.isGrounded ? 'IDLE' : 'FALL';
        this.animController.play(this.isGrounded ? 'idle' : 'jumpFall');
      }
    }

    // 6. Gravity and Vertical Jump Physics (Decoupled from ground position)
    if (!this.isGrounded) {
      this.vy += this.gravity * dt;
      this.jumpOffsetY += this.vy * dt;

      if (this.currentAttackType === null) {
        if (this.vy < -80) {
          this.state = 'JUMP';
          this.animController.play('jumpRise');
        } else if (Math.abs(this.vy) <= 80) {
          this.animController.play('jumpApex');
        } else {
          this.state = 'FALL';
          this.animController.play('jumpFall');
        }
      }

      // Precision Ground Landing
      if (this.jumpOffsetY >= 0) {
        this.jumpOffsetY = 0;
        this.vy = 0;
        this.isGrounded = true;
        this.justLandedTimer = 0.25;
        if (this.state === 'JUMP' || this.state === 'FALL' || this.state === 'KNOCKBACK' || this.currentAttackType !== null) {
          if (this.currentAttackType !== null) {
            this.currentAttackType = null;
            this.hasHitCurrentAttack = false;
            this.canCancelIntoSpecial = false;
            this.animController.speedMultiplier = 1.0;
          }
          this.state = 'LAND';
          this.landTimer = 0.12;
          this.animController.play('land', true);
          soundManager.playLanding();
        }
      }
    }

    if (this.landTimer > 0) {
      this.landTimer -= dt;
      if (this.landTimer <= 0 && this.state === 'LAND') {
        this.state = 'IDLE';
        this.animController.play('idle');
      }
    }

    // 7. Horizontal Movement & Arena Bounds Clamping
    this.x += this.vx * dt;

    // Hard Clamping to Stage and Maximum Separation
    // In competitive 2D fighting games, fighters can never drift apart into separate screens
    const distToOpp = this.x - opponent.x;
    if (Math.abs(distToOpp) > AnimeFighter2D.MAX_SEPARATION) {
      const sign = distToOpp > 0 ? 1 : -1;
      this.x = opponent.x + sign * AnimeFighter2D.MAX_SEPARATION;
      this.vx = 0;
    }

    if (this.x < this.minX) this.x = this.minX;
    if (this.x > this.maxX) this.x = this.maxX;

    // 8. Pushbox collision (Fighters maintain spacing)
    const dist = opponent.x - this.x;
    const minSeparation = 72;
    if (Math.abs(dist) < minSeparation && this.isGrounded && opponent.isGrounded) {
      const overlap = minSeparation - Math.abs(dist);
      const sign = dist >= 0 ? 1 : -1;
      this.x -= sign * (overlap * 0.5);
      opponent.x += sign * (overlap * 0.5);
    }
  }

  public getActiveHitbox(): HitboxInstance | null {
    if (!this.currentAttackType || this.hasHitCurrentAttack) return null;

    // Pure projectile attacks spawn Projectile2D rather than an overlapping melee hitbox
    if (
      this.currentAttackType === 'BLUE_WAVE' ||
      this.currentAttackType === 'DARK_ORB' ||
      this.currentAttackType === 'CRIMSON_FIREBALL' ||
      this.currentAttackType === 'SHADOW_SHURIKEN'
    ) {
      return null;
    }

    const config = CombatEngine.ATTACK_CONFIGS[this.currentAttackType];
    const duration = this.attackDuration > 0 ? this.attackDuration : (config?.totalDuration ?? 0.3);
    const attackProgress = Math.min(1, Math.max(0, this.attackTimer / duration));
    const activeStart = config?.activeStart ?? 0.20;
    const activeEnd = config?.activeEnd ?? 0.55;

    if (attackProgress < activeStart || attackProgress > activeEnd) {
      return null;
    }

    const fallbackTiming = this.animController.getHitboxInfo().data;
    const baseDmg = config?.damage ?? fallbackTiming?.damage ?? 10;
    const finalDamage = this.isSurging ? Math.round(baseDmg * 1.15) : baseDmg;

    return {
      owner: this.id,
      type: this.currentAttackType,
      x: this.x + this.facing * (config?.reach ?? fallbackTiming?.reach ?? 220),
      y:
        this.groundY +
        this.jumpOffsetY +
        (config?.heightOffset ?? fallbackTiming?.heightOffset ?? -135),
      radius: config?.radius ?? fallbackTiming?.radius ?? 100,
      damage: finalDamage,
      knockback: config?.knockback ?? fallbackTiming?.knockback ?? 140,
      verticalKnockback: config?.verticalKnockback ?? 0,
      height: config?.height ?? fallbackTiming?.hitType ?? 'MID',
      hitStun: config?.hitStun ?? (finalDamage >= 24 ? 0.45 : finalDamage >= 18 ? 0.38 : 0.22),
      guardStun: config?.guardStun ?? 0.22,
      guardDamage: config?.guardDamage ?? 20,
      chipDamageRatio: config?.chipDamageRatio ?? 0.1,
      impactSound: config?.impactSound ?? fallbackTiming?.impactSound ?? 'PUNCH',
      facing: this.facing,
    };
  }

  public getHurtbox(): HurtboxInstance {
    const isCrouched =
      this.state === 'CROUCH' ||
      this.state === 'CROUCH_WALK' ||
      this.state === 'DUCK' ||
      this.animController.currentAnimKey === 'blockCrouch';
    // Calibrated for 5.4 arcade character scale (~285px tall, ~120px wide)
    const height = isCrouched ? 170 : 260;
    const width = 120;
    return {
      owner: this.id,
      x: this.x - width / 2,
      y: this.y - height,
      width,
      height,
      isInvulnerable: this.isInvulnerable || this.state === 'DEFEAT',
    };
  }

  private interruptActiveCombatStates(): void {
    this.comboEngine.onInterruptedByHit();
    this.clinchPartnerId = null;
    this.clinchTimer = 0;
    this.isDodging = false;
    this.dodgeTimer = 0;
    this.dodgeProgress = 0;
    this.dashTimer = 0;
    this.isInvulnerable = false;
    this.isParrying = false;
    this.parryTimer = 0;
    this.currentAttackType = null;
    this.animController.speedMultiplier = 1.0;
  }

  public applyHitResult(result: HitResolutionResult, attackerFacing: number): void {
    if (result.hitReaction) {
      this.hitReaction = result.hitReaction;
    }

    if (result.isParried) {
      // Perfect parry: zero damage, zero health loss, open counterattack window
      this.isParrying = false;
      this.parryTimer = 0;
      this.counterWindowTimer = 0.65;
      this.state = 'COUNTER';
      this.vx = 0;
      soundManager.playCounterHit();
      return;
    }

    if (result.isBlocked) {
      // Guard blocked (heavy blocks drain stamina as well as guard meter)
      this.currentHealth = Math.max(0, this.currentHealth - result.damageDealt);
      this.guardMeter = Math.max(0, this.guardMeter - result.hitbox.guardDamage);
      const blockStaminaCost = Math.round(result.hitbox.guardDamage * 0.45);
      this.consumeStamina(blockStaminaCost);
      this.guardStunTimer = result.hitbox.guardStun;
      this.state = 'GUARD_STUN';
      this.vx = 0;
      this.x += attackerFacing * (result.hitbox.knockback * 0.25);
      this.animController.play(
        this.animController.currentAnimKey === 'blockCrouch' ? 'blockCrouch' : 'blockStand',
        true
      );
      return;
    }

    if (result.isGuardBreak) {
      // Guard broken!
      this.guardMeter = 0;
      this.guardBreakTimer = 0.65;
      this.state = 'GUARD_BREAK';
      this.vx = 0;
      this.comboEngine.onInterruptedByHit();
      this.currentHealth = Math.max(0, this.currentHealth - result.damageDealt);
      this.x += attackerFacing * (result.hitbox.knockback * 0.5);
      this.animController.play('hitHeavy', true);
      soundManager.playGuardBreak();
      soundManager.playVoiceLine(this.fighterId, 'HURT_HEAVY');
      return;
    }

    // Clean hit! Interrupt any active combo, dodge, parry, dash, or clinch
    this.interruptActiveCombatStates();

    this.currentHealth = Math.max(0, this.currentHealth - result.damageDealt);
    this.x += attackerFacing * result.hitbox.knockback;
    this.vx = 0;
    this.hitFlashTimer = 0.12;

    // Fill super meter on hit
    this.superMeter = Math.min(100, this.superMeter + result.damageDealt * 1.2);

    if (this.currentHealth <= 0) {
      this.state = 'DEFEAT';
      this.currentAttackType = null;
      this.animController.play('defeat', true);
      soundManager.playVoiceLine(this.fighterId, 'DEFEAT');
      return;
    }

    if (result.isKnockdown) {
      // Knockdown
      this.state = 'KNOCKDOWN';
      this.knockdownTimer = 0.55;
      this.isInvulnerable = true;
      if (result.hitbox.verticalKnockback < 0) {
        this.vy = result.hitbox.verticalKnockback;
        this.jumpOffsetY = -5;
        this.isGrounded = false;
      }
      this.animController.play('knockdown', true);
      soundManager.playKnockdownImpact();
      soundManager.playVoiceLine(this.fighterId, 'HURT_HEAVY');
    } else if (result.hitbox.knockback > 220 || result.hitbox.verticalKnockback < -100) {
      // Knockback tumble
      this.state = 'KNOCKBACK';
      this.hitStunTimer = result.hitbox.hitStun;
      if (result.hitbox.verticalKnockback < 0) {
        this.vy = result.hitbox.verticalKnockback;
        this.jumpOffsetY = -5;
        this.isGrounded = false;
      }
      this.animController.play('knockback', true);
      soundManager.playVoiceLine(this.fighterId, 'HURT_HEAVY');
    } else {
      // Standard Hit Stun
      this.state = 'HIT_STAGGER';
      this.hitStunTimer = result.hitbox.hitStun;
      this.animController.play(result.hitbox.damage >= 16 ? 'hitHeavy' : 'hitLight', true);
      soundManager.playVoiceLine(this.fighterId, result.hitbox.damage >= 16 ? 'HURT_HEAVY' : 'HURT_LIGHT');
    }
  }

  public takeHit(damage: number, knockback: number, isBlocked: boolean, attackerFacing: number): boolean {
    if (this.isInvulnerable) return false;

    if (isBlocked) {
      const chipDamage = Math.max(1, Math.round(damage * 0.12));
      this.currentHealth = Math.max(0, this.currentHealth - chipDamage);
      this.guardMeter = Math.max(0, this.guardMeter - 18);
      this.guardStunTimer = 0.20;
      this.state = 'GUARD_STUN';
      this.x += attackerFacing * (knockback * 0.25);
      this.animController.play(
        this.animController.currentAnimKey === 'blockCrouch' ? 'blockCrouch' : 'blockStand',
        true
      );
      return false; // blocked
    }

    // Clean hit! Interrupt any active combo, dodge, parry, dash, or clinch
    this.interruptActiveCombatStates();

    this.currentHealth = Math.max(0, this.currentHealth - damage);
    this.x += attackerFacing * knockback;
    this.vx = 0;
    this.hitFlashTimer = 0.12;

    // Fill super meter on hit
    this.superMeter = Math.min(100, this.superMeter + damage * 1.2);

    if (this.currentHealth <= 0) {
      this.state = 'DEFEAT';
      this.currentAttackType = null;
      this.animController.play('defeat', true);
    } else if (knockback > 240) {
      this.state = 'KNOCKDOWN';
      this.knockdownTimer = 0.55;
      this.isInvulnerable = true;
      this.animController.play('knockdown', true);
    } else if (knockback > 180) {
      this.state = 'KNOCKBACK';
      this.hitStunTimer = 0.40;
      this.vy = -200;
      this.jumpOffsetY = -5;
      this.isGrounded = false;
      this.animController.play('knockback', true);
    } else {
      this.state = 'HIT_STAGGER';
      this.hitStunTimer = 0.28;
      this.animController.play(damage >= 16 ? 'hitHeavy' : 'hitLight', true);
    }

    return true; // clean hit
  }

  public playVictory(): void {
    this.isFinishing = false;
    this.currentAttackType = null;
    this.attackTimer = 0;
    this.attackDuration = 0;
    this.hitStunTimer = 0;
    this.guardStunTimer = 0;
    this.guardBreakTimer = 0;
    this.knockdownTimer = 0;
    this.recoveryTimer = 0;
    this.isInvulnerable = false;
    this.state = 'VICTORY';
    this.vx = 0;
    this.vy = 0;
    this.isGrounded = true;
    this.jumpOffsetY = 0;
    this.animController.play('victory', true);
  }

  public playFinisher(): void {
    this.isFinishing = true;
    this.finisherTimer = 0.62;
    this.currentAttackType = null;
    this.attackTimer = 0;
    this.attackDuration = 0;
    this.hasHitCurrentAttack = false;
    this.canCancelIntoSpecial = false;
    this.hitStunTimer = 0;
    this.guardStunTimer = 0;
    this.guardBreakTimer = 0;
    this.knockdownTimer = 0;
    this.recoveryTimer = 0;
    this.vx = 0;
    this.vy = 0;
    this.jumpOffsetY = 0;
    this.isGrounded = true;
    this.state = 'ATTACKING';
    this.animController.play('special', true, 0.72);
  }

  public playDefeat(): void {
    this.isFinishing = false;
    this.currentAttackType = null;
    this.attackTimer = 0;
    this.attackDuration = 0;
    this.hitStunTimer = 0;
    this.guardStunTimer = 0;
    this.guardBreakTimer = 0;
    this.knockdownTimer = 0;
    this.recoveryTimer = 0;
    this.isInvulnerable = true;
    this.state = 'DEFEAT';
    this.vx = 0;
    this.vy = 0;
    this.isGrounded = true;
    this.jumpOffsetY = 0;
    this.animController.play('defeat', true);
  }

  public renderShadow(ctx: CanvasRenderingContext2D): void {
    SpriteCharacterRenderer2D.renderShadow(ctx, this.x, this.groundY, this.jumpOffsetY);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    const attackProgress =
      this.currentAttackType && this.attackDuration > 0
        ? Math.min(1, Math.max(0, this.attackTimer / this.attackDuration))
        : 0;

    SpriteCharacterRenderer2D.renderAnimatedFighter(
      ctx,
      this.x,
      this.groundY + this.jumpOffsetY,
      this.animController,
      this.facing,
      this.id,
      this.superMeter,
      this.hitFlashTimer > 0,
      this.state,
      this.fighterId,
      {
        vx: this.vx,
        vy: this.vy,
        currentAttackType: this.currentAttackType,
        attackProgress,
        animTime: this.animTime,
        dt: this.lastDt,
        isGrounded: this.isGrounded,
        groundY: this.groundY,
        fightingStyle: this.fightingStyle,
        hitReaction: this.hitReaction,
      }
    );
  }

  public getStats(): FighterStats {
    return {
      id: this.id,
      name: this.name,
      maxHealth: this.maxHealth,
      currentHealth: this.currentHealth,
      guardMeter: this.guardMeter,
      maxGuardMeter: this.maxGuardMeter,
      superMeter: this.superMeter,
      stamina: this.stamina,
      maxStamina: this.maxStamina,
      fightingStyle: this.fightingStyle,
      hitReaction: this.hitReaction,
      isParrying: this.isParrying,
      isDodging: this.isDodging,
      clinchPartnerId: this.clinchPartnerId,
      isInvulnerable: this.isInvulnerable,
      roundsWon: this.roundsWon,
      isGrounded: this.isGrounded,
      facing: this.facing,
      state: this.state,
      comboCount: this.comboCount,
      comboDamage: this.comboDamage,
      colorScheme: {
        primary: this.appearance.primaryColor,
        secondary: this.appearance.secondaryColor,
        accent: this.appearance.accentColor,
        emissive: this.appearance.emissiveColor,
      },
    };
  }

  public dispose(): void {
    // No-op
  }
}
