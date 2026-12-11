// tests/combat_mechanics.test.ts
// PHASE 2B - TDD UNIT & INTEGRATION TEST SUITE FOR ARENA X COMBAT OVERHAUL
// Executable directly with: npx tsx --test tests/combat_mechanics.test.ts

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { CombatEngine } from '../src/game/combat/CombatEngine';
import { ComboEngine, ComboId } from '../src/game/combat/ComboEngine';
import { StyleMovesets } from '../src/game/combat/StyleMovesets';
import { HitboxInstance, HurtboxInstance } from '../src/game/combat/CombatTypes';
import { AnimeFighter2D } from '../src/game/2d/AnimeFighter2D';
import { FighterAIController, AIPersonality } from '../src/game/ai/FighterAIController';
import { ROSTER_FIGHTERS, FighterId } from '../src/game/characters/RosterConfig';
import { AttackType, FightingStyleId, FighterInputs, HitReactionType } from '../src/types';

function createEmptyInputs(overrides: Partial<FighterInputs> = {}): FighterInputs {
  return {
    moveLeft: false,
    moveRight: false,
    jump: false,
    crouch: false,
    punch: false,
    kick: false,
    block: false,
    run: false,
    dodgeLeft: false,
    dodgeRight: false,
    backstep: false,
    dashFwd: false,
    grapple: false,
    parry: false,
    punchLight: false,
    punchHeavy: false,
    kickLight: false,
    kickHeavy: false,
    special: false,
    special2: false,
    special3: false,
    charge: false,
    ultimate: false,
    ...overrides,
  };
}

function makeHitbox(type: AttackType, overrides: Partial<HitboxInstance> = {}): HitboxInstance {
  const cfg = CombatEngine.ATTACK_CONFIGS[type];
  return {
    owner: 'P1',
    type,
    x: 1120,
    y: 420,
    radius: cfg?.radius ?? 100,
    damage: cfg?.damage ?? 12,
    knockback: cfg?.knockback ?? 140,
    verticalKnockback: cfg?.verticalKnockback ?? 0,
    height: cfg?.height ?? 'MID',
    hitStun: cfg?.hitStun ?? 0.25,
    guardStun: cfg?.guardStun ?? 0.18,
    guardDamage: cfg?.guardDamage ?? 15,
    chipDamageRatio: cfg?.chipDamageRatio ?? 0.05,
    impactSound: cfg?.impactSound ?? 'PUNCH',
    facing: 1,
    ...overrides,
  };
}

function makeHurtbox(overrides: Partial<HurtboxInstance> = {}): HurtboxInstance {
  return {
    owner: 'P2',
    x: 1060,
    y: 300,
    width: 120,
    height: 260,
    isInvulnerable: false,
    ...overrides,
  };
}

// ============================================================================
// 1. ATTACK CONFIGS & 5-PHASE TIMING + STYLE MOVESETS
// ============================================================================
describe('1. CombatEngine.ATTACK_CONFIGS & 5-Phase Attack Timing', () => {
  const ALL_ATTACK_TYPES: AttackType[] = [
    // Punches & Elbows
    'JAB', 'CROSS', 'LEFT_HOOK', 'RIGHT_HOOK', 'BODY_PUNCH', 'DOUBLE_PUNCH',
    'BACKFIST', 'SPINNING_BACKFIST', 'ELBOW_STRIKE',
    'PUNCH_LEFT', 'PUNCH_RIGHT', 'PUNCH_LIGHT', 'PUNCH_HEAVY', 'PUNCH_FORWARD',
    'UPPERCUT', 'COMBO_PUNCH',
    // Kicks
    'SIDE_KICK', 'HOOK_KICK', 'AXE_KICK', 'SPINNING_HEEL_KICK', 'BACK_KICK',
    'FLYING_KICK', 'DOUBLE_KICK',
    'KICK_FRONT', 'KICK_LIGHT', 'KICK_HEAVY', 'KICK_HIGH', 'KICK_LOW', 'ROUNDHOUSE',
    // Air Attacks
    'JUMP_PUNCH', 'JUMP_KICK',
    // Knees, Sweeps, Grapples & Counters
    'KNEE_STRIKE', 'FLYING_KNEE', 'SWEEP', 'TAKEDOWN',
    'CLINCH_GRAB', 'PUSH_AWAY', 'THROW', 'COUNTER_PUNCH', 'COUNTER_KICK',
    // Specials & Ultimates
    'ENERGY_PUNCH', 'BLUE_WAVE', 'FLASH_DASH', 'SKY_BREAKER', 'ULTIMATE_CELESTIAL_BURST',
    'SHADOW_STRIKE', 'DARK_ORB', 'PHANTOM_DASH', 'VOID_IMPACT', 'ULTIMATE_ECLIPSE_DOMINION',
    'SPECIAL', 'CRIMSON_FIREBALL', 'SHADOW_SHURIKEN',
  ];

  it('covers all punches, kicks, knees, elbows, sweeps, grapples, counters, and specials', () => {
    for (const attackType of ALL_ATTACK_TYPES) {
      const cfg = CombatEngine.ATTACK_CONFIGS[attackType];
      assert.ok(cfg, `Missing ATTACK_CONFIGS entry for ${attackType}`);
      assert.equal(cfg.id, attackType, `ATTACK_CONFIGS[${attackType}].id should match key`);
      assert.ok(cfg.totalDuration > 0, `${attackType} totalDuration must be positive`);
      assert.ok(cfg.damage >= 0, `${attackType} damage must be non-negative`);
    }
  });

  it('enforces 5-phase timing invariant (0 < anticipationEnd <= activeStart < activeEnd <= followThroughEnd < 1) on every attack', () => {
    for (const attackType of ALL_ATTACK_TYPES) {
      const cfg = CombatEngine.ATTACK_CONFIGS[attackType];
      assert.ok(cfg, `Missing config for ${attackType}`);
      assert.equal(typeof cfg.anticipationEnd, 'number', `${attackType} missing anticipationEnd`);
      assert.equal(typeof cfg.activeStart, 'number', `${attackType} missing activeStart`);
      assert.equal(typeof cfg.activeEnd, 'number', `${attackType} missing activeEnd`);
      assert.equal(typeof cfg.followThroughEnd, 'number', `${attackType} missing followThroughEnd`);

      const ant = cfg.anticipationEnd!;
      const actS = cfg.activeStart!;
      const actE = cfg.activeEnd!;
      const fol = cfg.followThroughEnd!;

      assert.ok(ant > 0, `${attackType}: anticipationEnd (${ant}) must be > 0`);
      assert.ok(ant <= actS, `${attackType}: anticipationEnd (${ant}) must be <= activeStart (${actS})`);
      assert.ok(actS < actE, `${attackType}: activeStart (${actS}) must be < activeEnd (${actE})`);
      assert.ok(actE <= fol, `${attackType}: activeEnd (${actE}) must be <= followThroughEnd (${fol})`);
      assert.ok(fol < 1, `${attackType}: followThroughEnd (${fol}) must be < 1`);
    }
  });

  it('marks sweeps, grapples, counters, and weapon/style movesets with accurate metadata', () => {
    assert.equal(CombatEngine.ATTACK_CONFIGS.SWEEP.isSweep, true);
    assert.equal(CombatEngine.ATTACK_CONFIGS.SWEEP.height, 'LOW');

    for (const grapple of ['CLINCH_GRAB', 'THROW', 'TAKEDOWN', 'PUSH_AWAY'] as AttackType[]) {
      assert.equal(
        CombatEngine.ATTACK_CONFIGS[grapple].isGrapple,
        true,
        `${grapple} should have isGrapple = true`
      );
    }

    for (const counter of ['COUNTER_PUNCH', 'COUNTER_KICK'] as AttackType[]) {
      assert.equal(
        CombatEngine.ATTACK_CONFIGS[counter].isCounter,
        true,
        `${counter} should have isCounter = true`
      );
    }

    // StyleMovesets integration across all 7 fighting styles
    const styles: FightingStyleId[] = [
      'KARATE', 'TAEKWONDO', 'BOXING', 'MUAY_THAI', 'KUNG_FU', 'KICKBOXING', 'WEAPON_SPECIALIST',
    ];
    for (const style of styles) {
      const moveset = StyleMovesets.getMoveset(style);
      assert.ok(moveset, `Missing StyleMovesets entry for ${style}`);
      const styleAttacks = StyleMovesets.getAllAttacks(style);
      assert.ok(styleAttacks.length >= 6, `${style} should provide a full set of style attacks`);
      for (const atk of styleAttacks) {
        assert.ok(CombatEngine.ATTACK_CONFIGS[atk], `${style} references unknown attack ${atk}`);
      }
    }

    assert.ok(StyleMovesets.getAllAttacks('MUAY_THAI').includes('KNEE_STRIKE'));
    assert.ok(StyleMovesets.getAllAttacks('MUAY_THAI').includes('ELBOW_STRIKE'));
    assert.ok(StyleMovesets.getAllAttacks('BOXING').includes('JAB'));
    assert.ok(StyleMovesets.getAllAttacks('BOXING').includes('UPPERCUT'));
    assert.ok(StyleMovesets.getAllAttacks('TAEKWONDO').includes('AXE_KICK'));
    assert.equal(StyleMovesets.getMoveset('WEAPON_SPECIALIST').weaponEnabled, true);
  });
});

// ============================================================================
// 2. COMBO ENGINE (COMBOS A-F, BUFFERING, CANCEL WINDOWS, SCALING, RESET)
// ============================================================================
describe('2. ComboEngine — Routes A-F, Buffering, Cancel Windows, Scaling & Reset', () => {
  it('defines all six canonical Combo Routes A through F', () => {
    const expectedIds: ComboId[] = ['A', 'B', 'C', 'D', 'E', 'F'];
    for (const id of expectedIds) {
      const route = ComboEngine.COMBO_ROUTES[id];
      assert.ok(route, `ComboEngine.COMBO_ROUTES missing route ${id}`);
      assert.equal(route.id, id);
      assert.ok(route.steps.length >= 2, `Combo ${id} must have at least 2 steps`);
    }
  });

  it('recognizes and executes Combo A: Jab -> Cross -> Hook -> Roundhouse', () => {
    const combo = new ComboEngine();

    const s1 = combo.resolveNextMove('JAB', { currentAttack: null });
    assert.equal(s1?.attack, 'JAB');
    combo.recordHit(s1!.attack, CombatEngine.ATTACK_CONFIGS.JAB.damage, 0.1);

    const s2 = combo.resolveNextMove('CROSS', {
      currentAttack: 'JAB',
      hitConfirmed: true,
      attackProgress: 0.45,
    });
    assert.equal(s2?.attack, 'CROSS');
    assert.equal(s2?.comboId, 'A');
    combo.recordHit(s2!.attack, CombatEngine.ATTACK_CONFIGS.CROSS.damage, 0.3);

    const s3 = combo.resolveNextMove('HOOK', {
      currentAttack: 'CROSS',
      hitConfirmed: true,
      attackProgress: 0.45,
    });
    assert.ok(s3?.attack === 'LEFT_HOOK' || s3?.attack === 'RIGHT_HOOK');
    assert.equal(s3?.comboId, 'A');
    combo.recordHit(s3!.attack, CombatEngine.ATTACK_CONFIGS[s3!.attack].damage, 0.55);

    const s4 = combo.resolveNextMove('ROUNDHOUSE', {
      currentAttack: s3!.attack,
      hitConfirmed: true,
      attackProgress: 0.48,
    });
    assert.equal(s4?.attack, 'ROUNDHOUSE');
    assert.equal(s4?.comboId, 'A');
    combo.recordHit(s4!.attack, CombatEngine.ATTACK_CONFIGS.ROUNDHOUSE.damage, 0.85);

    assert.equal(combo.activeComboId, 'A');
    assert.equal(combo.comboCount, 4);
  });

  it('recognizes and executes Combo B: Low Kick -> Body Punch -> Uppercut', () => {
    const combo = new ComboEngine();

    const s1 = combo.resolveNextMove('LOW_KICK', { currentAttack: null });
    assert.equal(s1?.attack, 'KICK_LOW');
    combo.recordHit(s1!.attack, CombatEngine.ATTACK_CONFIGS.KICK_LOW.damage, 0.1);

    const s2 = combo.resolveNextMove('BODY_PUNCH', {
      currentAttack: 'KICK_LOW',
      hitConfirmed: true,
      attackProgress: 0.45,
    });
    assert.equal(s2?.attack, 'BODY_PUNCH');
    assert.equal(s2?.comboId, 'B');
    combo.recordHit(s2!.attack, CombatEngine.ATTACK_CONFIGS.BODY_PUNCH.damage, 0.35);

    const s3 = combo.resolveNextMove('UPPERCUT', {
      currentAttack: 'BODY_PUNCH',
      hitConfirmed: true,
      attackProgress: 0.48,
    });
    assert.equal(s3?.attack, 'UPPERCUT');
    assert.equal(s3?.comboId, 'B');
    combo.recordHit(s3!.attack, CombatEngine.ATTACK_CONFIGS.UPPERCUT.damage, 0.65);

    assert.equal(combo.activeComboId, 'B');
    assert.equal(combo.comboCount, 3);
  });

  it('recognizes and executes Combo C: Jab -> Hook -> Spinning Back Kick', () => {
    const combo = new ComboEngine();

    const s1 = combo.resolveNextMove('JAB', { currentAttack: null });
    assert.equal(s1?.attack, 'JAB');
    combo.recordHit(s1!.attack, CombatEngine.ATTACK_CONFIGS.JAB.damage, 0.1);

    const s2 = combo.resolveNextMove('HOOK', {
      currentAttack: 'JAB',
      hitConfirmed: true,
      attackProgress: 0.45,
    });
    assert.ok(s2?.attack === 'LEFT_HOOK' || s2?.attack === 'RIGHT_HOOK');
    combo.recordHit(s2!.attack, CombatEngine.ATTACK_CONFIGS[s2!.attack].damage, 0.32);

    const s3 = combo.resolveNextMove('BACK_KICK', {
      currentAttack: s2!.attack,
      hitConfirmed: true,
      attackProgress: 0.48,
    });
    assert.ok(s3?.attack === 'BACK_KICK' || s3?.attack === 'SPINNING_HEEL_KICK');
    assert.equal(s3?.comboId, 'C');
    combo.recordHit(s3!.attack, CombatEngine.ATTACK_CONFIGS[s3!.attack].damage, 0.62);

    assert.equal(combo.activeComboId, 'C');
    assert.equal(combo.comboCount, 3);
  });

  it('recognizes and executes Combo D: Block/Parry -> Counter Punch -> Knee Strike', () => {
    const combo = new ComboEngine();

    const s1 = combo.resolveNextMove('COUNTER_PUNCH', {
      currentAttack: null,
      afterBlockOrParry: true,
    });
    assert.equal(s1?.attack, 'COUNTER_PUNCH');
    assert.equal(s1?.comboId, 'D');
    combo.recordHit(s1!.attack, CombatEngine.ATTACK_CONFIGS.COUNTER_PUNCH.damage, 0.15);

    const s2 = combo.resolveNextMove('KNEE', {
      currentAttack: 'COUNTER_PUNCH',
      hitConfirmed: true,
      attackProgress: 0.45,
    });
    assert.equal(s2?.attack, 'KNEE_STRIKE');
    assert.equal(s2?.comboId, 'D');
    combo.recordHit(s2!.attack, CombatEngine.ATTACK_CONFIGS.KNEE_STRIKE.damage, 0.42);

    assert.equal(combo.activeComboId, 'D');
    assert.equal(combo.comboCount, 2);
  });

  it('recognizes and executes Combo E: Dodge -> Body Hook -> High Kick', () => {
    const combo = new ComboEngine();

    const s1 = combo.resolveNextMove('HOOK', {
      currentAttack: null,
      afterDodge: true,
    });
    assert.ok(
      s1?.attack === 'BODY_PUNCH' || s1?.attack === 'LEFT_HOOK' || s1?.attack === 'RIGHT_HOOK'
    );
    assert.equal(s1?.comboId, 'E');
    combo.recordHit(s1!.attack, CombatEngine.ATTACK_CONFIGS[s1!.attack].damage, 0.18);

    const s2 = combo.resolveNextMove('HIGH_KICK', {
      currentAttack: s1!.attack,
      hitConfirmed: true,
      attackProgress: 0.48,
    });
    assert.equal(s2?.attack, 'KICK_HIGH');
    assert.equal(s2?.comboId, 'E');
    combo.recordHit(s2!.attack, CombatEngine.ATTACK_CONFIGS.KICK_HIGH.damage, 0.48);

    assert.equal(combo.activeComboId, 'E');
    assert.equal(combo.comboCount, 2);
  });

  it('recognizes and executes Combo F: Jump Kick -> Land -> Follow-up Punch', () => {
    const combo = new ComboEngine();

    const s1 = combo.resolveNextMove('JUMP_KICK', { currentAttack: null });
    assert.equal(s1?.attack, 'JUMP_KICK');
    combo.recordHit('JUMP_KICK', CombatEngine.ATTACK_CONFIGS.JUMP_KICK.damage, 0.1);

    const s2 = combo.resolveNextMove('LIGHT_PUNCH', {
      currentAttack: 'JUMP_KICK',
      hitConfirmed: true,
      justLanded: true,
      attackProgress: 0.65,
    });
    assert.ok(
      s2?.attack === 'CROSS' || s2?.attack === 'PUNCH_FORWARD' || s2?.attack === 'JAB',
      `Expected follow-up punch after jump kick landing, got ${s2?.attack}`
    );
    assert.equal(s2?.comboId, 'F');
    combo.recordHit(s2!.attack, CombatEngine.ATTACK_CONFIGS[s2!.attack].damage, 0.35);

    assert.equal(combo.activeComboId, 'F');
    assert.equal(combo.comboCount, 2);
  });

  it('buffers inputs within the buffer window and expires stale buffered inputs', () => {
    const combo = new ComboEngine();

    combo.bufferInput('CROSS', 1.0);
    assert.equal(combo.hasBufferedInput(1.05), true);
    assert.equal(combo.consumeBufferedInput(1.10), 'CROSS');
    // Consuming clears buffer
    assert.equal(combo.consumeBufferedInput(1.11), null);

    // Expired input (> buffer window) returns null
    combo.bufferInput('ROUNDHOUSE', 2.0);
    assert.equal(combo.hasBufferedInput(2.5), false);
    assert.equal(combo.consumeBufferedInput(2.5), null);
  });

  it('allows hit-confirm cancellation only during valid contact/follow-through window after hit confirm', () => {
    const combo = new ComboEngine();

    // Whiffed attack cannot cancel
    assert.equal(combo.canCancel('JAB', 0.45, false), false);
    // Early anticipation before active contact cannot cancel even if flagged
    assert.equal(combo.canCancel('JAB', 0.05, true), false);
    // Active / follow-through hit-confirmed attack CAN cancel
    assert.equal(combo.canCancel('JAB', 0.45, true), true);
  });

  it('applies monotonically decreasing combo damage scaling with floor >= 0.35', () => {
    const combo = new ComboEngine();
    const scales: number[] = [];

    for (let hit = 1; hit <= 15; hit++) {
      const scale = combo.getDamageScaling(hit);
      scales.push(scale);
      assert.ok(scale >= 0.35, `Scaling at hit ${hit} (${scale}) dropped below 0.35 floor`);
      assert.ok(scale <= 1.0, `Scaling at hit ${hit} (${scale}) exceeded 1.0`);
    }

    assert.equal(scales[0], 1.0, 'First hit must deal 100% unscaled damage');
    assert.ok(scales[1] < scales[0], 'Second hit must scale down from first hit');
    assert.ok(scales[2] < scales[1], 'Third hit must scale down from second hit');
    assert.ok(scales[14] >= 0.35 && scales[14] <= 0.40, 'Deep combo must reach >= 0.35 floor');
  });

  it('resets cleanly when interrupted by an incoming hit', () => {
    const combo = new ComboEngine();
    combo.recordHit('JAB', 8, 0.1);
    combo.recordHit('CROSS', 10, 0.3);
    combo.bufferInput('HOOK', 0.32);

    assert.equal(combo.comboCount, 2);
    combo.onInterruptedByHit();

    assert.equal(combo.comboCount, 0);
    assert.equal(combo.activeComboId, null);
    assert.equal(combo.hitConfirmed, false);
    assert.equal(combo.consumeBufferedInput(0.35), null);
  });
});

// ============================================================================
// 3. DEFENSE & COUNTER SYSTEM (HIGH/LOW GUARD, PARRY, DODGE, GUARD BREAK)
// ============================================================================
describe('3. Defense & Counter System (Guard, Parry, Dodge, Guard Break)', () => {
  it('High guard blocks HIGH and MID attacks, and is beaten by LOW attacks', () => {
    const hurtbox = makeHurtbox();

    const highStrike = makeHitbox('KICK_HIGH', { height: 'HIGH', damage: 22 });
    const midStrike = makeHitbox('BODY_PUNCH', { height: 'MID', damage: 14 });
    const lowStrike = makeHitbox('KICK_LOW', { height: 'LOW', damage: 12 });

    const resHigh = CombatEngine.resolveAttackHit(highStrike, hurtbox, 'BLOCK', false, -1, 100);
    assert.equal(resHigh.isBlocked, true, 'Standing guard must block HIGH');

    const resMid = CombatEngine.resolveAttackHit(midStrike, hurtbox, 'BLOCK', false, -1, 100);
    assert.equal(resMid.isBlocked, true, 'Standing guard must block MID');

    const resLow = CombatEngine.resolveAttackHit(lowStrike, hurtbox, 'BLOCK', false, -1, 100);
    assert.equal(resLow.isBlocked, false, 'LOW strike must pierce standing high guard');
    assert.equal(resLow.hitConnected, true);
    assert.equal(resLow.damageDealt, lowStrike.damage);
  });

  it('Low guard blocks LOW and MID attacks, and is beaten by HIGH/overhead attacks', () => {
    const hurtbox = makeHurtbox();

    const lowStrike = makeHitbox('SWEEP', { height: 'LOW', damage: 14 });
    const midStrike = makeHitbox('PUNCH_HEAVY', { height: 'MID', damage: 16 });
    const overheadStrike = makeHitbox('JUMP_KICK', { height: 'HIGH', damage: 15 });

    const evalLow = CombatEngine.evaluateDefense(lowStrike, {
      defenderState: 'BLOCK',
      defenderFacing: -1,
      isCrouching: true,
      guardMeter: 100,
    });
    assert.equal(evalLow.isBlocked, true, 'Low guard must block LOW');

    const evalMid = CombatEngine.evaluateDefense(midStrike, {
      defenderState: 'BLOCK',
      defenderFacing: -1,
      isCrouching: true,
      guardMeter: 100,
    });
    assert.equal(evalMid.isBlocked, true, 'Low guard must block MID');

    const resOverhead = CombatEngine.resolveAttackHit(overheadStrike, hurtbox, 'BLOCK', true, -1, 100);
    assert.equal(resOverhead.isBlocked, false, 'HIGH/overhead attack must beat crouching low guard');
    assert.equal(resOverhead.hitConnected, true);
  });

  it('perfect-timing parry negates damage, consumes zero health, sets isParried = true, and opens counter window', () => {
    const defender = new AnimeFighter2D('P2', 1120, -1, 'SHADOW');
    const attacker = new AnimeFighter2D('P1', 960, 1, 'KAI');
    const startHealth = defender.currentHealth;

    // Trigger parry input on defender
    defender.handleInput(createEmptyInputs({ parry: true }), attacker);
    assert.equal(defender.state, 'PARRY');

    const incoming = makeHitbox('PUNCH_HEAVY', { damage: 20, height: 'MID' });
    const evalDef = CombatEngine.evaluateDefense(incoming, {
      defenderState: defender.state,
      defenderFacing: defender.facing,
      isParrying: true,
      parryActiveTime: 0.06,
      guardMeter: defender.guardMeter,
    });
    assert.equal(evalDef.isParried, true);
    assert.equal(evalDef.counterWindowOpened, true);

    const res = CombatEngine.resolveAttackHit(
      incoming,
      defender.getHurtbox(),
      defender.state,
      false,
      defender.facing,
      defender.guardMeter,
      { isParrying: true, parryTimer: 0.06 }
    );

    assert.equal(res.isParried, true);
    assert.equal(res.isBlocked, false);
    assert.equal(res.damageDealt, 0);

    defender.applyHitResult(res, attacker.facing);
    assert.equal(defender.currentHealth, startHealth, 'Parry must consume zero health');
    assert.ok(defender.counterWindowTimer > 0, 'Parry must open a counterattack bonus window');

    // Mistimed parry after active parry window expires should NOT parry
    const expiredEval = CombatEngine.evaluateDefense(incoming, {
      defenderState: 'PARRY',
      defenderFacing: -1,
      isParrying: false,
      parryActiveTime: 0.35,
      guardMeter: 100,
    });
    assert.equal(expiredEval.isParried, false);
  });

  it('dodges (DODGE_LEFT, DODGE_RIGHT, BACKSTEP, DUCK) avoid hits cleanly with active-phase i-frames and high-evade ducking', () => {
    const hurtbox = makeHurtbox();
    const highPunch = makeHitbox('JAB', { height: 'HIGH', damage: 8 });
    const highKick = makeHitbox('KICK_HIGH', { height: 'HIGH', damage: 22 });
    const midStrike = makeHitbox('BODY_PUNCH', { height: 'MID', damage: 14 });
    const lowStrike = makeHitbox('KICK_LOW', { height: 'LOW', damage: 12 });

    // 1. Directional dodges grant brief i-frames during active evade phase
    for (const dodgeState of ['DODGE_LEFT', 'DODGE_RIGHT', 'BACKSTEP'] as const) {
      const evadeRes = CombatEngine.resolveAttackHit(
        midStrike,
        hurtbox,
        dodgeState,
        false,
        -1,
        100,
        { isDodging: true, dodgeProgress: 0.30 }
      );
      assert.equal(evadeRes.hitConnected, false, `${dodgeState} active phase must evade hit`);
      assert.equal(evadeRes.damageDealt, 0);

      // Late recovery outside i-frame window is punishable
      const lateRes = CombatEngine.resolveAttackHit(
        midStrike,
        hurtbox,
        dodgeState,
        false,
        -1,
        100,
        { isDodging: false, dodgeProgress: 0.92 }
      );
      assert.equal(lateRes.hitConnected, true, `${dodgeState} late recovery must lose i-frames`);
    }

    // 2. DUCK evades HIGH punches/kicks, while remaining hit by MID and LOW
    const duckVsHighPunch = CombatEngine.resolveAttackHit(highPunch, hurtbox, 'DUCK', true, -1, 100);
    assert.equal(duckVsHighPunch.hitConnected, false, 'DUCK must evade HIGH punch');
    assert.equal(duckVsHighPunch.damageDealt, 0);

    const duckVsHighKick = CombatEngine.resolveAttackHit(highKick, hurtbox, 'DUCK', true, -1, 100);
    assert.equal(duckVsHighKick.hitConnected, false, 'DUCK must evade HIGH kick');
    assert.equal(duckVsHighKick.damageDealt, 0);

    const duckVsMid = CombatEngine.resolveAttackHit(midStrike, hurtbox, 'DUCK', true, -1, 100);
    assert.equal(duckVsMid.hitConnected, true, 'MID strike still connects against DUCK');

    const duckVsLow = CombatEngine.resolveAttackHit(lowStrike, hurtbox, 'DUCK', true, -1, 100);
    assert.equal(duckVsLow.hitConnected, true, 'LOW strike still connects against DUCK');

    // 3. Fighter state transitions for dodge inputs
    const f1 = new AnimeFighter2D('P1', 950, 1, 'KAI');
    const f2 = new AnimeFighter2D('P2', 1200, -1, 'SHADOW');

    f1.handleInput(createEmptyInputs({ dodgeLeft: true }), f2);
    assert.equal(f1.state, 'DODGE_LEFT');

    const f3 = new AnimeFighter2D('P1', 950, 1, 'KAI');
    f3.handleInput(createEmptyInputs({ dodgeRight: true }), f2);
    assert.equal(f3.state, 'DODGE_RIGHT');

    const f4 = new AnimeFighter2D('P1', 950, 1, 'KAI');
    const startX = f4.x;
    f4.handleInput(createEmptyInputs({ backstep: true }), f2);
    assert.equal(f4.state, 'BACKSTEP');
    f4.update(0.12, f2);
    assert.ok(f4.x < startX, 'BACKSTEP should move P1 backward away from P2');
  });

  it('triggers Guard Break when guardMeter drops <= 0', () => {
    const hurtbox = makeHurtbox();
    const heavy = makeHitbox('PUNCH_HEAVY', { damage: 20, guardDamage: 30, height: 'MID' });

    const res = CombatEngine.resolveAttackHit(heavy, hurtbox, 'BLOCK', false, -1, 25);
    assert.equal(res.isGuardBreak, true, 'Guard break must trigger when guardMeter - guardDamage <= 0');
    assert.equal(res.isBlocked, false);
    assert.equal(res.hitConnected, true);

    const defender = new AnimeFighter2D('P2', 1150, -1, 'SHADOW');
    defender.guardMeter = 25;
    defender.state = 'BLOCK';
    defender.applyHitResult(res, 1);

    assert.equal(defender.state, 'GUARD_BREAK');
    assert.equal(defender.guardMeter, 0);
  });
});

// ============================================================================
// 4. STAMINA SYSTEM
// ============================================================================
describe('4. Stamina System — Consumption, Exhaustion Anti-Spam, & Recovery', () => {
  it('consumes stamina for heavy attacks, sprinting, dodging, heavy blocks, and specials', () => {
    const p2 = new AnimeFighter2D('P2', 1250, -1, 'SHADOW');

    // Heavy attack consumes stamina
    const heavyUser = new AnimeFighter2D('P1', 950, 1, 'KAI');
    const initialStamina = heavyUser.stamina;
    assert.equal(initialStamina, heavyUser.maxStamina);
    heavyUser.handleInput(createEmptyInputs({ punch: true, punchHeavy: true }), p2);
    assert.ok(heavyUser.stamina < initialStamina, 'Heavy attack must consume stamina');

    // Sprinting consumes stamina over dt
    const runner = new AnimeFighter2D('P1', 950, 1, 'KAI');
    const runnerStart = runner.stamina;
    runner.handleInput(createEmptyInputs({ moveRight: true, run: true }), p2);
    runner.update(0.25, p2);
    assert.ok(runner.stamina < runnerStart, 'Sprinting must consume stamina');

    // Dodging consumes stamina
    const dodger = new AnimeFighter2D('P1', 950, 1, 'KAI');
    const dodgerStart = dodger.stamina;
    dodger.handleInput(createEmptyInputs({ backstep: true }), p2);
    assert.ok(dodger.stamina < dodgerStart, 'Dodging must consume stamina');

    // Special consumes stamina
    const specialUser = new AnimeFighter2D('P1', 950, 1, 'KAI');
    specialUser.superMeter = 50;
    const specialStart = specialUser.stamina;
    specialUser.handleInput(createEmptyInputs({ special: true }), p2);
    assert.ok(specialUser.stamina < specialStart, 'Special attack must consume stamina');

    // Heavy block drains defender stamina
    const blocker = new AnimeFighter2D('P2', 1120, -1, 'SHADOW');
    blocker.state = 'BLOCK';
    const blockerStart = blocker.stamina;
    const heavyHit = makeHitbox('ROUNDHOUSE', { damage: 24, guardDamage: 32, height: 'HIGH' });
    const blockRes = CombatEngine.resolveAttackHit(heavyHit, blocker.getHurtbox(), 'BLOCK', false, -1, 100);
    blocker.applyHitResult(blockRes, 1);
    assert.ok(blocker.stamina < blockerStart, 'Blocking a heavy attack must consume stamina');
  });

  it('prevents spamming stamina-costing attacks, dodges, and specials when stamina is insufficient', () => {
    const p1 = new AnimeFighter2D('P1', 950, 1, 'KAI');
    const p2 = new AnimeFighter2D('P2', 1250, -1, 'SHADOW');
    p1.superMeter = 100;
    p1.stamina = 1; // Insufficient for heavy / dodge / special

    p1.handleInput(createEmptyInputs({ punch: true, punchHeavy: true }), p2);
    assert.notEqual(p1.state, 'ATTACKING', 'Heavy attack must be blocked when stamina is insufficient');
    assert.equal(p1.currentAttackType, null);
    assert.ok(p1.stamina >= 0, 'Stamina must never go negative');

    p1.handleInput(createEmptyInputs({ dodgeLeft: true }), p2);
    assert.notEqual(p1.state, 'DODGE_LEFT', 'Dodge must be blocked when stamina is insufficient');

    p1.handleInput(createEmptyInputs({ special: true }), p2);
    assert.notEqual(p1.state, 'ATTACKING', 'Special must be blocked when stamina is insufficient');
  });

  it('recovers stamina cleanly during idle and walking', () => {
    const p1 = new AnimeFighter2D('P1', 950, 1, 'KAI');
    const p2 = new AnimeFighter2D('P2', 1350, -1, 'SHADOW');

    p1.stamina = 40;
    p1.handleInput(createEmptyInputs(), p2);
    p1.update(0.5, p2);
    const afterIdle = p1.stamina;
    assert.ok(afterIdle > 40, 'Idle state must regenerate stamina');

    p1.handleInput(createEmptyInputs({ moveRight: true }), p2);
    p1.update(0.5, p2);
    assert.ok(p1.stamina > afterIdle, 'Walking state must continue recovering stamina');

    // Clamp at maxStamina
    for (let i = 0; i < 20; i++) {
      p1.handleInput(createEmptyInputs(), p2);
      p1.update(0.5, p2);
    }
    assert.equal(p1.stamina, p1.maxStamina, 'Stamina recovery must clamp cleanly at maxStamina');
  });
});

// ============================================================================
// 5. GRAPPLE & CLOSE COMBAT
// ============================================================================
describe('5. Grapple & Close Combat (<= 115px Range, Sync States, Anti-Overlap)', () => {
  it('refuses to trigger clinch/throw outside close grapple range (> 115px)', () => {
    const p1 = new AnimeFighter2D('P1', 950, 1, 'KAI');
    const p2 = new AnimeFighter2D('P2', 1066, -1, 'SHADOW'); // distance = 116px > 115px

    p1.handleInput(createEmptyInputs({ grapple: true }), p2);
    p1.update(1 / 60, p2);
    p2.update(1 / 60, p1);

    assert.notEqual(p1.state, 'CLINCH');
    assert.notEqual(p2.state, 'CLINCH');
    assert.notEqual(p2.state, 'THROWN');
    assert.equal(p1.clinchPartnerId ?? null, null);
    assert.equal(p2.clinchPartnerId ?? null, null);
  });

  it('triggers clinch/throw within <= 115px (including exact 115px boundary), sets synchronized states, and prevents fighter overlap', () => {
    const p1 = new AnimeFighter2D('P1', 950, 1, 'KAI');
    const p2 = new AnimeFighter2D('P2', 1065, -1, 'SHADOW'); // distance = 115px <= 115px

    p1.handleInput(createEmptyInputs({ grapple: true }), p2);
    p1.update(1 / 60, p2);
    p2.update(1 / 60, p1);

    assert.ok(
      p1.state === 'CLINCH' || p1.currentAttackType === 'CLINCH_GRAB' || p1.currentAttackType === 'THROW',
      `Attacker should enter CLINCH or execute clinch/throw, got state=${p1.state}, attack=${p1.currentAttackType}`
    );
    assert.ok(
      p2.state === 'CLINCH' || p2.state === 'THROWN',
      `Defender must enter synchronized CLINCH or THROWN state, got ${p2.state}`
    );
    assert.equal(p1.clinchPartnerId, 'P2');
    assert.equal(p2.clinchPartnerId, 'P1');

    // Ensure overlap prevention holds during close grapple updates
    for (let i = 0; i < 15; i++) {
      p1.update(1 / 60, p2);
      p2.update(1 / 60, p1);
    }
    const separation = Math.abs(p2.x - p1.x);
    assert.ok(separation >= 60, `Grappled fighters must not overlap (separation = ${separation})`);
  });
});

// ============================================================================
// 6. HIT REACTIONS
// ============================================================================
describe('6. Hit Reactions (BODY_GUT, HEAVY_HEAD, LOW_BUCKLE, LAUNCH_UP, GUARD_IMPACT)', () => {
  const cases: Array<{
    label: string;
    attack: AttackType;
    isBlocked: boolean;
    expected: HitReactionType;
  }> = [
    { label: 'Body punch produces BODY_GUT', attack: 'BODY_PUNCH', isBlocked: false, expected: 'BODY_GUT' },
    { label: 'Head kick produces HEAVY_HEAD', attack: 'KICK_HIGH', isBlocked: false, expected: 'HEAVY_HEAD' },
    { label: 'Low kick produces LOW_BUCKLE', attack: 'KICK_LOW', isBlocked: false, expected: 'LOW_BUCKLE' },
    { label: 'Uppercut produces LAUNCH_UP', attack: 'UPPERCUT', isBlocked: false, expected: 'LAUNCH_UP' },
    { label: 'Guard block produces GUARD_IMPACT', attack: 'PUNCH_HEAVY', isBlocked: true, expected: 'GUARD_IMPACT' },
  ];

  for (const tc of cases) {
    it(tc.label, () => {
      const cfg = CombatEngine.ATTACK_CONFIGS[tc.attack];
      assert.ok(cfg, `Missing config for ${tc.attack}`);

      const hitbox = makeHitbox(tc.attack, {
        height: cfg.height,
        damage: cfg.damage,
        knockback: cfg.knockback,
        verticalKnockback: cfg.verticalKnockback,
        guardDamage: cfg.guardDamage,
      });
      const defender = new AnimeFighter2D('P2', 1120, -1, 'SHADOW');
      if (tc.isBlocked) {
        defender.state = 'BLOCK';
        defender.guardMeter = 100;
      }

      const res = CombatEngine.resolveAttackHit(
        hitbox,
        defender.getHurtbox(),
        defender.state,
        false,
        defender.facing,
        defender.guardMeter
      );

      assert.equal(res.hitReaction, tc.expected, `Expected hitReaction ${tc.expected} for ${tc.attack}`);
      defender.applyHitResult(res, 1);
      assert.equal(
        defender.getStats().hitReaction,
        tc.expected,
        `Defender stats should record hitReaction ${tc.expected}`
      );
    });
  }
});

// ============================================================================
// 7. AI BOT PERSONALITIES & ADAPTIVE BEHAVIOR
// ============================================================================
describe('7. FighterAIController Personalities & Adaptive Tactical Behavior', () => {
  const PERSONALITIES: AIPersonality[] = [
    'AGGRESSIVE', 'DEFENSIVE', 'TECHNICAL', 'BALANCED', 'EXPERT',
  ];

  it('supports all 5 AI personalities and maps default personalities in ROSTER_FIGHTERS', () => {
    for (const personality of PERSONALITIES) {
      const ai = new FighterAIController('NORMAL', personality);
      assert.equal(ai.personality, personality);
      ai.setPersonality('EXPERT');
      assert.equal(ai.personality, 'EXPERT');
    }

    for (const id of Object.keys(ROSTER_FIGHTERS) as FighterId[]) {
      const p = ROSTER_FIGHTERS[id].defaultAIPersonality;
      assert.ok(p && PERSONALITIES.includes(p), `${id} has invalid defaultAIPersonality: ${p}`);
    }
  });

  it('adapts decisions by distance, stamina, and opponent animation/recovery', () => {
    // A. Long-distance adaptation: should advance or fire projectile, never whiff short-range melee
    const aiFar = new FighterAIController('HARD', 'BALANCED');
    const selfFar = new AnimeFighter2D('P2', 1650, -1, 'SHADOW');
    const oppFar = new AnimeFighter2D('P1', 950, 1, 'KAI'); // 700px away
    const farInputs = aiFar.evaluateAction(selfFar, oppFar);
    assert.equal(farInputs.punch, false, 'AI must not whiff punch at 700px distance');
    assert.equal(farInputs.grapple ?? false, false, 'AI must not attempt grapple at 700px distance');
    assert.ok(
      farInputs.moveLeft || farInputs.special,
      'AI at 700px should close distance toward P1 or zone with special'
    );

    // B. Low-stamina adaptation: conserves stamina when stamina is critically low
    const aiLowStam = new FighterAIController('HARD', 'AGGRESSIVE');
    const selfLow = new AnimeFighter2D('P2', 1150, -1, 'SHADOW');
    const oppMid = new AnimeFighter2D('P1', 950, 1, 'KAI');
    selfLow.stamina = 4; // Critically low
    for (let i = 0; i < 15; i++) {
      const out = aiLowStam.evaluateAction(selfLow, oppMid);
      assert.equal(out.punchHeavy ?? false, false, 'Low-stamina AI must not waste stamina on heavy punch');
      assert.equal(out.kickHeavy ?? false, false, 'Low-stamina AI must not waste stamina on heavy kick');
      assert.equal(out.run ?? false, false, 'Low-stamina AI must not sprint while exhausted');
    }

    // C. Opponent recovery / guard-break punish adaptation
    const aiTech = new FighterAIController('HARD', 'TECHNICAL');
    const selfTech = new AnimeFighter2D('P2', 1130, -1, 'SHADOW');
    const oppRecovery = new AnimeFighter2D('P1', 950, 1, 'KAI');
    oppRecovery.state = 'GUARD_BREAK';
    let punishCount = 0;
    for (let i = 0; i < 20; i++) {
      const out = aiTech.evaluateAction(selfTech, oppRecovery);
      if (out.punch || out.kick || out.special || out.grapple) punishCount++;
    }
    assert.ok(punishCount >= 8, `TECHNICAL AI should punish GUARD_BREAK reliably (got ${punishCount}/20)`);

    // D. Opponent active low attack defensive reaction (DEFENSIVE / EXPERT)
    const aiDef = new FighterAIController('HARD', 'DEFENSIVE');
    const selfDef = new AnimeFighter2D('P2', 1130, -1, 'SHADOW');
    const oppAttackingLow = new AnimeFighter2D('P1', 950, 1, 'KAI');
    oppAttackingLow.currentAttackType = 'KICK_LOW';
    oppAttackingLow.state = 'ATTACKING';
    oppAttackingLow.attackTimer = 0.20;
    oppAttackingLow.attackDuration = 0.28;
    let defendedLowCount = 0;
    for (let i = 0; i < 20; i++) {
      const out = aiDef.evaluateAction(selfDef, oppAttackingLow);
      if ((out.block && out.crouch) || out.dodgeLeft || out.dodgeRight || out.backstep || out.parry) {
        defendedLowCount++;
      }
    }
    assert.ok(defendedLowCount >= 8, `DEFENSIVE AI should react to incoming low attack (got ${defendedLowCount}/20)`);

    // E. AGGRESSIVE commits to significantly more attacks than DEFENSIVE in neutral
    const aiAggro = new FighterAIController('NORMAL', 'AGGRESSIVE');
    const aiTurtle = new FighterAIController('NORMAL', 'DEFENSIVE');
    const fAggro = new AnimeFighter2D('P2', 1150, -1, 'BLAZE');
    const fTurtle = new AnimeFighter2D('P2', 1150, -1, 'TERRA');
    const neutralOpp = new AnimeFighter2D('P1', 950, 1, 'KAI');

    let aggroAttacks = 0;
    let turtleAttacks = 0;
    for (let i = 0; i < 60; i++) {
      const aOut = aiAggro.evaluateAction(fAggro, neutralOpp);
      if (aOut.punch || aOut.kick || aOut.special || aOut.grapple) aggroAttacks++;
      const dOut = aiTurtle.evaluateAction(fTurtle, neutralOpp);
      if (dOut.punch || dOut.kick || dOut.special || dOut.grapple) turtleAttacks++;
    }
    assert.ok(
      aggroAttacks > turtleAttacks,
      `AGGRESSIVE (${aggroAttacks}) should attack more frequently than DEFENSIVE (${turtleAttacks})`
    );
  });

  it('does NOT spam identical attacks repeatedly over 20 consecutive decision cycles', () => {
    for (const personality of PERSONALITIES) {
      const ai = new FighterAIController('HARD', personality);
      const self = new AnimeFighter2D('P2', 1140, -1, 'KAI');
      const opponent = new AnimeFighter2D('P1', 950, 1, 'SHADOW');

      const signatures: string[] = [];
      let maxConsecutiveSameAttack = 0;
      let currentRun = 0;
      let lastAttackSig: string | null = null;

      for (let cycle = 0; cycle < 20; cycle++) {
        // Keep fighters in strike range with healthy stamina across all 20 decision cycles
        self.stamina = self.maxStamina;
        self.superMeter = 50;
        const inputs = ai.evaluateAction(self, opponent);

        const attackSig = inputs.grapple
          ? 'GRAPPLE'
          : inputs.special
          ? 'SPECIAL'
          : inputs.punchHeavy
          ? 'PUNCH_HEAVY'
          : inputs.punchLight || inputs.punch
          ? inputs.crouch ? 'UPPERCUT' : 'PUNCH_LIGHT'
          : inputs.kickHeavy
          ? 'KICK_HEAVY'
          : inputs.kickLight || inputs.kick
          ? inputs.crouch ? 'KICK_LOW' : 'KICK_LIGHT'
          : null;

        if (attackSig) {
          signatures.push(attackSig);
          if (attackSig === lastAttackSig) {
            currentRun++;
          } else {
            lastAttackSig = attackSig;
            currentRun = 1;
          }
          if (currentRun > maxConsecutiveSameAttack) {
            maxConsecutiveSameAttack = currentRun;
          }
        }
      }

      assert.ok(
        maxConsecutiveSameAttack <= 2,
        `Personality ${personality} spammed identical attack ${maxConsecutiveSameAttack} times in a row (signatures: ${signatures.join(', ')})`
      );
      if (signatures.length >= 3) {
        const distinctAttacks = new Set(signatures);
        assert.ok(
          distinctAttacks.size >= 2,
          `Personality ${personality} used only ${distinctAttacks.size} distinct attack type(s) over 20 cycles`
        );
      }
    }
  });
});
