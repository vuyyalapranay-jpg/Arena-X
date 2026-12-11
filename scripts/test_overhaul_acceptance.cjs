const { chromium } = require('playwright');
const http = require('http');
const net = require('net');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn, execSync } = require('child_process');

function resolveArtifactDir(argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out' && argv[i + 1]) return path.resolve(argv[i + 1]);
    if (argv[i].startsWith('--out=')) return path.resolve(argv[i].slice('--out='.length));
  }
  if (process.env.ARTIFACT_DIR && process.env.ARTIFACT_DIR.trim()) {
    return path.resolve(process.env.ARTIFACT_DIR.trim());
  }
  return path.join(os.tmpdir(), 'arena-x-overhaul-acceptance');
}

const ARTIFACT_DIR = resolveArtifactDir(process.argv.slice(2));

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await new Promise((resolve) => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      });
      req.on('error', () => resolve(false));
      req.setTimeout(1000, () => {
        req.destroy();
        resolve(false);
      });
    });
    if (ok) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Vite preview server did not become ready at ${url} within ${timeoutMs}ms`);
}

function killProcessTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /pid ${proc.pid} /T /F`, { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    // ignore cleanup errors
  }
}

async function getTelemetry(page) {
  return page.evaluate(() => {
    const eng = window.__ARENA_X_ENGINE__;
    if (!eng) return null;
    const p1 = eng.fighterP1;
    const p2 = eng.fighterP2;
    return {
      gameState: eng.gameState,
      roundTransitionTimer: eng.roundTransitionTimer,
      isP2AI: eng.isP2AI,
      aiPersonality: eng.aiController?.personality,
      aiDifficulty: eng.aiController?.difficulty,
      separation: Math.abs(p2.x - p1.x),
      p1: {
        x: p1.x,
        y: p1.y,
        groundY: p1.groundY,
        jumpOffsetY: p1.jumpOffsetY,
        vx: p1.vx,
        vy: p1.vy,
        facing: p1.facing,
        state: p1.state,
        attack: p1.currentAttackType,
        isGrounded: p1.isGrounded,
        stamina: p1.stamina,
        maxStamina: p1.maxStamina,
        health: p1.currentHealth,
        guardMeter: p1.guardMeter,
        superMeter: p1.superMeter,
        comboCount: p1.comboCount,
        isParrying: p1.isParrying,
        isDodging: p1.isDodging,
        hitReaction: p1.hitReaction,
        clinchPartnerId: p1.clinchPartnerId,
        fightingStyle: p1.fightingStyle,
      },
      p2: {
        x: p2.x,
        y: p2.y,
        groundY: p2.groundY,
        jumpOffsetY: p2.jumpOffsetY,
        vx: p2.vx,
        vy: p2.vy,
        facing: p2.facing,
        state: p2.state,
        attack: p2.currentAttackType,
        isGrounded: p2.isGrounded,
        stamina: p2.stamina,
        maxStamina: p2.maxStamina,
        health: p2.currentHealth,
        guardMeter: p2.guardMeter,
        superMeter: p2.superMeter,
        comboCount: p2.comboCount,
        isParrying: p2.isParrying,
        isDodging: p2.isDodging,
        hitReaction: p2.hitReaction,
        clinchPartnerId: p2.clinchPartnerId,
        fightingStyle: p2.fightingStyle,
      },
    };
  });
}

async function waitForFighting(page, errors = [], timeoutMs = 35000) {
  await page.bringToFront();
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeoutMs) {
    last = await getTelemetry(page);
    if (last && last.gameState === 'FIGHTING') return last;
    await page.waitForTimeout(100);
  }
  const domSnap = await page.evaluate(() => ({
    hasCanvas: !!document.querySelector('canvas'),
    hasMenu: !!document.querySelector('.menu-btn.play-btn'),
    hasEngine: !!window.__ARENA_X_ENGINE__,
    textPreview: document.body.innerText.slice(0, 200),
  }));
  throw new Error(`Engine never reached FIGHTING state. last=${JSON.stringify(last)} dom=${JSON.stringify(domSnap)} errors=${JSON.stringify(errors)}`);
}

async function tapKey(page, code, holdMs = 95) {
  await page.keyboard.down(code);
  await page.waitForTimeout(holdMs);
  await page.keyboard.up(code);
}

async function tapTouchBtn(page, selector, holdMs = 100) {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`Missing element ${sel}`);
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const t = new Touch({ identifier: 42, target: el, clientX: cx, clientY: cy });
    el.dispatchEvent(new TouchEvent('touchstart', { touches: [t], targetTouches: [t], changedTouches: [t], bubbles: true }));
  }, selector);
  await page.waitForTimeout(holdMs);
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const t = new Touch({ identifier: 42, target: el, clientX: cx, clientY: cy });
    el.dispatchEvent(new TouchEvent('touchend', { touches: [], targetTouches: [], changedTouches: [t], bubbles: true }));
  }, selector);
}

async function sampleStates(page, durationMs, intervalMs = 60) {
  const samples = [];
  const start = Date.now();
  while (Date.now() - start < durationMs) {
    const t = await getTelemetry(page);
    if (t) samples.push(t);
    await page.waitForTimeout(intervalMs);
  }
  return samples;
}

function assertInvariants(samples, label) {
  for (const s of samples) {
    assert(Number.isFinite(s.p1.x) && Number.isFinite(s.p1.y), `${label}: P1 NaN coords`);
    assert(Number.isFinite(s.p2.x) && Number.isFinite(s.p2.y), `${label}: P2 NaN coords`);
    if (s.p1.isGrounded) {
      assert(Math.abs(s.p1.jumpOffsetY) < 0.5 && Math.abs(s.p1.y - s.p1.groundY) < 0.5, `${label}: P1 floating while grounded (y=${s.p1.y}, jumpOffsetY=${s.p1.jumpOffsetY})`);
    }
    if (s.p2.isGrounded) {
      assert(Math.abs(s.p2.jumpOffsetY) < 0.5 && Math.abs(s.p2.y - s.p2.groundY) < 0.5, `${label}: P2 floating while grounded (y=${s.p2.y}, jumpOffsetY=${s.p2.jumpOffsetY})`);
    }
    assert(s.separation >= 60, `${label}: Fighter overlap violation (separation=${s.separation.toFixed(1)}px < 60px)`);
    assert(s.p1.stamina >= 0 && s.p1.stamina <= s.p1.maxStamina + 0.01, `${label}: P1 stamina out of range (${s.p1.stamina})`);
    assert(s.p2.stamina >= 0 && s.p2.stamina <= s.p2.maxStamina + 0.01, `${label}: P2 stamina out of range (${s.p2.stamina})`);
  }
}

async function runDesktopAcceptance(browser, baseUrl, errors) {
  console.log('\n=== DESKTOP 1280x720 ACCEPTANCE SUITE ===');
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();

  page.on('pageerror', (err) => errors.push(`[Desktop pageerror] ${err.message}`));
  page.on('requestfailed', (req) => errors.push(`[Desktop requestfailed] ${req.url()} (${req.failure()?.errorText})`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[Desktop console.error] ${msg.text()}`);
  });

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('.menu-btn.play-btn', { timeout: 10000 });
  await page.click('.menu-btn.play-btn');

  const initial = await waitForFighting(page, errors);
  console.log(`Entered VERSUS duel: P1=${initial.p1.fightingStyle}, P2=${initial.p2.fightingStyle}, AI=${initial.aiPersonality}`);

  // Pause AI temporarily for deterministic P1 mechanics & clean idle screenshot
  await page.evaluate(() => window.__ARENA_X_ENGINE__.setP2AI(false));
  await page.waitForTimeout(350);

  // 1) Idle stance & HUD + Stamina bars verification + Screenshot 1
  const idleSamples = await sampleStates(page, 600, 50);
  assertInvariants(idleSamples, 'Idle');
  assert(idleSamples.some((s) => s.p1.state === 'IDLE'), 'P1 should be in IDLE state');

  const hudChecks = await page.evaluate(() => {
    const hud = document.querySelector('.sf2-minimal-hud-top');
    const p1Health = document.querySelector('.sf2-p1-fill');
    const p2Health = document.querySelector('.sf2-p2-fill');
    const p1Stamina = document.querySelector('.sf2-stamina-p1');
    const p2Stamina = document.querySelector('.sf2-stamina-p2');
    return {
      hasHud: !!hud && hud.getBoundingClientRect().height > 0,
      hasHealth: !!p1Health && !!p2Health,
      hasStamina: !!p1Stamina && !!p2Stamina && p1Stamina.getBoundingClientRect().width > 50 && p2Stamina.getBoundingClientRect().width > 50,
    };
  });
  assert(hudChecks.hasHud && hudChecks.hasHealth && hudChecks.hasStamina, `Sunset HUD or stamina bars missing: ${JSON.stringify(hudChecks)}`);

  const shot1 = path.join(ARTIFACT_DIR, 'overhaul-desktop-1-idle-hud.png');
  await page.screenshot({ path: shot1 });
  console.log(`Captured Screenshot 1: ${shot1}`);

  // 2) Walk fwd / walk bwd / sprint / crouch / crouch-walk / jump-land / quick dash
  const startX = (await getTelemetry(page)).p1.x;
  await page.keyboard.down('KeyD');
  const walkFwdSamples = await sampleStates(page, 260, 25);
  await page.keyboard.up('KeyD');
  assertInvariants(walkFwdSamples, 'WalkFwd');
  assert(walkFwdSamples.some((s) => s.p1.state === 'WALK_FWD'), 'Walk forward did not enter WALK_FWD');
  assert(walkFwdSamples[walkFwdSamples.length - 1].p1.x > startX + 15, 'Walk forward did not advance P1.x');

  const afterWalkFwdX = (await getTelemetry(page)).p1.x;
  await page.keyboard.down('KeyA');
  const walkBwdSamples = await sampleStates(page, 260, 25);
  await page.keyboard.up('KeyA');
  assertInvariants(walkBwdSamples, 'WalkBwd');
  assert(walkBwdSamples.some((s) => s.p1.state === 'WALK_BWD'), 'Walk backward did not enter WALK_BWD');
  assert(walkBwdSamples[walkBwdSamples.length - 1].p1.x < afterWalkFwdX - 10, 'Walk backward did not retreat P1.x');

  // Sprint (ShiftLeft + KeyD) & Stamina depletion
  const preSprintStam = (await getTelemetry(page)).p1.stamina;
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyD');
  const sprintSamples = await sampleStates(page, 550, 25);
  const minSprintStam = Math.min(...sprintSamples.map((s) => s.p1.stamina));
  await page.keyboard.up('KeyD');
  await page.keyboard.up('ShiftLeft');
  assertInvariants(sprintSamples, 'Sprint');
  assert(sprintSamples.some((s) => s.p1.state === 'RUN'), 'Sprint did not enter RUN');
  assert(minSprintStam < preSprintStam - 1, `Sprint did not deplete stamina (${preSprintStam} -> min ${minSprintStam})`);

  // Crouch & Crouch-Walk
  await page.keyboard.down('KeyS');
  const crouchSamples = await sampleStates(page, 180, 30);
  assert(crouchSamples.some((s) => s.p1.state === 'CROUCH'), 'Crouch did not enter CROUCH');
  await page.keyboard.down('KeyD');
  const crouchWalkSamples = await sampleStates(page, 200, 30);
  await page.keyboard.up('KeyD');
  await page.keyboard.up('KeyS');
  assertInvariants([...crouchSamples, ...crouchWalkSamples], 'Crouch');
  assert(crouchWalkSamples.some((s) => s.p1.state === 'CROUCH_WALK'), 'Crouch walk did not enter CROUCH_WALK');

  // Jump & Land (tap KeyW briefly, then wait for landing)
  await tapKey(page, 'KeyW', 110);
  const jumpSamples = await sampleStates(page, 1800, 60);
  assertInvariants(jumpSamples, 'JumpLand');
  assert(jumpSamples.some((s) => s.p1.state === 'JUMP' && !s.p1.isGrounded && s.p1.jumpOffsetY < -20), 'Jump did not go airborne');
  // Wait up to 6s if software FPS stretched jump simulation time
  let landed = jumpSamples[jumpSamples.length - 1];
  const landWaitStart = Date.now();
  while ((!landed.p1.isGrounded || landed.p1.jumpOffsetY !== 0) && Date.now() - landWaitStart < 6000) {
    await page.waitForTimeout(80);
    landed = await getTelemetry(page);
  }
  assert(landed.p1.isGrounded && landed.p1.jumpOffsetY === 0, `Fighter did not land cleanly on floor (isGrounded=${landed.p1.isGrounded}, jumpOffsetY=${landed.p1.jumpOffsetY})`);

  // Quick Dash (double-tap KeyD synchronized to rAF frames)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const tapStart = Date.now();
  await page.keyboard.down('KeyD');
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  await page.keyboard.up('KeyD');
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  const tapGapMs = Date.now() - tapStart;
  await page.keyboard.down('KeyD');
  const dashSamples = await sampleStates(page, 320, 60);
  await page.keyboard.up('KeyD');
  assertInvariants(dashSamples, 'DashFwd');
  assert(dashSamples.some((s) => s.p1.state === 'DASH_FWD'), `Double-tap KeyD did not trigger DASH_FWD (gapMs=${tapGapMs}, states=${[...new Set(dashSamples.map(s=>s.p1.state))]})`);

  // Stamina regeneration check
  const stamAfterDash = Math.min(...dashSamples.map((s) => s.p1.stamina));
  await page.waitForTimeout(900);
  const stamAfterIdle = (await getTelemetry(page)).p1.stamina;
  assert(stamAfterIdle > stamAfterDash + 3, `Stamina did not regenerate during idle (${stamAfterDash.toFixed(1)} -> ${stamAfterIdle.toFixed(1)})`);

  // 3) Dodges (KeyQ / KeyE) & Parry (KeyH tap) & Block (KeyH hold)
  await page.keyboard.down('KeyQ');
  const dodgeLSamples = await sampleStates(page, 320, 25);
  await page.keyboard.up('KeyQ');
  assertInvariants(dodgeLSamples, 'DodgeLeft');
  assert(dodgeLSamples.some((s) => s.p1.state === 'DODGE_LEFT' && s.p1.isDodging), 'KeyQ did not trigger DODGE_LEFT');

  await page.waitForTimeout(300);
  await page.keyboard.down('KeyE');
  const dodgeRSamples = await sampleStates(page, 320, 25);
  await page.keyboard.up('KeyE');
  assertInvariants(dodgeRSamples, 'DodgeRight');
  assert(dodgeRSamples.some((s) => s.p1.state === 'DODGE_RIGHT' && s.p1.isDodging), 'KeyE did not trigger DODGE_RIGHT');

  await page.waitForTimeout(350);
  await page.keyboard.down('KeyH');
  const guardSamples = await sampleStates(page, 380, 25);
  await page.keyboard.up('KeyH');
  assert(guardSamples.some((s) => s.p1.state === 'PARRY' && s.p1.isParrying), `KeyH tap did not enter PARRY (states=${[...new Set(guardSamples.map(s=>s.p1.state))]})`);
  assert(guardSamples.some((s) => s.p1.state === 'BLOCK'), `KeyH hold did not transition to BLOCK (states=${[...new Set(guardSamples.map(s=>s.p1.state))]})`);

  // 4) Close range multi-hit combo execution (KeyF, KeyR, KeyG, KeyT) + Screenshot 2
  // Walk close to P2
  let tel = await getTelemetry(page);
  if (tel.separation > 110) {
    await page.keyboard.down('KeyD');
    const startMove = Date.now();
    while (Date.now() - startMove < 4000) {
      tel = await getTelemetry(page);
      if (tel.separation <= 105) break;
      await page.waitForTimeout(35);
    }
    await page.keyboard.up('KeyD');
  }

  const p2PreComboHp = (await getTelemetry(page)).p2.health;
  const comboObserved = [];
  const comboKeys = ['KeyF', 'KeyR', 'KeyG', 'KeyT'];
  let capturedCombatShot = false;
  const shot2 = path.join(ARTIFACT_DIR, 'overhaul-desktop-2-combat-action.png');

  for (let i = 0; i < comboKeys.length; i++) {
    const k = comboKeys[i];
    await page.keyboard.down(k);
    const stepSamples = await sampleStates(page, 230, 35);
    await page.keyboard.up(k);
    assertInvariants(stepSamples, `Combo_${k}`);
    comboObserved.push(...stepSamples);
    if (!capturedCombatShot && k === 'KeyT') {
      await page.screenshot({ path: shot2 });
      capturedCombatShot = true;
      console.log(`Captured Screenshot 2: ${shot2}`);
    }
  }

  const postComboTel = await getTelemetry(page);
  const maxComboSeen = Math.max(...comboObserved.map((s) => s.p1.comboCount));
  const hitReactionsSeen = [...new Set(comboObserved.map((s) => s.p2.hitReaction).filter(Boolean))];
  assert(postComboTel.p2.health < p2PreComboHp, `Multi-hit combo dealt no damage (${p2PreComboHp} -> ${postComboTel.p2.health})`);
  assert(maxComboSeen >= 2, `Expected multi-hit comboCount >= 2, observed max ${maxComboSeen}`);
  assert(hitReactionsSeen.length >= 1, 'Expected P2 hitReaction telemetry during combo');

  // 5) Knockdown & Get-up via Sweep (KeyS + KeyT) + Grapple (KeyB) + Throw (KeyS + KeyB) + Screenshot 3
  await page.waitForTimeout(800);
  tel = await getTelemetry(page);
  if (tel.separation > 135) {
    await page.keyboard.down('KeyD');
    const tMove = Date.now();
    while (Date.now() - tMove < 2500) {
      tel = await getTelemetry(page);
      if (tel.separation <= 125) break;
      await page.waitForTimeout(40);
    }
    await page.keyboard.up('KeyD');
  }
  await page.keyboard.down('KeyS');
  await page.keyboard.down('KeyT');
  const kdPressSamples = await sampleStates(page, 180, 35);
  await page.keyboard.up('KeyT');
  await page.keyboard.up('KeyS');
  const kdFollowSamples = await sampleStates(page, 1500, 45);
  const kdSamples = [...kdPressSamples, ...kdFollowSamples];
  assertInvariants(kdSamples, 'KnockdownGetUp');
  const sawKnockdown = kdSamples.some((s) => s.p2.state === 'KNOCKDOWN' || s.p2.hitReaction === 'KNOCKDOWN');
  const sawGetUpRecovery = kdSamples.some((s) => s.p2.state === 'RECOVERY' || s.p2.state === 'GET_UP');
  assert(sawKnockdown, `Sweep (KeyS+KeyT) did not trigger KNOCKDOWN state/hitReaction on P2 (states=${[...new Set(kdSamples.map(s=>s.p2.state))]})`);
  assert(sawGetUpRecovery, `Knockdown did not transition into get-up RECOVERY (states=${[...new Set(kdSamples.map(s=>s.p2.state))]})`);

  // Move within grapple range (<= 115px) and verify Grapple (KeyB) & Throw (KeyS + KeyB)
  await page.waitForTimeout(400);
  tel = await getTelemetry(page);
  if (tel.separation > 95) {
    await page.keyboard.down('KeyD');
    const t0 = Date.now();
    while (Date.now() - t0 < 3000) {
      tel = await getTelemetry(page);
      if (tel.separation <= 92) break;
      await page.waitForTimeout(30);
    }
    await page.keyboard.up('KeyD');
  }

  await page.keyboard.down('KeyB');
  const clinchSamples = await sampleStates(page, 300, 25);
  await page.keyboard.up('KeyB');
  assertInvariants(clinchSamples, 'Clinch');
  assert(clinchSamples.some((s) => s.p1.state === 'CLINCH' && s.p2.state === 'CLINCH'), 'KeyB within <= 115px did not trigger synchronized CLINCH');

  // Wait for clinch to end, re-close if needed, then execute Throw (KeyS + KeyB) & capture Screenshot 3
  await page.waitForTimeout(850);
  tel = await getTelemetry(page);
  if (tel.separation > 95) {
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(300);
    await page.keyboard.up('KeyD');
  }
  await page.keyboard.down('KeyS');
  await page.keyboard.down('KeyB');
  await page.waitForTimeout(130);
  await page.keyboard.up('KeyB');
  await page.keyboard.up('KeyS');
  const shot3 = path.join(ARTIFACT_DIR, 'overhaul-desktop-3-defense-throw.png');
  await page.screenshot({ path: shot3 });
  console.log(`Captured Screenshot 3: ${shot3}`);
  const throwSamples = await sampleStates(page, 600, 30);
  assertInvariants(throwSamples, 'Throw');
  assert(throwSamples.some((s) => s.p2.state === 'THROWN' || s.p2.hitReaction === 'THROWN'), 'KeyS+KeyB grapple did not trigger THROWN state on P2');

  // 6) Verify AI personalities fighting without spamming
  const personalities = ['AGGRESSIVE', 'DEFENSIVE', 'TECHNICAL', 'BALANCED', 'EXPERT'];
  await page.evaluate(() => {
    const eng = window.__ARENA_X_ENGINE__;
    eng.fighterP1.currentHealth = 100;
    eng.fighterP2.currentHealth = 100;
    eng.setP2AI(true, 'HARD');
  });

  const aiReport = {};
  for (const pers of personalities) {
    await page.evaluate((p) => {
      window.__ARENA_X_ENGINE__.aiController.setPersonality(p);
    }, pers);
    const aiSamples = await sampleStates(page, 900, 45);
    assertInvariants(aiSamples, `AI_${pers}`);

    // Track distinct states & attacks to verify active non-spamming behavior
    const states = new Set(aiSamples.map((s) => s.p2.state));
    const attacks = aiSamples.map((s) => s.p2.attack).filter(Boolean);
    const distinctAttacks = new Set(attacks);
    // Check consecutive identical attack transitions (ignoring same attack frame holds)
    const attackTransitions = [];
    for (let i = 0; i < aiSamples.length; i++) {
      const atk = aiSamples[i].p2.attack;
      if (atk && (attackTransitions.length === 0 || aiSamples[i - 1]?.p2.state !== 'ATTACKING')) {
        attackTransitions.push(atk);
      }
    }
    let maxConsec = 1;
    let curConsec = 1;
    for (let i = 1; i < attackTransitions.length; i++) {
      if (attackTransitions[i] === attackTransitions[i - 1]) {
        curConsec++;
        maxConsec = Math.max(maxConsec, curConsec);
      } else {
        curConsec = 1;
      }
    }
    assert(maxConsec <= 2, `AI personality ${pers} spammed identical attack ${maxConsec} times in a row`);
    aiReport[pers] = { states: [...states], attacks: [...distinctAttacks], maxConsec };
  }

  console.log('Desktop E2E telemetry verified:', JSON.stringify({
    maxComboSeen,
    hitReactionsSeen,
    aiPersonalitiesTested: Object.keys(aiReport),
  }));

  await context.close();
}

async function runMobileAcceptance(browser, baseUrl, errors) {
  console.log('\n=== MOBILE 844x390 TOUCH ACCEPTANCE SUITE ===');
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();

  page.on('pageerror', (err) => errors.push(`[Mobile pageerror] ${err.message}`));
  page.on('requestfailed', (req) => errors.push(`[Mobile requestfailed] ${req.url()} (${req.failure()?.errorText})`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[Mobile console.error] ${msg.text()}`);
  });

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('.menu-btn.play-btn', { timeout: 10000 });
  await page.tap('.menu-btn.play-btn');

  await waitForFighting(page, errors);
  await page.evaluate(() => window.__ARENA_X_ENGINE__.setP2AI(false));
  await page.waitForTimeout(300);

  // Verify no horizontal/vertical overflow and all touch controls fit cleanly inside 844x390
  const layoutAudit = await page.evaluate(() => {
    const docOverflowX = document.documentElement.scrollWidth > window.innerWidth;
    const docOverflowY = document.documentElement.scrollHeight > window.innerHeight;
    const hud = document.querySelector('.sf2-minimal-hud-top')?.getBoundingClientRect();
    const joystick = document.querySelector('.virtual-joystick-touchzone')?.getBoundingClientRect();
    const cluster = document.querySelector('.shadow-fight-cluster')?.getBoundingClientRect();

    const btnClasses = [
      'sf-btn-strike',
      'sf-btn-kick',
      'sf-btn-burst',
      'sf-btn-special',
      'sf-btn-guard',
      'sf-btn-charge',
      'sf-btn-dodge',
      'sf-btn-grapple',
    ];
    const buttons = btnClasses.map((cls) => {
      const el = document.querySelector(`.${cls}`);
      const r = el ? el.getBoundingClientRect() : null;
      return {
        cls,
        exists: !!el,
        rect: r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null,
      };
    });

    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      docOverflowX,
      docOverflowY,
      hudBottom: hud ? hud.bottom : null,
      joystick: joystick ? { left: joystick.left, top: joystick.top, right: joystick.right, bottom: joystick.bottom } : null,
      cluster: cluster ? { left: cluster.left, top: cluster.top, right: cluster.right, bottom: cluster.bottom } : null,
      buttons,
    };
  });

  assert(!layoutAudit.docOverflowX, `Mobile horizontal overflow detected at 844x390`);
  assert(!layoutAudit.docOverflowY, `Mobile vertical overflow detected at 844x390`);
  assert(layoutAudit.joystick && layoutAudit.joystick.right <= 844 && layoutAudit.joystick.bottom <= 390, `Virtual joystick out of bounds: ${JSON.stringify(layoutAudit.joystick)}`);
  assert(layoutAudit.cluster && layoutAudit.cluster.right <= 844 && layoutAudit.cluster.bottom <= 390, `Touch cluster out of bounds: ${JSON.stringify(layoutAudit.cluster)}`);

  for (const b of layoutAudit.buttons) {
    assert(b.exists && b.rect, `Missing mobile touch button .${b.cls}`);
    assert(
      b.rect.left >= 0 && b.rect.top >= 0 && b.rect.right <= 844.5 && b.rect.bottom <= 390.5,
      `Button .${b.cls} clipped outside 844x390: ${JSON.stringify(b.rect)}`
    );
    if (layoutAudit.hudBottom !== null) {
      assert(b.rect.top >= layoutAudit.hudBottom - 2, `Button .${b.cls} overlaps top HUD (btn.top=${b.rect.top}, hud.bottom=${layoutAudit.hudBottom})`);
    }
  }

  // Test touch tap responses for Strike, Kick, Dodge (with realistic 100ms touch hold for rAF)
  await tapTouchBtn(page, '.sf-btn-strike', 110);
  const strikeTapSamples = await sampleStates(page, 220, 25);
  assert(strikeTapSamples.some((s) => s.p1.state === 'ATTACKING'), 'Touch Strike button did not trigger ATTACKING');

  await page.waitForTimeout(300);
  await tapTouchBtn(page, '.sf-btn-kick', 110);
  const kickTapSamples = await sampleStates(page, 220, 25);
  assert(kickTapSamples.some((s) => s.p1.state === 'ATTACKING'), 'Touch Kick button did not trigger ATTACKING');

  await page.waitForTimeout(300);
  await tapTouchBtn(page, '.sf-btn-dodge', 110);
  const dodgeTapSamples = await sampleStates(page, 240, 25);
  assert(dodgeTapSamples.some((s) => s.p1.state === 'BACKSTEP' || s.p1.isDodging), 'Touch Dodge button did not trigger BACKSTEP/dodge');

  // Test VirtualJoystick drag right using real touch events (wait for React touchId commit between start & move)
  await page.waitForTimeout(300);
  const preJoyX = (await getTelemetry(page)).p1.x;
  await page.evaluate(() => {
    const zone = document.querySelector('.virtual-joystick-touchzone');
    const r = zone.getBoundingClientRect();
    const startX = r.left + 90;
    const startY = r.top + r.height * 0.65;
    const t1 = new Touch({ identifier: 7, target: zone, clientX: startX, clientY: startY });
    zone.dispatchEvent(new TouchEvent('touchstart', { touches: [t1], targetTouches: [t1], changedTouches: [t1], bubbles: true }));
  });
  await page.waitForTimeout(45);
  await page.evaluate(() => {
    const zone = document.querySelector('.virtual-joystick-touchzone');
    const r = zone.getBoundingClientRect();
    const startX = r.left + 90;
    const startY = r.top + r.height * 0.65;
    const t2 = new Touch({ identifier: 7, target: zone, clientX: startX + 42, clientY: startY });
    zone.dispatchEvent(new TouchEvent('touchmove', { touches: [t2], targetTouches: [t2], changedTouches: [t2], bubbles: true }));
  });
  const joySamples = await sampleStates(page, 280, 45);
  await page.evaluate(() => {
    const zone = document.querySelector('.virtual-joystick-touchzone');
    const r = zone.getBoundingClientRect();
    const startX = r.left + 132;
    const startY = r.top + r.height * 0.65;
    const t3 = new Touch({ identifier: 7, target: zone, clientX: startX, clientY: startY });
    zone.dispatchEvent(new TouchEvent('touchend', { touches: [], targetTouches: [], changedTouches: [t3], bubbles: true }));
  });
  const postJoyX = (await getTelemetry(page)).p1.x;
  assert(joySamples.some((s) => s.p1.state === 'WALK_FWD') && postJoyX > preJoyX + 10, `VirtualJoystick drag right did not move fighter forward (${preJoyX} -> ${postJoyX})`);

  // Move close & trigger active combat action for crisp Mobile Screenshot
  await page.evaluate(() => {
    const eng = window.__ARENA_X_ENGINE__;
    eng.fighterP1.x = eng.fighterP2.x - 105;
    eng.setP2AI(true, 'NORMAL');
  });
  await tapTouchBtn(page, '.sf-btn-strike', 110);
  await page.waitForTimeout(80);

  const mobileShot = path.join(ARTIFACT_DIR, 'overhaul-mobile-4-combat.png');
  await page.screenshot({ path: mobileShot });
  console.log(`Captured Screenshot 4 (Mobile 844x390): ${mobileShot}`);

  await context.close();
}

async function main() {
  if (!fs.existsSync(ARTIFACT_DIR)) {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  }

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`Starting vite preview on ${baseUrl}...`);
  const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--host', '127.0.0.1', '--strictPort'], {
    shell: true,
    stdio: 'pipe',
  });

  const errors = [];
  let browser;
  try {
    await waitForServer(baseUrl, 15000);
    console.log('Vite preview ready.');

    browser = await chromium.launch({
      headless: true,
      args: ['--use-gl=angle', '--use-angle=d3d11'],
    });
    await runDesktopAcceptance(browser, baseUrl, errors);
    await runMobileAcceptance(browser, baseUrl, errors);

    assert(errors.length === 0, `Console/Page errors detected:\n${errors.join('\n')}`);
    console.log('\nALL_OVERHAUL_ACCEPTANCE_CHECKS_PASSED');
  } finally {
    if (browser) await browser.close();
    killProcessTree(server);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
