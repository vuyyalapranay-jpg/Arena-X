// src/App.tsx
import React, { useState, useEffect } from 'react';
import { MainMenu } from './pages/MainMenu';
import { GameArenaPage } from './pages/GameArenaPage';
import { OnlineMultiplayerMenu } from './components/OnlineMultiplayerMenu';
import { TournamentLobby } from './components/TournamentLobby';
import { OrientationWarning } from './components/OrientationWarning';
import { GameMode, GameSettings } from './types';
import { StageId, STAGES } from './game/stages/StageConfig';
import { StageSelectModal } from './components/StageSelectModal';
import { FighterId, ROSTER_FIGHTERS } from './game/characters/RosterConfig';
import { CharacterSelectModal } from './components/CharacterSelectModal';
import { ARCADE_LADDER } from './game/modes/ArcadeConfig';
import { GAME_CONFIG } from './config/gameConfig';
import './styles/online.css';
import './styles/stages.css';
import './styles/characters.css';
import './styles/tournament.css';

export const App: React.FC = () => {
  const [currentPage, setCurrentPage] = useState<'MENU' | 'ONLINE' | 'TOURNAMENT' | 'ARENA'>('MENU');
  const [gameMode, setGameMode] = useState<GameMode>('VERSUS');
  const [selectedStage, setSelectedStage] = useState<StageId>('SHADOW_SUNSET');
  const [selectedP1, setSelectedP1] = useState<FighterId>('KAI');
  const [selectedP2, setSelectedP2] = useState<FighterId>('SHADOW');
  const [showStageSelect, setShowStageSelect] = useState<boolean>(false);
  const [showCharSelect, setShowCharSelect] = useState<boolean>(false);
  const [pendingMode, setPendingMode] = useState<GameMode>('VERSUS');
  const [arcadeStageIndex, setArcadeStageIndex] = useState<number>(0);
  const [settings, setSettings] = useState<GameSettings>(GAME_CONFIG.DEFAULT_SETTINGS);
  const [initialRoomCode, setInitialRoomCode] = useState<string | null>(null);
  const [initialTournamentCode, setInitialTournamentCode] = useState<string | null>(null);
  const [initialTournamentPassword, setInitialTournamentPassword] = useState<string | null>(null);

  // Check URL query param ?room=... or ?tournament=... or ?key=... on mount
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const roomParam = params.get('room');
      const tournamentParam = params.get('tournament');
      const keyParam = params.get('key') || params.get('password');

      if (keyParam) {
        setInitialTournamentPassword(keyParam);
      }

      if (tournamentParam) {
        setInitialTournamentCode(tournamentParam.toUpperCase());
        setCurrentPage('TOURNAMENT');
      } else if (roomParam) {
        const cleanRoom = roomParam.toUpperCase().trim();
        // If room code starts with SF2- or AXT-, it routes to the 2-16 custom tournament/room system
        if (/^(SF2|AXT)-/i.test(cleanRoom)) {
          setInitialTournamentCode(cleanRoom);
          setCurrentPage('TOURNAMENT');
        } else {
          setInitialRoomCode(cleanRoom);
          setCurrentPage('ONLINE');
        }
      }
    } catch (e) {}
  }, []);

  const handleStartGame = (mode: GameMode) => {
    if (mode === 'ONLINE') {
      setCurrentPage('ONLINE');
    } else if (mode === 'ARCADE') {
      setArcadeStageIndex(0);
      setGameMode('ARCADE');
      setCurrentPage('ARENA');
    } else {
      setGameMode(mode);
      setCurrentPage('ARENA');
    }
  };

  const handleAdvanceArcade = () => {
    setArcadeStageIndex((prev) => Math.min(ARCADE_LADDER.length - 1, prev + 1));
  };

  const handleRestartArcade = () => {
    setArcadeStageIndex(0);
  };

  const handleOpenStageSelect = () => {
    setShowStageSelect(true);
  };

  const handleStageConfirmed = (stageId: StageId) => {
    setSelectedStage(stageId);
    setShowStageSelect(false);
  };

  const handleReturnToMenu = () => {
    setCurrentPage('MENU');
  };

  const handleOpenTournament = () => setCurrentPage('TOURNAMENT');

  const handleLaunchOnlineFight = (stageId?: string) => {
    if (stageId) {
      setSelectedStage(stageId as StageId);
    }
    setGameMode('ONLINE');
    setCurrentPage('ARENA');
  };

  return (
    <div className="arena-x-app">
      {/* Mobile Landscape orientation detection & alert */}
      <OrientationWarning />

      {/* Main Pages */}
      {currentPage === 'MENU' && (
        <MainMenu
          onStartGame={handleStartGame}
          settings={settings}
          onUpdateSettings={setSettings}
          onOpenStageSelect={handleOpenStageSelect}
          onOpenCharacterSelect={() => setShowCharSelect(true)}
          currentStageName={STAGES[selectedStage]?.name}
          currentP1Name={ROSTER_FIGHTERS[selectedP1]?.name}
          currentP2Name={ROSTER_FIGHTERS[selectedP2]?.name}
          onOpenTournament={handleOpenTournament}
        />
      )}

      {currentPage === 'ONLINE' && (
        <OnlineMultiplayerMenu
          onBackToMainMenu={handleReturnToMenu}
          onLaunchOnlineFight={handleLaunchOnlineFight}
          initialRoomCode={initialRoomCode}
        />
      )}

      {currentPage === 'TOURNAMENT' && (
        <TournamentLobby
          onBack={handleReturnToMenu}
          initialCode={initialTournamentCode}
          initialPassword={initialTournamentPassword}
        />
      )}

      {currentPage === 'ARENA' && (
        <GameArenaPage
          gameMode={gameMode}
          settings={settings}
          stageId={
            gameMode === 'ARCADE'
              ? ARCADE_LADDER[arcadeStageIndex]?.stageId ?? selectedStage
              : selectedStage
          }
          fighterP1={selectedP1}
          fighterP2={
            gameMode === 'ARCADE'
              ? ARCADE_LADDER[arcadeStageIndex]?.opponentId ?? selectedP2
              : selectedP2
          }
          arcadeStageIndex={gameMode === 'ARCADE' ? arcadeStageIndex : undefined}
          onAdvanceArcade={handleAdvanceArcade}
          onRestartArcade={handleRestartArcade}
          onReturnToMenu={handleReturnToMenu}
        />
      )}

      {/* Stage Selection Modal */}
      <StageSelectModal
        isOpen={showStageSelect}
        currentStageId={selectedStage}
        onSelectStage={handleStageConfirmed}
        onClose={() => setShowStageSelect(false)}
        isHost={true}
      />

      {/* 16-Fighter Character Selection Modal */}
      <CharacterSelectModal
        isOpen={showCharSelect}
        selectedP1={selectedP1}
        selectedP2={selectedP2}
        onSelectP1={(id) => setSelectedP1(id)}
        onSelectP2={(id) => setSelectedP2(id)}
        onConfirm={() => setShowCharSelect(false)}
        onClose={() => setShowCharSelect(false)}
      />
    </div>
  );
};

export default App;
