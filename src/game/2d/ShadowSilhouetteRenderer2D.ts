// src/game/2d/ShadowSilhouetteRenderer2D.ts
// 60FPS MATURE ARTICULATED SHADOW FIGHT 2 SILHOUETTE RENDERER

import { FightingStyleId } from '../../types';
import { FighterId } from '../characters/RosterConfig';
import {
  DEFAULT_POSE,
  FighterRenderTelemetry,
  Pose,
  SlashArcVisual,
  computeTargetPose,
  lerp,
  lerpPose,
} from './ShadowPoseCatalog';

export type { FighterRenderTelemetry } from './ShadowPoseCatalog';

interface RibbonNode {
  x: number;
  y: number;
}

interface AfterImage {
  x: number;
  y: number;
  facing: 1 | -1;
  pose: Pose;
  alpha: number;
}

interface FighterRigRuntime {
  pose: Pose;
  ribbon1: RibbonNode[];
  ribbon2: RibbonNode[];
  sash1: RibbonNode[];
  sash2: RibbonNode[];
  afterImages: AfterImage[];
  afterImageTimer: number;
  lastTimestamp: number;
  pinnedStanceWorldX: number | null;
  pinnedLeg: 'F' | 'B' | null;
}

interface LegJoints {
  hx: number;
  hy: number;
  kx: number;
  ky: number;
  fx: number;
  fy: number;
  shinA: number;
}

interface ArmJoints {
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  hx: number;
  hy: number;
  foreA: number;
}

interface ResolvedSkeleton {
  hipX: number;
  hipY: number;
  shoulderX: number;
  shoulderY: number;
  headX: number;
  headY: number;
  torsoWidth: number;
  swapArmsDepth: boolean;
  swapLegsDepth: boolean;
  isFloorConstrained: boolean;
  isDowned: boolean;
  legB: LegJoints;
  legF: LegJoints;
  armB: ArmJoints;
  armF: ArmJoints;
}

interface FighterRimPalette {
  primaryRim: string;
  secondaryRim: string;
  bladeGlint: string;
  eyeGlint: string;
}

// 7.8-head adult martial artist proportions (~254px standing height)
const TORSO_LEN = 78;
const UPPER_ARM_LEN = 44;
const FORE_ARM_LEN = 42;
const THIGH_LEN = 64;
const SHIN_LEN = 64;
const SOLE_MARGIN = 4.2;

const HAKAMA_FIGHTERS: ReadonlySet<FighterId> = new Set([
  'RONIN',
  'KAI',
  'RYUZEN',
  'AETHER',
  'ECLIPSE',
  'PHANTOM',
  'REAPER',
  'ZENITH',
]);

const ARMORED_FIGHTERS: ReadonlySet<FighterId> = new Set([
  'RONIN',
  'ECLIPSE',
  'TITAN',
  'TERRA',
  'RYUZEN',
  'FROST',
]);

const HEAD_RIBBON_FIGHTERS: ReadonlySet<FighterId> = new Set([
  'KAI',
  'SHADOW',
  'RYUZEN',
  'VIPER',
  'NOVA',
  'BLAZE',
]);

const WAIST_SASH_FIGHTERS: ReadonlySet<FighterId> = new Set([
  'KAI',
  'SHADOW',
  'RONIN',
  'RYUZEN',
  'AETHER',
  'PHANTOM',
  'ZENITH',
  'FROST',
  'BLAZE',
]);

const SCABBARD_FIGHTERS: ReadonlySet<FighterId> = new Set(['RONIN', 'SHADOW', 'PHANTOM']);
const ALWAYS_WEAPON_FIGHTERS: ReadonlySet<FighterId> = new Set(['RONIN', 'SHADOW', 'REAPER', 'ECLIPSE']);
const ATTACK_WEAPON_FIGHTERS: ReadonlySet<FighterId> = new Set(['PHANTOM', 'VIPER', 'AETHER']);

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);

function getFighterRimPalette(fighterId: FighterId, isP1: boolean): FighterRimPalette {
  const secondaryRim = isP1 ? '#ffbd73' : '#e07b67';
  const bladeGlint = '#eef4ff';
  const eyeGlint = 'rgba(245, 215, 165, 0.48)';

  let primaryRim: string;
  switch (fighterId) {
    case 'KAI':
      primaryRim = isP1 ? '#e8a84c' : '#cf584e';
      break;
    case 'SHADOW':
      primaryRim = isP1 ? '#d98d54' : '#b85c68';
      break;
    case 'BLAZE':
      primaryRim = '#eb7e42';
      break;
    case 'FROST':
      primaryRim = '#7daec7';
      break;
    case 'VOLT':
      primaryRim = '#d9bc5b';
      break;
    case 'TERRA':
      primaryRim = '#b88c6c';
      break;
    case 'TITAN':
      primaryRim = '#d98448';
      break;
    case 'PHANTOM':
      primaryRim = '#8d7bb8';
      break;
    case 'REAPER':
      primaryRim = '#9a709e';
      break;
    case 'RONIN':
      primaryRim = '#c9a66b';
      break;
    case 'RYUZEN':
      primaryRim = '#d95f4e';
      break;
    case 'VIPER':
      primaryRim = '#6da882';
      break;
    case 'NOVA':
      primaryRim = '#c96b88';
      break;
    case 'AETHER':
      primaryRim = '#e0b85c';
      break;
    case 'ECLIPSE':
      primaryRim = '#7b84b8';
      break;
    case 'ZENITH':
      primaryRim = '#f0a83a';
      break;
    default:
      primaryRim = isP1 ? '#f0a83a' : '#cf544a';
      break;
  }

  return { primaryRim, secondaryRim, bladeGlint, eyeGlint };
}

function getWeaponDrawAmount(tel: FighterRenderTelemetry, pose: Pose): number {
  const downed =
    tel.state === 'KNOCKDOWN' ||
    tel.state === 'DEFEAT' ||
    tel.state === 'THROWN' ||
    tel.hitReaction === 'KNOCKDOWN' ||
    tel.hitReaction === 'THROWN';

  if (downed) return 0;
  if (ALWAYS_WEAPON_FIGHTERS.has(tel.fighterId)) {
    return Math.max(pose.swordDrawn, 1);
  }
  if (ATTACK_WEAPON_FIGHTERS.has(tel.fighterId)) {
    return pose.swordDrawn > 0.15 ? pose.swordDrawn : 0;
  }
  return 0;
}

/**
 * 2-bone analytical leg IK keeping thigh/shin lengths exact while bending the knee naturally forward.
 */
function solveTwoBoneLegIK(hx: number, hy: number, tx: number, ty: number): LegJoints {
  const dx = tx - hx;
  const dy = ty - hy;
  const d = clamp(Math.hypot(dx, dy), 18, THIGH_LEN + SHIN_LEN - 1.5);
  const baseA = Math.atan2(-dx, dy);
  const cosAlpha = clamp((THIGH_LEN * THIGH_LEN + d * d - SHIN_LEN * SHIN_LEN) / (2 * THIGH_LEN * d), -1, 1);
  const thighA = baseA - Math.acos(cosAlpha);
  const cosBeta = clamp((THIGH_LEN * THIGH_LEN + SHIN_LEN * SHIN_LEN - d * d) / (2 * THIGH_LEN * SHIN_LEN), -1, 1);
  const kneeBend = Math.PI - Math.acos(cosBeta);
  const kx = hx - Math.sin(thighA) * THIGH_LEN;
  const ky = hy + Math.cos(thighA) * THIGH_LEN;
  const shinA = thighA + kneeBend;
  return { hx, hy, kx, ky, fx: kx - Math.sin(shinA) * SHIN_LEN, fy: ky + Math.cos(shinA) * SHIN_LEN, shinA };
}

function computeLegFromAngles(hx: number, hy: number, thighA: number, kneeBend: number): LegJoints {
  const kx = hx - Math.sin(thighA) * THIGH_LEN;
  const ky = hy + Math.cos(thighA) * THIGH_LEN;
  const shinA = thighA + Math.max(0.02, kneeBend);
  return { hx, hy, kx, ky, fx: kx - Math.sin(shinA) * SHIN_LEN, fy: ky + Math.cos(shinA) * SHIN_LEN, shinA };
}

function computeArmFromAngles(sx: number, sy: number, shA: number, elBend: number): ArmJoints {
  const ex = sx - Math.sin(shA) * UPPER_ARM_LEN;
  const ey = sy + Math.cos(shA) * UPPER_ARM_LEN;
  const foreA = shA + elBend;
  return { sx, sy, ex, ey, hx: ex - Math.sin(foreA) * FORE_ARM_LEN, hy: ey + Math.cos(foreA) * FORE_ARM_LEN, foreA };
}

export class ShadowSilhouetteRenderer2D {
  private static rigs: Map<string, FighterRigRuntime> = new Map();

  private static getOrCreateRig(key: string, x: number, y: number): FighterRigRuntime {
    let rig = this.rigs.get(key);
    if (!rig) {
      const makeHeadRibbon = (): RibbonNode[] => Array.from({ length: 6 }, (_, i) => ({ x: x - i * 13, y: y - 238 }));
      const makeSashRibbon = (): RibbonNode[] => Array.from({ length: 5 }, (_, i) => ({ x: x - i * 8, y: y - 122 + i * 11 }));
      rig = {
        pose: { ...DEFAULT_POSE },
        ribbon1: makeHeadRibbon(),
        ribbon2: makeHeadRibbon(),
        sash1: makeSashRibbon(),
        sash2: makeSashRibbon(),
        afterImages: [],
        afterImageTimer: 0,
        lastTimestamp: performance.now(),
        pinnedStanceWorldX: null,
        pinnedLeg: null,
      };
      this.rigs.set(key, rig);
    }
    return rig;
  }

  /** Renders grounded shadow ellipse directly beneath fighter feet. */
  public static renderShadow(
    ctx: CanvasRenderingContext2D,
    worldX: number,
    groundY: number,
    jumpOffsetY: number
  ): void {
    const jumpHeight = Math.max(0, -jumpOffsetY);
    const shadowScale = Math.max(0.35, 1.0 - jumpHeight / 500);
    const shadowAlpha = Math.max(0.22, 0.72 - jumpHeight / 600);
    ctx.save();
    ctx.translate(worldX, groundY);
    ctx.fillStyle = `rgba(6, 4, 12, ${shadowAlpha})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 68 * shadowScale, 16 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private static isAirborneOrDownedState(tel: FighterRenderTelemetry): boolean {
    if (!tel.isGrounded) return true;
    if (
      tel.state === 'JUMP' ||
      tel.state === 'FALL' ||
      tel.state === 'KNOCKDOWN' ||
      tel.state === 'DEFEAT' ||
      tel.state === 'THROWN'
    ) {
      return true;
    }
    if (tel.hitReaction === 'LAUNCH_UP' || tel.hitReaction === 'KNOCKDOWN' || tel.hitReaction === 'THROWN') {
      return true;
    }
    return (
      tel.currentAttackType === 'FLYING_KICK' ||
      tel.currentAttackType === 'FLYING_KNEE' ||
      tel.currentAttackType === 'JUMP_PUNCH' ||
      tel.currentAttackType === 'JUMP_KICK' ||
      tel.currentAttackType === 'SKY_BREAKER'
    );
  }

  /** Resolves torso/shoulder/hip yaw twist and grounds/pins stance feet at y <= 0. */
  private static resolveSkeleton(
    pose: Pose,
    tel: FighterRenderTelemetry,
    rig: FighterRigRuntime | null,
    scaleMult: number
  ): ResolvedSkeleton {
    const yaw = clamp(pose.torsoYaw ?? 0, -1, 1);
    const twist = clamp(pose.shoulderTwist ?? yaw, -1, 1);
    const hipTwist = clamp(pose.hipTwist ?? yaw * 0.7, -1, 1);
    const perpX = Math.cos(pose.torsoAngle);
    const perpY = Math.sin(pose.torsoAngle);

    const hipX = pose.hipX;
    let hipY = pose.hipY;
    let shoulderX = hipX + Math.sin(pose.torsoAngle) * TORSO_LEN;
    let shoulderY = hipY - Math.cos(pose.torsoAngle) * TORSO_LEN;
    let headX = shoulderX + Math.sin(pose.torsoAngle + pose.headAngle) * 26.5;
    let headY = shoulderY - Math.cos(pose.torsoAngle + pose.headAngle) * 26.5;

    let legB = computeLegFromAngles(hipX + perpX * (hipTwist * 6), hipY + perpY * (hipTwist * 6), pose.thighB, pose.kneeB);
    let legF = computeLegFromAngles(hipX - perpX * (hipTwist * 6), hipY - perpY * (hipTwist * 6), pose.thighF, pose.kneeF);

    const isFloorConstrained = !this.isAirborneOrDownedState(tel);
    const isDowned = tel.state === 'KNOCKDOWN' || tel.state === 'DEFEAT';

    if (isFloorConstrained) {
      const snapY = -(Math.max(legB.fy, legF.fy) + SOLE_MARGIN);
      hipY += snapY;
      shoulderY += snapY;
      headY += snapY;
      legB = { ...legB, hy: legB.hy + snapY, ky: legB.ky + snapY, fy: legB.fy + snapY };
      legF = { ...legF, hy: legF.hy + snapY, ky: legF.ky + snapY, fy: legF.fy + snapY };

      if (rig) {
        const lowerLeg: 'F' | 'B' = legB.fy >= legF.fy ? 'B' : 'F';
        const stationary =
          Math.abs(tel.vx) < 16 &&
          (tel.state === 'IDLE' ||
            tel.state === 'BLOCK' ||
            tel.state === 'PARRY' ||
            tel.state === 'COUNTER' ||
            tel.state === 'CHARGING' ||
            tel.state === 'CLINCH');
        if (stationary) {
          rig.pinnedLeg = lowerLeg;
          rig.pinnedStanceWorldX = tel.x + tel.facing * scaleMult * (lowerLeg === 'B' ? legB.fx : legF.fx);
        } else if (tel.state === 'ATTACKING' && Math.abs(tel.vx) < 25 && rig.pinnedStanceWorldX !== null && rig.pinnedLeg) {
          const targetLocalX = (rig.pinnedStanceWorldX - tel.x) / (tel.facing * scaleMult);
          const legToPin = rig.pinnedLeg === 'B' ? legB : legF;
          const otherLeg = rig.pinnedLeg === 'B' ? legF : legB;
          if (legToPin.fy >= otherLeg.fy - 6 && Math.abs(targetLocalX - legToPin.hx) < 96) {
            const solved = solveTwoBoneLegIK(legToPin.hx, legToPin.hy, targetLocalX, -SOLE_MARGIN);
            if (rig.pinnedLeg === 'B') legB = solved;
            else legF = solved;
          } else {
            rig.pinnedStanceWorldX = null;
          }
        } else if (Math.abs(tel.vx) >= 16) {
          rig.pinnedStanceWorldX = null;
          rig.pinnedLeg = null;
        }
      }

      if (legB.fy > -SOLE_MARGIN) legB = solveTwoBoneLegIK(legB.hx, legB.hy, legB.fx, -SOLE_MARGIN);
      if (legF.fy > -SOLE_MARGIN) legF = solveTwoBoneLegIK(legF.hx, legF.hy, legF.fx, -SOLE_MARGIN);
    } else if (isDowned) {
      const maxDownY = Math.max(hipY + 12, shoulderY + 14, headY + 17, legB.fy + 4, legF.fy + 4);
      if (maxDownY > 0) {
        hipY -= maxDownY;
        shoulderY -= maxDownY;
        headY -= maxDownY;
        legB = { ...legB, hy: legB.hy - maxDownY, ky: legB.ky - maxDownY, fy: legB.fy - maxDownY };
        legF = { ...legF, hy: legF.hy - maxDownY, ky: legF.ky - maxDownY, fy: legF.fy - maxDownY };
      }
    }

    const armB = computeArmFromAngles(shoulderX + perpX * (twist * 10), shoulderY + perpY * (twist * 10), pose.shoulderB, pose.elbowB);
    const armF = computeArmFromAngles(shoulderX - perpX * (twist * 10), shoulderY - perpY * (twist * 10), pose.shoulderF, pose.elbowF);

    return {
      hipX,
      hipY,
      shoulderX,
      shoulderY,
      headX,
      headY,
      torsoWidth: lerp(24.5, 15.0, Math.abs(yaw) * 0.72),
      swapArmsDepth: twist > 0.32,
      swapLegsDepth: hipTwist > 0.45,
      isFloorConstrained,
      isDowned,
      legB,
      legF,
      armB,
      armF,
    };
  }

  /**
   * Renders a mature Shadow Fight 2 matte-obsidian martial artist silhouette with razor-thin
   * directional sunset backlight rim, sculpted anatomy & apparel, and crisp weapon silhouettes.
   */
  public static renderFighter(ctx: CanvasRenderingContext2D, tel: FighterRenderTelemetry): void {
    const rig = this.getOrCreateRig(`${tel.id}`, tel.x, tel.y);
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, tel.dt || (now - rig.lastTimestamp) / 1000));
    rig.lastTimestamp = now;

    const { pose: targetPose, blendRate, slashArc } = computeTargetPose(tel);
    rig.pose = lerpPose(rig.pose, targetPose, 1 - Math.exp(-blendRate * dt));

    const isP1 = tel.id === 'P1';
    const palette = getFighterRimPalette(tel.fighterId, isP1);
    const scaleMult =
      tel.fighterId === 'TITAN'
        ? 1.12
        : tel.fighterId === 'TERRA'
          ? 1.07
          : tel.fighterId === 'VIPER' || tel.fighterId === 'FROST' || tel.fighterId === 'NOVA'
            ? 0.96
            : 1.0;

    const shouldSpawnAfterImage =
      tel.state === 'RUN' ||
      tel.state === 'DASH_FWD' ||
      tel.state === 'DASH_BWD' ||
      tel.currentAttackType === 'FLASH_DASH' ||
      tel.currentAttackType === 'PHANTOM_DASH' ||
      tel.currentAttackType === 'ROUNDHOUSE' ||
      tel.currentAttackType === 'SPINNING_HEEL_KICK';

    if (shouldSpawnAfterImage) {
      rig.afterImageTimer += dt;
      if (rig.afterImageTimer >= 0.045) {
        rig.afterImageTimer = 0;
        rig.afterImages.push({ x: tel.x, y: tel.y, facing: tel.facing, pose: { ...rig.pose }, alpha: 0.30 });
      }
    }
    for (let i = rig.afterImages.length - 1; i >= 0; i--) {
      rig.afterImages[i].alpha -= dt * 2.5;
      if (rig.afterImages[i].alpha <= 0) rig.afterImages.splice(i, 1);
    }

    // Ink-smoke after-images (zero neon ghosts)
    for (const img of rig.afterImages) {
      const ghostSkel = this.resolveSkeleton(img.pose, tel, null, scaleMult);
      const weaponDrawnGhost = getWeaponDrawAmount(tel, img.pose);
      ctx.save();
      ctx.translate(img.x - tel.facing * 1.2, img.y - 1.2);
      ctx.scale(img.facing * scaleMult, scaleMult);
      ctx.globalAlpha = img.alpha * 0.22;
      this.drawSkeletonGeometry(ctx, img.pose, ghostSkel, tel, weaponDrawnGhost, palette.primaryRim, 0, true, false, palette);
      ctx.restore();

      ctx.save();
      ctx.translate(img.x, img.y);
      ctx.scale(img.facing * scaleMult, scaleMult);
      ctx.globalAlpha = img.alpha * 0.50;
      this.drawSkeletonGeometry(ctx, img.pose, ghostSkel, tel, weaponDrawnGhost, '#0c0f18', 0, true, false, palette);
      ctx.restore();
    }

    // Subtle grounded heat-haze ember glow when super meter is full
    if (tel.superMeter >= 100) {
      ctx.save();
      ctx.translate(tel.x, tel.y);
      const auraGrad = ctx.createRadialGradient(0, -75, 14, 0, -75, 95);
      auraGrad.addColorStop(0, isP1 ? 'rgba(240, 168, 58, 0.14)' : 'rgba(207, 84, 74, 0.14)');
      auraGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.ellipse(0, -75, 72, 95, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const p = rig.pose;
    const skel = this.resolveSkeleton(p, tel, rig, scaleMult);
    const weaponDrawn = getWeaponDrawAmount(tel, p);

    // Update dynamic cloth ribbons (headband/scarf & waist obi sash tails)
    const hasHeadRibbon = HEAD_RIBBON_FIGHTERS.has(tel.fighterId);
    const hasWaistSash = WAIST_SASH_FIGHTERS.has(tel.fighterId);

    if (hasHeadRibbon) {
      const headTotalA = p.torsoAngle + p.headAngle;
      const cosH = Math.cos(headTotalA);
      const sinH = Math.sin(headTotalA);
      const ribbon1X = tel.x + tel.facing * scaleMult * (skel.headX + -10 * cosH - -5 * sinH);
      const ribbon1Y = tel.y + scaleMult * (skel.headY + -10 * sinH + -5 * cosH);
      const ribbon2X = tel.x + tel.facing * scaleMult * (skel.headX + -10 * cosH - -1 * sinH);
      const ribbon2Y = tel.y + scaleMult * (skel.headY + -10 * sinH + -1 * cosH);
      this.updateRibbon(rig.ribbon1, ribbon1X, ribbon1Y, tel.facing, tel.vx, tel.animTime, 0, dt, 13, 10);
      this.updateRibbon(rig.ribbon2, ribbon2X, ribbon2Y, tel.facing, tel.vx, tel.animTime, 1.8, dt, 13, 14);
      this.drawRibbon(ctx, rig.ribbon1, palette.primaryRim, 4.4);
      this.drawRibbon(ctx, rig.ribbon2, palette.primaryRim, 3.6);
    }

    if (hasWaistSash) {
      const sashAnchorX = tel.x + tel.facing * scaleMult * (skel.hipX - 4);
      const sashAnchorY = tel.y + scaleMult * (skel.hipY - 4);
      this.updateRibbon(rig.sash1, sashAnchorX - tel.facing * 2, sashAnchorY + 2, tel.facing, tel.vx, tel.animTime, 0.6, dt, 11, 65);
      this.updateRibbon(rig.sash2, sashAnchorX + tel.facing * 2, sashAnchorY + 4, tel.facing, tel.vx, tel.animTime, 2.3, dt, 11, 65);
      // Back sash tail layered behind torso/front leg
      this.drawRibbon(ctx, rig.sash1, palette.primaryRim, 6.0);
    }

    ctx.save();
    ctx.translate(tel.x, tel.y);
    ctx.scale(tel.facing * scaleMult, scaleMult);

    if (tel.isHitFlashing) {
      // Mature Hit-Flash: tight bright impact rim + readable dark charcoal-slate core & interior folds
      ctx.save();
      ctx.translate(-1.8, -1.5);
      ctx.globalAlpha = 0.85;
      ctx.shadowColor = '#ffe4b5';
      ctx.shadowBlur = 4;
      this.drawSkeletonGeometry(ctx, p, skel, tel, weaponDrawn, '#fff4e0', 0.4, true, false, palette);
      ctx.restore();

      this.drawSkeletonGeometry(ctx, p, skel, tel, weaponDrawn, '#171b28', 0, false, true, palette, '#252b3e', 1.35);
    } else {
      // Pass 1: Main Back-Top Directional Sunset Rim (razor-thin 1.0-1.5px, shadowBlur = 0)
      ctx.save();
      ctx.translate(-1.3, -1.25);
      ctx.globalAlpha = 0.40;
      this.drawSkeletonGeometry(ctx, p, skel, tel, weaponDrawn, palette.primaryRim, 0.2, true, false, palette);
      ctx.restore();

      // Pass 2: Subtle Leading-Edge Crown Catchlight
      ctx.save();
      ctx.translate(0.95, -1.15);
      ctx.globalAlpha = 0.16;
      this.drawSkeletonGeometry(ctx, p, skel, tel, weaponDrawn, palette.secondaryRim, 0, true, false, palette);
      ctx.restore();

      // Pass 3: Core Matte Obsidian Ink Silhouette + Interior Limb/Cloth Edge Separation
      this.drawSkeletonGeometry(ctx, p, skel, tel, weaponDrawn, '#050508', 0, false, true, palette, '#12151f', 1.5);
    }

    ctx.restore();

    // Front obi waist sash tail draped cleanly at hip
    if (hasWaistSash) {
      this.drawRibbon(ctx, rig.sash2, palette.primaryRim, 5.4);
    }

    // Tapered steel/obsidian slash edge glints in local fighter space
    if (slashArc && slashArc.active && slashArc.alpha > 0.05) {
      ctx.save();
      ctx.translate(tel.x, tel.y);
      ctx.scale(tel.facing * scaleMult, scaleMult);
      this.drawSlashArc(ctx, slashArc, palette);
      ctx.restore();
    }
  }

  private static drawSlashArc(
    ctx: CanvasRenderingContext2D,
    slashArc: SlashArcVisual,
    palette: FighterRimPalette
  ): void {
    const N = 18;
    const peakW = slashArc.isKick ? 6.5 : 8.5;
    const ccw = slashArc.endAngle < slashArc.startAngle;
    let totalDelta = slashArc.endAngle - slashArc.startAngle;
    if (ccw && totalDelta > 0) totalDelta -= Math.PI * 2;
    if (!ccw && totalDelta < 0) totalDelta += Math.PI * 2;

    const prof = (t: number): number => Math.pow(Math.sin(clamp(t, 0, 1) * Math.PI), 0.7) * (0.15 + 0.85 * t);

    const buildCrescent = (tStart: number, tEnd: number, outerScale: number, innerScale: number, customInnerOffset?: (t: number) => number) => {
      const outerPts: Array<{ x: number; y: number }> = [];
      const innerPts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const t = lerp(tStart, tEnd, u);
        const a = slashArc.startAngle + totalDelta * t;
        const p = prof(t);
        const rOut = slashArc.radius + peakW * outerScale * p;
        const rIn = customInnerOffset
          ? rOut - customInnerOffset(u)
          : slashArc.radius - peakW * innerScale * p;
        outerPts.push({ x: slashArc.cx + Math.cos(a) * rOut, y: slashArc.cy + Math.sin(a) * rOut });
        innerPts.push({ x: slashArc.cx + Math.cos(a) * rIn, y: slashArc.cy + Math.sin(a) * rIn });
      }
      ctx.beginPath();
      ctx.moveTo(outerPts[0].x, outerPts[0].y);
      for (let i = 1; i < outerPts.length; i++) ctx.lineTo(outerPts[i].x, outerPts[i].y);
      for (let i = innerPts.length - 1; i >= 0; i--) ctx.lineTo(innerPts[i].x, innerPts[i].y);
      ctx.closePath();
      ctx.fill();
    };

    ctx.save();
    ctx.shadowBlur = 0;

    // 1. Muted atmospheric rim outer trail
    ctx.globalAlpha = Math.min(1, slashArc.alpha * 0.36);
    ctx.fillStyle = palette.primaryRim;
    buildCrescent(0, 1, 0.65, 0.35);

    // 2. Trailing obsidian steel wake
    ctx.globalAlpha = Math.min(1, slashArc.alpha * 0.48);
    ctx.fillStyle = '#080a12';
    buildCrescent(0.05, 0.82, 0.50, 0.25);

    // 3. Razor-sharp honed steel edge glint
    ctx.globalAlpha = Math.min(0.92, slashArc.alpha * 0.95);
    ctx.fillStyle = palette.bladeGlint;
    buildCrescent(0.20, 1.0, 0.68, 0, (u) => 1.6 * Math.sin(u * Math.PI));

    ctx.restore();
  }

  private static drawSkeletonGeometry(
    ctx: CanvasRenderingContext2D,
    pose: Pose,
    skel: ResolvedSkeleton,
    tel: FighterRenderTelemetry,
    weaponDrawn: number,
    fillColor: string,
    pad: number,
    isRimPass: boolean,
    drawInternalEdge: boolean,
    palette: FighterRimPalette,
    foldColor = '#12151f',
    foldWidth = 1.5
  ): void {
    const fighterId = tel.fighterId;
    const fightingStyle = tel.fightingStyle;
    const seamColor = tel.isHitFlashing ? '#2c334a' : '#181c2a';

    ctx.fillStyle = fillColor;
    ctx.strokeStyle = fillColor;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawSculptedLimb = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      r1: number,
      midT: number,
      rMidL: number,
      rMidR: number,
      r2: number,
      sep = false
    ) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const R1 = r1 + pad * 0.5;
      const RMidL = rMidL + pad * 0.5;
      const RMidR = rMidR + pad * 0.5;
      const R2 = r2 + pad * 0.5;

      const mx = x1 + dx * midT;
      const my = y1 + dy * midT;

      ctx.beginPath();
      ctx.moveTo(x1 + nx * R1, y1 + ny * R1);
      ctx.quadraticCurveTo(mx + nx * RMidL, my + ny * RMidL, x2 + nx * R2, y2 + ny * R2);
      ctx.arc(x2, y2, R2, Math.atan2(ny, nx), Math.atan2(-ny, -nx), true);
      ctx.quadraticCurveTo(mx - nx * RMidR, my - ny * RMidR, x1 - nx * R1, y1 - ny * R1);
      ctx.arc(x1, y1, R1, Math.atan2(-ny, -nx), Math.atan2(ny, nx), true);
      ctx.closePath();

      if (sep && drawInternalEdge) {
        ctx.save();
        ctx.strokeStyle = foldColor;
        ctx.lineWidth = foldWidth;
        ctx.stroke();
        ctx.restore();
      }
      ctx.fill();
    };

    const isOpenHandFighter =
      fightingStyle === 'KUNG_FU' ||
      fighterId === 'AETHER' ||
      fighterId === 'VIPER' ||
      fighterId === 'PHANTOM' ||
      tel.state === 'PARRY' ||
      tel.currentAttackType === 'BLUE_WAVE' ||
      tel.currentAttackType === 'DARK_ORB';

    const drawRealisticHand = (arm: ArmJoints, sep: boolean) => {
      ctx.save();
      ctx.translate(arm.hx, arm.hy);
      ctx.rotate(arm.foreA);

      if (isOpenHandFighter) {
        ctx.beginPath();
        ctx.moveTo(-4.4 - pad * 0.3, -1);
        ctx.lineTo(-4.8 - pad * 0.3, 6.2);
        ctx.lineTo(-3.2 - pad * 0.2, 15.8 + pad * 0.3);
        ctx.lineTo(1.8 + pad * 0.2, 14.4 + pad * 0.3);
        ctx.lineTo(4.8 + pad * 0.3, 9.5);
        ctx.lineTo(6.4 + pad * 0.3, 8.2);
        ctx.lineTo(5.6 + pad * 0.3, 2.2);
        ctx.lineTo(4.4 + pad * 0.3, -1);
        ctx.closePath();
      } else {
        ctx.beginPath();
        ctx.moveTo(-4.6 - pad * 0.3, -1);
        ctx.lineTo(-5.4 - pad * 0.3, 5.5);
        ctx.lineTo(-4.6 - pad * 0.2, 11.2 + pad * 0.3);
        ctx.lineTo(2.4 + pad * 0.2, 11.8 + pad * 0.3);
        ctx.lineTo(6.4 + pad * 0.3, 7.4);
        ctx.lineTo(5.6 + pad * 0.3, 2.4);
        ctx.lineTo(4.6 + pad * 0.3, -1);
        ctx.closePath();
      }

      if (sep && drawInternalEdge) {
        ctx.save();
        ctx.strokeStyle = foldColor;
        ctx.lineWidth = foldWidth;
        ctx.stroke();
        ctx.restore();
      }
      ctx.fill();

      if (!isRimPass && drawInternalEdge) {
        ctx.strokeStyle = seamColor;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(1.5, 2.5);
        ctx.lineTo(4.6, 5.6);
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawArm = (arm: ArmJoints, isFront: boolean, sep: boolean) => {
      const shDx = arm.ex - arm.sx;
      const shDy = arm.ey - arm.sy;
      const shLen = Math.hypot(shDx, shDy) || 1;
      const upperA = Math.atan2(-shDx, shDy);
      void upperA;
      void shLen;

      // Upper arm with deltoid/bicep swell
      drawSculptedLimb(
        arm.sx,
        arm.sy,
        arm.ex,
        arm.ey,
        isFront ? 11.2 : 10.4,
        0.42,
        isFront ? 10.0 : 9.2,
        isFront ? 10.5 : 9.6,
        isFront ? 7.2 : 6.8,
        sep
      );

      // Forearm with brachioradialis muscle belly tapering cleanly to wrist
      drawSculptedLimb(
        arm.ex,
        arm.ey,
        arm.hx,
        arm.hy,
        isFront ? 8.4 : 7.8,
        0.25,
        isFront ? 8.2 : 7.6,
        isFront ? 7.6 : 7.0,
        isFront ? 5.0 : 4.7,
        sep
      );

      // Subtle kote bracer cuff line on armored/samurai fighters
      if (!isRimPass && drawInternalEdge && ARMORED_FIGHTERS.has(fighterId)) {
        const cx = lerp(arm.ex, arm.hx, 0.65);
        const cy = lerp(arm.ey, arm.hy, 0.65);
        const fdx = arm.hx - arm.ex;
        const fdy = arm.hy - arm.ey;
        const flen = Math.hypot(fdx, fdy) || 1;
        const fnx = -fdy / flen;
        const fny = fdx / flen;
        ctx.save();
        ctx.strokeStyle = seamColor;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx - fnx * 5.6, cy - fny * 5.6);
        ctx.lineTo(cx + fnx * 5.6, cy + fny * 5.6);
        ctx.stroke();
        ctx.restore();
      }

      drawRealisticHand(arm, sep);
    };

    const isHakama = HAKAMA_FIGHTERS.has(fighterId);

    const drawLeg = (leg: LegJoints, isFront: boolean, sep: boolean) => {
      // Draped wide hakama or fitted shinobi thigh + upper-shin drape + bound kyahan shin-wrap
      const tdx = leg.kx - leg.hx;
      const tdy = leg.ky - leg.hy;
      const tlen = Math.hypot(tdx, tdy) || 1;
      const tnx = -tdy / tlen;
      const tny = tdx / tlen;

      const sdx = leg.fx - leg.kx;
      const sdy = leg.fy - leg.ky;
      const slen = Math.hypot(sdx, sdy) || 1;
      const snx = -sdy / slen;
      const sny = sdx / slen;

      const hipR = (isHakama ? 17.5 : 14.5) + pad * 0.5;
      const kneeR = (isHakama ? 16.0 : 10.5) + pad * 0.5;
      const shinMidX = lerp(leg.kx, leg.fx, 0.38);
      const shinMidY = lerp(leg.ky, leg.fy, 0.38);
      const shinMidR = (isHakama ? 12.2 : 8.2) + pad * 0.5;
      const ankleR = 5.0 + pad * 0.5;
      const billowBack = isHakama ? 20.5 : 13.0;

      // Seamless thigh -> knee -> shin polygon
      ctx.beginPath();
      ctx.moveTo(leg.hx + tnx * hipR, leg.hy + tny * hipR);
      ctx.quadraticCurveTo(
        lerp(leg.hx, leg.kx, 0.5) + tnx * (hipR * 0.96),
        lerp(leg.hy, leg.ky, 0.5) + tny * (hipR * 0.96),
        leg.kx + snx * (kneeR * 0.82),
        leg.ky + sny * (kneeR * 0.82)
      );
      ctx.quadraticCurveTo(
        shinMidX + snx * shinMidR,
        shinMidY + sny * shinMidR,
        leg.fx + snx * ankleR,
        leg.fy + sny * ankleR
      );
      ctx.arc(leg.fx, leg.fy, ankleR, Math.atan2(sny, snx), Math.atan2(-sny, -snx), true);
      ctx.quadraticCurveTo(
        shinMidX - snx * (shinMidR * 1.05),
        shinMidY - sny * (shinMidR * 1.05),
        leg.kx - tnx * kneeR,
        leg.ky - tny * kneeR
      );
      ctx.quadraticCurveTo(
        lerp(leg.hx, leg.kx, 0.52) - tnx * (billowBack + pad * 0.5),
        lerp(leg.hy, leg.ky, 0.52) - tny * (billowBack + pad * 0.5),
        leg.hx - tnx * hipR,
        leg.hy - tny * hipR
      );
      ctx.closePath();

      if (sep && drawInternalEdge) {
        ctx.save();
        ctx.strokeStyle = foldColor;
        ctx.lineWidth = foldWidth;
        ctx.stroke();
        ctx.restore();
      }
      ctx.fill();

      // Internal hakama pleats & kyahan shin-wrap seam
      if (!isRimPass && drawInternalEdge) {
        ctx.save();
        ctx.strokeStyle = seamColor;
        ctx.lineWidth = 1.1;
        if (isHakama) {
          ctx.beginPath();
          ctx.moveTo(leg.hx - tnx * 4, leg.hy - tny * 4);
          ctx.lineTo(leg.kx - tnx * 5, leg.ky - tny * 5);
          ctx.moveTo(leg.hx + tnx * 3, leg.hy + tny * 3);
          ctx.lineTo(leg.kx + tnx * 2, leg.ky + tny * 2);
          ctx.stroke();
        }
        // Kyahan shin-wrap band at t=0.40 of shin
        const kyX = lerp(leg.kx, leg.fx, 0.40);
        const kyY = lerp(leg.ky, leg.fy, 0.40);
        ctx.beginPath();
        ctx.moveTo(kyX - snx * (shinMidR * 0.92), kyY - sny * (shinMidR * 0.92));
        ctx.lineTo(kyX + snx * (shinMidR * 0.92), kyY + sny * (shinMidR * 0.92));
        ctx.stroke();
        ctx.restore();
      }

      // Natural foot orientation + sculpted heel/instep/toe polygon
      const airFactor = skel.isFloorConstrained ? clamp((-leg.fy - 8) / 14, 0, 1) : 1.0;
      const kickDx = Math.cos(leg.shinA + 0.32);
      const kickDy = Math.sin(leg.shinA + 0.32);
      const fxDir = lerp(1, kickDx, airFactor);
      const fyDir = lerp(0, kickDy, airFactor);
      let footAngle = Math.atan2(fyDir, fxDir);
      if ((skel.isFloorConstrained || skel.isDowned) && airFactor < 0.2) {
        footAngle = 0;
      }

      const footLen = isFront ? 21.5 : 19.5;
      ctx.save();
      ctx.translate(leg.fx, leg.fy);
      ctx.rotate(footAngle);
      ctx.beginPath();
      ctx.moveTo(-4.2 - pad * 0.3, -2.6 - pad * 0.2);
      ctx.lineTo(-6.2 - pad * 0.3, 3.2 + pad * 0.2);
      ctx.lineTo(2.0, 4.2 + pad * 0.3);
      ctx.lineTo(13.5, 4.2 + pad * 0.3);
      ctx.lineTo(footLen + pad * 0.3, 2.2);
      ctx.lineTo(10.5, -1.6 - pad * 0.2);
      ctx.lineTo(3.8, -3.5 - pad * 0.2);
      ctx.closePath();

      if (sep && drawInternalEdge) {
        ctx.save();
        ctx.strokeStyle = foldColor;
        ctx.lineWidth = foldWidth;
        ctx.stroke();
        ctx.restore();
      }
      ctx.fill();
      ctx.restore();
    };

    const backArm = skel.swapArmsDepth ? skel.armF : skel.armB;
    const frontArm = skel.swapArmsDepth ? skel.armB : skel.armF;
    const backLeg = skel.swapLegsDepth ? skel.legF : skel.legB;
    const frontLeg = skel.swapLegsDepth ? skel.legB : skel.legF;

    drawArm(backArm, false, false);
    drawLeg(backLeg, false, false);

    // Sleek curved hip saya scabbard (gated strictly to sword fighters)
    if (SCABBARD_FIGHTERS.has(fighterId)) {
      ctx.save();
      ctx.translate(skel.hipX, skel.hipY - 3);
      ctx.rotate(pose.torsoAngle - 0.34);
      ctx.beginPath();
      ctx.moveTo(22 + pad * 0.3, -10.5 - pad * 0.2);
      ctx.quadraticCurveTo(-8, -1.5 - pad * 0.2, -46 - pad * 0.3, 13.5 - pad * 0.2);
      ctx.lineTo(-45.5 - pad * 0.3, 16.5 + pad * 0.2);
      ctx.quadraticCurveTo(-7, 2.8 + pad * 0.2, 23 + pad * 0.3, -5.5 + pad * 0.2);
      ctx.closePath();
      ctx.fill();

      if (!isRimPass && drawInternalEdge) {
        ctx.strokeStyle = seamColor;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(10, -7);
        ctx.lineTo(12, -2);
        ctx.moveTo(5, -5.5);
        ctx.lineTo(7, -0.5);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Sculpted V-Taper Torso, Deltoid Slope, Sode Pauldrons, Gi Collar & Matte Obi Wrap
    ctx.save();
    ctx.translate(skel.hipX, skel.hipY);
    ctx.rotate(pose.torsoAngle);
    const pW = lerp(14.5, 11.2, (24.5 - skel.torsoWidth) / 10) + pad * 0.5;
    const sW = skel.torsoWidth + pad * 0.5;
    ctx.beginPath();
    ctx.moveTo(-pW, 4);
    ctx.quadraticCurveTo(-pW - 2.5, -TORSO_LEN * 0.34, -sW - 2.0, -TORSO_LEN * 0.82);
    ctx.quadraticCurveTo(-sW - 2.5, -TORSO_LEN - 2 - pad * 0.3, -10, -TORSO_LEN - 5 - pad * 0.3);
    ctx.quadraticCurveTo(0, -TORSO_LEN - 8 - pad * 0.3, 10, -TORSO_LEN - 5 - pad * 0.3);
    ctx.quadraticCurveTo(sW + 2.5, -TORSO_LEN - 2 - pad * 0.3, sW + 2.0, -TORSO_LEN * 0.82);
    ctx.quadraticCurveTo(pW + 2.5, -TORSO_LEN * 0.34, pW, 4);
    ctx.quadraticCurveTo(0, 14 + pad * 0.4, -pW, 4);
    ctx.closePath();

    if (drawInternalEdge) {
      ctx.save();
      ctx.strokeStyle = foldColor;
      ctx.lineWidth = foldWidth;
      ctx.stroke();
      ctx.restore();
    }
    ctx.fill();

    // Subtle sode shoulder plates on armored fighters
    if (ARMORED_FIGHTERS.has(fighterId)) {
      ctx.beginPath();
      ctx.moveTo(-sW - 5 - pad * 0.3, -TORSO_LEN + 10);
      ctx.quadraticCurveTo(-sW - 6 - pad * 0.3, -TORSO_LEN - 5, -sW + 5, -TORSO_LEN - 6);
      ctx.lineTo(-sW + 4, -TORSO_LEN + 8);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(sW + 5 + pad * 0.3, -TORSO_LEN + 10);
      ctx.quadraticCurveTo(sW + 6 + pad * 0.3, -TORSO_LEN - 5, sW - 5, -TORSO_LEN - 6);
      ctx.lineTo(sW - 4, -TORSO_LEN + 8);
      ctx.closePath();
      ctx.fill();
    }

    // Subtle interior gi collar/lapel seam & matte obi waist wrap creases
    if (!isRimPass && drawInternalEdge) {
      ctx.strokeStyle = seamColor;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      // Diagonal gi lapel across chest
      ctx.moveTo(-7, -TORSO_LEN - 2);
      ctx.lineTo(6, -TORSO_LEN * 0.44);
      ctx.moveTo(8, -TORSO_LEN - 1);
      ctx.lineTo(-2, -TORSO_LEN * 0.56);
      // Matte obi belt wrap creases at waist
      ctx.moveTo(-pW * 0.92, -6.5);
      ctx.lineTo(pW * 0.92, -3.5);
      ctx.moveTo(-pW * 0.88, -1.5);
      ctx.lineTo(pW * 0.88, 1.0);
      ctx.stroke();
    }
    ctx.restore();

    drawLeg(frontLeg, true, true);

    // Tapered Neck & Trapezius Slope curving seamlessly into jaw/occiput (no capsule tube or step)
    {
      const perpX = Math.cos(pose.torsoAngle);
      const perpY = Math.sin(pose.torsoAngle);
      const headTotalA = pose.torsoAngle + pose.headAngle;
      const hPerpX = Math.cos(headTotalA);
      const hPerpY = Math.sin(headTotalA);
      ctx.beginPath();
      ctx.moveTo(skel.shoulderX - perpX * (15 + pad * 0.3), skel.shoulderY - perpY * 15 + 3);
      ctx.quadraticCurveTo(
        lerp(skel.shoulderX, skel.headX, 0.45) - perpX * 8,
        lerp(skel.shoulderY, skel.headY, 0.45) - perpY * 8,
        skel.headX - hPerpX * (7.2 + pad * 0.3),
        skel.headY - hPerpY * 7.2 + 5
      );
      ctx.lineTo(skel.headX + hPerpX * (6.2 + pad * 0.3), skel.headY + hPerpY * 6.2 + 5);
      ctx.quadraticCurveTo(
        lerp(skel.shoulderX, skel.headX, 0.45) + perpX * 8,
        lerp(skel.shoulderY, skel.headY, 0.45) + perpY * 8,
        skel.shoulderX + perpX * (15 + pad * 0.3),
        skel.shoulderY + perpY * 15 + 3
      );
      ctx.closePath();
      ctx.fill();
    }

    // Sculpted Cranium + Jaw/Chin/Nose Profile + Distinct Headgear (NO circle ball head)
    ctx.save();
    ctx.translate(skel.headX, skel.headY);
    ctx.rotate(pose.torsoAngle + pose.headAngle);
    ctx.beginPath();
    ctx.moveTo(-9.5 - pad * 0.3, 6.0);
    ctx.lineTo(-10.5 - pad * 0.3, -6.0);
    ctx.quadraticCurveTo(-7.0, -14.5 - pad * 0.3, 0, -14.5 - pad * 0.3);
    ctx.quadraticCurveTo(7.5, -13.5 - pad * 0.3, 9.5 + pad * 0.3, -8.5);
    ctx.lineTo(12.2 + pad * 0.3, -1.5); // Nose bridge / tip
    ctx.lineTo(10.4 + pad * 0.3, 1.0);  // Philtrum
    ctx.lineTo(11.0 + pad * 0.3, 3.2);  // Lip / chin ridge
    ctx.lineTo(9.8 + pad * 0.3, 7.8);   // Chin
    ctx.lineTo(-1.5, 9.5 + pad * 0.2);  // Jawline
    ctx.lineTo(-8.0, 10.5 + pad * 0.2); // Occiput base
    ctx.closePath();

    if (drawInternalEdge) {
      ctx.save();
      ctx.strokeStyle = foldColor;
      ctx.lineWidth = foldWidth;
      ctx.stroke();
      ctx.restore();
    }
    ctx.fill();

    // Subtle tiny focused eye glint (never bright laser rectangle visor)
    if (!isRimPass && fighterId !== 'REAPER' && fighterId !== 'RONIN') {
      ctx.save();
      ctx.fillStyle = palette.eyeGlint;
      ctx.beginPath();
      ctx.moveTo(5.2, -5.2);
      ctx.lineTo(8.4, -4.7);
      ctx.lineTo(7.6, -3.7);
      ctx.lineTo(4.9, -4.2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    this.drawHeadgear(ctx, fighterId, fillColor, pad, isRimPass, palette);
    ctx.restore();

    drawArm(frontArm, true, true);

    if (weaponDrawn > 0.15) {
      this.drawWeaponSilhouette(ctx, pose, skel, fighterId, weaponDrawn, fillColor, pad, isRimPass, palette);
    }
  }

  private static drawHeadgear(
    ctx: CanvasRenderingContext2D,
    fighterId: FighterId,
    fillColor: string,
    pad: number,
    isRimPass: boolean,
    palette: FighterRimPalette
  ): void {
    switch (fighterId) {
      case 'KAI': {
        // Sleek swept martial artist hair crest + headband wrap ridge
        ctx.beginPath();
        ctx.moveTo(-10 - pad * 0.3, -6);
        ctx.lineTo(-15 - pad * 0.3, -12);
        ctx.lineTo(-8, -12);
        ctx.lineTo(-10, -19 - pad * 0.3);
        ctx.lineTo(-2, -14.5);
        ctx.lineTo(2, -19.5 - pad * 0.3);
        ctx.lineTo(6, -14);
        ctx.lineTo(11 + pad * 0.2, -13.5);
        ctx.lineTo(9, -8);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'SHADOW': {
        // Sleek shinobi cowl + lower face mask + scarf collar
        ctx.beginPath();
        ctx.moveTo(-12 - pad * 0.3, 12);
        ctx.lineTo(-14 - pad * 0.3, -2);
        ctx.lineTo(-10, -15 - pad * 0.3);
        ctx.lineTo(2, -16 - pad * 0.3);
        ctx.lineTo(10, -10);
        ctx.lineTo(7, -6);
        ctx.lineTo(11.5 + pad * 0.3, 0);
        ctx.lineTo(10.5 + pad * 0.3, 10);
        ctx.lineTo(-12, 13);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'RONIN': {
        // Wide curved traditional samurai kasa conical straw hat
        ctx.beginPath();
        ctx.moveTo(-40 - pad, -4);
        ctx.quadraticCurveTo(-18, -14, 0, -29 - pad);
        ctx.quadraticCurveTo(18, -14, 40 + pad, -4);
        ctx.quadraticCurveTo(0, -10, -40 - pad, -4);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'RYUZEN': {
        // Swept dragon-horn brow crest + wild swept hair mane
        ctx.beginPath();
        ctx.moveTo(4, -12);
        ctx.quadraticCurveTo(12, -22, 18 + pad * 0.4, -27 - pad * 0.4);
        ctx.quadraticCurveTo(8, -18, 8, -10);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-9, -11);
        ctx.lineTo(-20 - pad * 0.4, -20 - pad * 0.3);
        ctx.lineTo(-14, -9);
        ctx.lineTo(-23 - pad * 0.4, -8);
        ctx.lineTo(-10, -1);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'BLAZE': {
        // Wild flame-swept hair + high collar scarf
        ctx.beginPath();
        ctx.moveTo(-10, -9);
        ctx.lineTo(-19 - pad * 0.4, -21 - pad * 0.4);
        ctx.lineTo(-8, -17);
        ctx.lineTo(-9, -27 - pad * 0.4);
        ctx.lineTo(0, -17);
        ctx.lineTo(6, -24 - pad * 0.3);
        ctx.lineTo(9, -11);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-11, 7);
        ctx.lineTo(11, 6);
        ctx.lineTo(9, 13);
        ctx.lineTo(-12, 13);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'FROST': {
        // Aristocratic crystalline ice tiara + high ponytail + sharp collar
        ctx.beginPath();
        ctx.moveTo(-4, -14);
        ctx.lineTo(-1, -24 - pad * 0.4);
        ctx.lineTo(3, -15);
        ctx.lineTo(8, -22 - pad * 0.3);
        ctx.lineTo(10, -10);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-10, -7);
        ctx.quadraticCurveTo(-21, -2, -24 - pad * 0.3, 14);
        ctx.quadraticCurveTo(-16, 8, -10, -1);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'VOLT': {
        // Twin swept angular cybernetic lightning ear-fins
        ctx.beginPath();
        ctx.moveTo(-3, -10);
        ctx.lineTo(-16 - pad * 0.4, -25 - pad * 0.4);
        ctx.lineTo(-8, -13);
        ctx.lineTo(-21 - pad * 0.4, -17);
        ctx.lineTo(-8, -4);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'TERRA': {
        // Angular granite kabuto brow plate + shikoro neck guard
        ctx.beginPath();
        ctx.moveTo(-12 - pad * 0.3, 9);
        ctx.lineTo(-14 - pad * 0.3, -10);
        ctx.lineTo(0, -18 - pad * 0.3);
        ctx.lineTo(12 + pad * 0.3, -13);
        ctx.lineTo(10, -7);
        ctx.lineTo(-9, -6);
        ctx.lineTo(-14, 12);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'TITAN': {
        // Twin forward-curved oni bull horns + heavy jaw guard
        ctx.beginPath();
        ctx.moveTo(3, -13);
        ctx.quadraticCurveTo(14, -22, 18 + pad * 0.5, -31 - pad * 0.5);
        ctx.quadraticCurveTo(9, -20, 8, -10);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-5, -13);
        ctx.quadraticCurveTo(-12, -24, -4, -30 - pad * 0.4);
        ctx.quadraticCurveTo(-2, -20, 0, -13);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'PHANTOM': {
        // Tattered cowl point + pointed oni menpo half-mask
        ctx.beginPath();
        ctx.moveTo(-11, -6);
        ctx.lineTo(-22 - pad * 0.4, -18 - pad * 0.4);
        ctx.lineTo(8, -16 - pad * 0.3);
        ctx.lineTo(10, -9);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(2, 1);
        ctx.lineTo(13 + pad * 0.3, 2);
        ctx.lineTo(10, 10);
        ctx.lineTo(-2, 9);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'REAPER': {
        // Deep draped pointed grim hood
        ctx.beginPath();
        ctx.moveTo(-14 - pad * 0.4, 10);
        ctx.lineTo(-17 - pad * 0.4, -14);
        ctx.lineTo(-6, -24 - pad * 0.5);
        ctx.lineTo(14 + pad * 0.4, -14);
        ctx.lineTo(10, -4);
        ctx.lineTo(-8, -3);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'VIPER': {
        // High swept assassin whip ponytail + sleek mask ridge
        ctx.beginPath();
        ctx.moveTo(-8, -11);
        ctx.quadraticCurveTo(-20, -18, -28 - pad * 0.4, -4);
        ctx.quadraticCurveTo(-18, -8, -9, -6);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'NOVA': {
        // Starlight twin-crest swept high ponytail
        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.lineTo(6, -23 - pad * 0.3);
        ctx.lineTo(9, -12);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-8, -11);
        ctx.quadraticCurveTo(-21, -20, -24 - pad * 0.4, 4);
        ctx.quadraticCurveTo(-15, -8, -9, -5);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'AETHER': {
        // Clean Shaolin crown + subtle thin muted gold sacred ring behind head
        ctx.save();
        ctx.strokeStyle = isRimPass ? fillColor : palette.primaryRim;
        ctx.globalAlpha = isRimPass ? ctx.globalAlpha : 0.68;
        ctx.lineWidth = isRimPass ? 2.2 : 1.3;
        ctx.beginPath();
        ctx.arc(-4, -3, 19 + pad * 0.3, -Math.PI * 0.9, Math.PI * 0.7);
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'ECLIPSE': {
        // Pointed dark knight helm + sharp lunar crescent crest
        ctx.beginPath();
        ctx.moveTo(-12 - pad * 0.3, 8);
        ctx.lineTo(-12 - pad * 0.3, -11);
        ctx.lineTo(0, -21 - pad * 0.4);
        ctx.lineTo(11 + pad * 0.3, -10);
        ctx.lineTo(11, 7);
        ctx.lineTo(7, -5);
        ctx.lineTo(-8, -5);
        ctx.closePath();
        ctx.fill();
        // Lunar crescent crest
        ctx.beginPath();
        ctx.moveTo(3, -18);
        ctx.quadraticCurveTo(15, -24, 13 + pad * 0.4, -32 - pad * 0.4);
        ctx.quadraticCurveTo(9, -22, 0, -17);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'ZENITH': {
        // 3-spire solar crown + thin muted amber solar arc
        ctx.beginPath();
        ctx.moveTo(-6, -13);
        ctx.lineTo(-9, -23 - pad * 0.3);
        ctx.lineTo(-2, -15);
        ctx.lineTo(1, -26 - pad * 0.4);
        ctx.lineTo(4, -14);
        ctx.lineTo(10, -21 - pad * 0.3);
        ctx.lineTo(8, -10);
        ctx.closePath();
        ctx.fill();
        ctx.save();
        ctx.strokeStyle = isRimPass ? fillColor : palette.primaryRim;
        ctx.globalAlpha = isRimPass ? ctx.globalAlpha : 0.72;
        ctx.lineWidth = isRimPass ? 2.2 : 1.3;
        ctx.beginPath();
        ctx.arc(-2, -4, 23 + pad * 0.3, -Math.PI * 0.85, Math.PI * 0.35);
        ctx.stroke();
        ctx.restore();
        break;
      }
    }
  }

  private static drawWeaponSilhouette(
    ctx: CanvasRenderingContext2D,
    pose: Pose,
    skel: ResolvedSkeleton,
    fighterId: FighterId,
    weaponDrawn: number,
    fillColor: string,
    pad: number,
    isRimPass: boolean,
    palette: FighterRimPalette
  ): void {
    const drawKatanaOnArm = (arm: ArmJoints, bladeLen: number, angleOffset: number) => {
      ctx.save();
      ctx.translate(arm.hx, arm.hy);
      ctx.rotate(arm.foreA + pose.swordAngle + angleOffset);
      ctx.fillStyle = fillColor;
      ctx.strokeStyle = fillColor;

      // Tsuka hilt
      ctx.fillRect(-2.0 - pad * 0.2, -16, 4.0 + pad * 0.4, 20);
      // Tsuba handguard
      ctx.fillRect(-7.5 - pad * 0.2, 2.5, 15 + pad * 0.4, 3.0);

      // Curved tapered katana blade ending in sharp kissaki tip
      const len = bladeLen * weaponDrawn;
      ctx.beginPath();
      ctx.moveTo(-2.1 - pad * 0.2, 5);
      ctx.quadraticCurveTo(2.4, len * 0.52, -7.2, len); // sharp kissaki tip
      ctx.quadraticCurveTo(0.2, len * 0.54, 1.8 + pad * 0.2, 5);
      ctx.closePath();
      ctx.fill();

      // Honed 0.9px steel edge glint in core obsidian pass
      if (!isRimPass) {
        ctx.save();
        ctx.strokeStyle = palette.bladeGlint;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(1.8, 7);
        ctx.quadraticCurveTo(2.6, len * 0.53, -7.0, len);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    };

    if (fighterId === 'ECLIPSE') {
      // Colossal Zweihander Greatsword
      ctx.save();
      ctx.translate(skel.armF.hx, skel.armF.hy);
      ctx.rotate(skel.armF.foreA + pose.swordAngle);
      ctx.fillStyle = fillColor;

      const bladeLen = 128 * weaponDrawn;
      // Extended two-handed grip & pommel
      ctx.fillRect(-2.4 - pad * 0.2, -26, 4.8 + pad * 0.4, 30);
      ctx.beginPath();
      ctx.arc(0, -27, 4.2 + pad * 0.2, 0, Math.PI * 2);
      ctx.fill();
      // Flared Gothic crossguard
      ctx.beginPath();
      ctx.moveTo(-16 - pad * 0.3, 1);
      ctx.lineTo(16 + pad * 0.3, 1);
      ctx.lineTo(12 + pad * 0.2, 6);
      ctx.lineTo(-12 - pad * 0.2, 6);
      ctx.closePath();
      ctx.fill();
      // Broad tapered greatsword blade
      ctx.beginPath();
      ctx.moveTo(-6.2 - pad * 0.2, 6);
      ctx.lineTo(-4.8 - pad * 0.2, bladeLen * 0.84);
      ctx.lineTo(0, bladeLen);
      ctx.lineTo(4.8 + pad * 0.2, bladeLen * 0.84);
      ctx.lineTo(6.2 + pad * 0.2, 6);
      ctx.closePath();
      ctx.fill();

      if (!isRimPass) {
        // Central fuller & honed edge glint
        ctx.strokeStyle = '#181c2a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, 10);
        ctx.lineTo(0, bladeLen * 0.78);
        ctx.stroke();

        ctx.strokeStyle = palette.bladeGlint;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(6.0, 7);
        ctx.lineTo(4.8, bladeLen * 0.84);
        ctx.lineTo(0, bladeLen);
        ctx.stroke();
      }
      ctx.restore();
    } else if (fighterId === 'REAPER') {
      // Tapered Scythe shaft + wickedly curved tapered crescent blade
      ctx.save();
      ctx.translate(skel.armF.hx, skel.armF.hy);
      ctx.rotate(skel.armF.foreA + pose.swordAngle);
      ctx.fillStyle = fillColor;

      const shaftLen = 114 * weaponDrawn;
      ctx.beginPath();
      ctx.moveTo(-2.4 - pad * 0.2, -32);
      ctx.lineTo(-1.8 - pad * 0.2, shaftLen);
      ctx.lineTo(1.8 + pad * 0.2, shaftLen);
      ctx.lineTo(2.4 + pad * 0.2, -32);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(-1, shaftLen);
      ctx.quadraticCurveTo(30, shaftLen + 14, 42 + pad * 0.3, shaftLen - 26);
      ctx.quadraticCurveTo(18, shaftLen - 1, -1, shaftLen - 10);
      ctx.closePath();
      ctx.fill();

      if (!isRimPass) {
        ctx.strokeStyle = palette.bladeGlint;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(4, shaftLen - 8);
        ctx.quadraticCurveTo(22, shaftLen + 2, 41, shaftLen - 25);
        ctx.stroke();
      }
      ctx.restore();
    } else if (fighterId === 'AETHER') {
      // Tapered monk staff + hollow ringed khakkhara finial (no solid ball)
      ctx.save();
      ctx.translate(skel.armF.hx, skel.armF.hy);
      ctx.rotate(skel.armF.foreA + pose.swordAngle);
      ctx.fillStyle = fillColor;
      ctx.strokeStyle = fillColor;

      const staffLen = 118 * weaponDrawn;
      ctx.beginPath();
      ctx.moveTo(-2.2 - pad * 0.2, -44);
      ctx.lineTo(-1.8 - pad * 0.2, staffLen);
      ctx.lineTo(1.8 + pad * 0.2, staffLen);
      ctx.lineTo(2.2 + pad * 0.2, -44);
      ctx.closePath();
      ctx.fill();

      ctx.lineWidth = 2.6 + pad * 0.3;
      ctx.beginPath();
      ctx.arc(0, staffLen + 8, 8.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (fighterId === 'VIPER') {
      // Twin tapered Sai / Tanto daggers on both hands
      for (const arm of [skel.armF, skel.armB]) {
        ctx.save();
        ctx.translate(arm.hx, arm.hy);
        ctx.rotate(arm.foreA + pose.swordAngle);
        ctx.fillStyle = fillColor;
        const len = 38 * weaponDrawn;
        ctx.fillRect(-5 - pad * 0.2, 0, 10 + pad * 0.4, 2.6);
        ctx.beginPath();
        ctx.moveTo(-2.4 - pad * 0.2, 2);
        ctx.lineTo(0, len);
        ctx.lineTo(2.4 + pad * 0.2, 2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else if (fighterId === 'RONIN') {
      // Primary Katana on front hand + shorter Wakizashi on back hand
      drawKatanaOnArm(skel.armF, 108, 0);
      drawKatanaOnArm(skel.armB, 72, 0.28);
    } else {
      // SHADOW / PHANTOM katana
      drawKatanaOnArm(skel.armF, 100, 0);
    }
  }

  private static updateRibbon(
    nodes: RibbonNode[],
    anchorX: number,
    anchorY: number,
    facing: 1 | -1,
    vx: number,
    animTime: number,
    phaseOffset: number,
    dt: number,
    segLen: number,
    gravityY: number
  ): void {
    if (Math.hypot(nodes[0].x - anchorX, nodes[0].y - anchorY) > 160) {
      for (let i = 0; i < nodes.length; i++) {
        nodes[i].x = anchorX - facing * i * segLen * 0.7;
        nodes[i].y = anchorY + (gravityY > 25 ? i * segLen * 0.7 : 0);
      }
      return;
    }
    nodes[0].x = anchorX;
    nodes[0].y = anchorY;
    const windX = -facing * 75 - vx * 0.25 + Math.sin(animTime * 6 + phaseOffset) * 24;
    const windY = Math.cos(animTime * 8 + phaseOffset) * 18 + gravityY;

    for (let i = 1; i < nodes.length; i++) {
      const prev = nodes[i - 1];
      const curr = nodes[i];
      curr.x += windX * dt;
      curr.y += windY * dt;
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const dist = Math.hypot(dx, dy) || 1;
      curr.x = prev.x + (dx / dist) * segLen;
      curr.y = prev.y + (dy / dist) * segLen;
    }
  }

  private static drawRibbon(
    ctx: CanvasRenderingContext2D,
    nodes: RibbonNode[],
    rimColor: string,
    baseWidth: number
  ): void {
    if (nodes.length < 3) return;

    const buildTaperedStrip = (offsetX: number, offsetY: number, widthScale: number) => {
      const leftPts: Array<{ x: number; y: number }> = [];
      const rightPts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < nodes.length; i++) {
        const curr = nodes[i];
        const next = nodes[Math.min(nodes.length - 1, i + 1)];
        const prev = nodes[Math.max(0, i - 1)];
        const dx = next.x - prev.x;
        const dy = next.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const t = i / (nodes.length - 1);
        const halfW = lerp(baseWidth * 0.5, 0.45, t) * widthScale;
        leftPts.push({ x: curr.x + offsetX + nx * halfW, y: curr.y + offsetY + ny * halfW });
        rightPts.push({ x: curr.x + offsetX - nx * halfW, y: curr.y + offsetY - ny * halfW });
      }
      ctx.beginPath();
      ctx.moveTo(leftPts[0].x, leftPts[0].y);
      for (let i = 1; i < leftPts.length - 1; i++) {
        const mx = (leftPts[i].x + leftPts[i + 1].x) * 0.5;
        const my = (leftPts[i].y + leftPts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(leftPts[i].x, leftPts[i].y, mx, my);
      }
      const last = leftPts.length - 1;
      ctx.lineTo(leftPts[last].x, leftPts[last].y);
      ctx.lineTo(rightPts[last].x, rightPts[last].y);
      for (let i = last - 1; i > 0; i--) {
        const mx = (rightPts[i].x + rightPts[i - 1].x) * 0.5;
        const my = (rightPts[i].y + rightPts[i - 1].y) * 0.5;
        ctx.quadraticCurveTo(rightPts[i].x, rightPts[i].y, mx, my);
      }
      ctx.lineTo(rightPts[0].x, rightPts[0].y);
      ctx.closePath();
      ctx.fill();
    };

    ctx.save();
    ctx.shadowBlur = 0;

    // Pass 1: Razor-thin backlight rim
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = rimColor;
    buildTaperedStrip(-1.0, -1.0, 1.0);

    // Pass 2: Matte obsidian cloth body
    ctx.globalAlpha = 1.0;
    ctx.fillStyle = '#050508';
    buildTaperedStrip(0, 0, 1.0);

    // Subtle interior cloth fold line
    ctx.strokeStyle = '#181c2a';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(nodes[0].x, nodes[0].y);
    for (let i = 1; i < nodes.length - 1; i++) {
      const mx = (nodes[i].x + nodes[i + 1].x) * 0.5;
      const my = (nodes[i].y + nodes[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(nodes[i].x, nodes[i].y, mx, my);
    }
    ctx.stroke();

    ctx.restore();
  }
}
