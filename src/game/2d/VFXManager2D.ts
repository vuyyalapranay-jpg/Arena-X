// src/game/2d/VFXManager2D.ts

export interface HitSpark {
  x: number;
  y: number;
  color: string;
  radius: number;
  maxRadius: number;
  alpha: number;
  rotation: number;
  spikes: number;
  lifetime: number;
  age: number;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  alpha: number;
  vy: number;
  lifetime: number;
  age: number;
  isCombo?: boolean;
}

export interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  age: number;
  lifetime: number;
}

export interface SlashTrail {
  points: { x: number; y: number }[];
  color: string;
  width: number;
  alpha: number;
  lifetime: number;
  age: number;
}

export interface SlashFlash {
  x: number;
  y: number;
  angle: number;
  length: number;
  maxLength: number;
  thickness: number;
  color: string;
  alpha: number;
  lifetime: number;
  age: number;
  streakAngles: number[];
  streakLengths: number[];
}

export interface EnergyShockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  alpha: number;
  lifetime: number;
  age: number;
}

export interface EnergyAuraParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  lifetime: number;
  age: number;
}

export interface AfterImage {
  x: number;
  y: number;
  facing: 1 | -1;
  color: string;
  alpha: number;
  lifetime: number;
  age: number;
}

export class VFXManager2D {
  public hitSparks: HitSpark[] = [];
  public floatingTexts: FloatingText[] = [];
  public dustParticles: DustParticle[] = [];
  public slashTrails: SlashTrail[] = [];
  public slashFlashes: SlashFlash[] = [];
  public shockwaves: EnergyShockwave[] = [];
  public auraParticles: EnergyAuraParticle[] = [];
  public afterImages: AfterImage[] = [];

  // Screen flash for heavy hits or super moves
  public flashColor: string | null = null;
  public flashAlpha = 0;

  // Cinematic Ultimate Vignette
  public cinematicVignetteAlpha = 0;
  public cinematicVignetteColor = '#000000';

  // HUD-safe upper world-Y floor (updated dynamically from camera bounds & viewport height)
  public safeMinWorldY = 160;

  public setSafeMinWorldY(minWorldY: number): void {
    if (Number.isFinite(minWorldY)) {
      this.safeMinWorldY = minWorldY;
    }
  }

  public update(dt: number): void {
    // 1. Update Hit Sparks
    for (let i = this.hitSparks.length - 1; i >= 0; i--) {
      const s = this.hitSparks[i];
      s.age += dt;
      const progress = s.age / s.lifetime;
      s.alpha = Math.max(0, 1 - progress);
      s.radius = s.maxRadius * (0.3 + 0.7 * progress);
      s.rotation += 4 * dt;
      if (s.age >= s.lifetime) {
        this.hitSparks.splice(i, 1);
      }
    }

    // 2. Update Shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      const progress = sw.age / sw.lifetime;
      sw.radius = sw.maxRadius * Math.sin(progress * Math.PI * 0.5);
      sw.alpha = Math.max(0, 1 - progress);
      if (sw.age >= sw.lifetime) {
        this.shockwaves.splice(i, 1);
      }
    }

    // 3. Update Aura & Hit Spark Particles
    const sparkDrag = Math.pow(0.94, dt * 60);
    for (let i = this.auraParticles.length - 1; i >= 0; i--) {
      const ap = this.auraParticles[i];
      ap.age += dt;
      ap.x += ap.vx * dt;
      ap.y += ap.vy * dt;
      ap.vx *= sparkDrag;
      ap.vy *= sparkDrag;
      ap.alpha = Math.max(0, 1 - ap.age / ap.lifetime);
      if (ap.age >= ap.lifetime) {
        this.auraParticles.splice(i, 1);
      }
    }

    // 4. Update After Images
    for (let i = this.afterImages.length - 1; i >= 0; i--) {
      const ai = this.afterImages[i];
      ai.age += dt;
      ai.alpha = Math.max(0, 1 - ai.age / ai.lifetime);
      if (ai.age >= ai.lifetime) {
        this.afterImages.splice(i, 1);
      }
    }

    // 2. Update Floating Text (Combo, Counter, Hit)
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const t = this.floatingTexts[i];
      t.age += dt;
      t.y = Math.max(this.safeMinWorldY, t.y + t.vy * dt);
      if (t.y <= this.safeMinWorldY) {
        t.vy = 0;
      } else {
        t.vy *= 0.95;
      }
      const progress = t.age / t.lifetime;
      t.alpha = progress < 0.6 ? 1 : Math.max(0, (1 - progress) / 0.4);
      if (t.age >= t.lifetime) {
        this.floatingTexts.splice(i, 1);
      }
    }

    // 3. Update Dust
    for (let i = this.dustParticles.length - 1; i >= 0; i--) {
      const d = this.dustParticles[i];
      d.age += dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vx *= 0.92;
      d.vy *= 0.92;
      const progress = d.age / d.lifetime;
      d.alpha = Math.max(0, 1 - progress);
      d.radius += 8 * dt;
      if (d.age >= d.lifetime) {
        this.dustParticles.splice(i, 1);
      }
    }

    // 4. Update Slash Trails
    for (let i = this.slashTrails.length - 1; i >= 0; i--) {
      const st = this.slashTrails[i];
      st.age += dt;
      const progress = st.age / st.lifetime;
      st.alpha = Math.max(0, 1 - progress);
      if (st.age >= st.lifetime) {
        this.slashTrails.splice(i, 1);
      }
    }

    // 4b. Update Directional Slash Flashes
    for (let i = this.slashFlashes.length - 1; i >= 0; i--) {
      const sf = this.slashFlashes[i];
      sf.age += dt;
      const progress = Math.min(1, sf.age / sf.lifetime);
      sf.length = sf.maxLength * (0.35 + 0.65 * Math.sin(progress * Math.PI * 0.5));
      sf.alpha = Math.max(0, 1 - progress * progress);
      if (sf.age >= sf.lifetime) {
        this.slashFlashes.splice(i, 1);
      }
    }

    // 5. Fade Screen Flash
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 4.5);
      if (this.flashAlpha <= 0) {
        this.flashColor = null;
      }
    }
  }

  public triggerScreenFlash(color = '#ffffff', intensity = 0.5): void {
    this.flashColor = color;
    this.flashAlpha = intensity;
  }

  public spawnHitSpark(x: number, y: number, color = '#ff3366', size = 48, dir?: 1 | -1): void {
    this.hitSparks.push({
      x,
      y,
      color,
      radius: size * 0.3,
      maxRadius: size,
      alpha: 1,
      rotation: Math.random() * Math.PI,
      spikes: 8,
      lifetime: 0.22,
      age: 0,
    });

    // Also spawn bright colored & white spark streaks flying outwards
    for (let i = 0; i < 8; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 180 + Math.random() * 200;
      this.auraParticles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 2.5 + Math.random() * 2.5,
        color: i % 2 === 0 ? '#ffffff' : color,
        alpha: 1,
        lifetime: 0.16 + Math.random() * 0.10,
        age: 0,
      });
    }

    if (dir !== undefined) {
      this.spawnDirectionalSlashSpark(x, y, dir, color, size * 1.45);
    }
  }

  public spawnDirectionalSlashSpark(
    x: number,
    y: number,
    dir: 1 | -1 = 1,
    color = '#00e5ff',
    size = 84,
    angleRad?: number
  ): void {
    const baseForward = dir === 1 ? 0 : Math.PI;
    const slashAngle = angleRad ?? (-0.42 + (Math.random() - 0.5) * 0.28) * dir;
    const streakAngles: number[] = [];
    const streakLengths: number[] = [];
    const streakCount = 7;

    for (let i = 0; i < streakCount; i++) {
      // Concentrate crisp needle sparks in the forward strike cone
      const spread = (Math.random() - 0.5) * 1.15;
      streakAngles.push(baseForward + spread);
      streakLengths.push(size * (0.65 + Math.random() * 0.95));
    }

    this.slashFlashes.push({
      x,
      y,
      angle: slashAngle,
      length: size * 0.7,
      maxLength: size * 2.1,
      thickness: Math.max(6, size * 0.14),
      color,
      alpha: 1,
      lifetime: 0.17,
      age: 0,
      streakAngles,
      streakLengths,
    });

    // Fast directional ember particles in strike cone
    for (let i = 0; i < 4; i++) {
      const angle = baseForward + (Math.random() - 0.5) * 0.95;
      const speed = 260 + Math.random() * 300;
      this.auraParticles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 25,
        radius: 3 + Math.random() * 4,
        color: i === 0 ? '#ffffff' : color,
        alpha: 0.95,
        lifetime: 0.2 + Math.random() * 0.1,
        age: 0,
      });
    }
  }

  public spawnBlockSpark(x: number, y: number, color = '#00f0ff'): void {
    this.hitSparks.push({
      x,
      y,
      color,
      radius: 20,
      maxRadius: 55,
      alpha: 1,
      rotation: Math.PI / 4,
      spikes: 6,
      lifetime: 0.18,
      age: 0,
    });
  }

  public spawnDust(x: number, y: number, count = 4, dir = 0): void {
    for (let i = 0; i < count; i++) {
      const vx = (dir * -120) + (Math.random() - 0.5) * 60;
      const vy = -15 - Math.random() * 35;
      this.dustParticles.push({
        x: x + (Math.random() - 0.5) * 20,
        y,
        vx,
        vy,
        radius: 4 + Math.random() * 6,
        alpha: 0.65,
        lifetime: 0.35 + Math.random() * 0.2,
        age: 0,
      });
    }
  }

  private resolveFloatingTextSlot(x: number, y: number): { x: number; y: number } {
    let cx = Math.max(360, Math.min(2040, x));
    let cy = Math.max(this.safeMinWorldY, y);
    for (let iter = 0; iter < 4; iter++) {
      const collides = this.floatingTexts.some(
        (t) => t.age < t.lifetime * 0.78 && Math.abs(t.x - cx) < 120 && Math.abs(t.y - cy) < 30
      );
      if (!collides) break;
      if (cy - 32 >= this.safeMinWorldY) {
        cy -= 32;
      } else {
        cx += iter % 2 === 0 ? 64 : -64;
        cy = Math.max(this.safeMinWorldY, cy + 28);
      }
    }
    return { x: Math.max(360, Math.min(2040, cx)), y: Math.max(this.safeMinWorldY, cy) };
  }

  public spawnComboText(x: number, y: number, comboCount: number, isP1: boolean): void {
    const slot = this.resolveFloatingTextSlot(x, y - 40);
    this.floatingTexts.push({
      x: slot.x,
      y: slot.y,
      text: `${comboCount} HITS!`,
      color: isP1 ? '#ff1a4b' : '#00b4ff',
      size: 26 + Math.min(18, comboCount * 3),
      alpha: 1,
      vy: -45,
      lifetime: 0.85,
      age: 0,
      isCombo: true,
    });
  }

  public spawnShockwave(x: number, y: number, color = '#00f0ff', maxRadius = 160): void {
    this.shockwaves.push({
      x,
      y,
      radius: 10,
      maxRadius,
      color,
      lineWidth: 8,
      alpha: 1,
      lifetime: 0.38,
      age: 0,
    });
  }

  public spawnAuraParticle(x: number, y: number, color = '#00e5ff'): void {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.8;
    const speed = 40 + Math.random() * 80;
    this.auraParticles.push({
      x: x + (Math.random() - 0.5) * 36,
      y: y + (Math.random() - 0.5) * 12,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 30,
      radius: 2 + Math.random() * 3,
      color,
      alpha: 0.7,
      lifetime: 0.35 + Math.random() * 0.2,
      age: 0,
    });
  }

  public spawnAfterImage(x: number, y: number, facing: 1 | -1, color = '#00e5ff'): void {
    this.afterImages.push({
      x,
      y,
      facing,
      color,
      alpha: 0.75,
      lifetime: 0.48,
      age: 0,
    });
  }

  public spawnEnergyExplosion(x: number, y: number, color = '#00f0ff', count = 28): void {
    // Shockwave ring
    this.spawnShockwave(x, y, color, 240);
    this.triggerScreenFlash(color, 0.7);

    // Radiant explosive energy particles
    for (let i = 0; i < count; i++) {
      const angle = (i * Math.PI * 2) / count + (Math.random() - 0.5) * 0.4;
      const speed = 180 + Math.random() * 320;
      this.auraParticles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 8 + Math.random() * 12,
        color: Math.random() < 0.5 ? color : '#ffffff',
        alpha: 1,
        lifetime: 0.45 + Math.random() * 0.25,
        age: 0,
      });
    }
  }

  public spawnFloatingText(x: number, y: number, text: string, color = '#ffffff', size = 24, lifetime = 0.85): void {
    const slot = this.resolveFloatingTextSlot(x, y);
    this.floatingTexts.push({
      x: slot.x,
      y: slot.y,
      text,
      color,
      size,
      alpha: 1,
      vy: -40,
      lifetime,
      age: 0,
      isCombo: false,
    });
  }

  public spawnFinisherExplosion(x: number, y: number, color = '#ffd700', moveName = 'CINEMATIC FINISHER'): void {
    // 1. Concentric shockwave cascade
    this.spawnShockwave(x, y, color, 380);
    this.spawnShockwave(x, y, '#ffffff', 220);
    this.triggerScreenFlash('#ffffff', 0.85);

    // 2. High-impact hitsparks
    this.spawnHitSpark(x, y, color, 140);
    this.spawnHitSpark(x, y, '#ffffff', 90);

    // 3. Dense radial particle blast
    for (let i = 0; i < 40; i++) {
      const angle = (i * Math.PI * 2) / 40 + (Math.random() - 0.5) * 0.3;
      const speed = 220 + Math.random() * 420;
      this.auraParticles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        radius: 8 + Math.random() * 14,
        color: Math.random() < 0.4 ? '#ffffff' : color,
        alpha: 1,
        lifetime: 0.65 + Math.random() * 0.35,
        age: 0,
      });
    }

    // 4. Large dramatic floating text
    this.spawnFloatingText(x, y - 80, moveName.toUpperCase(), color, 34, 1.8);
    this.spawnFloatingText(x, y - 40, '★ FINISHER K.O.! ★', '#ff1a4b', 26, 1.8);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 0. Render Dash Motion-Streak Wisps (ShadowSilhouetteRenderer2D owns Layer 8 articulated after-images)
    if (this.afterImages.length > 0) {
      ctx.save();
      for (const ai of this.afterImages) {
        ctx.save();
        ctx.translate(ai.x, ai.y);
        ctx.scale(ai.facing, 1);

        // Subtle directional motion-streak speed wisps behind the dash vector
        ctx.strokeStyle = ai.color;
        ctx.globalAlpha = ai.alpha * 0.34;
        ctx.lineCap = 'round';
        const streaks = [
          { y: -195, x0: -22, x1: -86, w: 1.5 },
          { y: -142, x0: -28, x1: -108, w: 1.9 },
          { y: -82, x0: -20, x1: -76, w: 1.4 },
        ];
        for (const s of streaks) {
          ctx.lineWidth = s.w;
          ctx.beginPath();
          ctx.moveTo(s.x0, s.y);
          ctx.lineTo(s.x1, s.y);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    // 1. Render Shockwaves (Projected on floor plane)
    ctx.save();
    for (const sw of this.shockwaves) {
      ctx.save();
      ctx.globalAlpha = sw.alpha;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth * (1 - sw.age / sw.lifetime);
      ctx.shadowColor = sw.color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      // Floor perspective ellipse
      ctx.ellipse(sw.x, sw.y, sw.radius, sw.radius * 0.38, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // 2. Render Aura & Bright Hit Spark Particles (Additive blending)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const ap of this.auraParticles) {
      ctx.save();
      ctx.globalAlpha = ap.alpha;
      const speed = Math.hypot(ap.vx, ap.vy);
      if (speed > 120) {
        // Velocity-elongated luminous spark streak
        const tailLen = Math.min(26, speed * 0.055);
        const nx = ap.vx / speed;
        const ny = ap.vy / speed;
        ctx.strokeStyle = ap.color;
        ctx.lineWidth = Math.max(1.8, ap.radius * 0.72);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ap.x - nx * tailLen, ap.y - ny * tailLen);
        ctx.lineTo(ap.x + nx * (ap.radius * 0.6), ap.y + ny * (ap.radius * 0.6));
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ap.x, ap.y, Math.max(1.2, ap.radius * 0.42), 0, Math.PI * 2);
        ctx.fill();
      } else {
        const grad = ctx.createRadialGradient(ap.x, ap.y, 0, ap.x, ap.y, ap.radius);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.4, ap.color);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(ap.x, ap.y, ap.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();

    // 3. Render Dust
    ctx.save();
    for (const d of this.dustParticles) {
      ctx.fillStyle = `rgba(210, 220, 240, ${d.alpha * 0.6})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 4. Render Hit Sparks (Anime radial starburst)
    ctx.save();
    for (const s of this.hitSparks) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rotation);
      ctx.globalAlpha = s.alpha;

      // Outer glow circle
      const radGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, s.radius * 1.4);
      radGrad.addColorStop(0, '#ffffff');
      radGrad.addColorStop(0.3, s.color);
      radGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = radGrad;
      ctx.beginPath();
      ctx.arc(0, 0, s.radius * 1.4, 0, Math.PI * 2);
      ctx.fill();

      // Sharp Anime Star Burst
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      const numPoints = s.spikes;
      for (let i = 0; i < numPoints * 2; i++) {
        const radius = i % 2 === 0 ? s.radius : s.radius * 0.28;
        const angle = (i * Math.PI) / numPoints;
        const px = Math.cos(angle) * radius;
        const py = Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
    ctx.restore();

    // 4b. Render Slash Trails (if any) & Crisp Directional Slash-Flash Sparks
    if (this.slashTrails.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const st of this.slashTrails) {
        if (st.points.length < 2) continue;
        ctx.save();
        ctx.globalAlpha = st.alpha;
        ctx.strokeStyle = st.color;
        ctx.lineWidth = st.width * st.alpha;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = st.color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(st.points[0].x, st.points[0].y);
        for (let i = 1; i < st.points.length; i++) {
          ctx.lineTo(st.points[i].x, st.points[i].y);
        }
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    if (this.slashFlashes.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const sf of this.slashFlashes) {
        const progress = Math.min(1, sf.age / sf.lifetime);
        const halfLen = sf.length * 0.5;
        const halfThick = sf.thickness * (1 - progress * 0.72);

        ctx.save();
        ctx.translate(sf.x, sf.y);
        ctx.globalAlpha = sf.alpha;

        // Directional needle spark rays shooting outward in hit direction
        for (let i = 0; i < sf.streakAngles.length; i++) {
          const ang = sf.streakAngles[i];
          const reach = sf.streakLengths[i] * (0.25 + 0.85 * progress);
          const tail = reach * 0.35;
          const x1 = Math.cos(ang) * tail;
          const y1 = Math.sin(ang) * tail;
          const x2 = Math.cos(ang) * reach;
          const y2 = Math.sin(ang) * reach;

          ctx.strokeStyle = sf.color;
          ctx.lineWidth = Math.max(1.5, 3.2 * (1 - progress));
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(0.8, 1.5 * (1 - progress));
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2 * 0.92, y2 * 0.92);
          ctx.stroke();
        }

        // Razor-sharp diagonal slash lens
        ctx.rotate(sf.angle);
        ctx.shadowColor = sf.color;
        ctx.shadowBlur = 14;
        ctx.fillStyle = sf.color;
        ctx.beginPath();
        ctx.moveTo(-halfLen, 0);
        ctx.quadraticCurveTo(0, -halfThick, halfLen, 0);
        ctx.quadraticCurveTo(0, halfThick, -halfLen, 0);
        ctx.closePath();
        ctx.fill();

        // White-hot inner core lance
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-halfLen * 0.88, 0);
        ctx.quadraticCurveTo(0, -halfThick * 0.42, halfLen * 0.88, 0);
        ctx.quadraticCurveTo(0, halfThick * 0.42, -halfLen * 0.88, 0);
        ctx.closePath();
        ctx.fill();

        // Short perpendicular impact cross-glint
        const crossLen = halfLen * 0.34;
        const crossThick = Math.max(1.5, halfThick * 0.35);
        ctx.beginPath();
        ctx.moveTo(0, -crossLen);
        ctx.quadraticCurveTo(crossThick, 0, 0, crossLen);
        ctx.quadraticCurveTo(-crossThick, 0, 0, -crossLen);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      }
      ctx.restore();
    }

    // 5. Render Floating Combo Text
    ctx.save();
    for (const t of this.floatingTexts) {
      ctx.save();
      ctx.font = `900 ${t.size}px 'Orbitron', 'Rajdhani', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = t.alpha;

      // Dark drop shadow / border
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#050810';
      ctx.strokeText(t.text, t.x, t.y);

      // Core text fill
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);

      // Inner highlight
      ctx.fillStyle = '#ffffff';
      ctx.fillText(t.text, t.x, t.y - 1);
      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * Screen-space VFX overlays (ultimate vignette & impact flash) rendered outside camera transform
   * so they cover the full viewport cleanly with zero world-coordinate clipping.
   */
  public renderScreenOverlays(
    ctx: CanvasRenderingContext2D,
    viewportW: number,
    viewportH: number
  ): void {
    if (this.cinematicVignetteAlpha > 0) {
      ctx.save();
      const cx = viewportW * 0.5;
      const cy = viewportH * 0.5;
      const innerR = Math.min(viewportW, viewportH) * 0.22;
      const outerR = Math.hypot(viewportW, viewportH) * 0.58;
      const vig = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, this.cinematicVignetteColor);
      ctx.globalAlpha = this.cinematicVignetteAlpha;
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, viewportW, viewportH);
      ctx.restore();
    }

    if (this.flashColor && this.flashAlpha > 0) {
      ctx.save();
      ctx.fillStyle = this.flashColor;
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillRect(0, 0, viewportW, viewportH);
      ctx.restore();
    }
  }
}
