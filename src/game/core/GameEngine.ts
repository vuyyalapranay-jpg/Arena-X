// src/game/core/GameEngine.ts
// ARENA X — PURE 2D HTML5 CANVAS 2.5D FIGHTING ENGINE

import { AttackType, FighterState, GameMode, GameSettings, GameState, MatchState, PlayerId } from '../../types';
import type { SynchronizedPlayerState } from '../../../server/types';
import { GAME_CONFIG } from '../../config/gameConfig';
import { InputManager } from '../controls/InputManager';
import { soundManager } from './SoundManager';
import { multiplayerClient } from '../../multiplayer/MultiplayerClient';
import { Stage2D } from '../stages/Stage2D';
import { StageId, STAGES } from '../stages/StageConfig';
import { AnimeFighter2D, Hitbox2D, Hurtbox2D } from '../2d/AnimeFighter2D';
import { VFXManager2D } from '../2d/VFXManager2D';
import { Projectile2D } from '../2d/Projectile2D';
import { FightCamera2D } from '../engine/FightCamera2D';
import { Renderer2D } from '../engine/Renderer2D';
import { WorldCoordinateSystem } from '../engine/WorldCoordinateSystem';
import { CombatEngine } from '../combat/CombatEngine';
import { FighterId, ROSTER_FIGHTERS } from '../characters/RosterConfig';
import { FighterAIController, AIDifficulty } from '../ai/FighterAIController';

export interface GameEngineCallbacks {
  onMatchStateUpdate: (state: MatchState) => void;
  onFightersUpdate: (p1: AnimeFighter2D, p2: AnimeFighter2D) => void;
  onGameStateChange: (state: GameState) => void;
  onFpsUpdate?: (fps: number) => void;
}

export class GameEngine {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  public inputManager: InputManager;
  public aiController: FighterAIController;
  public isP2AI: boolean = true;
  public fighterP1: AnimeFighter2D;
  public fighterP2: AnimeFighter2D;
  public arena: Stage2D;
  public vfx: VFXManager2D;
  public projectiles: Projectile2D[] = [];

  // Centralized 2D Engine Components
  public camera: FightCamera2D;
  public renderer2D: Renderer2D;

  private callbacks: GameEngineCallbacks;
  private settings: GameSettings;
  private gameMode: GameMode;
  public gameState: GameState = 'INTRO';

  private matchState: MatchState = {
    round: 1,
    timeRemaining: GAME_CONFIG.MATCH.ROUND_DURATION,
    p1RoundsWon: 0,
    p2RoundsWon: 0,
    winner: null,
    announcement: 'ROUND 1',
  };

  // Combo Tracking
  private p1Combo = 0;
  private p2Combo = 0;
  private comboResetTimer = 0;
  private hasFirstStrikeOccurred = false;
  private announcementClearTimer = 0;
  private wasClinched = false;

  private animationFrameId: number | null = null;
  private lastTime = 0;
  private hitFreezeTimer = 0;
  private koSlowMoTimer = 0;
  private roundTransitionTimer = 0;
  private finisherAnnouncementTimer = 0;
  private finisherVignetteTimer = 0;
  private finisherWinnerName = '';
  private renderDpr = 0;
  private highFpsDuration = 0;

  // FPS tracking
  private frameCount = 0;
  private fpsTimer = 0;

  constructor(
    container: HTMLElement,
    settings: GameSettings,
    gameMode: GameMode,
    callbacks: GameEngineCallbacks,
    p1Id: FighterId = 'KAI',
    p2Id: FighterId = 'SHADOW'
  ) {
    this.container = container;
    this.settings = settings;
    this.gameMode = gameMode;
    this.callbacks = callbacks;

    // 1. Create HTML5 Canvas 2D
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'arena-canvas-2d';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.display = 'block';

    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Failed to create 2D canvas context');
    }
    this.ctx = ctx;
    container.appendChild(this.canvas);

    // 2. Initialize Subsystems & Centralized 2D Camera/Renderer
    this.inputManager = new InputManager();
    const p2Personality = ROSTER_FIGHTERS[p2Id]?.defaultAIPersonality ?? 'BALANCED';
    this.aiController = new FighterAIController(settings.aiDifficulty || 'NORMAL', p2Personality);
    this.isP2AI = gameMode === 'ARCADE' ? true : !settings.isLocal2P;
    this.arena = new Stage2D('SHADOW_SUNSET');
    this.vfx = new VFXManager2D();
    this.camera = new FightCamera2D(1200, WorldCoordinateSystem.DEFAULT_CAM_Y);
    this.renderer2D = new Renderer2D(this.canvas, this.ctx, this.camera);

    // 3. Initialize Anime Fighters
    this.fighterP1 = new AnimeFighter2D('P1', 950, 1, p1Id);
    this.fighterP2 = new AnimeFighter2D('P2', 1450, -1, p2Id);

    // 4. Handle Window Resize
    this.handleResize();
    window.addEventListener('resize', this.handleResize);

    // 5. Start Round 1
    if (this.gameMode === 'ONLINE') {
      this.setupMultiplayerSubscriptions();
    } else {
      this.startRoundIntro(1);
    }

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private unsubs: Array<() => void> = [];

  private setupMultiplayerSubscriptions(): void {
    // 1. Snapshot Listener
    const unsubSnap = multiplayerClient.onSnapshot((snap) => {
      if (snap.match) {
        this.matchState.round = snap.match.round;
        this.matchState.timeRemaining = snap.match.timeRemaining;
        this.matchState.announcement = snap.match.announcement;
        this.matchState.winner = snap.match.winner;

        if (snap.match.status === 'FIGHTING' && this.gameState !== 'FIGHTING') {
          this.gameState = 'FIGHTING';
          this.callbacks.onGameStateChange(this.gameState);
        } else if (snap.match.status === 'FINISHED' && this.gameState !== 'MATCH_OVER') {
          this.gameState = 'MATCH_OVER';
          this.callbacks.onGameStateChange(this.gameState);
        }

        // Phase 7: Online Synchronized Stage Loading
        if (snap.match.stage) {
          const remoteStage = snap.match.stage as StageId;
          if (STAGES[remoteStage] && this.arena.currentStageId !== remoteStage) {
            this.arena.setStage(remoteStage);
          }
        }
      }

      // Synchronize Fighter State
      const mySlot = multiplayerClient.mySlot || 'P1';
      if (snap.p1) {
        this.fighterP1.currentHealth = snap.p1.health;
        this.fighterP1.guardMeter = snap.p1.guardMeter;
        this.fighterP1.superMeter = snap.p1.superMeter;
        this.fighterP1.isSurging = snap.p1.isSurging;
        this.fighterP1.isCharging = snap.p1.isCharging;
        this.fighterP1.isCinematic = snap.p1.isCinematic;

        if (mySlot === 'P2') {
          this.syncRemoteFighterFromSnapshot(this.fighterP1, snap.p1);
        }
      }

      if (snap.p2) {
        this.fighterP2.currentHealth = snap.p2.health;
        this.fighterP2.guardMeter = snap.p2.guardMeter;
        this.fighterP2.superMeter = snap.p2.superMeter;
        this.fighterP2.isSurging = snap.p2.isSurging;
        this.fighterP2.isCharging = snap.p2.isCharging;
        this.fighterP2.isCinematic = snap.p2.isCinematic;

        if (mySlot === 'P1') {
          this.syncRemoteFighterFromSnapshot(this.fighterP2, snap.p2);
        }
      }
    });

    // 2. Hit Event Listener
    const unsubHit = multiplayerClient.onHitEvent((hit) => {
      this.addScreenShake(hit.type?.startsWith('ULTIMATE') ? 25 : 12, 0.3);
      if (hit.isBlocked) {
        this.vfx.spawnBlockSpark(hit.x, hit.y);
        soundManager.playBlockClank();
      } else {
        const isKai = hit.type?.includes('BLUE') || hit.type?.includes('CELESTIAL');
        this.vfx.spawnHitSpark(hit.x, hit.y, isKai ? '#00e5ff' : '#ba68c8', 50);
        if (hit.type?.startsWith('ULTIMATE')) {
          this.vfx.spawnEnergyExplosion(hit.x, hit.y, isKai ? '#00e5ff' : '#ba68c8', 30);
          soundManager.playEnergyExplosion();
          this.vfx.triggerScreenFlash('#ffffff', 0.8);
        } else {
          soundManager.playPunchHit();
        }
      }
    });

    this.unsubs.push(unsubSnap, unsubHit);
  }

  private syncRemoteFighterFromSnapshot(
    fighter: AnimeFighter2D,
    snap: SynchronizedPlayerState
  ): void {
    fighter.x += (snap.x - fighter.x) * 0.45;
    fighter.y = snap.y;
    fighter.vx = snap.vx ?? 0;
    fighter.vy = snap.vy ?? 0;
    fighter.facing = snap.facing;
    fighter.isGrounded = snap.y >= fighter.groundY - 2;

    const mappedState: FighterState =
      snap.state === 'ATTACK'
        ? 'ATTACKING'
        : snap.state === 'WALK'
          ? (fighter.vx * fighter.facing >= 0 ? 'WALK_FWD' : 'WALK_BWD')
          : snap.state === 'HIT_STUN'
            ? 'HIT_STAGGER'
            : (snap.state as FighterState);
    fighter.state = mappedState;

    const mappedAttack: AttackType | null =
      snap.currentAttackType === 'LIGHT_PUNCH'
        ? 'PUNCH_LIGHT'
        : snap.currentAttackType === 'HEAVY_PUNCH'
          ? 'PUNCH_HEAVY'
          : snap.currentAttackType === 'LIGHT_KICK'
            ? 'KICK_LIGHT'
            : snap.currentAttackType === 'HEAVY_KICK'
              ? 'KICK_HEAVY'
              : (snap.currentAttackType as AttackType | null);

    if (mappedAttack !== fighter.currentAttackType) {
      fighter.currentAttackType = mappedAttack;
      fighter.attackTimer = 0;
      fighter.attackDuration = mappedAttack
        ? (CombatEngine.ATTACK_CONFIGS[mappedAttack]?.totalDuration ?? 0.3)
        : 0;
    }

    if (snap.animKey && fighter.animController.currentAnimKey !== snap.animKey) {
      fighter.animController.play(snap.animKey as any);
    }
  }

  public setGraphicsQuality(_quality: GameSettings['graphicsQuality']): void {
    // Canvas 2D operates automatically at high DPI
    this.handleResize();
  }

  private handleResize = (): void => {
    if (!this.container || !this.canvas) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const maxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (this.renderDpr <= 0) this.renderDpr = maxDpr;

    this.canvas.width = Math.round(width * this.renderDpr);
    this.canvas.height = Math.round(height * this.renderDpr);
    this.ctx.setTransform(this.renderDpr, 0, 0, this.renderDpr, 0, 0);
  };

  private startRoundIntro(roundNumber: number): void {
    this.matchState.round = roundNumber;
    this.matchState.timeRemaining = GAME_CONFIG.MATCH.ROUND_DURATION;
    this.matchState.announcement = `ROUND ${roundNumber}`;
    this.gameState = 'INTRO';
    this.callbacks.onGameStateChange(this.gameState);
    this.callbacks.onMatchStateUpdate({ ...this.matchState });

    // Reset Fighters to starting coordinates
    this.fighterP1.reset(950, 1);
    this.fighterP2.reset(1450, -1);
    this.aiController.reset();
    this.projectiles = [];
    this.p1Combo = 0;
    this.p2Combo = 0;
    this.hasFirstStrikeOccurred = false;
    this.announcementClearTimer = 0;
    this.wasClinched = false;
    this.finisherAnnouncementTimer = 0;
    this.finisherVignetteTimer = 0;
    this.finisherWinnerName = '';
    this.koSlowMoTimer = 0;
    this.roundTransitionTimer = 1.6;

    soundManager.playRoundStartGong();
  }

  private loop = (currentTime: number): void => {
    this.animationFrameId = requestAnimationFrame(this.loop);

    const deltaTime = Math.min((currentTime - this.lastTime) / 1000, 0.08);
    this.lastTime = currentTime;

    // FPS Meter
    this.frameCount++;
    this.fpsTimer += deltaTime;
    if (this.fpsTimer >= 1.0) {
      const measuredFps = Math.round(this.frameCount / this.fpsTimer);
      if (this.callbacks.onFpsUpdate) {
        this.callbacks.onFpsUpdate(measuredFps);
      }
      const maxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (measuredFps < 55 && this.renderDpr > 1) {
        this.renderDpr = Math.max(1, this.renderDpr - 0.15);
        this.highFpsDuration = 0;
        this.handleResize();
      } else if (measuredFps >= 58 && this.renderDpr < maxDpr) {
        this.highFpsDuration += this.fpsTimer;
        if (this.highFpsDuration >= 4) {
          this.renderDpr = Math.min(maxDpr, this.renderDpr + 0.1);
          this.highFpsDuration = 0;
          this.handleResize();
        }
      } else {
        this.highFpsDuration = 0;
      }
      this.frameCount = 0;
      this.fpsTimer = 0;
    }

    if (this.gameState === 'PAUSED') {
      this.render();
      return;
    }

    // Process Hit Freeze (Hitstop for combat impact - Sakurai 4 Principles)
    if (this.hitFreezeTimer > 0) {
      this.hitFreezeTimer -= deltaTime;
      // Allow camera shockwave and directional shake to process during impact freeze
      this.updateCamera(deltaTime);
      this.render();
      return;
    }

    this.update(deltaTime);
    this.render();
  };

  private update(deltaTime: number): void {
    const isKoSlowMo = this.gameState === 'ROUND_OVER' && this.koSlowMoTimer > 0;
    if (isKoSlowMo) {
      this.koSlowMoTimer = Math.max(0, this.koSlowMoTimer - deltaTime);
    }
    // Scale simulation deltaTime to 0.28x during dramatic K.O. slow-motion while keeping camera/render smooth
    const simDt = isKoSlowMo ? deltaTime * 0.28 : deltaTime;

    // 1. Intro sequence transition
    if (this.gameState === 'INTRO') {
      this.roundTransitionTimer -= deltaTime;
      if (this.roundTransitionTimer <= 0.8 && this.matchState.announcement !== 'FIGHT!') {
        this.matchState.announcement = 'FIGHT!';
        this.callbacks.onMatchStateUpdate({ ...this.matchState });
      }
      if (this.roundTransitionTimer <= 0) {
        this.gameState = 'FIGHTING';
        this.matchState.announcement = null;
        this.callbacks.onGameStateChange(this.gameState);
        this.callbacks.onMatchStateUpdate({ ...this.matchState });
      }
    }

    // 2. Round timer countdown in FIGHTING state
    if (this.gameState === 'FIGHTING') {
      this.matchState.timeRemaining = Math.max(0, this.matchState.timeRemaining - deltaTime);
      if (this.matchState.timeRemaining <= 0) {
        this.handleTimeOut();
      }
    }

    // 3. Process Player Inputs
    if (this.gameState === 'FIGHTING') {
      if (this.gameMode === 'ONLINE') {
        const mySlot = multiplayerClient.mySlot || 'P1';
        const myFacing = mySlot === 'P1' ? this.fighterP1.facing : this.fighterP2.facing;
        const myInputs = this.inputManager.getInputs('P1', myFacing); // Local controls
        multiplayerClient.sendInput({
          seq: Date.now(),
          left: myInputs.moveLeft,
          right: myInputs.moveRight,
          jump: myInputs.jump,
          crouch: myInputs.crouch,
          lightPunch: myInputs.punchLight || myInputs.punch,
          heavyPunch: myInputs.punchHeavy || false,
          lightKick: myInputs.kickLight || myInputs.kick,
          heavyKick: myInputs.kickHeavy || false,
          block: myInputs.block,
          charge: myInputs.charge || false,
          special: myInputs.special || false,
          ultimate: myInputs.ultimate || false,
        });

        if (mySlot === 'P1') {
          this.fighterP1.handleInput(myInputs, this.fighterP2);
        } else {
          this.fighterP2.handleInput(myInputs, this.fighterP1);
        }
      } else {
        const p1Inputs = this.inputManager.getInputs('P1', this.fighterP1.facing);
        this.fighterP1.handleInput(p1Inputs, this.fighterP2);

        if (this.gameMode === 'VERSUS' || this.gameMode === 'ARCADE') {
          // Autonomous fighting AI or local Player 2 controls
          if (this.isP2AI) {
            const aiInputs = this.aiController.update(this.fighterP2, this.fighterP1, deltaTime);
            this.fighterP2.handleInput(aiInputs, this.fighterP1);
          } else {
            const p2Inputs = this.inputManager.getInputs('P2', this.fighterP2.facing);
            this.fighterP2.handleInput(p2Inputs, this.fighterP1);
          }
        } else {
          // Training Dummy: keeps facing player
          const dir = this.fighterP1.x > this.fighterP2.x ? 1 : -1;
          if (this.fighterP2.facing !== dir) {
            this.fighterP2.facing = dir;
          }
        }
      }
    }

    // 4. Update Fighters
    this.fighterP1.update(simDt, this.fighterP2);
    this.fighterP2.update(simDt, this.fighterP1);

    // Ensure lethal non-hitscan damage (e.g. throws/takedowns) triggers K.O. cleanly
    if (this.gameState === 'FIGHTING' && this.gameMode !== 'ONLINE') {
      if (this.fighterP2.currentHealth <= 0) {
        this.handleKnockout('P1');
      } else if (this.fighterP1.currentHealth <= 0) {
        this.handleKnockout('P2');
      }
    }

    // Sync HUD-safe upper world-Y clamp before combat callouts spawn
    const safeViewW = this.canvas.width / Math.max(1, this.renderDpr);
    const safeViewH = this.canvas.height / Math.max(1, this.renderDpr);
    const safeBounds = this.camera.getVisibleWorldBounds(safeViewW, safeViewH);
    const hudMarginPx = safeViewH <= 520 ? 128 : 138;
    this.vfx.setSafeMinWorldY(safeBounds.minY + hudMarginPx / Math.max(0.5, this.camera.zoom));

    // Clinch engagement callout
    const isClinchedNow = this.fighterP1.state === 'CLINCH' || this.fighterP2.state === 'CLINCH';
    if (isClinchedNow && !this.wasClinched) {
      const midX = (this.fighterP1.x + this.fighterP2.x) * 0.5;
      const midY = Math.max(this.vfx.safeMinWorldY + 12, Math.min(this.fighterP1.y, this.fighterP2.y) - 185);
      this.vfx.spawnFloatingText(midX, midY, 'CLINCH!', '#f0a83a', 22, 0.75);
    }
    this.wasClinched = isClinchedNow;

    // Spawn any pending projectiles from special attacks
    if (this.fighterP1.pendingProjectile) {
      this.projectiles.push(this.fighterP1.pendingProjectile);
      this.fighterP1.pendingProjectile = null;
    }
    if (this.fighterP2.pendingProjectile) {
      this.projectiles.push(this.fighterP2.pendingProjectile);
      this.fighterP2.pendingProjectile = null;
    }

    // 5. Update Projectiles & Check Projectile-vs-Projectile Clashes
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.update(simDt);
      if (p.isDestroyed) {
        this.projectiles.splice(i, 1);
      }
    }

    // Projectile-vs-Projectile mid-air clash
    for (let i = 0; i < this.projectiles.length; i++) {
      const a = this.projectiles[i];
      if (a.isDestroyed) continue;
      for (let j = i + 1; j < this.projectiles.length; j++) {
        const b = this.projectiles[j];
        if (b.isDestroyed || a.owner === b.owner) continue;
        const clashDist = Math.hypot(a.x - b.x, a.y - b.y);
        if (clashDist <= a.radius + b.radius) {
          const midX = (a.x + b.x) * 0.5;
          const midY = (a.y + b.y) * 0.5;
          a.isDestroyed = true;
          b.isDestroyed = true;
          this.vfx.spawnEnergyExplosion(midX, midY, '#ffd700', 22);
          this.vfx.spawnFloatingText(midX, midY - 40, 'CLASH!', '#ffd700', 24, 0.75);
          soundManager.playBlockClank();
          this.addScreenShake(14, 0.25);
          this.hitFreezeTimer = 0.06;
        }
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.isDestroyed) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Projectile collision with opponent
      const target = p.owner === 'P1' ? this.fighterP2 : this.fighterP1;
      const hurt = target.getHurtbox();
      if (this.checkPointInBox(p.x, p.y, hurt) && !hurt.isInvulnerable) {
        const isBlocked = target.state === 'BLOCK' && target.facing !== (p.vx > 0 ? 1 : -1);
        if (isBlocked) {
          const chip = Math.max(1, Math.round(p.damage * 0.15));
          target.currentHealth = Math.max(0, target.currentHealth - chip);
          target.guardMeter = Math.max(0, target.guardMeter - 30);
          target.guardStunTimer = 0.25;
          this.vfx.spawnBlockSpark(p.x, p.y);
          soundManager.playBlockClank();
          this.hitFreezeTimer = 0.05;
        } else {
          const hitDir: 1 | -1 = p.vx > 0 ? 1 : -1;
          target.takeHit(p.damage, 260, false, hitDir);
          const projColor = p.owner === 'P1' ? '#ff3366' : '#00f0ff';
          this.vfx.spawnHitSpark(p.x, p.y, projColor, 64, hitDir);
          this.vfx.spawnDirectionalSlashSpark(p.x, p.y, hitDir, projColor, 80);
          soundManager.playPunchHit();
          this.addScreenShake(12, 0.3);
          this.hitFreezeTimer = 0.08;
        }

        p.isDestroyed = true;
        this.projectiles.splice(i, 1);

        if (target.currentHealth <= 0) {
          this.handleKnockout(p.owner);
        }
      }
    }

    // 6. Combat Attack Resolution (Hitbox vs Hurtbox - offline only, online is server-authoritative)
    if (this.gameState === 'FIGHTING' && this.gameMode !== 'ONLINE') {
      this.resolveCombatAttacks();
    }

    // 7. Update Parallax Arena & VFX
    this.arena.update(simDt);

    // Phase 5: Aura & Cinematic VFX Processing
    const activeCinematic = this.fighterP1.isCinematic ? this.fighterP1 : this.fighterP2.isCinematic ? this.fighterP2 : null;
    if (this.finisherVignetteTimer > 0) {
      this.finisherVignetteTimer = Math.max(0, this.finisherVignetteTimer - deltaTime);
    }
    if (activeCinematic) {
      this.vfx.cinematicVignetteAlpha = 0.65;
      this.vfx.cinematicVignetteColor = activeCinematic.id === 'P1' ? '#001a33' : '#1a0033';
      const auraColor = activeCinematic.id === 'P1' ? '#00e5ff' : '#ba68c8';
      if (Math.random() < 0.4) {
        this.vfx.spawnAuraParticle(activeCinematic.x, activeCinematic.y - 15, auraColor);
      }
    } else if (this.finisherVignetteTimer > 0) {
      this.vfx.cinematicVignetteAlpha = 0.7 * Math.min(1, this.finisherVignetteTimer / 1.15);
      this.vfx.cinematicVignetteColor = '#160407';
    } else {
      this.vfx.cinematicVignetteAlpha = 0;
    }

    if (this.fighterP1.isCharging && Math.random() < 0.35) {
      this.vfx.spawnAuraParticle(this.fighterP1.x, this.fighterP1.y - 15, '#00e5ff');
    }
    if (this.fighterP2.isCharging && Math.random() < 0.35) {
      this.vfx.spawnAuraParticle(this.fighterP2.x, this.fighterP2.y - 15, '#ba68c8');
    }

    if (this.fighterP1.afterImageTimer >= 0.04) {
      if (this.fighterP1.currentAttackType === 'FLASH_DASH') {
        this.vfx.spawnAfterImage(this.fighterP1.x, this.fighterP1.y, this.fighterP1.facing, '#00e5ff');
      }
      this.fighterP1.afterImageTimer = 0;
    }
    if (this.fighterP2.afterImageTimer >= 0.04) {
      if (this.fighterP2.currentAttackType === 'PHANTOM_DASH') {
        this.vfx.spawnAfterImage(this.fighterP2.x, this.fighterP2.y, this.fighterP2.facing, '#ba68c8');
      }
      this.fighterP2.afterImageTimer = 0;
    }

    this.vfx.update(simDt);

    // 8. Update Camera Tracking & Viewport Boundary Clamping
    this.updateCamera(deltaTime);
    this.enforceViewportAndStageBounds();

    // 9. Combo Decay & Temporary Banner Timers
    if (this.announcementClearTimer > 0) {
      this.announcementClearTimer -= deltaTime;
      if (this.announcementClearTimer <= 0 && this.matchState.announcement === 'FIRST STRIKE!') {
        this.matchState.announcement = null;
        this.callbacks.onMatchStateUpdate({ ...this.matchState });
      }
    }

    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= deltaTime;
      if (this.comboResetTimer <= 0) {
        this.p1Combo = 0;
        this.p2Combo = 0;
        this.fighterP1.comboCount = 0;
        this.fighterP2.comboCount = 0;
        this.fighterP1.comboDamage = 0;
        this.fighterP2.comboDamage = 0;
        this.fighterP1.comboEngine.reset();
        this.fighterP2.comboEngine.reset();
      }
    }

    // 10. Round Over / Transition
    if (this.gameState === 'ROUND_OVER') {
      if (this.finisherAnnouncementTimer > 0) {
        this.finisherAnnouncementTimer -= deltaTime;
        if (this.finisherAnnouncementTimer <= 0) {
          this.matchState.announcement = `K.O.! ${this.finisherWinnerName} WINS ROUND`;
        }
      }
      this.roundTransitionTimer -= deltaTime;
      if (this.roundTransitionTimer <= 0) {
        if (this.matchState.p1RoundsWon >= GAME_CONFIG.MATCH.ROUNDS_TO_WIN) {
          this.matchState.winner = 'P1';
          this.matchState.announcement = `${this.fighterP1.name.toUpperCase()} VICTORIOUS!`;
          this.gameState = 'MATCH_OVER';
          soundManager.playVictoryMusic();
          soundManager.playVoiceLine(this.fighterP1.fighterId, 'VICTORY');
        } else if (this.matchState.p2RoundsWon >= GAME_CONFIG.MATCH.ROUNDS_TO_WIN) {
          this.matchState.winner = 'P2';
          this.matchState.announcement = `${this.fighterP2.name.toUpperCase()} VICTORIOUS!`;
          this.gameState = 'MATCH_OVER';
          soundManager.playVictoryMusic();
          soundManager.playVoiceLine(this.fighterP2.fighterId, 'VICTORY');
        } else {
          // Next Round
          this.startRoundIntro(this.matchState.round + 1);
          return;
        }
        this.callbacks.onGameStateChange(this.gameState);
        this.callbacks.onMatchStateUpdate({ ...this.matchState });
      }
    }

    // 11. Send State Updates to React HUD
    this.callbacks.onFightersUpdate(this.fighterP1, this.fighterP2);
    this.callbacks.onMatchStateUpdate({ ...this.matchState });
  }

  private resolveCombatAttacks(): void {
    this.resolveSingleAttack(this.fighterP1, this.fighterP2, true);
    this.resolveSingleAttack(this.fighterP2, this.fighterP1, false);
  }

  private resolveSingleAttack(
    attacker: AnimeFighter2D,
    defender: AnimeFighter2D,
    isP1Attacker: boolean
  ): void {
    const hitbox = attacker.getActiveHitbox();
    if (!hitbox) return;

    const hurtbox = defender.getHurtbox();
    if (
      !CombatEngine.checkCircleVsRect(
        hitbox.x,
        hitbox.y,
        hitbox.radius,
        hurtbox.x,
        hurtbox.y,
        hurtbox.width,
        hurtbox.height
      )
    ) {
      return;
    }

    attacker.hasHitCurrentAttack = true;
    const nextComboCount = (isP1Attacker ? this.p1Combo : this.p2Combo) + 1;
    const comboScaling = attacker.comboEngine.getDamageScaling(nextComboCount);
    const dodgeProgress =
      defender.dodgeDuration > 0 ? defender.dodgeTimer / defender.dodgeDuration : undefined;

    const res = CombatEngine.resolveAttackHit(
      hitbox,
      hurtbox,
      defender.state,
      defender.state === 'CROUCH' ||
        defender.state === 'CROUCH_WALK' ||
        defender.state === 'DUCK' ||
        defender.animController.currentAnimKey === 'blockCrouch',
      defender.facing,
      defender.guardMeter,
      {
        isParrying: defender.isParrying,
        parryTimer: defender.parryTimer,
        isDodging: defender.isDodging,
        dodgeProgress,
        comboCount: nextComboCount,
        comboHitCount: nextComboCount,
        comboScaling,
        defenderAttackState: defender.currentAttackType ?? undefined,
        isCounterHit: attacker.counterWindowTimer > 0,
      }
    );

    if (res.isParried) {
      defender.applyHitResult(res, attacker.facing);
      this.hitFreezeTimer = res.hitFreezeTime;
      this.addScreenShake(res.screenShakeIntensity, res.screenShakeDuration, res.shakeDirX, res.shakeDirY);
      this.vfx.spawnBlockSpark(hitbox.x, hitbox.y, '#00f0ff');
      this.vfx.spawnFloatingText(
        defender.x,
        Math.max(this.vfx.safeMinWorldY + 12, defender.y - 195),
        'PARRY!',
        '#00f0ff',
        24,
        0.75
      );
      return;
    }

    if (!res.hitConnected) return;

    defender.applyHitResult(res, attacker.facing);
    this.hitFreezeTimer = res.hitFreezeTime;
    this.addScreenShake(res.screenShakeIntensity, res.screenShakeDuration, res.shakeDirX, res.shakeDirY);

    if (res.isBlocked || res.isGuardBreak) {
      if (res.isGuardBreak) {
        this.vfx.spawnEnergyExplosion(hitbox.x, hitbox.y, '#ff5252', 18);
        this.vfx.spawnFloatingText(
          defender.x,
          Math.max(this.vfx.safeMinWorldY + 12, defender.y - 195),
          'GUARD BREAK!',
          '#ff5252',
          24,
          0.9
        );
      } else {
        this.vfx.spawnBlockSpark(hitbox.x, hitbox.y);
      }
      soundManager.playBlockClank();
    } else {
      attacker.canCancelIntoSpecial = true;
      attacker.superMeter = Math.min(100, attacker.superMeter + 10);
      attacker.comboEngine.recordHit(hitbox.type, res.damageDealt, this.matchState.timeRemaining);
      attacker.comboDamage += res.damageDealt;
      if (isP1Attacker) {
        this.p2Combo = 0;
        defender.comboCount = 0;
        defender.comboDamage = 0;
      } else {
        this.p1Combo = 0;
        defender.comboCount = 0;
        defender.comboDamage = 0;
      }
      const isPunch =
        hitbox.type.includes('PUNCH') ||
        hitbox.type === 'JAB' ||
        hitbox.type === 'CROSS' ||
        (hitbox.type.includes('HOOK') && !hitbox.type.includes('KICK')) ||
        hitbox.type.includes('BACKFIST') ||
        hitbox.type === 'ELBOW_STRIKE' ||
        hitbox.type === 'UPPERCUT';
      const sparkColor = isP1Attacker ? '#00b4ff' : '#ff1a4b';
      const fxColor = isP1Attacker ? '#00e5ff' : '#ba68c8';
      const slashAngle =
        hitbox.type === 'UPPERCUT' ||
        hitbox.type === 'AXE_KICK' ||
        hitbox.type === 'SKY_BREAKER' ||
        hitbox.type === 'VOID_IMPACT'
          ? -1.05 * attacker.facing
          : hitbox.type === 'SWEEP' || hitbox.type === 'KICK_LOW'
            ? 0.18 * attacker.facing
            : hitbox.type === 'ROUNDHOUSE' ||
                hitbox.type === 'SPINNING_HEEL_KICK' ||
                hitbox.type === 'HOOK_KICK' ||
                hitbox.type === 'LEFT_HOOK' ||
                hitbox.type === 'RIGHT_HOOK'
              ? -0.38 * attacker.facing
              : (-0.48 + (Math.random() - 0.5) * 0.24) * attacker.facing;
      this.vfx.spawnHitSpark(hitbox.x, hitbox.y, sparkColor, isPunch ? 48 : 58);
      this.vfx.spawnDirectionalSlashSpark(
        hitbox.x,
        hitbox.y,
        attacker.facing,
        sparkColor,
        isPunch ? 72 : 90,
        slashAngle
      );

      if (!this.hasFirstStrikeOccurred && this.gameState === 'FIGHTING') {
        this.hasFirstStrikeOccurred = true;
        attacker.superMeter = Math.min(100, attacker.superMeter + 15);
        this.matchState.announcement = 'FIRST STRIKE!';
        this.announcementClearTimer = 0.9;
        this.callbacks.onMatchStateUpdate({ ...this.matchState });
      }

      if (res.isHeadHit) {
        attacker.superMeter = Math.min(100, attacker.superMeter + 5);
        this.vfx.spawnHitSpark(hitbox.x, hitbox.y, '#ffd700', 72);
        this.vfx.spawnDirectionalSlashSpark(
          hitbox.x,
          hitbox.y,
          attacker.facing,
          '#ffd700',
          104,
          -0.36 * attacker.facing
        );
        this.vfx.spawnFloatingText(
          defender.x - attacker.facing * 20,
          Math.max(this.vfx.safeMinWorldY + 12, defender.y - 195),
          'HEAD HIT!',
          '#ffd700',
          22,
          0.7
        );
      }
      if (res.isCounterHit || attacker.counterWindowTimer > 0) {
        this.vfx.spawnFloatingText(
          defender.x + attacker.facing * 24,
          Math.max(this.vfx.safeMinWorldY + 12, defender.y - 180),
          'COUNTER!',
          '#ff9800',
          22,
          0.75
        );
      }

      this.arena.triggerImpactReaction(
        hitbox.x,
        hitbox.y,
        res.hitbox.knockback > 200 || hitbox.type.startsWith('ULTIMATE')
      );

      if (hitbox.type.startsWith('ULTIMATE')) {
        this.arena.triggerUltimateSurge();
        this.vfx.spawnEnergyExplosion(hitbox.x, hitbox.y, fxColor, 32);
        soundManager.playEnergyExplosion();
        this.vfx.triggerScreenFlash('#ffffff', 0.8);
      } else if (hitbox.type === 'SKY_BREAKER' || hitbox.type === 'VOID_IMPACT') {
        this.vfx.spawnShockwave(hitbox.x, attacker.floorY, fxColor, 200);
        soundManager.playSpecialAttack();
      } else if (
        hitbox.type === 'SPECIAL' ||
        hitbox.type === 'ENERGY_PUNCH' ||
        hitbox.type === 'FLASH_DASH' ||
        hitbox.type === 'SHADOW_STRIKE' ||
        hitbox.type === 'PHANTOM_DASH'
      ) {
        soundManager.playSpecialAttack();
      } else if (isPunch) {
        soundManager.playPunchHit();
      } else {
        soundManager.playKickHit();
      }

      if (isP1Attacker) {
        this.p1Combo++;
        attacker.comboCount = this.p1Combo;
      } else {
        this.p2Combo++;
        attacker.comboCount = this.p2Combo;
      }
      const activeCombo = isP1Attacker ? this.p1Combo : this.p2Combo;
      this.comboResetTimer = 1.25;
      if (activeCombo >= 2) {
        this.vfx.spawnComboText(defender.x - attacker.facing * 38, defender.y - 128, activeCombo, isP1Attacker);
      }
    }

    if (defender.currentHealth <= 0) {
      this.handleKnockout(attacker.id);
    }
  }

  private checkHitboxHurtbox(hitbox: Hitbox2D, hurtbox: Hurtbox2D): boolean {
    // Circle vs Rectangle collision
    const closestX = Math.max(hurtbox.x, Math.min(hitbox.x, hurtbox.x + hurtbox.width));
    const closestY = Math.max(hurtbox.y, Math.min(hitbox.y, hurtbox.y + hurtbox.height));
    const dx = hitbox.x - closestX;
    const dy = hitbox.y - closestY;
    return dx * dx + dy * dy < hitbox.radius * hitbox.radius;
  }

  private checkPointInBox(px: number, py: number, box: Hurtbox2D): boolean {
    return px >= box.x && px <= box.x + box.width && py >= box.y && py <= box.y + box.height;
  }

  private addScreenShake(intensity: number, duration: number, dirX = 1, dirY = 0.3): void {
    this.camera.addShake(intensity, duration, dirX, dirY);
  }

  private updateCamera(dt: number): void {
    const width = this.canvas.width / Math.min(window.devicePixelRatio || 1, 2);
    const height = this.canvas.height / Math.min(window.devicePixelRatio || 1, 2);

    // Phase 5: Cinematic Camera Zoom during Ultimate attacks
    const activeCinematic = this.fighterP1.isCinematic ? this.fighterP1 : this.fighterP2.isCinematic ? this.fighterP2 : null;
    if (activeCinematic) {
      const targetCamX = activeCinematic.x;
      const targetCamY = activeCinematic.y - 60;
      const targetZoom = 1.35;
      const lerpRate = 1 - Math.exp(-14.0 * dt);

      this.camera.x += (targetCamX - this.camera.x) * lerpRate;
      this.camera.y += (targetCamY - this.camera.y) * lerpRate;
      this.camera.zoom += (targetZoom - this.camera.zoom) * lerpRate;
      this.camera.updateShake(dt);
    } else {
      this.camera.update(
        dt,
        this.fighterP1.x,
        this.fighterP1.y,
        this.fighterP2.x,
        this.fighterP2.y,
        width,
        height
      );
    }
  }

  /**
   * Enforces fighting-game screen edge boundaries ("corner walls")
   * to guarantee neither fighter is ever pushed or walks off-screen.
   * Generous margin ensures full character body, limbs, coat, and hair
   * remain 100% visible with breathing room from the viewport edges.
   */
  private enforceViewportAndStageBounds(): void {
    const width = this.canvas.width / Math.min(window.devicePixelRatio || 1, 2);
    const height = this.canvas.height / Math.min(window.devicePixelRatio || 1, 2);
    const bounds = this.camera.getVisibleWorldBounds(width, height);

    // Generous side margin (in world space) so full body, limbs, and combat poses
    // never get clipped by the viewport edges (sprite width is ~200-240px)
    const margin = 195;

    // Enforce maximum fighting engagement separation
    const maxSep = AnimeFighter2D.MAX_SEPARATION;
    const p1Left = this.fighterP1.x <= this.fighterP2.x;
    const currentDist = Math.abs(this.fighterP2.x - this.fighterP1.x);
    if (currentDist > maxSep) {
      const mid = (this.fighterP1.x + this.fighterP2.x) * 0.5;
      if (p1Left) {
        this.fighterP1.x = mid - maxSep * 0.5;
        this.fighterP2.x = mid + maxSep * 0.5;
      } else {
        this.fighterP1.x = mid + maxSep * 0.5;
        this.fighterP2.x = mid - maxSep * 0.5;
      }
    }

    const minAllowedX = Math.max(WorldCoordinateSystem.STAGE_BOUND_LEFT + margin, bounds.minX + margin);
    const maxAllowedX = Math.min(WorldCoordinateSystem.STAGE_BOUND_RIGHT - margin, bounds.maxX - margin);

    // Screen edge wall clamping
    if (this.fighterP1.x < minAllowedX) {
      this.fighterP1.x = minAllowedX;
      if (this.fighterP2.x - this.fighterP1.x > maxSep) {
        this.fighterP2.x = minAllowedX + maxSep;
      }
    }
    if (this.fighterP1.x > maxAllowedX) {
      this.fighterP1.x = maxAllowedX;
      if (this.fighterP1.x - this.fighterP2.x > maxSep) {
        this.fighterP2.x = maxAllowedX - maxSep;
      }
    }

    if (this.fighterP2.x < minAllowedX) {
      this.fighterP2.x = minAllowedX;
      if (this.fighterP1.x - this.fighterP2.x > maxSep) {
        this.fighterP1.x = minAllowedX + maxSep;
      }
    }
    if (this.fighterP2.x > maxAllowedX) {
      this.fighterP2.x = maxAllowedX;
      if (this.fighterP2.x - this.fighterP1.x > maxSep) {
        this.fighterP1.x = maxAllowedX - maxSep;
      }
    }

    // Corner wall pushbox collision: prevent fighters from overlapping when pushed into corner
    const dist = this.fighterP2.x - this.fighterP1.x;
    const minSeparation = 72;
    if (Math.abs(dist) < minSeparation) {
      if (this.fighterP1.x <= minAllowedX + 2) {
        this.fighterP2.x = minAllowedX + minSeparation;
      } else if (this.fighterP2.x >= maxAllowedX - 2) {
        this.fighterP1.x = maxAllowedX - minSeparation;
      } else {
        const overlap = minSeparation - Math.abs(dist);
        const sign = dist >= 0 ? 1 : -1;
        this.fighterP1.x -= sign * (overlap * 0.5);
        this.fighterP2.x += sign * (overlap * 0.5);
      }
    }
  }

  private handleKnockout(winner: PlayerId): void {
    if (this.gameState === 'ROUND_OVER' || this.gameState === 'MATCH_OVER') return;
    this.gameState = 'ROUND_OVER';
    this.koSlowMoTimer = 0.9;
    soundManager.playKOGong();

    const isP1 = winner === 'P1';
    const winningFighter = isP1 ? this.fighterP1 : this.fighterP2;
    const defeatedFighter = isP1 ? this.fighterP2 : this.fighterP1;
    this.vfx.spawnDirectionalSlashSpark(
      defeatedFighter.x,
      defeatedFighter.y - 95,
      winningFighter.facing,
      winningFighter.appearance.accentColor || '#ffd700',
      135,
      -0.44 * winningFighter.facing
    );
    const isPerfect = winningFighter.currentHealth >= winningFighter.maxHealth;
    const winnerName = winningFighter.name.toUpperCase();
    const winningMove = winningFighter.currentAttackType;
    const isProjectileFinisher = winningMove === 'BLUE_WAVE' || winningMove === 'DARK_ORB' ||
      winningMove === 'CRIMSON_FIREBALL' || winningMove === 'SHADOW_SHURIKEN';
    const isExecution = Boolean(winningMove) && !isProjectileFinisher &&
      Math.abs(winningFighter.x - defeatedFighter.x) <= 320;
    if (isExecution) {
      const direction = winningFighter.facing;
      const stagedX = Math.max(
        winningFighter.minX + 80,
        Math.min(winningFighter.maxX - 80, winningFighter.x)
      );
      winningFighter.x = stagedX;
      winningFighter.jumpOffsetY = 0;
      winningFighter.isGrounded = true;
      defeatedFighter.x = Math.max(
        defeatedFighter.minX,
        Math.min(defeatedFighter.maxX, stagedX + direction * 110)
      );
      defeatedFighter.jumpOffsetY = 0;
      defeatedFighter.vy = 0;
      defeatedFighter.isGrounded = true;
      defeatedFighter.facing = direction === 1 ? -1 : 1;
    }
    const isDecidingMatchRound = (this.matchState.p1RoundsWon + (isP1 ? 1 : 0) >= GAME_CONFIG.MATCH.ROUNDS_TO_WIN) ||
                                (this.matchState.p2RoundsWon + (!isP1 ? 1 : 0) >= GAME_CONFIG.MATCH.ROUNDS_TO_WIN);
    const roundAnnouncement = isExecution
      ? 'FINISHER!'
      : isPerfect
        ? `PERFECT! ${winnerName} WINS ROUND`
        : `K.O.! ${winnerName} WINS ROUND`;

    if (isExecution) {
      this.vfx.spawnFinisherExplosion(
        defeatedFighter.x,
        defeatedFighter.y - 80,
        winningFighter.appearance.accentColor || '#ffd700',
        'FINISHER!'
      );
      this.addScreenShake(25, 0.65);
      this.vfx.triggerScreenFlash('#fff0d2', 0.72);
      this.finisherAnnouncementTimer = 1.15;
      this.finisherVignetteTimer = 1.15;
      this.finisherWinnerName = winnerName;
    } else if (isDecidingMatchRound || winningFighter.isCinematic) {
      // Phase 8: Cinematic Finisher Explosion & Dynamic Shockwave Cascade
      this.vfx.spawnFinisherExplosion(
        defeatedFighter.x,
        defeatedFighter.y - 80,
        winningFighter.appearance.accentColor || '#ffd700',
        winningFighter.isCinematic ? 'CINEMATIC FINISHER' : 'DECISIVE K.O.'
      );
      this.addScreenShake(26, 0.75);
    } else {
      this.addScreenShake(18, 0.45);
      this.vfx.triggerScreenFlash('#ffffff', 0.65);
    }

    if (isP1) {
      this.matchState.p1RoundsWon++;
      this.matchState.announcement = roundAnnouncement;
      if (isExecution) this.fighterP1.playFinisher();
      else this.fighterP1.playVictory();
      this.fighterP2.playDefeat();
    } else {
      this.matchState.p2RoundsWon++;
      this.matchState.announcement = roundAnnouncement;
      if (isExecution) this.fighterP2.playFinisher();
      else this.fighterP2.playVictory();
      this.fighterP1.playDefeat();
    }

    if (!isExecution) this.finisherAnnouncementTimer = 0;
    this.roundTransitionTimer = isExecution ? 3.2 : 2.4;
    this.callbacks.onGameStateChange(this.gameState);
    this.callbacks.onMatchStateUpdate({ ...this.matchState });
  }

  private handleTimeOut(): void {
    this.gameState = 'ROUND_OVER';
    soundManager.playKOGong();

    if (this.fighterP1.currentHealth > this.fighterP2.currentHealth) {
      this.matchState.p1RoundsWon++;
      this.matchState.announcement = `TIME UP! ${this.fighterP1.name.toUpperCase()} WINS`;
      this.fighterP1.playVictory();
      this.fighterP2.playDefeat();
    } else if (this.fighterP2.currentHealth > this.fighterP1.currentHealth) {
      this.matchState.p2RoundsWon++;
      this.matchState.announcement = `TIME UP! ${this.fighterP2.name.toUpperCase()} WINS`;
      this.fighterP2.playVictory();
      this.fighterP1.playDefeat();
    } else {
      this.matchState.announcement = 'TIME UP! DRAW ROUND';
    }

    this.roundTransitionTimer = 2.4;
    this.callbacks.onGameStateChange(this.gameState);
    this.callbacks.onMatchStateUpdate({ ...this.matchState });
  }

  private render(): void {
    const width = this.canvas.width / this.renderDpr;
    const height = this.canvas.height / this.renderDpr;

    this.ctx.clearRect(0, 0, width, height);

    // Centralized 10-layer rendering execution
    this.renderer2D.render(
      width,
      height,
      this.arena,
      this.fighterP1,
      this.fighterP2,
      this.projectiles,
      this.vfx,
      this.settings.showHitboxes
    );
  }

  public toggleHitboxes(): boolean {
    this.settings.showHitboxes = !this.settings.showHitboxes;
    return this.settings.showHitboxes;
  }

  public setStage(stageId: StageId): void {
    this.arena.setStage(stageId);
    soundManager.playStageMusic(stageId);
    soundManager.playStageAmbience(stageId);
  }

  public restartMatch(): void {
    this.matchState = {
      round: 1,
      timeRemaining: GAME_CONFIG.MATCH.ROUND_DURATION,
      p1RoundsWon: 0,
      p2RoundsWon: 0,
      winner: null,
      announcement: 'ROUND 1',
    };
    this.startRoundIntro(1);
  }

  public pauseGame(): void {
    if (this.gameState === 'FIGHTING' || this.gameState === 'INTRO') {
      this.gameState = 'PAUSED';
      this.callbacks.onGameStateChange('PAUSED');
    }
  }

  public resumeGame(): void {
    if (this.gameState === 'PAUSED') {
      this.gameState = 'FIGHTING';
      this.callbacks.onGameStateChange('FIGHTING');
    }
  }

  public setP2AI(enabled: boolean, difficulty?: AIDifficulty): void {
    this.isP2AI = enabled;
    if (difficulty) {
      this.aiController.difficulty = difficulty;
    }
  }

  public dispose(): void {
    soundManager.stopBGM();
    soundManager.stopStageAmbience();
    this.unsubs.forEach((unsub) => unsub());
    this.unsubs = [];

    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    window.removeEventListener('resize', this.handleResize);
    this.inputManager.detach();

    if (this.canvas && this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
  }
}
