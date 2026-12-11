// src/components/OnlineMultiplayerMenu.tsx
// PREMIUM ANIME-INSPIRED MULTIPLAYER SUITE FOR ARENA X (2XKO & UNDER NIGHT AESTHETICS)

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Zap,
  Globe,
  PlusCircle,
  KeyRound,
  Lock,
  Users,
  Share2,
  Copy,
  Check,
  ArrowLeft,
  RefreshCw,
  Swords,
  ShieldCheck,
  AlertCircle,
  Clock,
  Wifi,
  WifiOff,
  Radio,
  Server,
  Shield,
} from 'lucide-react';
import { multiplayerClient, ConnectionStatus } from '../multiplayer/MultiplayerClient';
import { RoomMetadata, OnlineCharacter, FullRoomSnapshot } from '../../server/types';
import { soundManager } from '../game/core/SoundManager';
import { StageSelectModal } from './StageSelectModal';
import { StageId } from '../game/stages/StageConfig';
import { ROSTER_FIGHTERS } from '../game/characters/RosterConfig';
import { progressionManager } from '../game/progression/ProgressionManager';

const NETPLAY_ROSTER: OnlineCharacter[] = ['KAI', 'SHADOW'];

const getServerHttpBaseUrl = (): string => {
  const envUrl = (import.meta as any).env?.VITE_MULTIPLAYER_SERVER_URL;
  if (envUrl) return String(envUrl).replace(/^ws/, 'http').replace(/\/$/, '');
  if (typeof window !== 'undefined') {
    const proto = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return `${proto}//${window.location.hostname}:2567`;
  }
  return 'http://127.0.0.1:2567';
};

interface OnlineMultiplayerMenuProps {
  onBackToMainMenu: () => void;
  onLaunchOnlineFight: (stage?: string) => void;
  initialRoomCode?: string | null;
}

type OnlineView =
  | 'ONLINE_MENU'
  | 'PUBLIC_ROOMS'
  | 'CREATE_ROOM'
  | 'JOIN_CODE'
  | 'MATCHMAKING'
  | 'LOBBY';

export const OnlineMultiplayerMenu: React.FC<OnlineMultiplayerMenuProps> = ({
  onBackToMainMenu,
  onLaunchOnlineFight,
  initialRoomCode,
}) => {
  const [view, setView] = useState<OnlineView>('ONLINE_MENU');
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('DISCONNECTED');
  const [publicRooms, setPublicRooms] = useState<RoomMetadata[]>([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState(false);
  const [serverOffline, setServerOffline] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [profile, setProfile] = useState(() => progressionManager.getProfile());
  const roomsAbortRef = useRef<AbortController | null>(null);

  // Form states
  const [roomNameInput, setRoomNameInput] = useState('CYBER ARENA');
  const [isPrivateInput, setIsPrivateInput] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [codeInputValue, setCodeInputValue] = useState('');
  const [playerNameInput, setPlayerNameInput] = useState(
    () => localStorage.getItem('arena_x_player_name') || `Fighter_${Math.floor(100 + Math.random() * 900)}`
  );

  // Matchmaking timer
  const [searchTimer, setSearchTimer] = useState(0);

  // Room & Lobby states
  const [copiedCode, setCopiedCode] = useState(false);
  const [snapshot, setSnapshot] = useState<FullRoomSnapshot | null>(null);
  const [showStageModal, setShowStageModal] = useState(false);

  useEffect(() => {
    const unsubProfile = progressionManager.subscribe((updated) => setProfile({ ...updated }));
    return unsubProfile;
  }, []);

  // Save player name
  const handleNameChange = (newName: string) => {
    setPlayerNameInput(newName);
    localStorage.setItem('arena_x_player_name', newName);
    if (multiplayerClient.getStatus() === 'CONNECTED') {
      multiplayerClient.setName(newName);
    }
  };

  // Subscriptions to MultiplayerClient
  useEffect(() => {
    const unsubStatus = multiplayerClient.onStatusChange((status) => {
      setConnectionStatus(status);
    });

    const unsubJoined = multiplayerClient.onRoomJoined(() => {
      setView((currView) => (currView === 'MATCHMAKING' ? 'MATCHMAKING' : 'LOBBY'));
      soundManager.playMenuSelect();
    });

    const unsubSnapshot = multiplayerClient.onSnapshot((snap) => {
      setSnapshot(snap);
      // If in matchmaking and opponent has joined, enter lobby!
      setView((currView) => {
        if (currView === 'MATCHMAKING' && snap.p1?.isConnected && snap.p2?.isConnected) {
          return 'LOBBY';
        }
        return currView;
      });

      if (snap.match.status === 'FIGHTING') {
        onLaunchOnlineFight(snap.match.stage);
      }
    });

    const unsubMatchStart = (stage?: string) => {
      onLaunchOnlineFight(stage);
    };
    const unsubMatch = multiplayerClient.onMatchStart(unsubMatchStart);

    const unsubError = multiplayerClient.onError((err) => {
      setErrorMessage(err);
      setView((currView) => (currView === 'MATCHMAKING' ? 'ONLINE_MENU' : currView));
      soundManager.playBlockClank();
    });

    return () => {
      unsubStatus();
      unsubJoined();
      unsubSnapshot();
      unsubMatch();
      unsubError();
    };
  }, [onLaunchOnlineFight]);

  // Handle invitation URL deep link if provided
  useEffect(() => {
    if (initialRoomCode) {
      setCodeInputValue(initialRoomCode);
      handleJoinByCode(initialRoomCode);
    }
  }, [initialRoomCode]);

  // Refresh public rooms list with bounded 2000ms AbortController timeout
  const refreshPublicRooms = useCallback(async (): Promise<boolean> => {
    if (roomsAbortRef.current) {
      roomsAbortRef.current.abort();
    }
    const controller = new AbortController();
    roomsAbortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 2000);

    setIsLoadingRooms(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`${getServerHttpBaseUrl()}/api/rooms`, {
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      setPublicRooms(Array.isArray(data.rooms) ? data.rooms : []);
      setServerOffline(false);
      return true;
    } catch {
      if (controller.signal.aborted && roomsAbortRef.current !== controller) {
        return false;
      }
      setPublicRooms([]);
      setServerOffline(true);
      setErrorMessage('Netplay server (:2567) is offline or unreachable.');
      return false;
    } finally {
      window.clearTimeout(timeoutId);
      setIsLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    if (view !== 'PUBLIC_ROOMS') {
      if (roomsAbortRef.current) {
        roomsAbortRef.current.abort();
        roomsAbortRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let interval: number | null = null;

    const runInitialAndSchedule = async () => {
      const ok = await refreshPublicRooms();
      if (!cancelled && ok) {
        interval = window.setInterval(async () => {
          const pollOk = await refreshPublicRooms();
          if (!pollOk && interval !== null) {
            window.clearInterval(interval);
            interval = null;
          }
        }, 5000);
      }
    };

    runInitialAndSchedule();

    return () => {
      cancelled = true;
      if (interval !== null) {
        window.clearInterval(interval);
      }
      if (roomsAbortRef.current) {
        roomsAbortRef.current.abort();
        roomsAbortRef.current = null;
      }
    };
  }, [view, refreshPublicRooms]);

  // Matchmaking timer effect
  useEffect(() => {
    let interval: any = null;
    if (view === 'MATCHMAKING') {
      setSearchTimer(0);
      interval = setInterval(() => {
        setSearchTimer((t) => t + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [view]);

  // Actions
  const handleCreateRoom = async () => {
    setErrorMessage(null);
    try {
      await multiplayerClient.connectAndJoin({
        mode: 'CREATE',
        roomName: roomNameInput,
        visibility: isPrivateInput ? 'PRIVATE' : 'PUBLIC',
        password: passwordInput || undefined,
        playerName: playerNameInput,
      });
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to create room');
    }
  };

  const handleJoinById = async (roomId: string, hasPassword = false) => {
    let pwd = undefined;
    if (hasPassword) {
      const promptPwd = prompt('Enter Room Password:');
      if (!promptPwd) return;
      pwd = promptPwd;
    }
    setErrorMessage(null);
    try {
      await multiplayerClient.connectAndJoin({
        mode: 'BY_ID',
        roomId,
        password: pwd,
        playerName: playerNameInput,
      });
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to join room');
    }
  };

  const handleJoinByCode = async (codeToJoin = codeInputValue) => {
    if (!codeToJoin.trim()) {
      setErrorMessage('Please enter a valid room code (e.g. AX-7824)');
      return;
    }
    setErrorMessage(null);
    try {
      await multiplayerClient.connectAndJoin({
        mode: 'BY_CODE',
        code: codeToJoin.trim().toUpperCase(),
        password: passwordInput || undefined,
        playerName: playerNameInput,
      });
    } catch (err: any) {
      setErrorMessage(err.message || 'Room code not found or expired');
    }
  };

  const handleStartQuickMatch = async () => {
    setView('MATCHMAKING');
    setErrorMessage(null);
    try {
      await multiplayerClient.connectAndJoin({
        mode: 'QUICK_MATCH',
        playerName: playerNameInput,
      });
    } catch (err: any) {
      setErrorMessage(err.message || 'Quick Match search failed');
      setView('ONLINE_MENU');
    }
  };

  const handleCopyInviteCode = () => {
    if (multiplayerClient.roomCode) {
      navigator.clipboard.writeText(multiplayerClient.roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleShareInviteLink = () => {
    if (multiplayerClient.roomCode) {
      const shareUrl = `${window.location.origin}${window.location.pathname}?room=${multiplayerClient.roomCode}`;
      if (navigator.share) {
        navigator.share({
          title: 'Join me in ARENA X!',
          text: `Fight me in ARENA X! Room Code: ${multiplayerClient.roomCode}`,
          url: shareUrl,
        }).catch(() => {});
      } else {
        navigator.clipboard.writeText(shareUrl);
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      }
    }
  };

  const handleLeaveLobby = () => {
    multiplayerClient.leaveRoom();
    setView('ONLINE_MENU');
  };

  // Lobby Data helpers
  const mySlot = multiplayerClient.mySlot || 'P1';
  const isHost = multiplayerClient.isHost;
  const p1 = snapshot?.p1;
  const p2 = snapshot?.p2;
  const isBothReady = !!(p1?.isReady && p2?.isReady && p1?.isConnected && p2?.isConnected);
  const favFighter = ROSTER_FIGHTERS[profile.favoriteFighter] || ROSTER_FIGHTERS.KAI;
  const p1Fighter = ROSTER_FIGHTERS[p1?.character || 'KAI'];
  const p2Fighter = p2 ? ROSTER_FIGHTERS[p2.character || 'SHADOW'] : null;

  return (
    <div className="online-multiplayer-container">
      {/* Background Cyber Mesh */}
      <div className="online-bg-mesh" />

      {/* Top Header Navigation */}
      <header className="online-header">
        <div className="header-left">
          <button
            className="online-back-btn"
            onClick={() => {
              soundManager.playMenuSelect();
              if (view === 'LOBBY') {
                handleLeaveLobby();
              } else if (view !== 'ONLINE_MENU') {
                setView('ONLINE_MENU');
              } else {
                onBackToMainMenu();
              }
            }}
          >
            <ArrowLeft size={18} />
            <span>{view === 'ONLINE_MENU' ? 'MAIN MENU' : 'BACK'}</span>
          </button>
          <div className="online-title-badge">
            <Radio className="pulse-icon" size={16} />
            <span>NETPLAY 2.5D</span>
          </div>
        </div>

        {/* Global Player Name Tag */}
        <div className="header-right">
          <div className="online-player-tag-pill">
            <span className="label">FIGHTER TAG:</span>
            <input
              type="text"
              className="player-name-input"
              value={playerNameInput}
              maxLength={14}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="Your Tag"
            />
          </div>
          <div className={`connection-indicator ${connectionStatus.toLowerCase()}`}>
            <Wifi size={14} />
            <span>{connectionStatus}</span>
          </div>
        </div>
      </header>

      {/* Global Error Banner */}
      {errorMessage && (
        <div className="online-error-banner">
          <AlertCircle size={18} />
          <span>{errorMessage}</span>
          <button className="error-dismiss-btn" onClick={() => setErrorMessage(null)}>
            ×
          </button>
        </div>
      )}

      {/* VIEW 1: ONLINE PLAY MAIN MENU (2-Column ARENA X Netplay Hub) */}
      {view === 'ONLINE_MENU' && (
        <div className="online-menu-view">
          <div className="online-menu-left">
            <div className="online-hero-text">
              <h1 className="hero-title">
                ONLINE <span className="highlight-magenta">COMBAT</span>
              </h1>
              <p className="hero-sub">
                Authoritative 60Hz 2.5D combat over real-time WebSockets
              </p>
            </div>

            <div className="online-buttons-stack">
              {/* 1. Quick Match */}
              <button
                className="online-action-btn quick-match-btn"
                onMouseEnter={() => soundManager.playMenuHover()}
                onClick={() => {
                  soundManager.playMenuSelect();
                  handleStartQuickMatch();
                }}
              >
                <div className="btn-angled-cut" />
                <Zap className="btn-icon" size={24} />
                <div className="btn-content">
                  <span className="btn-primary-text">QUICK MATCH</span>
                  <span className="btn-sub-text">Jump instantly into combat against open challenger</span>
                </div>
                <div className="neon-edge-glow" />
              </button>

              {/* 2. Public Rooms */}
              <button
                className="online-action-btn standard-online-btn"
                onMouseEnter={() => soundManager.playMenuHover()}
                onClick={() => {
                  soundManager.playMenuSelect();
                  setView('PUBLIC_ROOMS');
                }}
              >
                <div className="btn-angled-cut" />
                <Globe className="btn-icon" size={22} />
                <div className="btn-content">
                  <span className="btn-primary-text">PUBLIC ROOMS</span>
                  <span className="btn-sub-text">Browse and join active lobbies hosted by other players</span>
                </div>
              </button>

              {/* 3. Create Room */}
              <button
                className="online-action-btn standard-online-btn"
                onMouseEnter={() => soundManager.playMenuHover()}
                onClick={() => {
                  soundManager.playMenuSelect();
                  setIsPrivateInput(false);
                  setView('CREATE_ROOM');
                }}
              >
                <div className="btn-angled-cut" />
                <PlusCircle className="btn-icon" size={22} />
                <div className="btn-content">
                  <span className="btn-primary-text">CREATE ROOM</span>
                  <span className="btn-sub-text">Host a custom public or private combat lobby</span>
                </div>
              </button>

              {/* 4. Join By Code */}
              <button
                className="online-action-btn standard-online-btn"
                onMouseEnter={() => soundManager.playMenuHover()}
                onClick={() => {
                  soundManager.playMenuSelect();
                  setView('JOIN_CODE');
                }}
              >
                <div className="btn-angled-cut" />
                <KeyRound className="btn-icon" size={22} />
                <div className="btn-content">
                  <span className="btn-primary-text">JOIN BY CODE</span>
                  <span className="btn-sub-text">Connect directly to a private room via AX-XXXX code</span>
                </div>
              </button>

              {/* 5. Private Rooms / Friend Invite */}
              <button
                className="online-action-btn standard-online-btn"
                onMouseEnter={() => soundManager.playMenuHover()}
                onClick={() => {
                  soundManager.playMenuSelect();
                  setIsPrivateInput(true);
                  setView('CREATE_ROOM');
                }}
              >
                <div className="btn-angled-cut" />
                <Lock className="btn-icon" size={22} />
                <div className="btn-content">
                  <span className="btn-primary-text">PRIVATE DUEL</span>
                  <span className="btn-sub-text">Unlisted lobby with invite link &amp; optional password</span>
                </div>
              </button>
            </div>
          </div>

          <aside className="online-status-panel" aria-label="Netplay Telemetry and Challenger Dossier">
            <div className="status-panel-header">
              <div className="status-panel-kicker">
                <Server size={14} aria-hidden="true" />
                <span>NETPLAY TELEMETRY</span>
              </div>
              <span className="endpoint-pill">WS :2567</span>
            </div>

            <div className="challenger-dossier-card">
              <img
                src={`/assets/sprites/portraits/portrait_${favFighter.id.toLowerCase()}.png`}
                alt={favFighter.name}
                className="dossier-portrait"
              />
              <div className="dossier-meta">
                <span className="dossier-label">ACTIVE CHALLENGER</span>
                <strong className="dossier-tag">{playerNameInput || 'FIGHTER'}</strong>
                <div className="dossier-badges">
                  <span className="dossier-rank-pill">{profile.rankTier} • {profile.rankPoints} RP</span>
                  <span className="dossier-fighter-pill">
                    {favFighter.name} · {favFighter.archetype.replace(/_/g, ' ')}
                  </span>
                </div>
              </div>
            </div>

            <div className="netcode-specs-grid">
              <div className="netcode-spec-box">
                <span className="spec-val">60Hz</span>
                <span className="spec-lbl">SIM TICK</span>
              </div>
              <div className="netcode-spec-box">
                <span className="spec-val">30Hz</span>
                <span className="spec-lbl">SNAPSHOT</span>
              </div>
              <div className="netcode-spec-box">
                <span className="spec-val">15s</span>
                <span className="spec-lbl">RECONNECT</span>
              </div>
              <div className="netcode-spec-box">
                <span className="spec-val">AX-CODE</span>
                <span className="spec-lbl">INVITES</span>
              </div>
            </div>

            <div className="ranked-pool-strip">
              <div className="ranked-pool-header">
                <Shield size={13} aria-hidden="true" />
                <span>RANKED NETPLAY POOL</span>
              </div>
              <div className="ranked-pool-fighters">
                {NETPLAY_ROSTER.map((fid) => {
                  const f = ROSTER_FIGHTERS[fid];
                  return (
                    <div key={fid} className="ranked-pool-chip">
                      <img
                        src={`/assets/sprites/portraits/portrait_${fid.toLowerCase()}.png`}
                        alt={f.name}
                        className="ranked-pool-avatar"
                      />
                      <div className="ranked-pool-text">
                        <strong>{f.name.toUpperCase()}</strong>
                        <span>{f.element}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <p className="status-panel-footnote">
              Host rooms appear in Public Rooms, or generate an unlisted AX-XXXX invite link for private 1v1 sets.
            </p>
          </aside>
        </div>
      )}

      {/* VIEW 2: PUBLIC ROOMS BROWSER */}
      {view === 'PUBLIC_ROOMS' && (
        <div className="public-rooms-view">
          <div className="view-title-bar">
            <div>
              <h2 className="section-title">PUBLIC COMBAT ROOMS</h2>
              <p className="section-sub">Join an open lobby or host your own challenger arena</p>
            </div>
            <div className="view-actions">
              <button
                className="refresh-btn"
                onClick={() => { void refreshPublicRooms(); }}
                disabled={isLoadingRooms}
              >
                <RefreshCw className={isLoadingRooms ? 'spin-icon' : ''} size={16} />
                <span>REFRESH</span>
              </button>
              <button
                className="create-quick-btn"
                onClick={() => {
                  soundManager.playMenuSelect();
                  setIsPrivateInput(false);
                  setView('CREATE_ROOM');
                }}
              >
                <PlusCircle size={16} />
                <span>HOST ROOM</span>
              </button>
            </div>
          </div>

          <div className="room-list-container">
            {isLoadingRooms && publicRooms.length === 0 ? (
              <div className="room-empty-state">
                <RefreshCw className="spin-icon" size={32} />
                <p>Querying active matchmaking servers...</p>
              </div>
            ) : serverOffline ? (
              <div className="room-offline-card">
                <WifiOff size={38} className="offline-icon" />
                <h3>NETPLAY SERVER OFFLINE</h3>
                <p>
                  Could not reach the local ARENA X WebSocket lobby server on port <code>:2567</code>.
                </p>
                <span className="hint">
                  Start the multiplayer backend with <code>npm run server</code>, then scan again.
                </span>
                <div className="offline-card-actions">
                  <button
                    className="host-first-btn"
                    onClick={() => {
                      soundManager.playMenuSelect();
                      void refreshPublicRooms();
                    }}
                  >
                    SCAN PUBLIC ROOMS
                  </button>
                  <button
                    className="refresh-btn"
                    onClick={() => {
                      soundManager.playMenuSelect();
                      setView('ONLINE_MENU');
                    }}
                  >
                    RETURN TO MENU
                  </button>
                </div>
              </div>
            ) : publicRooms.length === 0 ? (
              <div className="room-empty-state">
                <Users size={40} />
                <p>No public rooms currently active.</p>
                <span className="hint">Be the first to host an arena for challengers!</span>
                <button
                  className="host-first-btn"
                  onClick={() => {
                    soundManager.playMenuSelect();
                    setView('CREATE_ROOM');
                  }}
                >
                  CREATE PUBLIC ROOM
                </button>
              </div>
            ) : (
              <div className="room-grid">
                {publicRooms.map((room) => {
                  const isFull = room.playerCount >= room.maxPlayers;
                  const isFighting = room.status === 'FIGHTING';
                  return (
                    <div
                      key={room.id}
                      className={`room-card ${isFull || isFighting ? 'room-busy' : ''}`}
                    >
                      <div className="card-top">
                        <div className="room-meta">
                          <span className="room-code-tag">{room.code}</span>
                          {room.hasPassword && <Lock className="lock-tag" size={14} />}
                        </div>
                        <span className={`status-badge status-${room.status.toLowerCase()}`}>
                          {room.status}
                        </span>
                      </div>

                      <h3 className="room-name">{room.name}</h3>
                      <div className="room-details">
                        <span className="host-name">HOST: {room.hostName}</span>
                        <span className="player-count">
                          <Users size={14} />
                          {room.playerCount} / {room.maxPlayers}
                        </span>
                      </div>

                      <button
                        className="join-room-btn"
                        disabled={isFull || isFighting}
                        onClick={() => {
                          soundManager.playMenuSelect();
                          handleJoinById(room.id, room.hasPassword);
                        }}
                      >
                        {isFighting ? 'MATCH RUNNING' : isFull ? 'LOBBY FULL' : 'FIGHT NOW'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 3: CREATE ROOM FORM */}
      {view === 'CREATE_ROOM' && (
        <div className="form-card-view">
          <div className="form-card">
            <h2 className="form-title">
              {isPrivateInput ? 'HOST PRIVATE DUEL' : 'HOST PUBLIC ARENA'}
            </h2>
            <div className="form-divider" />

            <div className="form-group">
              <label>ROOM NAME</label>
              <input
                type="text"
                className="text-input"
                value={roomNameInput}
                maxLength={24}
                onChange={(e) => setRoomNameInput(e.target.value)}
                placeholder="e.g. Neo-Tokyo Dojo"
              />
            </div>

            <div className="form-group">
              <label>LOBBY VISIBILITY</label>
              <div className="toggle-group">
                <button
                  type="button"
                  className={`online-toggle-btn ${!isPrivateInput ? 'active' : ''}`}
                  onClick={() => setIsPrivateInput(false)}
                >
                  <Globe size={16} />
                  <span>PUBLIC</span>
                </button>
                <button
                  type="button"
                  className={`online-toggle-btn ${isPrivateInput ? 'active' : ''}`}
                  onClick={() => setIsPrivateInput(true)}
                >
                  <Lock size={16} />
                  <span>PRIVATE</span>
                </button>
              </div>
              <span className="field-hint">
                {isPrivateInput
                  ? 'Private rooms are hidden from the browser and require an invitation code or link.'
                  : 'Public rooms appear in the lobby browser for any challenger to join.'}
              </span>
            </div>

            <div className="form-group">
              <label>OPTIONAL PASSWORD</label>
              <input
                type="password"
                className="text-input"
                value={passwordInput}
                maxLength={16}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Leave blank for open access"
              />
            </div>

            <div className="form-actions">
              <button
                className="cancel-form-btn"
                onClick={() => {
                  soundManager.playMenuSelect();
                  setView('ONLINE_MENU');
                }}
              >
                CANCEL
              </button>
              <button
                className="submit-form-btn"
                onClick={() => {
                  soundManager.playMenuSelect();
                  handleCreateRoom();
                }}
              >
                CREATE & ENTER LOBBY
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 4: JOIN BY CODE FORM */}
      {view === 'JOIN_CODE' && (
        <div className="form-card-view">
          <div className="form-card">
            <h2 className="form-title">JOIN VIA INVITATION CODE</h2>
            <div className="form-divider" />
            <p className="form-desc">
              Enter the 6-character room code shared by your opponent to connect directly.
            </p>

            <div className="form-group">
              <label>ROOM CODE</label>
              <input
                type="text"
                className="code-input text-input"
                value={codeInputValue}
                maxLength={8}
                onChange={(e) => setCodeInputValue(e.target.value.toUpperCase())}
                placeholder="AX-XXXX"
              />
            </div>

            <div className="form-group">
              <label>PASSWORD (IF REQUIRED)</label>
              <input
                type="password"
                className="text-input"
                value={passwordInput}
                maxLength={16}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter password if room is locked"
              />
            </div>

            <div className="form-actions">
              <button
                className="cancel-form-btn"
                onClick={() => {
                  soundManager.playMenuSelect();
                  setView('ONLINE_MENU');
                }}
              >
                CANCEL
              </button>
              <button
                className="submit-form-btn"
                onClick={() => {
                  soundManager.playMenuSelect();
                  handleJoinByCode();
                }}
              >
                CONNECT TO LOBBY
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 5: QUICK MATCH SEARCHING */}
      {view === 'MATCHMAKING' && (
        <div className="matchmaking-view">
          <div className="radar-circle">
            <div className="radar-sweep" />
            <div className="radar-core">
              <Swords size={36} />
            </div>
          </div>

          <h2 className="matchmaking-title">SEARCHING FOR OPPONENT</h2>
          <div className="search-timer-pill">
            <Clock size={16} />
            <span>ELAPSED: 0:{searchTimer < 10 ? `0${searchTimer}` : searchTimer}</span>
          </div>
          <p className="matchmaking-sub">Scanning active matchmaking queue for compatible challenger...</p>

          <button
            className="cancel-matchmaking-btn"
            onClick={() => {
              soundManager.playMenuSelect();
              multiplayerClient.leaveRoom();
              setView('ONLINE_MENU');
            }}
          >
            CANCEL MATCHMAKING
          </button>
        </div>
      )}

      {/* VIEW 6: MULTIPLAYER LOBBY (Under Night In-Birth Split-Screen Aesthetic) */}
      {view === 'LOBBY' && (
        <div className="multiplayer-lobby-view">
          {/* Top Lobby Bar */}
          <div className="lobby-top-bar">
            <div className="lobby-room-info">
              <span className="room-label">ROOM:</span>
              <strong className="room-name-display">{multiplayerClient.roomName || 'ARENA'}</strong>
              <div className="room-code-badge">
                <span>CODE: <strong>{multiplayerClient.roomCode}</strong></span>
                <button
                  className="icon-copy-btn"
                  title="Copy Code"
                  onClick={handleCopyInviteCode}
                >
                  {copiedCode ? <Check size={14} className="copied-icon" /> : <Copy size={14} />}
                </button>
                <button
                  className="icon-share-btn"
                  title="Share Invite Link"
                  onClick={handleShareInviteLink}
                >
                  <Share2 size={14} />
                </button>
              </div>
            </div>

            <div className="lobby-ping-pill">
              <Wifi size={14} />
              <span>PING: {multiplayerClient.currentPing} ms</span>
            </div>
          </div>

          {/* Dual Split-Screen Fighter Selection Panels */}
          <div className="lobby-fighters-arena">
            {/* --- PLAYER 1 (Left / Cyan Accent) --- */}
            <div className={`fighter-slot-panel p1-panel ${mySlot === 'P1' ? 'my-slot' : ''}`}>
              <div className="panel-badge cyan-badge">
                <span>PLAYER 1</span>
                {p1?.isHost && <span className="host-badge">HOST</span>}
              </div>

              <div className="fighter-portrait-wrapper">
                <div className={`portrait-silhouette ${p1Fighter.id === 'KAI' ? 'kai-bg' : 'shadow-bg'}`}>
                  <img
                    src={`/assets/sprites/portraits/portrait_${p1Fighter.id.toLowerCase()}.png`}
                    alt={p1Fighter.name}
                    className="lobby-fighter-portrait"
                  />
                  <div className="lobby-portrait-meta">
                    <span className="lobby-fighter-code">{p1Fighter.name.toUpperCase()}</span>
                    <span className="lobby-fighter-sub">
                      {p1Fighter.title} · {p1Fighter.archetype.replace(/_/g, ' ')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="fighter-info-block">
                <h3 className="fighter-slot-name">{p1?.name || 'WAITING FOR PLAYER...'}</h3>
                <span className="fighter-style-tag">
                  {p1Fighter.element.toUpperCase()} · {p1Fighter.martialArt.toUpperCase()}
                </span>

                <div className="slot-ready-status">
                  {p1?.isReady ? (
                    <div className="ready-badge ready">
                      <ShieldCheck size={16} />
                      <span>READY FOR COMBAT</span>
                    </div>
                  ) : (
                    <div className="ready-badge not-ready">
                      <Clock size={16} />
                      <span>PREPARING...</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Character selection buttons if local player */}
              {mySlot === 'P1' && (
                <div className="lobby-roster-selector">
                  <span className="lobby-roster-caption">RANKED NETPLAY ROSTER</span>
                  <div className="character-select-selector">
                    {NETPLAY_ROSTER.map((charId) => {
                      const f = ROSTER_FIGHTERS[charId];
                      return (
                        <button
                          key={charId}
                          className={`char-choice-btn ${p1?.character === charId ? 'active-choice' : ''}`}
                          onClick={() => {
                            soundManager.playMenuSelect();
                            multiplayerClient.selectCharacter(charId);
                          }}
                        >
                          <img
                            src={`/assets/sprites/portraits/portrait_${charId.toLowerCase()}.png`}
                            alt={f.name}
                            className="choice-mini-portrait"
                          />
                          <span className="choice-meta">
                            <strong>{charId}</strong>
                            <small>{f.element}</small>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* --- VS EMBLEM IN CENTER --- */}
            <div className="lobby-vs-divider">
              <div className="vs-circle">VS</div>
              <button
                className={`vs-stage-btn ${isHost ? 'is-host' : ''}`}
                onClick={() => isHost && setShowStageModal(true)}
                title={isHost ? 'Click to change battle arena' : 'Stage selected by Host'}
              >
                <span className="vs-stage-text">
                  STAGE: {snapshot?.match.stage ? snapshot.match.stage.replace(/_/g, ' ') : 'ANCIENT TEMPLE'}
                </span>
                {isHost && <span className="vs-stage-change-pill">CHANGE</span>}
              </button>
            </div>

            {/* --- PLAYER 2 (Right / Crimson-Violet Accent) --- */}
            <div className={`fighter-slot-panel p2-panel ${mySlot === 'P2' ? 'my-slot' : ''}`}>
              <div className="panel-badge purple-badge">
                <span>PLAYER 2</span>
                {p2?.isHost && <span className="host-badge">HOST</span>}
              </div>

              <div className="fighter-portrait-wrapper">
                {p2 && p2Fighter ? (
                  <div className={`portrait-silhouette ${p2Fighter.id === 'KAI' ? 'kai-bg' : 'shadow-bg'}`}>
                    <img
                      src={`/assets/sprites/portraits/portrait_${p2Fighter.id.toLowerCase()}.png`}
                      alt={p2Fighter.name}
                      className="lobby-fighter-portrait"
                    />
                    <div className="lobby-portrait-meta">
                      <span className="lobby-fighter-code">{p2Fighter.name.toUpperCase()}</span>
                      <span className="lobby-fighter-sub">
                        {p2Fighter.title} · {p2Fighter.archetype.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="portrait-silhouette empty-slot-bg">
                    <div className="lobby-empty-challenger">
                      <Users size={36} aria-hidden="true" />
                      <span>AWAITING CHALLENGER</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="fighter-info-block">
                <h3 className="fighter-slot-name">{p2?.name || 'WAITING FOR CHALLENGER...'}</h3>
                <span className="fighter-style-tag">
                  {p2 && p2Fighter
                    ? `${p2Fighter.element.toUpperCase()} · ${p2Fighter.martialArt.toUpperCase()}`
                    : 'SLOT OPEN'}
                </span>

                <div className="slot-ready-status">
                  {!p2 ? (
                    <div className="ready-badge waiting-player">
                      <Users size={16} />
                      <span>INVITE A FRIEND TO JOIN</span>
                    </div>
                  ) : p2.isReady ? (
                    <div className="ready-badge ready">
                      <ShieldCheck size={16} />
                      <span>READY FOR COMBAT</span>
                    </div>
                  ) : (
                    <div className="ready-badge not-ready">
                      <Clock size={16} />
                      <span>PREPARING...</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Character selection buttons if local player */}
              {mySlot === 'P2' && (
                <div className="lobby-roster-selector">
                  <span className="lobby-roster-caption">RANKED NETPLAY ROSTER</span>
                  <div className="character-select-selector">
                    {NETPLAY_ROSTER.map((charId) => {
                      const f = ROSTER_FIGHTERS[charId];
                      return (
                        <button
                          key={charId}
                          className={`char-choice-btn ${p2?.character === charId ? 'active-choice' : ''}`}
                          onClick={() => {
                            soundManager.playMenuSelect();
                            multiplayerClient.selectCharacter(charId);
                          }}
                        >
                          <img
                            src={`/assets/sprites/portraits/portrait_${charId.toLowerCase()}.png`}
                            alt={f.name}
                            className="choice-mini-portrait"
                          />
                          <span className="choice-meta">
                            <strong>{charId}</strong>
                            <small>{f.element}</small>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Action Footer */}
          <footer className="lobby-footer">
            <button
              className="lobby-leave-btn"
              onClick={() => {
                soundManager.playMenuSelect();
                handleLeaveLobby();
              }}
            >
              LEAVE ROOM
            </button>

            {/* Ready / Unready Toggle */}
            <button
              className={`lobby-ready-toggle-btn ${(mySlot === 'P1' ? p1?.isReady : p2?.isReady) ? 'btn-is-ready' : ''}`}
              onClick={() => {
                soundManager.playMenuSelect();
                multiplayerClient.toggleReady();
              }}
            >
              <ShieldCheck size={18} />
              <span>{(mySlot === 'P1' ? p1?.isReady : p2?.isReady) ? 'CANCEL READY' : 'READY UP'}</span>
            </button>

            {/* Host Start Match Button */}
            {isHost && (
              <button
                className="lobby-start-match-btn"
                disabled={!isBothReady}
                onClick={() => {
                  soundManager.playMenuSelect();
                  multiplayerClient.startMatch();
                }}
              >
                <Swords size={20} />
                <span>START MATCH</span>
              </button>
            )}
          </footer>
        </div>
      )}

      {/* Online Stage Selection Modal (Synchronized via Host) */}
      <StageSelectModal
        isOpen={showStageModal}
        currentStageId={(snapshot?.match.stage as StageId) || 'ANCIENT_TEMPLE'}
        onSelectStage={(newStageId) => {
          multiplayerClient.selectStage(newStageId);
          setShowStageModal(false);
        }}
        onClose={() => setShowStageModal(false)}
        isHost={isHost}
      />
    </div>
  );
};
