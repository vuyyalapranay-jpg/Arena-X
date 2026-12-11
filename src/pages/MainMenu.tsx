// src/pages/MainMenu.tsx
// ARENA X — CONSOLE-GRADE 2D FIGHTING GAME LOBBY & MAIN MENU (PHASE 2)

import React, { useState, useEffect, useRef } from 'react';
import { 
  Play, 
  Swords, 
  Trophy, 
  User, 
  Settings as SettingsIcon, 
  Volume2, 
  VolumeX,
  Music,
  Mic,
  Wind,
  Monitor, 
  CheckCircle2, 
  X,
  Smartphone,
  Sparkles,
  Radio,
  Flame,
  ChevronLeft,
  ChevronRight,
  Coins
} from 'lucide-react';
import { GameMode, GameSettings, GraphicsQuality } from '../types';
import { soundManager } from '../game/core/SoundManager';
import { PlayerProfileModal } from '../components/PlayerProfileModal';
import { ROSTER_FIGHTERS, FighterId } from '../game/characters/RosterConfig';
import { progressionManager } from '../game/progression/ProgressionManager';

interface MainMenuProps {
  onStartGame: (mode: GameMode) => void;
  settings: GameSettings;
  onUpdateSettings: (settings: GameSettings) => void;
  onOpenStageSelect?: () => void;
  onOpenCharacterSelect?: () => void;
  currentStageName?: string;
  currentP1Name?: string;
  currentP2Name?: string;
  onOpenTournament?: () => void;
}

const ROSTER_ARRAY = Object.values(ROSTER_FIGHTERS);

export const MainMenu: React.FC<MainMenuProps> = ({
  onStartGame,
  settings,
  onUpdateSettings,
  onOpenStageSelect,
  onOpenCharacterSelect,
  currentStageName = 'SHADOW SUNSET',
  currentP1Name = 'KAI',
  currentP2Name = 'SHADOW',
  onOpenTournament,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [modalTitle, setModalTitle] = useState('');
  const [modalDescription, setModalDescription] = useState('');
  const [modalPhase, setModalPhase] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [featuredIndex, setFeaturedIndex] = useState(0);

  // Get current profile
  const [profile, setProfile] = useState(() => progressionManager.getProfile());

  useEffect(() => {
    const unsub = progressionManager.subscribe((updated) => setProfile({ ...updated }));
    return () => unsub();
  }, []);

  const currentHero = ROSTER_ARRAY[featuredIndex] || ROSTER_ARRAY[0];

  // Animated background cyber canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    // Particle nodes
    const nodeCount = 55;
    const nodes: { x: number; y: number; vx: number; vy: number; color: string; size: number }[] = [];
    for (let i = 0; i < nodeCount; i++) {
      const isRed = i % 2 === 0;
      nodes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.7,
        vy: (Math.random() - 0.5) * 0.7,
        color: isRed ? 'rgba(255, 26, 75, ' : 'rgba(0, 240, 255, ',
        size: Math.random() * 2.5 + 1.2,
      });
    }

    let time = 0;
    const render = () => {
      time += 0.015;
      ctx.fillStyle = '#04060a';
      ctx.fillRect(0, 0, width, height);

      // Atmospheric radial gradient
      const grad = ctx.createRadialGradient(
        width / 2, height / 2, 80,
        width / 2, height / 2, Math.max(width, height) * 0.75
      );
      grad.addColorStop(0, 'rgba(14, 20, 34, 0.65)');
      grad.addColorStop(1, 'rgba(4, 6, 10, 0.98)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Draw subtle connecting lines
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 130) {
            const alpha = (1 - dist / 130) * 0.16;
            ctx.strokeStyle = `rgba(80, 120, 180, ${alpha})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(nodes[i].x, nodes[i].y);
            ctx.lineTo(nodes[j].x, nodes[j].y);
            ctx.stroke();
          }
        }
      }

      // Draw floating particles
      nodes.forEach((n) => {
        n.x += n.vx;
        n.y += n.vy;

        if (n.x < 0) n.x = width;
        if (n.x > width) n.x = 0;
        if (n.y < 0) n.y = height;
        if (n.y > height) n.y = 0;

        ctx.fillStyle = `${n.color}0.65)`;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.size, 0, Math.PI * 2);
        ctx.fill();
      });

      animId = requestAnimationFrame(render);
    };

    render();

    soundManager.playMenuMusic();

    return () => {
      soundManager.stopBGM(0.3);
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  const openComingSoon = (title: string, desc: string, phase: string) => {
    soundManager.playMenuSelect();
    setModalTitle(title);
    setModalDescription(desc);
    setModalPhase(phase);
    setActiveModal('COMING_SOON');
  };

  const handleQualityChange = (quality: GraphicsQuality) => {
    soundManager.playMenuSelect();
    onUpdateSettings({ ...settings, graphicsQuality: quality });
  };

  const handleNextHero = () => {
    soundManager.playMenuSelect();
    setFeaturedIndex((prev) => (prev + 1) % ROSTER_ARRAY.length);
  };

  const handlePrevHero = () => {
    soundManager.playMenuSelect();
    setFeaturedIndex((prev) => (prev - 1 + ROSTER_ARRAY.length) % ROSTER_ARRAY.length);
  };

  return (
    <div className="main-menu-root menu-console-root">
      {/* Background Animated Canvas */}
      <canvas ref={canvasRef} className="menu-bg-canvas" />

      {/* 1. TOP STATUS STRIP (FULL WIDTH) */}
      <header className="menu-top-bar">
        <div className="top-bar-brand">
          <div className="brand-icon-emblem">
            <span className="x-slash red-slash" />
            <span className="x-slash blue-slash" />
            <span className="emblem-core" />
          </div>
          <div className="brand-titles">
            <span className="brand-main-title">ARENA X</span>
            <span className="brand-sub-title">2D MARTIAL ARTS • 16 FIGHTERS</span>
          </div>
        </div>

        {/* Live Netplay Server Status */}
        <div className="top-bar-server">
          <span className="server-dot-live" />
          <span className="server-text-live">60Hz NETPLAY READY</span>
        </div>

        {/* Player Profile & Currency */}
        <div className="top-bar-profile">
          <div
            className="profile-pill-card"
            role="button"
            tabIndex={0}
            aria-label="Open Player Profile"
            onClick={() => {
              soundManager.playMenuSelect();
              setIsProfileOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                soundManager.playMenuSelect();
                setIsProfileOpen(true);
              }
            }}
          >
            <span className="profile-rank-badge">{profile.rankTier}</span>
            <div className="profile-info-compact">
              <span className="profile-name-text">{profile.username}</span>
              <span className="profile-level-text">LEVEL {profile.level} • {profile.currentXp}/{profile.nextLevelXp} XP</span>
              <div className="profile-xp-bar-track" aria-hidden="true">
                <div
                  className="profile-xp-bar-fill"
                  style={{
                    width: `${Math.min(100, Math.round((profile.currentXp / Math.max(1, profile.nextLevelXp)) * 100))}%`,
                  }}
                />
              </div>
            </div>
          </div>

          <div className="profile-coins-display">
            <Coins size={14} aria-hidden="true" />
            <span>{profile.coins} AX</span>
          </div>

          <div className="top-bar-actions">
            <button
              className="icon-action-btn"
              title="Toggle Audio"
              aria-label="Toggle Audio"
              onClick={() => {
                const muted = soundManager.toggleMute();
                onUpdateSettings({ ...settings, isMuted: muted });
              }}
            >
              {settings.isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>

            <button
              className="icon-action-btn"
              title="Settings"
              aria-label="Open Settings"
              onClick={() => {
                soundManager.playMenuSelect();
                setActiveModal('SETTINGS');
              }}
            >
              <SettingsIcon size={16} />
            </button>
          </div>
        </div>
      </header>

      {/* 2. MAIN CONSOLE STAGE (TWO COLUMNS) */}
      <div className="menu-arena-stage-container">
        {/* LEFT COLUMN: NAVIGATION DECK */}
        <nav className="menu-nav-deck">
          {/* PLAY BUTTON (Primary) */}
          <button
            className="menu-btn play-btn"
            onMouseEnter={() => soundManager.playMenuHover()}
            onClick={() => {
              soundManager.playMenuSelect();
              onStartGame('VERSUS');
            }}
          >
            <div className="btn-glow" />
            <div className="btn-content">
              <Swords className="btn-icon" size={22} aria-hidden="true" />
              <div className="btn-text">
                <span className="title">
                  {settings.isLocal2P ? 'LOCAL VERSUS (1P vs 2P)' : `DUEL (VS ${settings.aiDifficulty || 'NORMAL'} AI)`}
                </span>
                <span className="sub">
                  {settings.isLocal2P
                    ? 'Shared 1v1 • WASD+FGH vs Arrows+JKL'
                    : 'Autonomous AI • Combos, Parry & Spacing'}
                </span>
              </div>
            </div>
            <span className="status-tag play-cta-tag">FIGHT</span>
          </button>

          {/* COMPACT COMBAT MODE & AI DIFFICULTY BAR */}
          <div className="menu-combat-config-strip" role="group" aria-label="Duel difficulty and opponent mode">
            <div className="config-pill-group">
              <button
                type="button"
                className={`config-pill-btn ${!settings.isLocal2P ? 'active' : ''}`}
                onClick={() => {
                  soundManager.playMenuSelect();
                  onUpdateSettings({ ...settings, isLocal2P: false });
                }}
              >
                VS AI
              </button>
              <button
                type="button"
                className={`config-pill-btn ${settings.isLocal2P ? 'active' : ''}`}
                onClick={() => {
                  soundManager.playMenuSelect();
                  onUpdateSettings({ ...settings, isLocal2P: true });
                }}
              >
                LOCAL 2P
              </button>
            </div>
            {!settings.isLocal2P && (
              <div className="config-pill-group" aria-label="AI Difficulty">
                {(['EASY', 'NORMAL', 'HARD'] as const).map((diff) => (
                  <button
                    key={diff}
                    type="button"
                    className={`config-pill-btn diff-${diff.toLowerCase()} ${(settings.aiDifficulty || 'NORMAL') === diff ? 'active' : ''}`}
                    onClick={() => {
                      soundManager.playMenuSelect();
                      onUpdateSettings({ ...settings, aiDifficulty: diff });
                    }}
                  >
                    {diff}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* ONLINE PLAY */}
          <button
            className="menu-btn standard-btn online-menu-btn"
            onMouseEnter={() => soundManager.playMenuHover()}
            onClick={() => {
              soundManager.playMenuSelect();
              onStartGame('ONLINE');
            }}
          >
            <div className="btn-content">
              <Radio className="btn-icon" size={20} aria-hidden="true" />
              <div className="btn-text">
                <span className="title">ONLINE 1v1 NETPLAY</span>
                <span className="sub">Ranked & Casual Matchmaking • Private Rooms</span>
              </div>
            </div>
            <span className="status-tag tag-cyan">LIVE NETPLAY</span>
          </button>

          {/* SELECT FIGHTERS (16-Fighter Roster) */}
          <button
            className="menu-btn standard-btn char-select-btn"
            onMouseEnter={() => soundManager.playMenuHover()}
            onClick={() => {
              soundManager.playMenuSelect();
              if (onOpenCharacterSelect) onOpenCharacterSelect();
            }}
          >
            <div className="btn-content">
              <User className="btn-icon" size={20} aria-hidden="true" />
              <div className="btn-text">
                <span className="title">
                  SELECT FIGHTERS: {currentP1Name} vs {currentP2Name}
                </span>
                <span className="sub">16 Martial Artists • Unique Styles & Ultimates</span>
              </div>
            </div>
            <span className="status-tag tag-cyan">16 ROSTER</span>
          </button>

          {/* SELECT ARENA */}
          <button
            className="menu-btn standard-btn stage-select-btn"
            onMouseEnter={() => soundManager.playMenuHover()}
            onClick={() => {
              soundManager.playMenuSelect();
              if (onOpenStageSelect) onOpenStageSelect();
            }}
          >
            <div className="btn-content">
              <Sparkles className="btn-icon" size={20} aria-hidden="true" />
              <div className="btn-text">
                <span className="title">STAGE SELECT: {currentStageName}</span>
                <span className="sub">7 Original 2.5D Arenas • Parallax & Weather FX</span>
              </div>
            </div>
            <span className="status-tag tag-crimson">7 ARENAS</span>
          </button>

          {/* TRAINING DOJO */}
          <button
            className="menu-btn standard-btn"
            onMouseEnter={() => soundManager.playMenuHover()}
            onClick={() => {
              soundManager.playMenuSelect();
              onStartGame('TRAINING');
            }}
          >
            <div className="btn-content">
              <Play className="btn-icon" size={20} aria-hidden="true" />
              <div className="btn-text">
                <span className="title">TRAINING DOJO</span>
                <span className="sub">Practice combos & specials vs training dummy</span>
              </div>
            </div>
          </button>

          {/* ARCADE MODE */}
          <button
            className="menu-btn standard-btn arcade-menu-btn"
            onMouseEnter={() => soundManager.playMenuHover()}
            onClick={() => {
              soundManager.playMenuSelect();
              setActiveModal('ARCADE');
            }}
          >
            <div className="btn-content">
              <Flame className="btn-icon" size={20} aria-hidden="true" />
              <div className="btn-text">
                <span className="title">ARCADE MODE</span>
                <span className="sub">8-Fighter Ladder Run & Boss Showdown</span>
              </div>
            </div>
            <span className="status-tag tag-amber">SOLO RUN</span>
          </button>

          {/* TOURNAMENT (16-Player Bracket) */}
          <button
            className="menu-btn standard-btn tournament-menu-btn"
            onMouseEnter={() => soundManager.playMenuHover()}
            onClick={() => { soundManager.playMenuSelect(); onOpenTournament?.(); }}
          >
            <div className="btn-content">
              <Trophy className="btn-icon" size={20} aria-hidden="true" />
              <div className="btn-text">
                <span className="title">TOURNAMENT ROOM</span>
                <span className="sub">2–16 Contenders • Password Rooms & Brackets</span>
              </div>
            </div>
            <span className="status-tag tag-gold">2–16 PLAYERS</span>
          </button>

          {/* PROFILE */}
          <button
            className="menu-btn standard-btn profile-menu-btn"
            onMouseEnter={() => soundManager.playMenuHover()}
            onClick={() => {
              soundManager.playMenuSelect();
              setIsProfileOpen(true);
            }}
          >
            <div className="btn-content">
              <User className="btn-icon" size={20} aria-hidden="true" />
              <div className="btn-text">
                <span className="title">PROFILE</span>
                <span className="sub">XP Rank, Fighter Unlocks & Match History</span>
              </div>
            </div>
            <span className="status-tag tag-active">ACTIVE</span>
          </button>

          {/* SETTINGS */}
          <button
            className="menu-btn standard-btn"
            onMouseEnter={() => soundManager.playMenuHover()}
            onClick={() => {
              soundManager.playMenuSelect();
              setActiveModal('SETTINGS');
            }}
          >
            <div className="btn-content">
              <SettingsIcon className="btn-icon" size={20} aria-hidden="true" />
              <div className="btn-text">
                <span className="title">SETTINGS</span>
                <span className="sub">Graphics presets, audio levels & controls</span>
              </div>
            </div>
          </button>
        </nav>

        {/* RIGHT COLUMN: FEATURED FIGHTER STAGE */}
        <div className="menu-fighter-stage">
          <div className="fighter-showcase-header">
            <div className="showcase-header-meta">
              <span className="showcase-kicker">FEATURED COMBATANT</span>
              <span className="showcase-counter">
                {String(featuredIndex + 1).padStart(2, '0')} / {String(ROSTER_ARRAY.length).padStart(2, '0')}
              </span>
            </div>
            <div className="stage-hero-cycle-controls">
              <button
                className="hero-cycle-btn"
                onClick={handlePrevHero}
                title="Previous Fighter"
                aria-label="Previous Featured Fighter"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                className="hero-cycle-btn"
                onClick={handleNextHero}
                title="Next Fighter"
                aria-label="Next Featured Fighter"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          <div className="fighter-showcase-body">
            <div className="fighter-standee-wrap">
              <div
                className="fighter-stage-aura"
                style={{
                  background: `radial-gradient(circle, ${currentHero.colors.aura}44 0%, ${currentHero.colors.projectile}18 48%, transparent 72%)`,
                }}
              />
              <div
                className="fighter-stage-pedestal"
                style={{
                  background: `radial-gradient(ellipse at center, ${currentHero.colors.aura}77 0%, ${currentHero.colors.projectile}2a 52%, transparent 80%)`,
                }}
              />
              <img
                src={`/assets/characters_full/${currentHero.id.toLowerCase()}.png`}
                alt={currentHero.name}
                className="fighter-stage-standee"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/assets/characters_full/kai.png';
                }}
              />
            </div>

            <div className="fighter-stage-info-card">
              <div className="stage-fighter-name-row">
                <span className="stage-fighter-name">{currentHero.name}</span>
                <span
                  className="stage-element-pill"
                  style={{
                    background: `${currentHero.colors.aura}26`,
                    borderColor: currentHero.colors.aura,
                    color: '#f8fafc',
                  }}
                >
                  {currentHero.element}
                </span>
              </div>
              <div className="stage-fighter-title">{currentHero.title}</div>

              <div className="stage-fighter-specs">
                <div className="stage-fighter-spec-item">
                  <span>Martial Art</span>
                  <strong>{currentHero.martialArt.split('&')[0].trim()}</strong>
                </div>
                <div className="stage-fighter-spec-item">
                  <span>Archetype</span>
                  <strong>{currentHero.archetype.replace(/_/g, ' ')}</strong>
                </div>
                <div className="stage-fighter-spec-item">
                  <span>Ultimate</span>
                  <strong className="spec-ultimate">{currentHero.specials.ultimate.name}</strong>
                </div>
              </div>

              <div className="stage-fighter-stat-bars">
                {[
                  { label: 'POWER', val: currentHero.stats.power, color: '#E11D48' },
                  { label: 'SPEED', val: currentHero.stats.speed, color: '#0EA5E9' },
                  { label: 'DEFENSE', val: currentHero.stats.defense, color: '#F59E0B' },
                  { label: 'REACH', val: currentHero.stats.reach, color: '#10B981' },
                ].map((stat) => (
                  <div className="showcase-stat-row" key={stat.label}>
                    <span className="showcase-stat-label">{stat.label}</span>
                    <div className="showcase-stat-track">
                      <div
                        className="showcase-stat-fill"
                        style={{
                          width: `${(stat.val / 5) * 100}%`,
                          background: stat.color,
                        }}
                      />
                    </div>
                    <span className="showcase-stat-num">{stat.val}/5</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. BOTTOM TICKER BAR (FULL WIDTH) */}
      <footer className="menu-ticker-bar">
        <div className="ticker-item-urgent">
          <Flame size={13} color="#f59e0b" aria-hidden="true" />
          <span>SEASON 1 QUALIFIERS LIVE • +250 AX COINS PER MILESTONE</span>
        </div>

        <div className="ticker-controls-guide">
          <span className="ticker-guide-label">CONTROLS:</span>
          <span><strong className="ticker-key-badge">[A/D]</strong> MOVE</span>
          <span><strong className="ticker-key-badge">[W]</strong> JUMP</span>
          <span><strong className="ticker-key-badge">[F/R]</strong> PUNCH</span>
          <span><strong className="ticker-key-badge">[G/T]</strong> KICK</span>
          <span><strong className="ticker-key-badge">[H]</strong> BLOCK</span>
          <span><strong className="ticker-key-badge">[SPACE]</strong> SPECIAL</span>
          <span><strong className="ticker-key-badge">[V]</strong> ULT</span>
        </div>
      </footer>

      {/* --- MODAL: ARCADE LADDER --- */}
      {activeModal === 'ARCADE' && (
        <div className="modal-backdrop">
          <div className="feature-preview-card" style={{ maxWidth: '640px' }}>
            <button className="modal-close-btn" aria-label="Close Arcade Modal" onClick={() => setActiveModal(null)}>
              <X size={20} />
            </button>
            <div className="preview-phase-pill" style={{ background: '#f59e0b', color: '#000000' }}>
              SOLO RUN
            </div>
            <h2 className="preview-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Flame size={24} color="#f59e0b" aria-hidden="true" />
              ARCADE LADDER CHALLENGE
            </h2>
            <div className="preview-divider" />
            <p className="preview-description">
              Battle through an 8-fighter gauntlet against increasing AI difficulties. Defeat the final master boss without continuing to earn the legendary Master Belt.
            </p>

            <div className="arcade-ladder-list">
              {[
                `STAGE 1: ${currentP1Name.toUpperCase()} vs SHADOW (Novice)`,
                'STAGE 2: BLAZE (Striker)',
                'STAGE 3: FROST (Zoner)',
                'STAGE 4: VOLT (Speedster)',
                'STAGE 5: TERRA (Titan Armor)',
                'STAGE 6: RONIN (Blade Master)',
                'STAGE 7: REAPER (Shadow Phantom)',
                'STAGE 8 (FINAL BOSS): ZENITH — Solar Emperor',
              ].map((stg, i) => (
                <div
                  key={i}
                  className={`arcade-ladder-row ${i === 7 ? 'is-boss' : ''}`}
                >
                  <span className="arcade-stage-label">{stg}</span>
                  <span className="arcade-stage-reward">{i === 7 ? '⭐ BOSS' : `+${(i + 1) * 50} XP`}</span>
                </div>
              ))}
            </div>

            <button
              className="arena-btn primary-btn full-width"
              onClick={() => {
                soundManager.playMenuSelect();
                setActiveModal(null);
                onStartGame('ARCADE');
              }}
            >
              START ARCADE RUN
            </button>
          </div>
        </div>
      )}

      {/* --- MODAL: COMING SOON --- */}
      {activeModal === 'COMING_SOON' && (
        <div className="modal-backdrop">
          <div className="feature-preview-card">
            <button className="modal-close-btn" onClick={() => setActiveModal(null)}>
              <X size={20} />
            </button>
            <div className="preview-phase-pill">{modalPhase}</div>
            <h2 className="preview-title">{modalTitle}</h2>
            <div className="preview-divider" />
            <p className="preview-description">{modalDescription}</p>
            <button 
              className="arena-btn primary-btn full-width"
              onClick={() => {
                soundManager.playMenuSelect();
                setActiveModal(null);
              }}
            >
              UNDERSTOOD
            </button>
          </div>
        </div>
      )}

      {/* --- MODAL: SETTINGS --- */}
      {activeModal === 'SETTINGS' && (
        <div className="modal-backdrop">
          <div className="settings-modal-card">
            <button className="modal-close-btn" onClick={() => setActiveModal(null)}>
              <X size={20} />
            </button>
            <h2 className="modal-title">GAME SETTINGS</h2>
            <div className="modal-divider" />

            {/* Graphics Preset */}
            <div className="setting-row">
              <div className="setting-label">
                <Monitor size={18} />
                <span>Graphics Quality Preset</span>
              </div>
              <div className="quality-button-group">
                {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                  <button
                    key={q}
                    className={`quality-btn ${settings.graphicsQuality === q ? 'active' : ''}`}
                    onClick={() => handleQualityChange(q)}
                  >
                    {q.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {/* Audio Channels & Sliders */}
            <div className="setting-section-header" style={{ marginTop: '14px', marginBottom: '8px', color: '#00e5ff', fontSize: '13px', fontWeight: 'bold', letterSpacing: '1px' }}>
              AUDIO CHANNELS & CINEMATIC SOUND
            </div>

            {/* Mute All Toggle */}
            <div className="setting-row">
              <div className="setting-label">
                {settings.isMuted ? <VolumeX size={18} color="#ff1744" /> : <Volume2 size={18} color="#00e5ff" />}
                <span>Mute All Audio</span>
              </div>
              <button
                className={`toggle-btn ${settings.isMuted ? 'active' : ''}`}
                onClick={() => {
                  const muted = soundManager.toggleMute();
                  onUpdateSettings({ ...settings, isMuted: muted });
                }}
              >
                {settings.isMuted ? 'MUTED' : 'UNMUTED'}
              </button>
            </div>

            {/* Audio Master Volume */}
            <div className="setting-row">
              <div className="setting-label">
                <Volume2 size={18} />
                <span>Master Volume ({Math.round(settings.masterVolume * 100)}%)</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={settings.masterVolume}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  soundManager.setMasterVolume(val);
                  onUpdateSettings({ ...settings, masterVolume: val });
                }}
                className="setting-slider"
              />
            </div>

            {/* Background Music Volume */}
            <div className="setting-row">
              <div className="setting-label">
                <Music size={18} color="#bb86fc" />
                <span>Music / BGM ({Math.round(settings.musicVolume * 100)}%)</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={settings.musicVolume}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  soundManager.setMusicVolume(val);
                  onUpdateSettings({ ...settings, musicVolume: val });
                }}
                className="setting-slider"
              />
            </div>

            {/* SFX Volume */}
            <div className="setting-row">
              <div className="setting-label">
                <Sparkles size={18} color="#ffb74d" />
                <span>Combat SFX ({Math.round(settings.sfxVolume * 100)}%)</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={settings.sfxVolume}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  soundManager.setSfxVolume(val);
                  soundManager.playHeavyHit();
                  onUpdateSettings({ ...settings, sfxVolume: val });
                }}
                className="setting-slider"
              />
            </div>

            {/* Character Voices Volume */}
            <div className="setting-row">
              <div className="setting-label">
                <Mic size={18} color="#4fc3f7" />
                <span>Character Voices ({Math.round(settings.voiceVolume * 100)}%)</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={settings.voiceVolume}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  soundManager.setVoiceVolume(val);
                  soundManager.playVoiceLine('KAI', 'ATTACK_HEAVY');
                  onUpdateSettings({ ...settings, voiceVolume: val });
                }}
                className="setting-slider"
              />
            </div>

            {/* Ambience Volume */}
            <div className="setting-row">
              <div className="setting-label">
                <Wind size={18} color="#81c784" />
                <span>Stage Ambience ({Math.round(settings.ambienceVolume * 100)}%)</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={settings.ambienceVolume}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  soundManager.setAmbienceVolume(val);
                  onUpdateSettings({ ...settings, ambienceVolume: val });
                }}
                className="setting-slider"
              />
            </div>

            {/* Touch Controls Toggle */}
            <div className="setting-row">
              <div className="setting-label">
                <Smartphone size={18} />
                <span>Virtual Touch Controls</span>
              </div>
              <button
                className={`toggle-btn ${settings.enableTouchControls ? 'active' : ''}`}
                onClick={() => {
                  soundManager.playMenuSelect();
                  onUpdateSettings({
                    ...settings,
                    enableTouchControls: !settings.enableTouchControls,
                  });
                }}
              >
                {settings.enableTouchControls ? 'ENABLED' : 'DISABLED'}
              </button>
            </div>

            {/* Close Button */}
            <div className="modal-actions">
              <button
                className="arena-btn primary-btn full-width"
                onClick={() => {
                  soundManager.playMenuSelect();
                  setActiveModal(null);
                }}
              >
                SAVE & CLOSE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- MODAL: PLAYER PROFILE --- */}
      <PlayerProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
      />
    </div>
  );
};
