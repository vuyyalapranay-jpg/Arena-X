// src/game/2d/ShadowPoseCatalog.ts
// 60FPS ARTICULATED MARTIAL ARTS KEYFRAME POSE ENGINE FOR SHADOW FIGHT 2 SILHOUETTES

import { AttackType, FighterState, FightingStyleId, HitReactionType, PlayerId } from '../../types';
import { FighterId } from '../characters/RosterConfig';

export interface FighterRenderTelemetry {
  id: PlayerId;
  fighterId: FighterId;
  x: number;
  y: number;
  groundY: number;
  facing: 1 | -1;
  vx: number;
  vy: number;
  state: FighterState;
  currentAttackType: AttackType | null;
  attackProgress: number; // 0..1 continuous over attackDuration
  animTime: number;
  superMeter: number;
  isHitFlashing: boolean;
  isGrounded: boolean;
  dt: number;
  fightingStyle?: FightingStyleId;
  hitReaction?: HitReactionType;
}

export interface Pose {
  hipX: number;
  hipY: number;
  torsoAngle: number;
  headAngle: number;
  shoulderF: number;
  elbowF: number;
  shoulderB: number;
  elbowB: number;
  thighF: number;
  kneeF: number;
  thighB: number;
  kneeB: number;
  swordDrawn: number;
  swordAngle: number;
  torsoYaw?: number;
  shoulderTwist?: number;
  hipTwist?: number;
}

export interface SlashArcVisual {
  active: boolean;
  cx: number;
  cy: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  alpha: number;
  isKick: boolean;
}

export const DEFAULT_POSE: Pose = {
  hipX: 0,
  hipY: -122,
  torsoAngle: 0.14,
  headAngle: -0.06,
  shoulderF: -0.84,
  elbowF: -1.52,
  shoulderB: -0.54,
  elbowB: -1.70,
  thighF: -0.44,
  kneeF: 0.52,
  thighB: 0.36,
  kneeB: 0.10,
  swordDrawn: 0,
  swordAngle: -0.55,
  torsoYaw: 0,
  shoulderTwist: 0,
  hipTwist: 0,
};

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - clamp01(t), 3);
}

function easeInOutQuad(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

export function lerpPose(curr: Pose, target: Pose, t: number): Pose {
  return {
    hipX: lerp(curr.hipX, target.hipX, t),
    hipY: lerp(curr.hipY, target.hipY, t),
    torsoAngle: lerp(curr.torsoAngle, target.torsoAngle, t),
    headAngle: lerp(curr.headAngle, target.headAngle, t),
    shoulderF: lerp(curr.shoulderF, target.shoulderF, t),
    elbowF: lerp(curr.elbowF, target.elbowF, t),
    shoulderB: lerp(curr.shoulderB, target.shoulderB, t),
    elbowB: lerp(curr.elbowB, target.elbowB, t),
    thighF: lerp(curr.thighF, target.thighF, t),
    kneeF: lerp(curr.kneeF, target.kneeF, t),
    thighB: lerp(curr.thighB, target.thighB, t),
    kneeB: lerp(curr.kneeB, target.kneeB, t),
    swordDrawn: lerp(curr.swordDrawn, target.swordDrawn, t),
    swordAngle: lerp(curr.swordAngle, target.swordAngle, t),
    torsoYaw: lerp(curr.torsoYaw ?? 0, target.torsoYaw ?? 0, t),
    shoulderTwist: lerp(curr.shoulderTwist ?? 0, target.shoulderTwist ?? 0, t),
    hipTwist: lerp(curr.hipTwist ?? 0, target.hipTwist ?? 0, t),
  };
}

type PosePatch = Partial<Pose>;
type SlashTuple = [number, number, number, number, number, boolean, number?]; // cx, cy, r, start, end, isKick, alphaScale

interface AttackChoreographySpec {
  phases: [number, number, number, number];
  blendRate: number;
  a: PosePatch; // Phase 1: Anticipation
  e: PosePatch; // Phase 2: Execution
  c: PosePatch; // Phase 3: Contact
  f: PosePatch; // Phase 4: Follow-through (Phase 5 recovers to baseIdle)
  arc?: SlashTuple;
}

const mkSpec = (
  a: PosePatch,
  e: PosePatch,
  c: PosePatch,
  f: PosePatch,
  arc?: SlashTuple,
  phases: [number, number, number, number] = [0.20, 0.38, 0.55, 0.76],
  blendRate = 38
): AttackChoreographySpec => ({ phases, blendRate, a, e, c, f, arc });

function sampleFivePhasePose(
  spec: AttackChoreographySpec,
  p: number,
  baseIdle: Pose
): { pose: Pose; blendRate: number; slashArc: SlashArcVisual | null } {
  const [t1, t2, t3, t4] = spec.phases;
  const pA = { ...baseIdle, ...spec.a };
  const pE = { ...baseIdle, ...spec.e };
  const pC = { ...baseIdle, ...spec.c };
  const pF = { ...baseIdle, ...spec.f };

  let pose: Pose;
  if (p < t1) {
    pose = lerpPose(baseIdle, pA, easeInOutQuad(p / Math.max(0.01, t1)));
  } else if (p < t2) {
    pose = lerpPose(pA, pE, easeOutCubic((p - t1) / Math.max(0.01, t2 - t1)));
  } else if (p < t3) {
    pose = lerpPose(pE, pC, easeOutCubic((p - t2) / Math.max(0.01, t3 - t2)));
  } else if (p < t4) {
    pose = lerpPose(pC, pF, easeInOutQuad((p - t3) / Math.max(0.01, t4 - t3)));
  } else {
    pose = lerpPose(pF, baseIdle, easeInOutQuad((p - t4) / Math.max(0.01, 1 - t4)));
  }

  let slashArc: SlashArcVisual | null = null;
  if (spec.arc && p >= t1 && p <= t4) {
    const [cx, cy, radius, startAngle, endAngle, isKick, alphaScale = 0.9] = spec.arc;
    const alpha = Math.sin(((p - t1) / Math.max(0.01, t4 - t1)) * Math.PI) * alphaScale;
    slashArc = { active: true, cx, cy, radius, startAngle, endAngle, alpha, isKick };
  }

  return { pose, blendRate: spec.blendRate, slashArc };
}

const ATTACK_CHOREOGRAPHY: Record<AttackType, AttackChoreographySpec> = {
  // === PUNCHES ===
  JAB: mkSpec(
    { hipX: -4, torsoAngle: 0.08, shoulderF: -0.72, elbowF: -1.75, torsoYaw: -0.18, shoulderTwist: -0.25 },
    { hipX: 8, torsoAngle: 0.22, shoulderF: -1.32, elbowF: -0.55, torsoYaw: -0.35, shoulderTwist: -0.45 },
    { hipX: 16, torsoAngle: 0.26, shoulderF: -1.56, elbowF: -0.05, shoulderB: -0.92, elbowB: -1.95, thighF: -0.52, kneeF: 0.56, torsoYaw: -0.42, shoulderTwist: -0.60 },
    { hipX: 12, torsoAngle: 0.20, shoulderF: -1.40, elbowF: -0.42, shoulderTwist: -0.35 },
    [36, -191, 68, -0.42, 0.28, false, 0.78], [0.16, 0.30, 0.46, 0.68], 42
  ),
  CROSS: mkSpec(
    { hipX: -8, torsoAngle: 0.04, shoulderB: -0.35, elbowB: -1.85, shoulderF: -1.05, elbowF: -1.72, torsoYaw: -0.35, shoulderTwist: -0.55, hipTwist: -0.40 },
    { hipX: 12, torsoAngle: 0.28, shoulderB: -1.25, elbowB: -0.65, shoulderF: -0.82, elbowF: -1.92, torsoYaw: 0.25, shoulderTwist: 0.50, hipTwist: 0.35 },
    { hipX: 24, torsoAngle: 0.38, shoulderB: -1.58, elbowB: -0.04, shoulderF: -0.78, elbowF: -1.98, thighF: -0.58, kneeF: 0.68, thighB: 0.52, kneeB: 0.14, torsoYaw: 0.62, shoulderTwist: 0.90, hipTwist: 0.68 },
    { hipX: 20, torsoAngle: 0.34, shoulderB: -1.48, elbowB: -0.22, torsoYaw: 0.50, shoulderTwist: 0.72 },
    [40, -187, 84, -0.50, 0.36, false, 0.92], [0.20, 0.36, 0.54, 0.76], 38
  ),
  LEFT_HOOK: mkSpec(
    { hipX: -6, hipY: -117, torsoAngle: 0.16, shoulderF: -0.62, elbowF: -1.58, torsoYaw: -0.45, shoulderTwist: -0.65 },
    { hipX: 10, hipY: -119, torsoAngle: 0.26, shoulderF: -1.42, elbowF: -1.25, torsoYaw: 0.10, shoulderTwist: -0.10 },
    { hipX: 16, hipY: -119, torsoAngle: 0.30, shoulderF: -1.52, elbowF: -1.12, shoulderB: -0.98, elbowB: -1.98, torsoYaw: 0.52, shoulderTwist: 0.55, hipTwist: 0.45 },
    { hipX: 14, torsoAngle: 0.24, shoulderF: -1.22, elbowF: -1.45, torsoYaw: 0.72, shoulderTwist: 0.75 },
    [34, -189, 78, 0.85, -0.65, false, 0.90], [0.22, 0.38, 0.54, 0.76], 38
  ),
  RIGHT_HOOK: mkSpec(
    { hipX: -8, hipY: -117, torsoAngle: 0.12, shoulderB: -0.28, elbowB: -1.60, torsoYaw: -0.55, shoulderTwist: -0.75, hipTwist: -0.50 },
    { hipX: 12, hipY: -119, torsoAngle: 0.28, shoulderB: -1.38, elbowB: -1.22, torsoYaw: 0.20, shoulderTwist: 0.45 },
    { hipX: 20, hipY: -119, torsoAngle: 0.34, shoulderB: -1.52, elbowB: -1.08, shoulderF: -0.92, elbowF: -1.96, thighF: -0.56, kneeF: 0.66, torsoYaw: 0.76, shoulderTwist: 0.92, hipTwist: 0.70 },
    { hipX: 16, torsoAngle: 0.28, shoulderB: -1.24, elbowB: -1.40, torsoYaw: 0.88, shoulderTwist: 0.82 },
    [38, -187, 88, 0.95, -0.75, false, 0.95], [0.22, 0.40, 0.56, 0.78], 38
  ),
  BODY_PUNCH: mkSpec(
    { hipX: -4, hipY: -103, torsoAngle: 0.28, shoulderB: -0.15, elbowB: -1.78, thighF: -0.72, kneeF: 0.94, torsoYaw: -0.35, shoulderTwist: -0.45 },
    { hipX: 12, hipY: -97, torsoAngle: 0.42, shoulderB: -0.92, elbowB: -1.18, thighF: -0.82, kneeF: 1.06, torsoYaw: 0.25, shoulderTwist: 0.45 },
    { hipX: 22, hipY: -99, torsoAngle: 0.48, headAngle: -0.24, shoulderB: -1.22, elbowB: -0.68, shoulderF: -1.02, elbowF: -1.95, thighF: -0.84, kneeF: 1.08, thighB: 0.58, kneeB: 0.24, torsoYaw: 0.58, shoulderTwist: 0.82 },
    { hipX: 18, hipY: -103, torsoAngle: 0.38, shoulderB: -1.05, elbowB: -0.95, torsoYaw: 0.42 },
    [38, -139, 74, 0.55, -0.45, false, 0.85], [0.20, 0.36, 0.54, 0.76], 38
  ),
  DOUBLE_PUNCH: mkSpec(
    { hipX: -6, torsoAngle: 0.08, shoulderF: -0.65, elbowF: -1.80, shoulderB: -0.40, elbowB: -1.85, torsoYaw: -0.28 },
    { hipX: 14, torsoAngle: 0.24, shoulderF: -1.56, elbowF: -0.06, shoulderB: -0.58, elbowB: -1.78, torsoYaw: -0.38, shoulderTwist: -0.55 },
    { hipX: 24, torsoAngle: 0.36, shoulderF: -0.85, elbowF: -1.94, shoulderB: -1.58, elbowB: -0.05, thighF: -0.58, kneeF: 0.68, torsoYaw: 0.58, shoulderTwist: 0.88 },
    { hipX: 18, torsoAngle: 0.28, shoulderB: -1.35, elbowB: -0.45, torsoYaw: 0.38 },
    [40, -189, 86, -0.65, 0.48, false, 0.92], [0.15, 0.34, 0.56, 0.78], 40
  ),
  BACKFIST: mkSpec(
    { hipX: -4, torsoAngle: 0.12, shoulderF: -1.25, elbowF: -2.15, torsoYaw: 0.35, shoulderTwist: 0.45 },
    { hipX: 10, torsoAngle: 0.22, shoulderF: -1.48, elbowF: -0.82, torsoYaw: -0.15, shoulderTwist: -0.25 },
    { hipX: 18, torsoAngle: 0.26, shoulderF: -1.56, elbowF: -0.06, shoulderB: -0.75, elbowB: -1.82, torsoYaw: -0.52, shoulderTwist: -0.68 },
    { hipX: 14, torsoAngle: 0.20, shoulderF: -1.82, elbowF: -0.25, torsoYaw: -0.64 },
    [32, -193, 82, -1.15, 0.25, false, 0.86], [0.18, 0.34, 0.50, 0.72], 40
  ),
  SPINNING_BACKFIST: mkSpec(
    { hipX: -8, hipY: -117, torsoAngle: 0.18, shoulderB: -0.55, elbowB: -1.95, torsoYaw: -0.78, shoulderTwist: -0.85, hipTwist: -0.75 },
    { hipX: 10, hipY: -119, torsoAngle: 0.24, shoulderB: -1.35, elbowB: -0.75, torsoYaw: 0.85, shoulderTwist: 0.75, hipTwist: 0.65 },
    { hipX: 24, hipY: -119, torsoAngle: 0.32, shoulderB: -1.56, elbowB: -0.05, shoulderF: -0.55, elbowF: -1.85, thighF: -0.60, kneeF: 0.72, torsoYaw: 0.98, shoulderTwist: 0.95, hipTwist: 0.82 },
    { hipX: 18, torsoAngle: 0.24, shoulderB: -1.88, elbowB: -0.28, torsoYaw: 0.45, shoulderTwist: 0.45 },
    [34, -189, 96, -1.35, 0.45, false, 0.95], [0.22, 0.40, 0.58, 0.80], 38
  ),
  ELBOW_STRIKE: mkSpec(
    { hipX: -6, torsoAngle: 0.08, shoulderF: -0.55, elbowF: -2.28, torsoYaw: -0.40, shoulderTwist: -0.55 },
    { hipX: 14, torsoAngle: 0.32, shoulderF: -1.52, elbowF: -2.22, torsoYaw: 0.15, shoulderTwist: 0.35 },
    { hipX: 22, torsoAngle: 0.40, shoulderF: -1.78, elbowF: -2.15, shoulderB: -0.95, elbowB: -1.95, thighF: -0.62, kneeF: 0.74, torsoYaw: 0.55, shoulderTwist: 0.78 },
    { hipX: 18, torsoAngle: 0.34, shoulderF: -1.95, elbowF: -2.05, torsoYaw: 0.68 },
    [32, -187, 64, 0.85, -0.75, false, 0.88], [0.18, 0.34, 0.50, 0.72], 40
  ),
  PUNCH_LEFT: mkSpec(
    { hipX: -4, torsoAngle: 0.08, shoulderF: -0.70, elbowF: -1.70, torsoYaw: -0.20 },
    { hipX: 10, torsoAngle: 0.24, shoulderF: -1.42, elbowF: -0.38, torsoYaw: -0.35 },
    { hipX: 18, torsoAngle: 0.28, shoulderF: -1.56, elbowF: -0.06, torsoYaw: -0.45, shoulderTwist: -0.55 },
    { hipX: 14, torsoAngle: 0.20, shoulderF: -1.32, elbowF: -0.50, torsoYaw: -0.28 },
    [36, -191, 74, -0.45, 0.30, false, 0.82], [0.16, 0.32, 0.48, 0.70], 40
  ),
  PUNCH_RIGHT: mkSpec(
    { hipX: -7, torsoAngle: 0.05, shoulderB: -0.32, elbowB: -1.82, torsoYaw: -0.32, shoulderTwist: -0.50 },
    { hipX: 12, torsoAngle: 0.26, shoulderB: -1.28, elbowB: -0.52, torsoYaw: 0.25, shoulderTwist: 0.48 },
    { hipX: 22, torsoAngle: 0.36, shoulderB: -1.58, elbowB: -0.05, thighF: -0.56, kneeF: 0.64, torsoYaw: 0.58, shoulderTwist: 0.85 },
    { hipX: 18, torsoAngle: 0.30, shoulderB: -1.42, elbowB: -0.28, torsoYaw: 0.44 },
    [38, -189, 82, -0.50, 0.35, false, 0.88], [0.20, 0.36, 0.54, 0.76], 38
  ),
  PUNCH_LIGHT: mkSpec(
    { hipX: -3, torsoAngle: 0.10, shoulderF: -0.76, elbowF: -1.68, torsoYaw: -0.15 },
    { hipX: 9, torsoAngle: 0.22, shoulderF: -1.36, elbowF: -0.45, torsoYaw: -0.30 },
    { hipX: 16, torsoAngle: 0.25, shoulderF: -1.54, elbowF: -0.06, torsoYaw: -0.38, shoulderTwist: -0.45 },
    { hipX: 11, torsoAngle: 0.18, shoulderF: -1.28, elbowF: -0.58 },
    [35, -193, 72, -0.50, 0.32, false, 0.80], [0.16, 0.30, 0.46, 0.68], 40
  ),
  PUNCH_HEAVY: mkSpec(
    { hipX: -12, hipY: -115, torsoAngle: -0.10, shoulderF: -2.45, elbowF: -0.95, shoulderB: 0.45, elbowB: -1.15, torsoYaw: -0.55, shoulderTwist: -0.72, swordAngle: -0.28 },
    { hipX: 18, hipY: -113, torsoAngle: 0.28, shoulderF: -1.48, elbowF: -0.20, thighF: -0.72, kneeF: 0.86, torsoYaw: 0.28, shoulderTwist: 0.45, swordAngle: -0.68 },
    { hipX: 32, hipY: -111, torsoAngle: 0.42, shoulderF: -0.92, elbowF: -0.10, shoulderB: 0.42, elbowB: -0.95, thighF: -0.78, kneeF: 0.92, thighB: 0.66, kneeB: 0.16, torsoYaw: 0.60, shoulderTwist: 0.82, swordAngle: -0.82 },
    { hipX: 28, hipY: -115, torsoAngle: 0.36, shoulderF: -0.38, elbowF: -0.18, torsoYaw: 0.48, swordAngle: -0.92 },
    [28, -163, 136, -1.45, 0.45, false, 0.98], [0.24, 0.42, 0.58, 0.78], 34
  ),
  PUNCH_FORWARD: mkSpec(
    { hipX: -10, hipY: -117, torsoAngle: -0.04, shoulderB: 0.35, elbowB: -1.65, torsoYaw: -0.45, shoulderTwist: -0.65 },
    { hipX: 20, hipY: -115, torsoAngle: 0.32, shoulderB: -1.35, elbowB: -0.32, thighF: -0.72, kneeF: 0.88, torsoYaw: 0.32, shoulderTwist: 0.52 },
    { hipX: 34, hipY: -113, torsoAngle: 0.44, shoulderB: -1.58, elbowB: -0.05, shoulderF: -0.78, elbowF: -1.88, thighF: -0.78, kneeF: 0.92, thighB: 0.68, kneeB: 0.14, torsoYaw: 0.65, shoulderTwist: 0.88 },
    { hipX: 28, hipY: -117, torsoAngle: 0.34, shoulderB: -1.42, elbowB: -0.25, torsoYaw: 0.46 },
    [40, -179, 108, -0.65, 0.38, false, 0.92], [0.20, 0.38, 0.55, 0.76], 36
  ),
  UPPERCUT: mkSpec(
    { hipX: 2, hipY: -91, torsoAngle: 0.34, shoulderF: 0.22, elbowF: -1.45, thighF: -0.84, kneeF: 1.16, thighB: 0.56, kneeB: 0.32, torsoYaw: -0.38, shoulderTwist: -0.50 },
    { hipX: 14, hipY: -119, torsoAngle: 0.04, shoulderF: -1.35, elbowF: -1.20, thighF: -0.52, kneeF: 0.55, torsoYaw: 0.18, shoulderTwist: 0.32 },
    { hipX: 18, hipY: -131, torsoAngle: -0.18, headAngle: -0.12, shoulderF: -2.42, elbowF: -0.48, shoulderB: -0.82, elbowB: -1.92, thighF: -0.36, kneeF: 0.24, torsoYaw: 0.46, shoulderTwist: 0.72 },
    { hipX: 16, hipY: -127, torsoAngle: -0.24, shoulderF: -2.62, elbowF: -0.34, torsoYaw: 0.32 },
    [34, -165, 120, 0.65, -1.42, false, 0.94], [0.22, 0.38, 0.55, 0.76], 36
  ),
  COMBO_PUNCH: mkSpec(
    { hipX: -6, torsoAngle: 0.06, shoulderB: -0.35, elbowB: -1.80, torsoYaw: -0.30, shoulderTwist: -0.45 },
    { hipX: 12, torsoAngle: 0.24, shoulderF: -1.52, elbowF: -0.12, shoulderB: -0.92, elbowB: -1.35, torsoYaw: -0.25 },
    { hipX: 22, torsoAngle: 0.36, shoulderB: -1.58, elbowB: -0.05, shoulderF: -0.85, elbowF: -1.88, thighF: -0.56, kneeF: 0.62, torsoYaw: 0.55, shoulderTwist: 0.85 },
    { hipX: 16, torsoAngle: 0.26, shoulderB: -1.32, elbowB: -0.38, torsoYaw: 0.35 },
    [38, -189, 82, -0.55, 0.35, false, 0.88], [0.16, 0.34, 0.54, 0.76], 38
  ),

  // === KICKS ===
  SIDE_KICK: mkSpec(
    { hipX: -4, hipY: -122, torsoAngle: -0.08, thighF: -1.65, kneeF: 1.98, thighB: 0.16, kneeB: 0.18, torsoYaw: -0.72, hipTwist: -0.65 },
    { hipX: 10, hipY: -122, torsoAngle: -0.34, thighF: -1.58, kneeF: 0.65, thighB: 0.12, kneeB: 0.12, torsoYaw: -0.82, hipTwist: -0.72 },
    { hipX: 20, hipY: -122, torsoAngle: -0.46, headAngle: 0.28, shoulderF: -0.65, elbowF: -1.72, shoulderB: -0.45, elbowB: -1.65, thighF: -1.56, kneeF: 0.04, thighB: 0.10, kneeB: 0.10, torsoYaw: -0.88, hipTwist: -0.78 },
    { hipX: 14, torsoAngle: -0.36, thighF: -1.48, kneeF: 0.78, torsoYaw: -0.68 },
    [24, -129, 124, 0.22, -0.38, true, 0.92], [0.22, 0.38, 0.56, 0.76], 38
  ),
  HOOK_KICK: mkSpec(
    { hipX: -6, torsoAngle: -0.18, thighF: -1.72, kneeF: 1.88, torsoYaw: -0.70 },
    { hipX: 12, torsoAngle: -0.48, thighF: -2.02, kneeF: 0.12, torsoYaw: -0.82 },
    { hipX: 18, torsoAngle: -0.52, headAngle: 0.30, shoulderF: -0.35, elbowF: -1.60, thighF: -1.96, kneeF: 0.52, thighB: 0.12, kneeB: 0.10, torsoYaw: -0.65 },
    { hipX: 10, torsoAngle: -0.35, thighF: -1.45, kneeF: 1.48, torsoYaw: -0.40 },
    [18, -155, 132, -0.95, 0.35, true, 0.95], [0.22, 0.38, 0.56, 0.78], 38
  ),
  AXE_KICK: mkSpec(
    { hipX: -6, torsoAngle: -0.12, thighF: -1.55, kneeF: 1.65, torsoYaw: -0.35 },
    { hipX: 6, hipY: -124, torsoAngle: -0.45, headAngle: 0.22, thighF: -2.52, kneeF: 0.08, thighB: 0.14, kneeB: 0.10 },
    { hipX: 20, hipY: -119, torsoAngle: 0.16, shoulderF: -0.45, elbowF: -1.55, thighF: -1.18, kneeF: 0.04, thighB: 0.22, kneeB: 0.12 },
    { hipX: 22, hipY: -115, torsoAngle: 0.26, thighF: -0.72, kneeF: 0.22, thighB: 0.32, kneeB: 0.16 },
    [28, -146, 136, -1.55, 0.38, true, 0.96], [0.24, 0.42, 0.58, 0.78], 36
  ),
  SPINNING_HEEL_KICK: mkSpec(
    { hipX: -8, hipY: -119, torsoAngle: 0.15, thighB: 0.45, kneeB: 0.35, torsoYaw: -0.82, shoulderTwist: -0.80, hipTwist: -0.75 },
    { hipX: 8, hipY: -121, torsoAngle: -0.38, thighB: -1.85, kneeB: 0.12, torsoYaw: 0.92, shoulderTwist: 0.85, hipTwist: 0.80 },
    { hipX: 24, hipY: -122, torsoAngle: -0.52, headAngle: 0.32, shoulderF: 0.35, elbowF: -1.15, shoulderB: -0.95, elbowB: -1.55, thighB: -2.02, kneeB: 0.05, thighF: 0.14, kneeF: 0.12, torsoYaw: 0.98, shoulderTwist: 0.92, hipTwist: 0.88 },
    { hipX: 16, torsoAngle: -0.35, thighB: -1.25, kneeB: 0.85, torsoYaw: 0.52 },
    [20, -151, 142, 0.55, -1.05, true, 1.0], [0.22, 0.40, 0.58, 0.80], 40
  ),
  BACK_KICK: mkSpec(
    { hipX: -4, hipY: -119, torsoAngle: 0.22, thighB: -0.65, kneeB: 1.75, torsoYaw: 0.85, hipTwist: 0.75 },
    { hipX: 10, hipY: -121, torsoAngle: -0.28, thighB: -1.35, kneeB: 0.65, torsoYaw: 0.96, hipTwist: 0.88 },
    { hipX: 22, hipY: -121, torsoAngle: -0.44, headAngle: 0.24, shoulderF: -0.65, elbowF: -1.55, thighB: -1.54, kneeB: 0.04, thighF: 0.16, kneeF: 0.14, torsoYaw: 0.98, hipTwist: 0.90 },
    { hipX: 14, torsoAngle: -0.28, thighB: -1.15, kneeB: 0.92, torsoYaw: 0.62 },
    [24, -126, 128, 0.25, -0.35, true, 0.92], [0.20, 0.38, 0.56, 0.78], 38
  ),
  FLYING_KICK: mkSpec(
    { hipX: -6, hipY: -93, torsoAngle: 0.34, thighF: -0.88, kneeF: 1.24, thighB: 0.64, kneeB: 0.82 },
    { hipX: 16, hipY: -145, torsoAngle: -0.18, thighF: -1.45, kneeF: 1.35, thighB: 0.35, kneeB: 1.55 },
    { hipX: 30, hipY: -147, torsoAngle: -0.34, shoulderF: -0.82, elbowF: -1.48, thighF: -1.58, kneeF: 0.06, thighB: 0.48, kneeB: 1.65, torsoYaw: -0.58 },
    { hipX: 20, hipY: -123, torsoAngle: -0.10, thighF: -1.10, kneeF: 0.72, thighB: 0.42, kneeB: 0.92 },
    [28, -133, 132, -0.45, 0.35, true, 0.96], [0.18, 0.36, 0.62, 0.82], 36
  ),
  DOUBLE_KICK: mkSpec(
    { hipX: -4, torsoAngle: -0.06, thighF: -1.42, kneeF: 1.78, torsoYaw: -0.45 },
    { hipX: 12, torsoAngle: -0.22, thighF: -1.32, kneeF: 0.08, thighB: 0.18, kneeB: 0.14, torsoYaw: -0.55 },
    { hipX: 24, torsoAngle: -0.46, shoulderF: 0.35, elbowF: -1.25, thighF: -2.06, kneeF: 0.05, thighB: 0.14, kneeB: 0.12, torsoYaw: -0.68 },
    { hipX: 16, torsoAngle: -0.24, thighF: -1.22, kneeF: 1.15, torsoYaw: -0.35 },
    [22, -141, 136, 0.55, -0.95, true, 0.98], [0.16, 0.34, 0.56, 0.78], 40
  ),
  KICK_FRONT: mkSpec(
    { hipX: -4, torsoAngle: -0.04, thighF: -1.52, kneeF: 1.85, torsoYaw: -0.22 },
    { hipX: 12, torsoAngle: -0.22, thighF: -1.54, kneeF: 0.48, torsoYaw: -0.30 },
    { hipX: 20, torsoAngle: -0.28, shoulderF: -0.78, elbowF: -1.60, thighF: -1.56, kneeF: 0.05, thighB: 0.18, kneeB: 0.12, torsoYaw: -0.32 },
    { hipX: 12, torsoAngle: -0.16, thighF: -1.22, kneeF: 0.92 },
    [24, -129, 118, 0.28, -0.38, true, 0.86], [0.18, 0.34, 0.52, 0.74], 38
  ),
  KICK_LIGHT: mkSpec(
    { hipX: -3, torsoAngle: -0.02, thighF: -1.38, kneeF: 1.72, torsoYaw: -0.28 },
    { hipX: 10, torsoAngle: -0.20, thighF: -1.58, kneeF: 0.35, torsoYaw: -0.36 },
    { hipX: 15, torsoAngle: -0.28, thighF: -1.62, kneeF: 0.05, thighB: 0.16, kneeB: 0.12, torsoYaw: -0.42 },
    { hipX: 10, torsoAngle: -0.16, thighF: -1.15, kneeF: 0.95 },
    [20, -131, 114, 0.35, -0.42, true, 0.85], [0.16, 0.32, 0.48, 0.70], 40
  ),
  KICK_HEAVY: mkSpec(
    { hipX: -8, torsoAngle: -0.06, thighF: -1.55, kneeF: 1.88, shoulderB: 0.35, elbowB: -1.05, torsoYaw: -0.48 },
    { hipX: 14, torsoAngle: -0.38, thighF: -1.96, kneeF: 0.25, torsoYaw: -0.62 },
    { hipX: 22, torsoAngle: -0.46, shoulderF: -0.45, elbowF: -1.45, shoulderB: 0.45, elbowB: -0.85, thighF: -2.06, kneeF: 0.04, thighB: 0.12, kneeB: 0.08, torsoYaw: -0.68 },
    { hipX: 16, torsoAngle: -0.30, thighF: -1.42, kneeF: 0.95 },
    [18, -147, 132, 0.32, -0.95, true, 0.95], [0.22, 0.40, 0.56, 0.78], 36
  ),
  KICK_HIGH: mkSpec(
    { hipX: -6, torsoAngle: -0.10, thighF: -1.68, kneeF: 1.92, torsoYaw: -0.52 },
    { hipX: 12, torsoAngle: -0.44, thighF: -2.14, kneeF: 0.18, torsoYaw: -0.68 },
    { hipX: 18, torsoAngle: -0.52, headAngle: 0.25, shoulderF: -0.48, elbowF: -1.45, shoulderB: 0.38, elbowB: -0.92, thighF: -2.22, kneeF: 0.04, thighB: 0.10, kneeB: 0.08, torsoYaw: -0.72 },
    { hipX: 12, torsoAngle: -0.34, thighF: -1.62, kneeF: 0.85 },
    [16, -155, 134, 0.25, -1.08, true, 0.96], [0.20, 0.38, 0.56, 0.76], 38
  ),
  KICK_LOW: mkSpec(
    { hipX: -4, hipY: -109, torsoAngle: 0.08, thighF: -0.95, kneeF: 1.45, thighB: 0.52, kneeB: 0.38, torsoYaw: -0.32 },
    { hipX: 14, hipY: -101, torsoAngle: -0.16, thighF: -1.26, kneeF: 0.28, thighB: 0.58, kneeB: 0.46, torsoYaw: -0.45 },
    { hipX: 22, hipY: -97, torsoAngle: -0.24, shoulderB: 0.62, elbowB: -0.35, shoulderF: -0.72, elbowF: -1.48, thighF: -1.36, kneeF: 0.05, thighB: 0.62, kneeB: 0.55, torsoYaw: -0.52 },
    { hipX: 16, hipY: -105, torsoAngle: -0.10, thighF: -0.95, kneeF: 0.65 },
    [22, -42, 118, 0.35, -0.18, true, 0.88], [0.18, 0.34, 0.52, 0.72], 38
  ),
  ROUNDHOUSE: mkSpec(
    { hipX: -6, torsoAngle: -0.08, thighF: -1.58, kneeF: 1.92, torsoYaw: -0.62, hipTwist: -0.65 },
    { hipX: 16, hipY: -123, torsoAngle: -0.38, thighF: -1.86, kneeF: 0.42, torsoYaw: -0.82, hipTwist: -0.80 },
    { hipX: 26, hipY: -125, torsoAngle: -0.46, headAngle: 0.26, shoulderF: 0.48, elbowF: -0.85, shoulderB: -1.08, elbowB: -1.42, thighF: -1.92, kneeF: 0.05, thighB: 0.16, kneeB: 0.10, torsoYaw: -0.86, hipTwist: -0.85 },
    { hipX: 18, torsoAngle: -0.32, thighF: -1.45, kneeF: 0.92, torsoYaw: -0.52 },
    [22, -147, 138, 0.55, -0.95, true, 1.0], [0.20, 0.38, 0.56, 0.78], 40
  ),

  // === AIR ATTACKS ===
  JUMP_PUNCH: mkSpec(
    { hipY: -121, torsoAngle: 0.05, shoulderF: -2.25, elbowF: -1.10, thighF: -0.95, kneeF: 1.38, thighB: 0.42, kneeB: 1.45 },
    { hipX: 8, hipY: -121, torsoAngle: 0.28, shoulderF: -1.52, elbowF: -0.25, thighF: -0.92, kneeF: 1.32, thighB: 0.45, kneeB: 1.42 },
    { hipX: 16, hipY: -119, torsoAngle: 0.38, shoulderF: -1.15, elbowF: -0.08, thighF: -0.92, kneeF: 1.32, thighB: 0.46, kneeB: 1.42, swordAngle: -0.52 },
    { hipX: 10, hipY: -119, torsoAngle: 0.28, shoulderF: -0.65, elbowF: -0.35, thighF: -0.85, kneeF: 1.15 },
    [28, -163, 118, -0.85, 0.48, false, 0.90], [0.16, 0.34, 0.58, 0.80], 38
  ),
  JUMP_KICK: mkSpec(
    { hipY: -121, torsoAngle: -0.05, thighF: -1.25, kneeF: 1.72, thighB: 0.48, kneeB: 1.48 },
    { hipX: 12, hipY: -119, torsoAngle: -0.24, thighF: -1.52, kneeF: 0.35, thighB: 0.48, kneeB: 1.48 },
    { hipX: 18, hipY: -119, torsoAngle: -0.32, shoulderF: -0.88, elbowF: -1.42, thighF: -1.56, kneeF: 0.06, thighB: 0.48, kneeB: 1.52, torsoYaw: -0.52 },
    { hipX: 10, hipY: -119, torsoAngle: -0.18, thighF: -1.18, kneeF: 0.85, thighB: 0.42, kneeB: 1.25 },
    [25, -105, 122, -0.65, 0.45, true, 0.92], [0.16, 0.34, 0.60, 0.82], 38
  ),

  // === ADVANCED / CLOSE / GRAPPLE / COUNTERS ===
  KNEE_STRIKE: mkSpec(
    { hipX: -4, torsoAngle: 0.14, shoulderF: -1.35, elbowF: -1.25, shoulderB: -1.25, elbowB: -1.35, thighF: -0.65, kneeF: 0.95 },
    { hipX: 14, hipY: -123, torsoAngle: -0.14, shoulderF: -0.65, elbowF: -1.55, shoulderB: -0.55, elbowB: -1.65, thighF: -1.65, kneeF: 1.98 },
    { hipX: 22, hipY: -125, torsoAngle: -0.24, shoulderF: -0.32, elbowF: -1.75, shoulderB: -0.25, elbowB: -1.80, thighF: -1.86, kneeF: 2.08, thighB: 0.14, kneeB: 0.10 },
    { hipX: 14, torsoAngle: -0.08, thighF: -1.25, kneeF: 1.55 },
    [28, -125, 88, 0.55, -0.45, true, 0.88], [0.18, 0.36, 0.54, 0.76], 40
  ),
  FLYING_KNEE: mkSpec(
    { hipX: -6, hipY: -93, torsoAngle: 0.32, thighF: -0.82, kneeF: 1.18, thighB: 0.58, kneeB: 0.75 },
    { hipX: 18, hipY: -147, torsoAngle: -0.08, shoulderF: -1.45, elbowF: -1.45, thighF: -1.75, kneeF: 2.05, thighB: 0.45, kneeB: 1.48 },
    { hipX: 30, hipY: -151, torsoAngle: -0.18, shoulderF: -0.42, elbowF: -1.72, shoulderB: -0.35, elbowB: -1.78, thighF: -1.94, kneeF: 2.15, thighB: 0.52, kneeB: 1.62 },
    { hipX: 22, hipY: -123, torsoAngle: 0.08, thighF: -1.15, kneeF: 1.35, thighB: 0.38, kneeB: 0.95 },
    [32, -145, 102, 0.65, -0.55, true, 0.95], [0.20, 0.38, 0.60, 0.80], 38
  ),
  SWEEP: mkSpec(
    { hipX: -6, hipY: -83, torsoAngle: 0.22, thighB: 0.72, kneeB: 1.25, thighF: -0.78, kneeF: 1.12, torsoYaw: -0.45 },
    { hipX: 14, hipY: -63, torsoAngle: -0.38, shoulderB: 0.78, elbowB: -0.25, thighF: -1.35, kneeF: 0.25, thighB: 0.88, kneeB: 1.42, torsoYaw: -0.68 },
    { hipX: 26, hipY: -59, torsoAngle: -0.46, shoulderB: 0.82, elbowB: -0.18, shoulderF: -0.75, elbowF: -1.35, thighF: -1.48, kneeF: 0.04, thighB: 0.92, kneeB: 1.46, torsoYaw: -0.75 },
    { hipX: 18, hipY: -69, torsoAngle: -0.26, thighF: -1.08, kneeF: 0.62, torsoYaw: -0.42 },
    [26, -26, 126, 0.38, -0.18, true, 0.92], [0.22, 0.40, 0.58, 0.80], 36
  ),
  TAKEDOWN: mkSpec(
    { hipX: -8, hipY: -95, torsoAngle: 0.35, thighF: -0.82, kneeF: 1.18, shoulderF: -0.65, elbowF: -1.45 },
    { hipX: 20, hipY: -75, torsoAngle: 0.62, headAngle: -0.32, shoulderF: -1.25, elbowF: -0.55, shoulderB: -1.15, elbowB: -0.65, thighF: -1.06, kneeF: 1.38, thighB: 0.78, kneeB: 0.55 },
    { hipX: 34, hipY: -71, torsoAngle: 0.68, headAngle: -0.35, shoulderF: -1.42, elbowF: -0.95, shoulderB: -1.32, elbowB: -1.05, thighF: -1.12, kneeF: 1.42, thighB: 0.84, kneeB: 0.38 },
    { hipX: 26, hipY: -85, torsoAngle: 0.45, shoulderF: -1.10, elbowF: -1.25, shoulderB: -1.00, elbowB: -1.30 },
    undefined, [0.18, 0.38, 0.58, 0.80], 36
  ),
  CLINCH_GRAB: mkSpec(
    { hipX: -4, torsoAngle: 0.16, shoulderF: -0.65, elbowF: -1.45, shoulderB: -0.55, elbowB: -1.55 },
    { hipX: 16, torsoAngle: 0.28, shoulderF: -1.42, elbowF: -0.45, shoulderB: -1.32, elbowB: -0.55 },
    { hipX: 22, torsoAngle: 0.24, shoulderF: -1.48, elbowF: -1.05, shoulderB: -1.38, elbowB: -1.15, thighF: -0.55, kneeF: 0.62 },
    { hipX: 16, torsoAngle: 0.20, shoulderF: -1.32, elbowF: -1.28, shoulderB: -1.22, elbowB: -1.35 },
    undefined, [0.18, 0.36, 0.58, 0.80], 38
  ),
  PUSH_AWAY: mkSpec(
    { hipX: -6, torsoAngle: 0.05, shoulderF: -0.95, elbowF: -2.05, shoulderB: -0.88, elbowB: -2.08 },
    { hipX: 10, torsoAngle: 0.26, shoulderF: -1.42, elbowF: -0.45, shoulderB: -1.35, elbowB: -0.48 },
    { hipX: 18, torsoAngle: 0.32, shoulderF: -1.56, elbowF: -0.06, shoulderB: -1.48, elbowB: -0.08, thighF: -0.58, kneeF: 0.68, thighB: 0.52 },
    { hipX: 10, torsoAngle: 0.22, shoulderF: -1.35, elbowF: -0.35, shoulderB: -1.28, elbowB: -0.42 },
    [36, -176, 78, -0.45, 0.45, false, 0.80], [0.18, 0.34, 0.52, 0.74], 40
  ),
  THROW: mkSpec(
    { hipX: 10, hipY: -103, torsoAngle: 0.28, shoulderF: -1.45, elbowF: -1.15, shoulderB: -1.35, elbowB: -1.20, thighF: -0.78, kneeF: 1.02, torsoYaw: 0.35 },
    { hipX: 4, hipY: -109, torsoAngle: -0.22, shoulderF: -2.05, elbowF: -0.85, shoulderB: -1.95, elbowB: -0.95, torsoYaw: -0.45 },
    { hipX: -12, hipY: -115, torsoAngle: -0.58, headAngle: 0.25, shoulderF: -2.55, elbowF: -0.45, shoulderB: -2.42, elbowB: -0.55, thighF: -0.42, kneeF: 0.48, thighB: 0.52, kneeB: 0.35, torsoYaw: -0.82 },
    { hipX: -6, hipY: -119, torsoAngle: -0.25, shoulderF: -1.85, elbowF: -0.85, torsoYaw: -0.38 },
    [10, -176, 135, 0.35, -1.85, false, 0.92], [0.20, 0.40, 0.60, 0.82], 36
  ),
  COUNTER_PUNCH: mkSpec(
    { hipX: -10, hipY: -111, torsoAngle: -0.05, shoulderF: -1.35, elbowF: -1.88, shoulderB: -0.35, elbowB: -1.88, torsoYaw: -0.50, shoulderTwist: -0.65 },
    { hipX: 16, hipY: -119, torsoAngle: 0.32, shoulderB: -1.38, elbowB: -0.35, torsoYaw: 0.35, shoulderTwist: 0.60 },
    { hipX: 28, hipY: -121, torsoAngle: 0.40, shoulderB: -1.60, elbowB: -0.04, shoulderF: -0.85, elbowF: -1.95, thighF: -0.64, kneeF: 0.72, torsoYaw: 0.72, shoulderTwist: 0.94 },
    { hipX: 20, torsoAngle: 0.30, shoulderB: -1.42, elbowB: -0.28, torsoYaw: 0.48 },
    [40, -187, 96, -0.58, 0.38, false, 0.98], [0.14, 0.28, 0.48, 0.72], 44
  ),
  COUNTER_KICK: mkSpec(
    { hipX: -10, torsoAngle: -0.14, thighF: -1.55, kneeF: 1.92, torsoYaw: -0.62 },
    { hipX: 14, torsoAngle: -0.40, thighF: -1.78, kneeF: 0.25, torsoYaw: -0.78 },
    { hipX: 24, torsoAngle: -0.48, shoulderF: -0.52, elbowF: -1.48, thighF: -1.82, kneeF: 0.04, thighB: 0.14, kneeB: 0.10, torsoYaw: -0.84 },
    { hipX: 14, torsoAngle: -0.30, thighF: -1.35, kneeF: 0.92, torsoYaw: -0.48 },
    [22, -139, 134, 0.42, -0.78, true, 0.98], [0.14, 0.30, 0.50, 0.74], 44
  ),

  // === SPECIAL ATTACKS — KAI ===
  ENERGY_PUNCH: mkSpec(
    { hipX: -10, hipY: -115, torsoAngle: -0.08, shoulderB: 0.48, elbowB: -1.65, shoulderF: -0.95, elbowF: -1.55, torsoYaw: -0.52, shoulderTwist: -0.75 },
    { hipX: 20, hipY: -113, torsoAngle: 0.34, shoulderB: -1.38, elbowB: -0.28, thighF: -0.74, kneeF: 0.88, torsoYaw: 0.38, shoulderTwist: 0.65 },
    { hipX: 34, hipY: -113, torsoAngle: 0.44, shoulderB: -1.58, elbowB: -0.04, shoulderF: -0.72, elbowF: -1.88, thighF: -0.82, kneeF: 0.96, thighB: 0.68, kneeB: 0.14, torsoYaw: 0.68, shoulderTwist: 0.92 },
    { hipX: 26, hipY: -117, torsoAngle: 0.32, shoulderB: -1.42, elbowB: -0.22, torsoYaw: 0.46 },
    [36, -179, 128, -0.85, 0.42, false, 1.0], [0.22, 0.40, 0.58, 0.78], 36
  ),
  BLUE_WAVE: mkSpec(
    { hipX: -8, hipY: -109, torsoAngle: 0.04, shoulderF: 0.25, elbowF: -1.95, shoulderB: 0.28, elbowB: -1.98, thighF: -0.68, kneeF: 0.88 },
    { hipX: 12, hipY: -111, torsoAngle: 0.28, shoulderF: -1.32, elbowF: -0.42, shoulderB: -1.24, elbowB: -0.48 },
    { hipX: 18, hipY: -113, torsoAngle: 0.34, shoulderF: -1.56, elbowF: -0.05, shoulderB: -1.48, elbowB: -0.08, thighF: -0.72, kneeF: 0.92, thighB: 0.58 },
    { hipX: 14, hipY: -115, torsoAngle: 0.24, shoulderF: -1.38, elbowF: -0.35, shoulderB: -1.30, elbowB: -0.45 },
    [42, -171, 102, -0.75, 0.75, false, 0.92], [0.22, 0.40, 0.58, 0.78], 36
  ),
  FLASH_DASH: mkSpec(
    { hipX: -12, hipY: -101, torsoAngle: 0.38, shoulderF: -0.55, elbowF: -1.65, thighF: -0.84, kneeF: 1.15, thighB: 0.65, kneeB: 0.48 },
    { hipX: 28, hipY: -105, torsoAngle: 0.52, shoulderF: -1.56, elbowF: -0.08, shoulderB: 0.62, elbowB: -0.85, thighF: -0.88, kneeF: 1.08, thighB: 0.78, kneeB: 0.14 },
    { hipX: 38, hipY: -109, torsoAngle: 0.46, shoulderF: -1.58, elbowF: -0.04, shoulderB: 0.68, elbowB: -0.78, thighF: -0.84, kneeF: 0.96, thighB: 0.82, kneeB: 0.12, torsoYaw: -0.45 },
    { hipX: 24, hipY: -117, torsoAngle: 0.28, shoulderF: -1.25, elbowF: -0.65 },
    [36, -169, 120, -0.65, 0.35, false, 0.95], [0.16, 0.34, 0.56, 0.78], 42
  ),
  SKY_BREAKER: mkSpec(
    { hipX: 2, hipY: -87, torsoAngle: 0.36, shoulderF: 0.25, elbowF: -1.45, thighF: -0.88, kneeF: 1.22, thighB: 0.62, kneeB: 0.45 },
    { hipX: 14, hipY: -135, torsoAngle: -0.10, shoulderF: -1.78, elbowF: -0.75, thighF: -0.92, kneeF: 1.35, thighB: 0.32, kneeB: 0.85 },
    { hipX: 18, hipY: -151, torsoAngle: -0.24, shoulderF: -2.65, elbowF: -0.18, shoulderB: -0.65, elbowB: -1.75, thighF: -0.98, kneeF: 1.45, thighB: 0.28, kneeB: 0.92, swordDrawn: 1, swordAngle: -0.28 },
    { hipX: 14, hipY: -131, torsoAngle: -0.15, shoulderF: -2.35, elbowF: -0.42, thighF: -0.58, kneeF: 0.72 },
    [32, -176, 138, 0.68, -1.55, false, 1.0], [0.20, 0.38, 0.58, 0.80], 38
  ),
  ULTIMATE_CELESTIAL_BURST: mkSpec(
    { hipX: -8, hipY: -99, torsoAngle: 0.14, shoulderF: -0.45, elbowF: -1.85, shoulderB: -0.45, elbowB: -1.85, thighF: -0.78, kneeF: 1.02, thighB: 0.68, kneeB: 0.82 },
    { hipX: 18, hipY: -131, torsoAngle: -0.18, shoulderF: -2.42, elbowF: -0.25, shoulderB: -2.28, elbowB: -0.35, thighF: -0.55, kneeF: 0.58 },
    { hipX: 30, hipY: -123, torsoAngle: 0.36, shoulderF: -1.56, elbowF: -0.05, shoulderB: -1.52, elbowB: -0.06, thighF: -0.76, kneeF: 0.92, thighB: 0.64, kneeB: 0.14, torsoYaw: 0.35 },
    { hipX: 20, hipY: -119, torsoAngle: 0.24, shoulderF: -1.25, elbowF: -0.55, shoulderB: -1.18, elbowB: -0.62 },
    [32, -169, 152, -1.65, 0.65, false, 1.0], [0.22, 0.40, 0.62, 0.82], 38
  ),

  // === SPECIAL ATTACKS — SHADOW ===
  SHADOW_STRIKE: mkSpec(
    { hipX: -10, hipY: -111, torsoAngle: 0.10, shoulderF: -2.35, elbowF: -0.95, torsoYaw: -0.48, swordDrawn: 1, swordAngle: -0.25 },
    { hipX: 20, hipY: -113, torsoAngle: 0.34, shoulderF: -1.32, elbowF: -0.18, torsoYaw: 0.22, swordDrawn: 1, swordAngle: -0.75 },
    { hipX: 34, hipY: -113, torsoAngle: 0.44, shoulderF: -0.72, elbowF: -0.08, shoulderB: 0.45, elbowB: -0.95, thighF: -0.78, kneeF: 0.92, thighB: 0.66, kneeB: 0.14, torsoYaw: 0.55, swordDrawn: 1, swordAngle: -0.88 },
    { hipX: 24, hipY: -117, torsoAngle: 0.32, shoulderF: -0.38, elbowF: -0.22, swordDrawn: 1, swordAngle: -0.95 },
    [28, -163, 142, -1.45, 0.45, false, 0.98], [0.18, 0.36, 0.54, 0.76], 40
  ),
  DARK_ORB: mkSpec(
    { hipX: -6, hipY: -115, torsoAngle: -0.08, shoulderF: -1.05, elbowF: -1.78, shoulderB: -0.65, elbowB: -1.82, torsoYaw: -0.35 },
    { hipX: 10, hipY: -117, torsoAngle: 0.22, shoulderF: -1.42, elbowF: -0.42, shoulderB: -1.15, elbowB: -1.25 },
    { hipX: 18, hipY: -117, torsoAngle: 0.30, shoulderF: -1.56, elbowF: -0.05, shoulderB: -0.88, elbowB: -1.65, thighF: -0.62, kneeF: 0.72, torsoYaw: -0.25 },
    { hipX: 12, hipY: -119, torsoAngle: 0.22, shoulderF: -1.35, elbowF: -0.45 },
    [44, -173, 96, -0.65, 0.65, false, 0.88], [0.22, 0.40, 0.58, 0.78], 34
  ),
  PHANTOM_DASH: mkSpec(
    { hipX: -12, hipY: -97, torsoAngle: 0.42, shoulderF: 0.55, elbowF: -0.85, thighF: -0.88, kneeF: 1.18, thighB: 0.68, kneeB: 0.42, swordDrawn: 1, swordAngle: -0.35 },
    { hipX: 28, hipY: -103, torsoAngle: 0.54, shoulderF: -1.38, elbowF: -0.15, shoulderB: 0.68, elbowB: -0.65, thighF: -0.92, kneeF: 1.12, thighB: 0.82, kneeB: 0.12, swordDrawn: 1, swordAngle: -0.78 },
    { hipX: 38, hipY: -109, torsoAngle: 0.48, shoulderF: -1.52, elbowF: -0.06, shoulderB: 0.72, elbowB: -0.58, thighF: -0.85, kneeF: 0.96, thighB: 0.84, kneeB: 0.12, torsoYaw: 0.45, swordDrawn: 1, swordAngle: -0.92 },
    { hipX: 24, hipY: -117, torsoAngle: 0.28, shoulderF: -0.45, elbowF: -0.45, swordDrawn: 1, swordAngle: -0.95 },
    [32, -161, 138, -1.25, 0.48, false, 0.96], [0.16, 0.34, 0.56, 0.78], 42
  ),
  VOID_IMPACT: mkSpec(
    { hipX: -4, hipY: -131, torsoAngle: -0.15, shoulderF: -2.55, elbowF: -0.55, shoulderB: -2.42, elbowB: -0.65, thighF: -0.58, kneeF: 0.72 },
    { hipX: 12, hipY: -89, torsoAngle: 0.42, shoulderF: -1.15, elbowF: -0.25, shoulderB: -1.05, elbowB: -0.32, thighF: -0.95, kneeF: 1.38 },
    { hipX: 18, hipY: -67, torsoAngle: 0.58, shoulderF: -0.48, elbowF: -0.08, shoulderB: -0.42, elbowB: -0.12, thighF: -1.12, kneeF: 1.54, thighB: 0.82, kneeB: 1.32 },
    { hipX: 14, hipY: -83, torsoAngle: 0.42, shoulderF: -0.68, elbowF: -0.45, thighF: -0.92, kneeF: 1.25 },
    [28, -38, 124, -1.25, 0.15, false, 0.96], [0.22, 0.40, 0.58, 0.78], 36
  ),
  ULTIMATE_ECLIPSE_DOMINION: mkSpec(
    { hipX: -12, hipY: -105, torsoAngle: 0.25, shoulderF: 0.45, elbowF: -1.35, torsoYaw: -0.68, swordDrawn: 1, swordAngle: -0.25 },
    { hipX: 22, hipY: -123, torsoAngle: 0.12, shoulderF: -2.35, elbowF: -0.22, torsoYaw: 0.45, swordDrawn: 1, swordAngle: -0.78 },
    { hipX: 34, hipY: -119, torsoAngle: 0.38, shoulderF: -0.52, elbowF: -0.08, shoulderB: 0.55, elbowB: -0.95, thighF: -0.80, kneeF: 0.94, thighB: 0.68, kneeB: 0.14, torsoYaw: 0.92, swordDrawn: 1, swordAngle: -0.95 },
    { hipX: 22, hipY: -121, torsoAngle: 0.24, shoulderF: -0.25, elbowF: -0.38, torsoYaw: 0.45, swordDrawn: 1, swordAngle: -1.05 },
    [28, -163, 156, -1.65, 0.68, false, 1.0], [0.20, 0.38, 0.62, 0.84], 40
  ),

  // === LEGACY ALIASES ===
  SPECIAL: mkSpec(
    { hipX: -10, torsoAngle: -0.10, shoulderF: -2.55, elbowF: -0.82, torsoYaw: -0.45, swordDrawn: 1, swordAngle: -0.25 },
    { hipX: 18, torsoAngle: 0.32, shoulderF: -1.25, elbowF: -0.18, torsoYaw: 0.25, swordDrawn: 1, swordAngle: -0.75 },
    { hipX: 32, torsoAngle: 0.42, shoulderF: -0.55, elbowF: -0.08, thighF: -0.75, kneeF: 0.88, thighB: 0.64, torsoYaw: 0.55, swordDrawn: 1, swordAngle: -0.86 },
    { hipX: 22, torsoAngle: 0.28, shoulderF: -0.35, elbowF: -0.25, swordDrawn: 1, swordAngle: -0.92 },
    [26, -161, 140, -1.45, 0.45, false, 0.95], [0.20, 0.38, 0.56, 0.76], 36
  ),
  CRIMSON_FIREBALL: mkSpec(
    { hipX: -8, hipY: -111, torsoAngle: 0.04, shoulderF: 0.22, elbowF: -1.92, shoulderB: 0.26, elbowB: -1.95 },
    { hipX: 12, hipY: -113, torsoAngle: 0.28, shoulderF: -1.34, elbowF: -0.42, shoulderB: -1.28, elbowB: -0.46 },
    { hipX: 18, hipY: -113, torsoAngle: 0.34, shoulderF: -1.56, elbowF: -0.06, shoulderB: -1.48, elbowB: -0.08, thighF: -0.68, kneeF: 0.86 },
    { hipX: 12, hipY: -115, torsoAngle: 0.24, shoulderF: -1.32, elbowF: -0.38 },
    [40, -173, 98, -0.70, 0.70, false, 0.90], [0.22, 0.40, 0.58, 0.78], 36
  ),
  SHADOW_SHURIKEN: mkSpec(
    { hipX: -6, torsoAngle: 0.08, shoulderB: -2.25, elbowB: -1.42, shoulderF: -0.95, elbowF: -1.55, torsoYaw: -0.45 },
    { hipX: 10, torsoAngle: 0.26, shoulderB: -1.52, elbowB: -0.35, torsoYaw: 0.25 },
    { hipX: 16, torsoAngle: 0.32, shoulderB: -1.22, elbowB: -0.06, shoulderF: -0.65, elbowF: -1.78, thighF: -0.58, kneeF: 0.68, torsoYaw: 0.52 },
    { hipX: 10, torsoAngle: 0.22, shoulderB: -0.85, elbowB: -0.35, torsoYaw: 0.32 },
    [36, -183, 88, -0.85, 0.42, false, 0.85], [0.18, 0.34, 0.52, 0.74], 40
  ),
};

function getStyleBaseIdle(style: FightingStyleId | undefined, t: number): Pose {
  const breath = Math.sin(t * 3.1);
  const shift = Math.sin(t * 1.55);

  switch (style) {
    case 'BOXING': {
      const weave = Math.sin(t * 4.4);
      return { ...DEFAULT_POSE, hipX: shift * 3.5, hipY: -118 + Math.abs(weave) * -2.2 + breath * 1.6, torsoAngle: 0.24 + weave * 0.04, headAngle: -0.14, shoulderF: -1.18 + breath * 0.04, elbowF: -2.12 - breath * 0.04, shoulderB: -0.96 - breath * 0.04, elbowB: -2.18 + breath * 0.04, thighF: -0.48 - shift * 0.04, kneeF: 0.62, thighB: 0.40 + shift * 0.04, kneeB: 0.16, torsoYaw: -0.24 + weave * 0.08 };
    }
    case 'MUAY_THAI': {
      const march = Math.max(0, Math.sin(t * 4.8));
      return { ...DEFAULT_POSE, hipX: shift * 2.5, hipY: -125 + breath * 2.2, torsoAngle: 0.05 + breath * 0.02, headAngle: -0.02, shoulderF: -1.24 + breath * 0.05, elbowF: -1.32 - breath * 0.04, shoulderB: -0.96 - breath * 0.04, elbowB: -1.56 + breath * 0.04, thighF: -0.46 - march * 0.14, kneeF: 0.64 + march * 0.18, thighB: 0.34, kneeB: 0.10, torsoYaw: -0.18 };
    }
    case 'TAEKWONDO': {
      const bounce = Math.abs(Math.sin(t * 7.0));
      return { ...DEFAULT_POSE, hipX: shift * 4.0, hipY: -121 - bounce * 4.2 + breath * 1.4, torsoAngle: 0.08 + breath * 0.02, headAngle: -0.04, shoulderF: -0.58 + bounce * 0.06, elbowF: -1.32, shoulderB: -0.32 - bounce * 0.05, elbowB: -1.48, thighF: -0.52 - shift * 0.05, kneeF: 0.56 + bounce * 0.08, thighB: 0.46 + shift * 0.05, kneeB: 0.12 + bounce * 0.06, torsoYaw: -0.62, shoulderTwist: -0.45, hipTwist: -0.50 };
    }
    case 'KARATE':
      return { ...DEFAULT_POSE, hipX: shift * 3.0, hipY: -115 + breath * 2.0, torsoAngle: 0.12 + breath * 0.02, headAngle: -0.05, shoulderF: -0.96 + breath * 0.04, elbowF: -1.16 - breath * 0.04, shoulderB: -0.22 - breath * 0.03, elbowB: -1.86 + breath * 0.03, thighF: -0.58 - shift * 0.03, kneeF: 0.72, thighB: 0.52 + shift * 0.03, kneeB: 0.14, torsoYaw: -0.34 };
    case 'KUNG_FU': {
      const flow = Math.sin(t * 2.4);
      return { ...DEFAULT_POSE, hipX: flow * 4.5, hipY: -122 + breath * 2.5, torsoAngle: 0.10 + flow * 0.04, headAngle: -0.06, shoulderF: -1.32 + flow * 0.08, elbowF: -0.74 - flow * 0.06, shoulderB: -0.68 - flow * 0.06, elbowB: -1.62 + flow * 0.06, thighF: -0.48 - flow * 0.04, kneeF: 0.58, thighB: 0.40 + flow * 0.04, kneeB: 0.14, torsoYaw: -0.28 + flow * 0.06 };
    }
    case 'WEAPON_SPECIALIST':
      return { ...DEFAULT_POSE, hipX: shift * 2.5, hipY: -118 + breath * 2.0, torsoAngle: 0.18 + breath * 0.02, headAngle: -0.08, shoulderF: -0.78 + breath * 0.03, elbowF: -1.12 - breath * 0.03, shoulderB: -0.52 - breath * 0.03, elbowB: -1.58 + breath * 0.03, thighF: -0.54 - shift * 0.03, kneeF: 0.64, thighB: 0.46 + shift * 0.03, kneeB: 0.12, swordDrawn: 1, swordAngle: -0.38, torsoYaw: -0.32 };
    case 'KICKBOXING':
    default:
      return { ...DEFAULT_POSE, hipX: shift * 3.0, hipY: -122 + breath * 2.4, torsoAngle: 0.14 + breath * 0.025, headAngle: -0.06, shoulderF: -0.98 + breath * 0.04, elbowF: -1.64 - breath * 0.04, shoulderB: -0.76 - breath * 0.04, elbowB: -1.78 + breath * 0.04, thighF: -0.44 - shift * 0.03, kneeF: 0.52, thighB: 0.36 + shift * 0.03, kneeB: 0.10, torsoYaw: -0.20 };
  }
}

function computeHitReactionPose(
  reaction: HitReactionType,
  baseIdle: Pose,
  t: number
): { pose: Pose; blendRate: number } {
  const wobble = Math.sin(t * 14) * 0.04;
  switch (reaction) {
    case 'LIGHT_HEAD':
      return { blendRate: 40, pose: { ...baseIdle, hipX: -6, torsoAngle: -0.18 + wobble, headAngle: -0.45, shoulderF: -0.72, elbowF: -1.25, torsoYaw: 0.22 } };
    case 'HEAVY_HEAD':
      return { blendRate: 38, pose: { ...baseIdle, hipX: -14, hipY: -110, torsoAngle: -0.52, headAngle: -0.76, shoulderF: -0.35, elbowF: -0.68, shoulderB: 0.42, elbowB: -0.55, thighF: -0.34, kneeF: 0.50, thighB: 0.54, kneeB: 0.42, torsoYaw: 0.48 } };
    case 'BODY_GUT':
      return { blendRate: 40, pose: { ...baseIdle, hipX: -8, hipY: -98, torsoAngle: 0.56, headAngle: 0.26, shoulderF: -0.18, elbowF: -1.95, shoulderB: -0.12, elbowB: -1.92, thighF: -0.68, kneeF: 0.94, thighB: 0.52, kneeB: 0.58 } };
    case 'LOW_BUCKLE':
      return { blendRate: 38, pose: { ...baseIdle, hipX: -6, hipY: -86, torsoAngle: 0.28, headAngle: -0.10, shoulderF: -0.45, elbowF: -1.35, thighF: -0.95, kneeF: 1.48, thighB: 0.42, kneeB: 0.65 } };
    case 'LAUNCH_UP':
      return { blendRate: 32, pose: { ...baseIdle, hipX: -10, hipY: -130, torsoAngle: -0.42, headAngle: -0.32, shoulderF: -2.15, elbowF: -0.75, shoulderB: -1.95, elbowB: -0.82, thighF: -0.78, kneeF: 1.05, thighB: 0.25, kneeB: 0.85 } };
    case 'KNOCKBACK':
      return { blendRate: 28, pose: { ...baseIdle, hipX: -14, hipY: -96, torsoAngle: -0.86, headAngle: -0.32, shoulderF: -0.92, elbowF: -0.52, shoulderB: 0.32, elbowB: -0.65, thighF: -0.92, kneeF: 0.64, thighB: -0.18, kneeB: 0.52 } };
    case 'GUARD_IMPACT':
      return { blendRate: 36, pose: { ...baseIdle, hipX: -8, hipY: -108, torsoAngle: -0.06, headAngle: 0.14, shoulderF: -1.42, elbowF: -1.92, shoulderB: -1.18, elbowB: -1.98, thighF: -0.52, kneeF: 0.64, thighB: 0.50, kneeB: 0.30 } };
    case 'COUNTER_STAGGER':
      return { blendRate: 40, pose: { ...baseIdle, hipX: -16, hipY: -106, torsoAngle: -0.46, headAngle: -0.42, shoulderF: 0.35, elbowF: -0.55, shoulderB: 0.62, elbowB: -0.45, thighF: -0.28, kneeF: 0.46, thighB: 0.58, kneeB: 0.48, torsoYaw: -0.55 } };
    case 'THROWN':
      return { blendRate: 24, pose: { ...baseIdle, hipX: -10, hipY: -94, torsoAngle: -2.05, headAngle: 0.22, shoulderF: -1.45, elbowF: -0.85, shoulderB: -1.15, elbowB: -0.95, thighF: -0.95, kneeF: 1.25, thighB: -0.65, kneeB: 1.15, swordDrawn: 0 } };
    case 'KNOCKDOWN':
    default:
      return { blendRate: 18, pose: { hipX: -20, hipY: -18, torsoAngle: -1.48, headAngle: 0.16, shoulderF: -0.20, elbowF: -0.30, shoulderB: 0.35, elbowB: -0.25, thighF: -1.38, kneeF: 0.22, thighB: -1.22, kneeB: 0.45, swordDrawn: 0, swordAngle: 0, torsoYaw: 0, shoulderTwist: 0, hipTwist: 0 } };
  }
}

function resolveAttackTypeFromState(state: FighterState, explicit: AttackType | null): AttackType | null {
  if (explicit) return explicit;
  if (state in ATTACK_CHOREOGRAPHY) return state as AttackType;
  return null;
}

/**
 * Computes an articulated 60fps martial arts keyframe pose from continuous fighter telemetry.
 */
export function computeTargetPose(tel: FighterRenderTelemetry): {
  pose: Pose;
  blendRate: number;
  slashArc: SlashArcVisual | null;
} {
  const t = tel.animTime;
  const baseIdle = getStyleBaseIdle(tel.fightingStyle, t);

  const activeAttack = resolveAttackTypeFromState(tel.state, tel.currentAttackType);
  if (
    activeAttack &&
    (tel.state === 'ATTACKING' || tel.state === 'SURGE' || tel.state === 'CINEMATIC_ULTIMATE' || tel.state === activeAttack)
  ) {
    return sampleFivePhasePose(ATTACK_CHOREOGRAPHY[activeAttack], clamp01(tel.attackProgress), baseIdle);
  }

  switch (tel.state) {
    case 'WALK_FWD':
    case 'WALK_BWD': {
      const dir = tel.state === 'WALK_FWD' ? 1 : -1;
      const s = Math.sin(t * 9.8 * dir);
      const c = Math.cos(t * 9.8 * dir);
      return {
        blendRate: 22, slashArc: null,
        pose: {
          ...baseIdle, hipY: baseIdle.hipY + Math.abs(c) * 3.5, torsoAngle: baseIdle.torsoAngle + dir * 0.08,
          thighF: -0.16 + s * 0.52, kneeF: 0.34 + Math.max(0, -c) * 0.56,
          thighB: 0.16 - s * 0.52, kneeB: 0.34 + Math.max(0, c) * 0.56,
          shoulderF: baseIdle.shoulderF + s * 0.12, shoulderB: baseIdle.shoulderB - s * 0.12,
        },
      };
    }
    case 'CROUCH_WALK': {
      const s = Math.sin(t * 8.4);
      const c = Math.cos(t * 8.4);
      return {
        blendRate: 24, slashArc: null,
        pose: {
          ...baseIdle, hipY: -68 + Math.abs(c) * 3, torsoAngle: 0.34, headAngle: -0.20,
          thighF: -0.96 + s * 0.32, kneeF: 1.42 + Math.max(0, -c) * 0.25,
          thighB: 0.72 - s * 0.32, kneeB: 1.28 + Math.max(0, c) * 0.25,
          shoulderF: -0.95, elbowF: -1.72,
        },
      };
    }
    case 'RUN': {
      const s = Math.sin(t * 15.0);
      const c = Math.cos(t * 15.0);
      return {
        blendRate: 24, slashArc: null,
        pose: {
          ...baseIdle, hipY: -104 + Math.abs(c) * 5, torsoAngle: 0.44, headAngle: -0.24,
          thighF: -0.25 + s * 0.85, kneeF: 0.45 + Math.max(0, -c) * 0.85,
          thighB: 0.25 - s * 0.85, kneeB: 0.45 + Math.max(0, c) * 0.85,
          shoulderF: 0.42 + s * 0.35, elbowF: -1.15, shoulderB: 0.42 - s * 0.35, elbowB: -1.15,
        },
      };
    }
    case 'DASH_FWD':
      return {
        blendRate: 34, slashArc: null,
        pose: { ...baseIdle, hipX: 16, hipY: -96, torsoAngle: 0.48, headAngle: -0.26, shoulderF: -1.10, elbowF: -1.68, shoulderB: 0.55, elbowB: -0.95, thighF: -0.88, kneeF: 1.12, thighB: 0.78, kneeB: 0.16 },
      };
    case 'DASH_BWD':
    case 'BACKSTEP': {
      const back = tel.state === 'BACKSTEP';
      return {
        blendRate: 34, slashArc: null,
        pose: { ...baseIdle, hipX: back ? -14 : -18, hipY: back ? -110 : -102, torsoAngle: back ? -0.18 : -0.28, headAngle: 0.12, shoulderF: -1.15, elbowF: -1.68, shoulderB: -0.75, elbowB: -1.75, thighF: -0.32, kneeF: 0.42, thighB: 0.68, kneeB: 0.72 },
      };
    }
    case 'DODGE_LEFT':
    case 'DODGE_RIGHT': {
      const dir = tel.state === 'DODGE_LEFT' ? -1 : 1;
      return {
        blendRate: 38, slashArc: null,
        pose: { ...baseIdle, hipX: dir * 8, hipY: -92, torsoAngle: 0.28, headAngle: -0.16, shoulderF: -1.25, elbowF: -2.05, shoulderB: -1.05, elbowB: -2.10, thighF: -0.74, kneeF: 0.98, thighB: 0.58, kneeB: 0.52, torsoYaw: dir * 0.68, shoulderTwist: dir * 0.55 },
      };
    }
    case 'DUCK':
    case 'CROUCH': {
      const duck = tel.state === 'DUCK';
      return {
        blendRate: duck ? 34 : 26, slashArc: null,
        pose: { ...baseIdle, hipY: (duck ? -62 : -68) + Math.sin(t * 3.1) * 1.4, torsoAngle: duck ? 0.36 : 0.30, headAngle: -0.20, thighF: -1.12, kneeF: 1.52, thighB: 0.82, kneeB: 1.38, shoulderF: duck ? -1.18 : -0.88, elbowF: duck ? -2.05 : -1.65, shoulderB: duck ? -0.98 : -0.68, elbowB: duck ? -2.05 : -1.72 },
      };
    }
    case 'JUMP':
    case 'FALL': {
      const rising = tel.vy < 0;
      return {
        blendRate: 24, slashArc: null,
        pose: { ...baseIdle, hipY: -112, torsoAngle: rising ? 0.14 : 0.24, thighF: rising ? -1.05 : -0.75, kneeF: rising ? 1.45 : 0.85, thighB: rising ? 0.35 : 0.15, kneeB: rising ? 0.95 : 0.45, shoulderF: rising ? -1.45 : -1.05, elbowF: -1.1, shoulderB: rising ? -1.2 : -0.8, elbowB: -1.2 },
      };
    }
    case 'LAND':
      return { blendRate: 28, slashArc: null, pose: { ...baseIdle, hipY: -88, torsoAngle: 0.32, thighF: -0.78, kneeF: 1.15, thighB: 0.65, kneeB: 0.95 } };
    case 'BLOCK':
      return { blendRate: 34, slashArc: null, pose: { ...baseIdle, hipX: -6, hipY: -110, torsoAngle: 0.04, headAngle: 0.08, shoulderF: -1.35, elbowF: -1.82, shoulderB: -1.08, elbowB: -1.92, thighF: -0.48, kneeF: 0.58, thighB: 0.48, kneeB: 0.28, torsoYaw: -0.25 } };
    case 'PARRY':
      return { blendRate: 44, slashArc: null, pose: { ...baseIdle, hipX: 4, hipY: -114, torsoAngle: 0.10, headAngle: -0.04, shoulderF: -1.58, elbowF: -1.12, shoulderB: -0.95, elbowB: -1.85, thighF: -0.50, kneeF: 0.58, thighB: 0.42, kneeB: 0.14, torsoYaw: -0.48, shoulderTwist: -0.58 } };
    case 'CLINCH':
      return { blendRate: 30, slashArc: null, pose: { ...baseIdle, hipX: 16, hipY: -112, torsoAngle: 0.22, headAngle: 0.10, shoulderF: -1.42, elbowF: -1.08, shoulderB: -1.28, elbowB: -1.22, thighF: -0.52, kneeF: 0.62, thighB: 0.48, kneeB: 0.24, torsoYaw: -0.15 } };
    case 'COUNTER':
      return { blendRate: 40, slashArc: null, pose: { ...baseIdle, hipX: -8, hipY: -106, torsoAngle: -0.06, shoulderF: -1.38, elbowF: -1.88, shoulderB: -0.25, elbowB: -1.92, thighF: -0.60, kneeF: 0.74, thighB: 0.52, kneeB: 0.22, torsoYaw: -0.48, shoulderTwist: -0.62 } };
    case 'CHARGING':
      return { blendRate: 18, slashArc: null, pose: { ...baseIdle, hipY: -102 + Math.sin(t * 16) * 2, torsoAngle: -0.04, shoulderF: -0.35, elbowF: -1.35, shoulderB: -0.35, elbowB: -1.35, thighF: -0.58, kneeF: 0.72, thighB: 0.58, kneeB: 0.72 } };
    case 'GUARD_STUN':
      return { ...computeHitReactionPose(tel.hitReaction ?? 'GUARD_IMPACT', baseIdle, t), slashArc: null };
    case 'GUARD_BREAK':
      return { ...computeHitReactionPose('COUNTER_STAGGER', baseIdle, t), slashArc: null };
    case 'HIT_STAGGER':
    case 'STAGGER':
      return { ...computeHitReactionPose(tel.hitReaction ?? 'LIGHT_HEAD', baseIdle, t), slashArc: null };
    case 'KNOCKBACK':
      return { ...computeHitReactionPose(tel.hitReaction ?? 'KNOCKBACK', baseIdle, t), slashArc: null };
    case 'THROWN':
      return { ...computeHitReactionPose('THROWN', baseIdle, t), slashArc: null };
    case 'KNOCKDOWN':
    case 'DEFEAT':
      return { ...computeHitReactionPose('KNOCKDOWN', baseIdle, t), slashArc: null };
    case 'GET_UP':
    case 'RECOVERY':
      return { blendRate: 22, slashArc: null, pose: { ...baseIdle, hipX: 4, hipY: -78, torsoAngle: 0.42, headAngle: -0.22, shoulderF: -0.82, elbowF: -1.45, shoulderB: -0.28, elbowB: -0.55, thighF: -1.08, kneeF: 1.42, thighB: 0.65, kneeB: 1.25 } };
    case 'VICTORY':
      return { blendRate: 12, slashArc: null, pose: { ...baseIdle, hipY: -118, torsoAngle: 0.04, headAngle: 0.02, shoulderF: -0.25, elbowF: -1.35, shoulderB: 0.15, elbowB: -0.45, thighF: -0.28, kneeF: 0.22, thighB: 0.28, kneeB: 0.14, swordDrawn: 1, swordAngle: -1.45 } };
    case 'IDLE':
    default:
      return { pose: baseIdle, blendRate: 18, slashArc: null };
  }
}
