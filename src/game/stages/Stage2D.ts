// src/game/stages/Stage2D.ts
// COMPREHENSIVE 2.5D STAGE RENDERING SYSTEM FOR ARENA X

import { STAGES, StageDefinition, StageId } from './StageConfig';
import { StageParticleSystem } from './StageParticleSystem';
import { WorldCoordinateSystem } from '../engine/WorldCoordinateSystem';

export class Stage2D {
  public currentStageId: StageId = 'SHADOW_SUNSET';
  public currentStage: StageDefinition;
  public particleSystem: StageParticleSystem;

  private bgImages: Map<StageId, HTMLImageElement> = new Map();
  private loadedStages: Set<StageId> = new Set();
  private failedStages: Set<StageId> = new Set();

  public stageWidth = WorldCoordinateSystem.STAGE_WIDTH; // 2400
  public floorY = WorldCoordinateSystem.GROUND_Y; // 560

  private time = 0;
  private impactFlickerTimer = 0;
  private ultimateSurgeTimer = 0;
  private windGustTimer = 0;
  private lastViewportW = 1280;
  private lastViewportH = 720;
  private lastCamZoom = 1.0;

  constructor(initialStageId: StageId = 'SHADOW_SUNSET') {
    this.currentStageId = initialStageId;
    this.currentStage = STAGES[initialStageId];
    this.particleSystem = new StageParticleSystem(
      this.currentStage.particleRules,
      this.stageWidth,
      this.floorY
    );

    this.loadStageBackground(initialStageId);
  }

  private loadStageBackground(stageId: StageId): void {
    if (this.bgImages.has(stageId) || this.failedStages.has(stageId)) return;

    const img = new Image();
    img.decoding = 'async';
    this.bgImages.set(stageId, img);
    img.onload = () => {
      this.loadedStages.add(stageId);
    };
    img.onerror = () => {
      // A missing stage image keeps the procedural backdrop available without
      // repeatedly retrying a failed request on every render.
      this.bgImages.delete(stageId);
      this.failedStages.add(stageId);
    };
    img.src = STAGES[stageId].bgImage;
  }

  public setStage(stageId: StageId): void {
    if (!STAGES[stageId]) return;
    this.currentStageId = stageId;
    this.currentStage = STAGES[stageId];
    this.particleSystem.setRules(this.currentStage.particleRules);
    this.loadStageBackground(stageId);
  }

  public update(dt: number): void {
    this.time += dt;

    if (this.impactFlickerTimer > 0) {
      this.impactFlickerTimer -= dt;
    }
    if (this.ultimateSurgeTimer > 0) {
      this.ultimateSurgeTimer -= dt;
    }
    if (this.windGustTimer > 0) {
      this.windGustTimer -= dt;
    }

    const windMod = this.windGustTimer > 0 ? 2.2 : 1.0;
    this.particleSystem.update(dt, windMod);
  }

  /**
   * Triggers environmental reaction to combat impacts (ground dust, sign flicker, lava surge).
   */
  public triggerImpactReaction(x: number, y: number, isHeavy = false): void {
    this.impactFlickerTimer = isHeavy ? 0.35 : 0.15;
    this.windGustTimer = isHeavy ? 0.8 : 0.3;

    // Spawn stage-specific ground contact particles
    const dustColor = this.currentStage.groundDustColor;
    const count = isHeavy ? 18 : 8;
    this.particleSystem.spawnGroundImpact(x, y, dustColor, count);
  }

  /**
   * Triggers dramatic environmental surge during cinematic ultimate attacks.
   */
  public triggerUltimateSurge(): void {
    this.ultimateSurgeTimer = 1.2;
    this.windGustTimer = 1.5;
  }

  /**
   * LAYER 1: Fullscreen edge-to-edge backdrop sky gradient in screen coordinates.
   * Guarantees 0% black gaps regardless of viewport aspect ratio.
   */
  public renderScreenBackdrop(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number
  ): void {
    if (this.currentStageId === 'SHADOW_SUNSET') {
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, '#241228');   // Deep dusky plum
      grad.addColorStop(0.35, '#5e1e2d'); // Dusky wine crimson
      grad.addColorStop(0.62, '#cc543b'); // Warm burnt orange
      grad.addColorStop(0.82, '#eb8a4a'); // Bright sunset orange
      grad.addColorStop(1.0, '#f5a764');  // Golden peach horizon
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      return;
    }

    const sky = this.currentStage.skyGradient;
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, sky[0]);
    grad.addColorStop(0.35, sky[1]);
    grad.addColorStop(0.7, sky[2]);
    grad.addColorStop(1, sky[3]);

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  /**
   * LAYERS 2-6: Environmental 2.5D Background, Parallax Scenery, and Dynamic Ground Floor.
   */
  public renderBackground(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    camZoom: number,
    viewportW: number,
    viewportH: number
  ): void {
    if (viewportW > 0 && viewportH > 0) {
      this.lastViewportW = viewportW;
      this.lastViewportH = viewportH;
      this.lastCamZoom = camZoom > 0 ? camZoom : 1.0;
    }

    if (this.currentStageId === 'SHADOW_SUNSET') {
      this.renderShadowSunsetBackdrop(ctx, camX, camY);
      this.renderStageFloor(ctx);
      this.particleSystem.renderMidground(ctx);
      return;
    }

    const img = this.bgImages.get(this.currentStageId);
    const isLoaded = img && img.complete && img.naturalWidth > 0;

    // 1. High-Resolution Parallax Background Illustration
    if (isLoaded) {
      const pX = (camX - 1200) * this.currentStage.parallaxFactorX;
      const pY = (camY - 525) * this.currentStage.parallaxFactorY;

      ctx.save();
      // Draw background centered with true image aspect ratio covering world space
      const bgW = Math.max(2800, viewportW / Math.max(0.5, camZoom) + 400);
      const bgH = bgW * (img.naturalHeight / img.naturalWidth);
      const drawX = 1200 - bgW * 0.5 - pX;
      const drawY = this.floorY - bgH * 0.68 - pY;

      ctx.drawImage(img, drawX, drawY, bgW, bgH);

      // Lightweight contrast scrim so #050508 silhouette fighters pop over bright illustrated stages
      ctx.fillStyle = 'rgba(6, 8, 16, 0.16)';
      ctx.fillRect(drawX, drawY, bgW, bgH);

      // Additive impact pulse on reactive stages (avoids expensive ctx.filter passes)
      if (this.impactFlickerTimer > 0 && this.currentStage.bgReactivity.flickerOnImpact) {
        const pulse = Math.max(0, Math.sin(this.time * 40)) * Math.min(1, this.impactFlickerTimer / 0.25);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = this.currentStage.groundDustColor;
        ctx.globalAlpha = 0.15 * pulse;
        ctx.fillRect(drawX, drawY, bgW, bgH);
      }
      ctx.restore();
    } else {
      // Procedural fallback while image loads
      this.renderProceduralStageBackdrop(ctx);
    }

    // 2. Dynamic 2.5D Arena Floor & Perspective Surface
    this.renderStageFloor(ctx);

    // 3. Stage Midground Particles (Rain, leaves, embers, snow)
    this.particleSystem.renderMidground(ctx);

    // 4. Atmospheric Ambient Overlay Tint
    this.renderAmbientOverlay(ctx);
  }

  /**
   * Renders the stage ground plane with 2.5D perspective, reflections, and surface details.
   */
  private renderStageFloor(ctx: CanvasRenderingContext2D): void {
    const stage = this.currentStage;
    const floorY = this.floorY;
    const left = -400;
    const right = this.stageWidth + 400;
    const floorDepth = 700;

    ctx.save();

    // Base Floor Plane Gradient
    const floorGrad = ctx.createLinearGradient(0, floorY, 0, floorY + floorDepth);
    floorGrad.addColorStop(0, stage.groundFloorColor);
    floorGrad.addColorStop(0.3, '#08080c');
    floorGrad.addColorStop(1, '#020204');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(left, floorY, right - left, floorDepth);

    // Stage-specific 2D Perspective Floor Artwork
    if (stage.id === 'SHADOW_SUNSET') {
      this.renderShadowSunsetFloor(ctx, floorY, left, right, floorDepth);
    } else if (stage.groundType === 'WET_ASPHALT') {
      // Neon City: Wet asphalt reflections & road markings
      this.renderWetStreetFloor(ctx, floorY, left, right);
    } else if (stage.groundType === 'ANCIENT_STONE') {
      // Ancient Temple: Flagstone courtyard pattern & snow patches
      this.renderAncientStoneFloor(ctx, floorY, left, right);
    } else if (stage.groundType === 'LAVA_FISSURE') {
      // Volcanic: Runic stone slabs over glowing lava cracks
      this.renderVolcanicLavaFloor(ctx, floorY, left, right);
    } else if (stage.groundType === 'GLACIAL_ICE') {
      // Frozen Wasteland: Crystalline ice fissures & frosty sheen
      this.renderGlacialIceFloor(ctx, floorY, left, right);
    } else if (stage.groundType === 'METAL_HELIPAD') {
      // Cyberpunk Rooftop: Metal plates, hazard stripes & neon landing ring
      this.renderHelipadFloor(ctx, floorY, left, right);
    } else if (stage.groundType === 'ENCHANTED_FLAGSTONE') {
      // Mystic Forest: Mossy stones & glowing turquoise runes
      this.renderMysticForestFloor(ctx, floorY, left, right);
    }

    ctx.restore();
  }

  private renderWetStreetFloor(ctx: CanvasRenderingContext2D, y: number, left: number, right: number): void {
    // Wet road sheen
    const grad = ctx.createLinearGradient(0, y, 0, y + 250);
    grad.addColorStop(0, 'rgba(0, 229, 255, 0.18)');
    grad.addColorStop(0.4, 'rgba(255, 0, 128, 0.12)');
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    ctx.fillRect(left, y, right - left, 250);

    // Perspective lane markings
    ctx.strokeStyle = 'rgba(255, 230, 0, 0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(1200, y);
    ctx.lineTo(1200, y + 500);
    ctx.stroke();

    // Road curb rim
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = '#00e5ff';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
  }

  private renderAncientStoneFloor(ctx: CanvasRenderingContext2D, y: number, left: number, right: number): void {
    // Stone flagstone rim line
    ctx.strokeStyle = 'rgba(214, 200, 178, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();

    // Center circular martial arena emblem (like Tekken / reference image 2)
    ctx.save();
    ctx.translate(1200, y + 90);
    ctx.scale(1.0, 0.32); // 2.5D perspective flattening

    ctx.strokeStyle = 'rgba(214, 200, 178, 0.4)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 320, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(196, 46, 35, 0.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 180, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private renderVolcanicLavaFloor(ctx: CanvasRenderingContext2D, y: number, left: number, right: number): void {
    // Molten lava fissures glowing between runic stones (like reference image 1)
    const surge = this.ultimateSurgeTimer > 0 ? 1.8 : 1.0;
    const pulse = Math.sin(this.time * 3) * 0.2 + 0.8;

    ctx.save();
    ctx.strokeStyle = `rgba(255, 68, 0, ${0.75 * pulse * surge})`;
    ctx.lineWidth = 4;
    ctx.shadowColor = '#ff3300';
    ctx.shadowBlur = 18 * surge;

    // Glowing horizon lava fault line
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();

    // Radiating ground cracks
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(700, y);
    ctx.lineTo(820, y + 160);
    ctx.lineTo(950, y + 240);

    ctx.moveTo(1500, y);
    ctx.lineTo(1420, y + 180);
    ctx.lineTo(1300, y + 280);

    ctx.moveTo(1100, y + 40);
    ctx.lineTo(1250, y + 150);
    ctx.stroke();
    ctx.restore();
  }

  private renderGlacialIceFloor(ctx: CanvasRenderingContext2D, y: number, left: number, right: number): void {
    // Translucent ice rim & permafrost cracks
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.65)';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#00f0ff';
    ctx.shadowBlur = 15;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();

    // Frost crack lines
    ctx.strokeStyle = 'rgba(200, 240, 255, 0.4)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(900, y);
    ctx.lineTo(1050, y + 140);
    ctx.lineTo(1150, y + 220);

    ctx.moveTo(1600, y);
    ctx.lineTo(1480, y + 120);
    ctx.stroke();
    ctx.restore();
  }

  private renderHelipadFloor(ctx: CanvasRenderingContext2D, y: number, left: number, right: number): void {
    // Metal rim with magenta glow
    ctx.save();
    ctx.strokeStyle = '#ff00aa';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#ff00aa';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();

    // Helipad circle & "H" mark
    ctx.translate(1200, y + 110);
    ctx.scale(1.0, 0.35);

    ctx.strokeStyle = 'rgba(0, 229, 255, 0.55)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 280, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(0, 229, 255, 0.45)';
    ctx.font = '900 120px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('H', 0, 0);
    ctx.restore();
  }

  private renderMysticForestFloor(ctx: CanvasRenderingContext2D, y: number, left: number, right: number): void {
    // Mossy ground with glowing turquoise rune lines
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 255, 180, 0.55)';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#00ffc8';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();

    // Ancient circular glyph
    ctx.translate(1200, y + 100);
    ctx.scale(1.0, 0.32);
    ctx.beginPath();
    ctx.arc(0, 0, 260, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private renderShadowSunsetFloor(
    ctx: CanvasRenderingContext2D,
    floorY: number,
    left: number,
    right: number,
    floorDepth: number
  ): void {
    // Rich dark plum-black arena floor gradient
    const baseGrad = ctx.createLinearGradient(0, floorY, 0, floorY + floorDepth);
    baseGrad.addColorStop(0, '#190b1b');
    baseGrad.addColorStop(0.28, '#120714');
    baseGrad.addColorStop(1, '#08030a');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(left, floorY, right - left, floorDepth);

    // Faint warm twilight reflection sheen beneath the setting sun
    ctx.save();
    ctx.translate(1200, floorY);
    ctx.scale(1.0, 0.16);
    const sheenGrad = ctx.createRadialGradient(0, 0, 40, 0, 0, 780);
    sheenGrad.addColorStop(0, 'rgba(255, 160, 92, 0.24)');
    sheenGrad.addColorStop(0.45, 'rgba(214, 92, 54, 0.11)');
    sheenGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = sheenGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 780, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Soft ambient ground bounce / sheen beneath central fighting lane (feathered horizontally & vertically)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(1200, floorY);
    ctx.scale(1.0, 0.12);
    const laneGlow = ctx.createRadialGradient(0, 0, 40, 0, 0, 820);
    laneGlow.addColorStop(0, 'rgba(255, 148, 82, 0.14)');
    laneGlow.addColorStop(0.55, 'rgba(255, 128, 68, 0.06)');
    laneGlow.addColorStop(1, 'transparent');
    ctx.fillStyle = laneGlow;
    ctx.beginPath();
    ctx.arc(0, 0, 820, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2.5D converging terrace flagstones & foreshortened depth seams (vanishing point at 1200, floorY - 260)
    const vpX = 1200;
    const vpY = floorY - 260;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 146, 78, 0.08)';
    ctx.lineWidth = 1.2;
    const plankOffsets = [14, 32, 56, 88, 130, 184, 252, 336];
    for (const dy of plankOffsets) {
      ctx.beginPath();
      ctx.moveTo(left, floorY + dy);
      ctx.lineTo(right, floorY + dy);
      ctx.stroke();
    }
    const yEnd = floorY + 340;
    for (let x0 = -600; x0 <= this.stageWidth + 600; x0 += 180) {
      const xEnd = x0 + ((x0 - vpX) / (floorY - vpY)) * 340;
      ctx.beginPath();
      ctx.moveTo(x0, floorY);
      ctx.lineTo(xEnd, yEnd);
      ctx.stroke();
    }
    ctx.restore();

    // Subtle bottom-edge anchor gradient for grounded frame depth
    const bottomAnchor = ctx.createLinearGradient(0, floorY + 260, 0, floorY + floorDepth);
    bottomAnchor.addColorStop(0, 'transparent');
    bottomAnchor.addColorStop(1, 'rgba(3, 1, 6, 0.72)');
    ctx.fillStyle = bottomAnchor;
    ctx.fillRect(left, floorY + 260, right - left, floorDepth - 260);

    // Crisp warm twilight horizon rim along floorY = 560
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 152, 86, 0.65)';
    ctx.shadowColor = 'rgba(255, 126, 58, 0.55)';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left, floorY);
    ctx.lineTo(right, floorY);
    ctx.stroke();
    ctx.restore();
  }

  private renderAmbientOverlay(ctx: CanvasRenderingContext2D): void {
    const stage = this.currentStage;
    ctx.save();
    ctx.fillStyle = stage.ambientOverlay;
    ctx.globalCompositeOperation = stage.ambientOverlayBlendMode;
    ctx.fillRect(-600, -200, this.stageWidth + 1200, 1600);
    ctx.restore();
  }

  private renderShadowSunsetBackdrop(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number
  ): void {
    const floorY = this.floorY;
    const pX = (camX - 1200) * 0.08;
    const pY = (camY - 525) * 0.03;

    ctx.save();

    // 1. Full horizon sky gradient
    const skyGrad = ctx.createLinearGradient(0, -140, 0, floorY);
    skyGrad.addColorStop(0, '#241228');    // Deep plum purple
    skyGrad.addColorStop(0.35, '#5e1e2d'); // Dusky wine crimson
    skyGrad.addColorStop(0.60, '#c84e36'); // Warm burnt orange
    skyGrad.addColorStop(0.82, '#eb8a4a'); // Bright sunset orange
    skyGrad.addColorStop(1.0, '#f5a764');  // Golden peach horizon
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-600, -240, this.stageWidth + 1200, floorY + 240);

    // 2. Subtle twilight silhouette clouds
    this.renderShadowSunsetClouds(ctx, pX, pY, floorY);

    // 3. Glowing Setting Sun + Warm Sunbeams & Horizon Haze
    const sunX = 1200 - pX * 0.4;
    const sunY = floorY - 148 - pY * 0.4;
    this.renderShadowSunsetSun(ctx, sunX, sunY, 175, floorY);

    // 4. Far Mountain Silhouette Range + Distant Japanese Pagoda
    const farParallaxX = pX * 0.55;
    const farParallaxY = pY * 0.55;
    const farPoints: [number, number][] = [
      [-600, floorY],
      [-320, floorY - 135],
      [0, floorY - 95],
      [340, floorY - 210],
      [580, floorY - 135],
      [790, floorY - 222], // Pagoda peak
      [1010, floorY - 138],
      [1200, floorY - 128], // Sun valley saddle
      [1420, floorY - 155],
      [1680, floorY - 235],
      [1960, floorY - 135],
      [2260, floorY - 205],
      [this.stageWidth + 600, floorY - 110],
    ];
    this.renderShadowSunsetMountainRange(
      ctx,
      farPoints,
      farParallaxX,
      farParallaxY,
      floorY,
      '#44203a',
      'rgba(255, 178, 108, 0.36)'
    );
    this.drawShadowSunsetPagoda(
      ctx,
      790 - farParallaxX,
      floorY - 220 - farParallaxY,
      1.05,
      '#3c1b34'
    );
    this.drawShadowSunsetPineCluster(ctx, 640 - farParallaxX, floorY - 152 - farParallaxY, 0.85, '#44203a');
    this.drawShadowSunsetPineCluster(ctx, 1765 - farParallaxX, floorY - 196 - farParallaxY, 0.9, '#44203a');

    // 5. Warm Valley Atmospheric Mist between far & near mountain ridges
    const valleyMist = ctx.createLinearGradient(0, floorY - 210, 0, floorY);
    valleyMist.addColorStop(0, 'transparent');
    valleyMist.addColorStop(0.55, 'rgba(255, 170, 102, 0.20)');
    valleyMist.addColorStop(1, 'rgba(255, 198, 134, 0.34)');
    ctx.fillStyle = valleyMist;
    ctx.fillRect(-600, floorY - 210, this.stageWidth + 1200, 210);

    // 6. Near Mountain Silhouette Range + Traditional Torii Gate & Dojo Roof
    const nearParallaxX = pX * 0.78;
    const nearParallaxY = pY * 0.78;
    const nearPoints: [number, number][] = [
      [-600, floorY],
      [-220, floorY - 155],
      [160, floorY - 78],
      [480, floorY - 178],
      [740, floorY - 82],
      [965, floorY - 138], // Dojo pavilion crest
      [1200, floorY - 82], // Center horizon saddle
      [1415, floorY - 118],
      [1615, floorY - 168], // Torii gate ridge plateau
      [1890, floorY - 88],
      [2160, floorY - 172],
      [this.stageWidth + 600, floorY - 90],
    ];
    this.renderShadowSunsetMountainRange(
      ctx,
      nearPoints,
      nearParallaxX,
      nearParallaxY,
      floorY,
      '#261228',
      'rgba(232, 118, 72, 0.24)'
    );
    this.drawShadowSunsetTorii(
      ctx,
      1615 - nearParallaxX,
      floorY - 166 - nearParallaxY,
      1.05,
      '#261228'
    );
    this.drawShadowSunsetDojoRoof(
      ctx,
      965 - nearParallaxX,
      floorY - 136 - nearParallaxY,
      0.95,
      '#261228'
    );
    this.drawShadowSunsetPineCluster(ctx, 1520 - nearParallaxX, floorY - 144 - nearParallaxY, 1.0, '#261228');
    this.drawShadowSunsetPineCluster(ctx, 1705 - nearParallaxX, floorY - 142 - nearParallaxY, 0.85, '#261228');
    this.drawShadowSunsetPineCluster(ctx, 480 - nearParallaxX, floorY - 175 - nearParallaxY, 1.05, '#261228');

    // 7. Subtle warm horizon haze hugging the arena floor edge
    const floorHaze = ctx.createLinearGradient(0, floorY - 42, 0, floorY);
    floorHaze.addColorStop(0, 'transparent');
    floorHaze.addColorStop(1, 'rgba(255, 168, 96, 0.22)');
    ctx.fillStyle = floorHaze;
    ctx.fillRect(-600, floorY - 42, this.stageWidth + 1200, 42);

    ctx.restore();
  }

  private renderShadowSunsetClouds(
    ctx: CanvasRenderingContext2D,
    pX: number,
    pY: number,
    floorY: number
  ): void {
    const drift = ((this.time * 4.5) % 2800) - 200;
    const clouds: Array<{ x: number; y: number; w: number; h: number; color: string }> = [
      { x: 420, y: floorY - 430, w: 410, h: 36, color: 'rgba(54, 20, 46, 0.42)' },
      { x: 1480, y: floorY - 455, w: 460, h: 42, color: 'rgba(54, 20, 46, 0.38)' },
      { x: 860, y: floorY - 355, w: 360, h: 30, color: 'rgba(116, 36, 52, 0.30)' },
      { x: 1840, y: floorY - 330, w: 390, h: 32, color: 'rgba(116, 36, 52, 0.28)' },
      { x: 180, y: floorY - 315, w: 340, h: 28, color: 'rgba(128, 42, 54, 0.26)' },
    ];

    for (const c of clouds) {
      // Wrap clouds seamlessly across the wide sky band
      const cx = ((c.x + drift - pX * 0.22 + 600) % 2800) - 600;
      const cy = c.y - pY * 0.2;
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.moveTo(cx, cy + c.h);
      ctx.quadraticCurveTo(cx + c.w * 0.18, cy - c.h * 0.35, cx + c.w * 0.38, cy + c.h * 0.1);
      ctx.quadraticCurveTo(cx + c.w * 0.56, cy - c.h * 0.55, cx + c.w * 0.76, cy + c.h * 0.15);
      ctx.quadraticCurveTo(cx + c.w * 0.90, cy + c.h * 0.05, cx + c.w, cy + c.h);
      ctx.closePath();
      ctx.fill();
    }
  }

  private renderShadowSunsetSun(
    ctx: CanvasRenderingContext2D,
    sunX: number,
    sunY: number,
    sunRadius: number,
    floorY: number
  ): void {
    const surge = this.ultimateSurgeTimer > 0 ? 1.25 : 1.0;
    const shimmer = 1 + Math.sin(this.time * 1.4) * 0.06;

    // Warm crepuscular sunbeams fanning across the sky with feathered additive blending
    const beams = [
      { angle: -2.42, spread: 0.14, len: 760, alpha: 0.075 },
      { angle: -2.02, spread: 0.16, len: 840, alpha: 0.095 },
      { angle: -1.66, spread: 0.17, len: 880, alpha: 0.10 },
      { angle: -1.32, spread: 0.16, len: 840, alpha: 0.095 },
      { angle: -0.92, spread: 0.14, len: 780, alpha: 0.075 },
      { angle: -0.52, spread: 0.12, len: 680, alpha: 0.06 },
      { angle: -2.72, spread: 0.12, len: 680, alpha: 0.06 },
    ];

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < beams.length; i++) {
      const b = beams[i];
      const pulse = 0.85 + Math.sin(this.time * 0.9 + i * 1.3) * 0.15;
      const a0 = b.angle - b.spread * 0.5;
      const a1 = b.angle + b.spread * 0.5;
      const endX = sunX + Math.cos(b.angle) * b.len;
      const endY = sunY + Math.sin(b.angle) * b.len;

      const beamGrad = ctx.createLinearGradient(sunX, sunY, endX, endY);
      beamGrad.addColorStop(0, `rgba(255, 236, 174, ${(b.alpha * pulse * surge).toFixed(3)})`);
      beamGrad.addColorStop(0.4, `rgba(255, 192, 112, ${(b.alpha * 0.42 * pulse).toFixed(3)})`);
      beamGrad.addColorStop(1, 'transparent');

      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(sunX, sunY);
      ctx.lineTo(sunX + Math.cos(a0) * b.len, sunY + Math.sin(a0) * b.len);
      ctx.lineTo(sunX + Math.cos(a1) * b.len, sunY + Math.sin(a1) * b.len);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Soft outer radial corona glow
    const auraRadius = sunRadius * 2.1 * shimmer * surge;
    const sunAura = ctx.createRadialGradient(sunX, sunY, sunRadius * 0.2, sunX, sunY, auraRadius);
    sunAura.addColorStop(0, 'rgba(255, 246, 204, 0.96)');
    sunAura.addColorStop(0.38, 'rgba(255, 222, 138, 0.48)');
    sunAura.addColorStop(0.68, 'rgba(235, 138, 74, 0.20)');
    sunAura.addColorStop(1, 'transparent');
    ctx.fillStyle = sunAura;
    ctx.beginPath();
    ctx.arc(sunX, sunY, auraRadius, 0, Math.PI * 2);
    ctx.fill();

    // Multi-stop luminous solar core orb
    const coreGrad = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunRadius);
    coreGrad.addColorStop(0.0, '#ffffff');
    coreGrad.addColorStop(0.38, '#fff8d6');
    coreGrad.addColorStop(0.78, '#ffe08e');
    coreGrad.addColorStop(0.94, '#ffb962');
    coreGrad.addColorStop(1.0, 'rgba(255, 164, 84, 0.88)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunRadius, 0, Math.PI * 2);
    ctx.fill();

    // Feathered horizon saddle bloom spilling over the valley saddle behind the far range
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const saddleBloom = ctx.createRadialGradient(sunX, floorY - 126, 24, sunX, floorY - 126, 460);
    saddleBloom.addColorStop(0, 'rgba(255, 198, 128, 0.26)');
    saddleBloom.addColorStop(0.45, 'rgba(255, 148, 86, 0.10)');
    saddleBloom.addColorStop(1, 'transparent');
    ctx.fillStyle = saddleBloom;
    ctx.beginPath();
    ctx.arc(sunX, floorY - 126, 460, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Soft warm horizon haze right behind the peaks
    const horizonGlow = ctx.createLinearGradient(0, floorY - 190, 0, floorY);
    horizonGlow.addColorStop(0, 'transparent');
    horizonGlow.addColorStop(1, 'rgba(255, 188, 112, 0.24)');
    ctx.fillStyle = horizonGlow;
    ctx.fillRect(-600, floorY - 190, this.stageWidth + 1200, 190);
  }

  private renderShadowSunsetMountainRange(
    ctx: CanvasRenderingContext2D,
    points: [number, number][],
    pX: number,
    pY: number,
    floorY: number,
    color: string,
    rimColor?: string
  ): void {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-600, floorY);
    for (const [x, y] of points) {
      ctx.lineTo(x - pX, y - pY);
    }
    ctx.lineTo(this.stageWidth + 600, floorY);
    ctx.closePath();
    ctx.fill();

    if (rimColor && points.length >= 2) {
      ctx.save();
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 2.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(points[0][0] - pX, points[0][1] - pY);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i][0] - pX, points[i][1] - pY);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawShadowSunsetPagoda(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
    color: string
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = color;

    // Base plinth & tall roof spire (Sorin)
    ctx.fillRect(-20, -14, 40, 22);
    ctx.fillRect(-2, -138, 4, 44);

    const tiers = 5;
    for (let i = 0; i < tiers; i++) {
      const baseY = -14 - i * 17;
      const halfBodyW = 16 - i * 2.2;
      const halfRoofW = 36 - i * 4.5;

      // Story body
      ctx.fillRect(-halfBodyW, baseY - 17, halfBodyW * 2, 17);

      // Curved upturned pagoda eaves
      ctx.beginPath();
      ctx.moveTo(-halfRoofW, baseY);
      ctx.quadraticCurveTo(0, baseY - 12, halfRoofW, baseY);
      ctx.lineTo(halfRoofW - 6, baseY + 6);
      ctx.lineTo(-halfRoofW + 6, baseY + 6);
      ctx.closePath();
      ctx.fill();
    }

    // Subtle warm glowing window slits on lower tiers
    ctx.fillStyle = 'rgba(255, 194, 108, 0.52)';
    ctx.fillRect(-3, -27, 6, 8);
    ctx.fillRect(-2.5, -44, 5, 7);
    ctx.fillRect(-2, -61, 4, 6);

    ctx.restore();
  }

  private drawShadowSunsetTorii(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
    color: string
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = color;

    // Slightly inward-canted pillars (Hashira)
    ctx.beginPath();
    ctx.moveTo(-34, 8);
    ctx.lineTo(-28, -74);
    ctx.lineTo(-19, -74);
    ctx.lineTo(-22, 8);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(34, 8);
    ctx.lineTo(28, -74);
    ctx.lineTo(19, -74);
    ctx.lineTo(22, 8);
    ctx.closePath();
    ctx.fill();

    // Stone pedestal bases (Kamebara)
    ctx.fillRect(-37, -3, 18, 12);
    ctx.fillRect(19, -3, 18, 12);

    // Secondary tie beam (Nuki) & center tablet (Gakuzuka)
    ctx.fillRect(-44, -56, 88, 7);
    ctx.fillRect(-4, -74, 8, 20);

    // Sweeping upturned top lintel (Kasagi)
    ctx.beginPath();
    ctx.moveTo(-58, -83);
    ctx.quadraticCurveTo(0, -71, 58, -83);
    ctx.lineTo(52, -71);
    ctx.quadraticCurveTo(0, -64, -52, -71);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private drawShadowSunsetDojoRoof(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
    color: string
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = color;

    // Low silhouette dojo building & curved gable roof
    ctx.fillRect(-30, -16, 60, 24);
    ctx.beginPath();
    ctx.moveTo(-44, -15);
    ctx.quadraticCurveTo(0, -32, 44, -15);
    ctx.lineTo(35, -9);
    ctx.lineTo(-35, -9);
    ctx.closePath();
    ctx.fill();

    // Faint warm lantern glow in doorway
    ctx.fillStyle = 'rgba(255, 168, 84, 0.4)';
    ctx.fillRect(-4, -11, 8, 7);
    ctx.restore();
  }

  private drawShadowSunsetPineCluster(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
    color: string
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = color;

    const sunDir = x < 1200 ? 1 : -1;
    const trees = [
      { dx: -16, h: 32, w: 12.5 },
      { dx: 0, h: 44, w: 15.5 },
      { dx: 15, h: 28, w: 11.5 },
    ];
    for (const t of trees) {
      // Trunk base
      ctx.fillRect(t.dx - 1.6, -4, 3.2, 12);

      // 3 organic curved/tapered pine bough tiers with sagging tips
      const tiers = [
        { topY: -t.h * 0.56, botY: 5, halfW: t.w },
        { topY: -t.h * 0.88, botY: -t.h * 0.28, halfW: t.w * 0.82 },
        { topY: -t.h * 1.18, botY: -t.h * 0.58, halfW: t.w * 0.62 },
      ];
      for (const tier of tiers) {
        const midY = (tier.topY + tier.botY) * 0.52;
        ctx.beginPath();
        ctx.moveTo(t.dx, tier.topY);
        ctx.quadraticCurveTo(t.dx - tier.halfW * 0.52, midY, t.dx - tier.halfW, tier.botY);
        ctx.quadraticCurveTo(t.dx, tier.botY - 3.5, t.dx + tier.halfW, tier.botY);
        ctx.quadraticCurveTo(t.dx + tier.halfW * 0.52, midY, t.dx, tier.topY);
        ctx.closePath();
        ctx.fill();

        // Subtle 1px warm sun-facing ridge highlight
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 178, 108, 0.24)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(t.dx, tier.topY);
        ctx.quadraticCurveTo(
          t.dx + sunDir * tier.halfW * 0.52,
          midY,
          t.dx + sunDir * tier.halfW,
          tier.botY
        );
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private renderProceduralStageBackdrop(ctx: CanvasRenderingContext2D): void {
    // Elegant procedural backdrop while textures are loading
    const grad = ctx.createLinearGradient(0, 0, 0, this.floorY);
    grad.addColorStop(0, '#0a0d18');
    grad.addColorStop(0.7, '#151d32');
    grad.addColorStop(1, '#1b2440');
    ctx.fillStyle = grad;
    ctx.fillRect(-400, 0, this.stageWidth + 800, this.floorY);
  }

  /**
   * LAYER 9: Foreground framing objects (eaves, pillars, hanging lanterns, chains)
   * Rendered with high parallax factor (1.15x) in front of the fighters for true 2.5D depth.
   */
  public renderForeground(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number
  ): void {
    const fgParallax = (camX - 1200) * -0.18;

    ctx.save();
    ctx.translate(fgParallax, 0);

    if (this.currentStageId === 'SHADOW_SUNSET') {
      this.renderShadowSunsetForeground(ctx, camX, camY, fgParallax);
    } else if (this.currentStageId === 'ANCIENT_TEMPLE') {
      // Silhouetted temple roof eaves & hanging paper lanterns in top corners
      ctx.fillStyle = '#06080e';
      ctx.beginPath();
      // Left temple eave
      ctx.moveTo(-100, -50);
      ctx.lineTo(260, -50);
      ctx.lineTo(190, 80);
      ctx.lineTo(-100, 40);
      ctx.fill();

      // Right temple eave
      ctx.moveTo(this.stageWidth + 100, -50);
      ctx.lineTo(this.stageWidth - 260, -50);
      ctx.lineTo(this.stageWidth - 190, 80);
      ctx.lineTo(this.stageWidth + 100, 40);
      ctx.fill();

      // Hanging lantern with warm red glow
      ctx.fillStyle = '#ff1a4b';
      ctx.shadowColor = '#ff1a4b';
      ctx.shadowBlur = 25;
      ctx.fillRect(170, 75, 22, 34);
      ctx.fillRect(this.stageWidth - 192, 75, 22, 34);
    } else if (this.currentStageId === 'NEON_CITY') {
      // Foreground street lamp / neon sign pole on far edges
      ctx.fillStyle = '#05070d';
      ctx.fillRect(40, -100, 24, 700);
      ctx.fillRect(this.stageWidth - 64, -100, 24, 700);

      // Cyan neon strip
      ctx.fillStyle = '#00e5ff';
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 18;
      ctx.fillRect(44, 120, 6, 140);
      ctx.fillRect(this.stageWidth - 50, 120, 6, 140);
    } else if (this.currentStageId === 'VOLCANIC_BATTLEFIELD') {
      // Floating sharp volcanic basalt crags in foreground corners
      ctx.fillStyle = '#0c0404';
      ctx.beginPath();
      ctx.moveTo(-80, -20);
      ctx.lineTo(180, -20);
      ctx.lineTo(90, 140);
      ctx.lineTo(-80, 180);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(this.stageWidth + 80, -20);
      ctx.lineTo(this.stageWidth - 180, -20);
      ctx.lineTo(this.stageWidth - 90, 140);
      ctx.lineTo(this.stageWidth + 80, 180);
      ctx.fill();
    }

    // Foreground atmospheric particles (big leaves, heavy raindrops, big snow flakes)
    this.particleSystem.renderForeground(ctx);

    ctx.restore();
  }

  private renderShadowSunsetForeground(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    fgParallax: number
  ): void {
    const halfVisW = (this.lastViewportW * 0.5) / this.lastCamZoom;
    const halfVisH = (this.lastViewportH * 0.5) / this.lastCamZoom;
    const visLeft = camX - halfVisW - fgParallax;
    const visRight = camX + halfVisW - fgParallax;
    const visTop = camY - halfVisH;
    const visBottom = camY + halfVisH;

    // Bounded 2.5D parallax offset so framing elements shift smoothly with camera motion
    // while staying tucked at the outer edges clear of the fighters.
    const pShiftX = Math.max(-26, Math.min(26, (1200 - camX) * 0.045));
    const pShiftY = Math.max(-14, Math.min(14, (420 - camY) * 0.04));
    const gustAmp = this.windGustTimer > 0 ? 1.85 : 1.0;

    // 1. Swaying silhouetted bamboo stalks along the left edge
    const leftEdgeX = visLeft + pShiftX;
    const stalkConfigs = [
      { dx: 12, width: 10, phase: 0.0, lean: 14, alpha: 0.96 },
      { dx: 30, width: 7.5, phase: 1.3, lean: 22, alpha: 0.92 },
      { dx: 48, width: 5.5, phase: 2.4, lean: 10, alpha: 0.84 },
    ];

    const spanH = Math.max(520, visBottom - visTop + 80);
    const rootY = visBottom + 35;
    const tipY = visTop - 35;

    for (const stalk of stalkConfigs) {
      const sway = Math.sin(this.time * 1.35 + stalk.phase) * 9 * gustAmp;
      const baseX = leftEdgeX + stalk.dx;
      const midX = baseX + stalk.lean * 0.45 + sway * 0.45;
      const midY = rootY - spanH * 0.52;
      const topX = baseX + stalk.lean + sway;

      ctx.save();
      ctx.globalAlpha = stalk.alpha;
      ctx.strokeStyle = '#09040d';
      ctx.lineWidth = stalk.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(baseX, rootY);
      ctx.quadraticCurveTo(midX, midY, topX, tipY);
      ctx.stroke();

      // Bamboo node joints and delicate upper/lower leaf sprays
      const nodeCount = 5;
      for (let n = 1; n <= nodeCount; n++) {
        const t = n / (nodeCount + 1);
        const inv = 1 - t;
        const nx = inv * inv * baseX + 2 * inv * t * midX + t * t * topX;
        const ny = inv * inv * rootY + 2 * inv * t * midY + t * t * tipY;

        ctx.strokeStyle = '#1b0b1f';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(nx - stalk.width * 0.65, ny);
        ctx.lineTo(nx + stalk.width * 0.65, ny);
        ctx.stroke();

        // Keep leaf sprays in the upper/lower edge margins so mid-height fight sightlines stay crisp
        if (n === 1 || n >= 4) {
          this.drawBambooLeafSpray(ctx, nx, ny, 0.75 + t * 0.25, sway * 0.015);
        }
      }
      ctx.restore();
    }

    // 2. Overhanging gnarled sakura/pine branch silhouette anchored below P2 HUD & clear of utility bar
    const invZoom = 1 / Math.max(0.5, this.lastCamZoom);
    const branchSway = Math.sin(this.time * 1.05) * 4.0 * gustAmp;

    // Slim gnarled outer-edge trunk hugging extreme right frame (clear of .brutalist-util-bar & P2 HUD)
    const trunkX = visRight + pShiftX * 0.35 - 10 * invZoom;
    ctx.save();
    ctx.fillStyle = '#09040d';
    ctx.beginPath();
    ctx.moveTo(trunkX + 28 * invZoom, visTop - 20 * invZoom);
    ctx.quadraticCurveTo(trunkX + 2 * invZoom, visTop + 80 * invZoom, trunkX + 6 * invZoom, visTop + 170 * invZoom);
    ctx.lineTo(trunkX + 28 * invZoom, visTop + 170 * invZoom);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const branchBaseX = visRight + pShiftX + 18 * invZoom;
    const branchBaseY = visTop + 144 * invZoom + pShiftY * 0.5;

    ctx.save();
    ctx.translate(branchBaseX, branchBaseY);
    ctx.scale(invZoom, invZoom);
    ctx.fillStyle = '#09040d';

    // Primary gnarled limb sweeping inward (-150) & gently downward (+34), well below P2 HUD
    ctx.beginPath();
    ctx.moveTo(10, -10);
    ctx.quadraticCurveTo(-55, 8 + branchSway * 0.3, -108, 22 + branchSway * 0.65);
    ctx.quadraticCurveTo(-136, 30 + branchSway * 0.9, -154, 34 + branchSway);
    ctx.quadraticCurveTo(-128, 20 + branchSway * 0.85, -96, 10 + branchSway * 0.55);
    ctx.quadraticCurveTo(-46, -6 + branchSway * 0.25, 10, -24);
    ctx.closePath();
    ctx.fill();

    // Secondary forked upper & lower twigs
    ctx.beginPath();
    ctx.moveTo(-76, 12 + branchSway * 0.45);
    ctx.quadraticCurveTo(-108, -2 + branchSway * 0.6, -138, 4 + branchSway * 0.75);
    ctx.quadraticCurveTo(-104, 6 + branchSway * 0.6, -72, 18 + branchSway * 0.45);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-98, 20 + branchSway * 0.6);
    ctx.quadraticCurveTo(-122, 34 + branchSway * 0.8, -144, 46 + branchSway * 1.0);
    ctx.quadraticCurveTo(-118, 38 + branchSway * 0.8, -94, 24 + branchSway * 0.6);
    ctx.closePath();
    ctx.fill();

    // Organic tapering pine needle & sakura blossom sprays (no blunt ovals)
    this.drawPineSakuraSpray(ctx, -150, 34 + branchSway, 0.92, -0.22, false);
    this.drawPineSakuraSpray(ctx, -136, 4 + branchSway * 0.75, 0.85, 0.18, true);
    this.drawPineSakuraSpray(ctx, -142, 46 + branchSway * 1.0, 0.82, -0.34, false);
    this.drawPineSakuraSpray(ctx, -104, 16 + branchSway * 0.6, 1.0, -0.14, true);
    this.drawPineSakuraSpray(ctx, -56, 4 + branchSway * 0.3, 0.96, -0.18, false);
    this.drawPineSakuraSpray(ctx, -20, -6, 1.05, -0.08, true);

    ctx.restore();
  }

  private drawPineSakuraSpray(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
    angle: number,
    isPine: boolean
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);

    if (isPine) {
      // Tapered curved pine needle sprays fanning outward to 0.8px tips
      const needles = [
        { cx: -14, cy: -12, ex: -32, ey: -18, w: 2.2 },
        { cx: -18, cy: -5, ex: -38, ey: -6, w: 2.4 },
        { cx: -18, cy: 3, ex: -36, ey: 8, w: 2.3 },
        { cx: -12, cy: 10, ex: -28, ey: 18, w: 2.0 },
        { cx: -6, cy: -15, ex: -16, ey: -26, w: 1.8 },
        { cx: -8, cy: 13, ex: -18, ey: 24, w: 1.8 },
      ];
      ctx.fillStyle = '#09040d';
      for (const n of needles) {
        ctx.beginPath();
        ctx.moveTo(0, -n.w * 0.5);
        ctx.quadraticCurveTo(n.cx, n.cy - n.w * 0.45, n.ex, n.ey);
        ctx.quadraticCurveTo(n.cx, n.cy + n.w * 0.45, 0, n.w * 0.5);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      // Delicate blossom twigs + clustered 5-petal sakura silhouettes
      ctx.strokeStyle = '#09040d';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.quadraticCurveTo(-12, -4, -28, -2);
      ctx.moveTo(-8, -2);
      ctx.quadraticCurveTo(-16, -12, -24, -14);
      ctx.moveTo(-10, -1);
      ctx.quadraticCurveTo(-18, 9, -26, 12);
      ctx.stroke();

      const blossoms = [
        { bx: -27, by: -2, r: 5.5, rim: true },
        { bx: -23, by: -13, r: 4.8, rim: true },
        { bx: -25, by: 11, r: 4.6, rim: false },
        { bx: -14, by: -5, r: 5.0, rim: false },
        { bx: -13, by: 6, r: 4.4, rim: true },
      ];
      for (const b of blossoms) {
        ctx.fillStyle = '#09040d';
        for (let p = 0; p < 5; p++) {
          const a = (p * Math.PI * 2) / 5;
          const px = b.bx + Math.cos(a) * b.r * 0.62;
          const py = b.by + Math.sin(a) * b.r * 0.62;
          ctx.beginPath();
          ctx.arc(px, py, b.r * 0.48, 0, Math.PI * 2);
          ctx.fill();
        }
        if (b.rim) {
          ctx.fillStyle = 'rgba(196, 68, 86, 0.85)';
          ctx.beginPath();
          ctx.arc(b.bx - b.r * 0.35, b.by - b.r * 0.25, b.r * 0.34, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.restore();
  }

  private drawBambooLeafSpray(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
    swayAngle: number
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(swayAngle);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#09040d';

    const leaves = [
      { angle: -0.22, len: 52, w: 6.5 },
      { angle: 0.14, len: 58, w: 7 },
      { angle: 0.48, len: 42, w: 5.5 },
    ];
    for (const leaf of leaves) {
      ctx.save();
      ctx.rotate(leaf.angle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(leaf.len * 0.45, -leaf.w, leaf.len, 0);
      ctx.quadraticCurveTo(leaf.len * 0.45, leaf.w, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}
