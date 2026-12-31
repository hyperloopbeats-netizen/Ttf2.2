/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { Overlays } from './components/Overlays';
import { IronWaistEngine } from './game/engine';
import type { HudSnapshot, TitanClassId } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  outcome: null,
  viewMode: '3rd',
  muted: false,
  hp: 120,
  maxHp: 120,
  ghostHp: 120,
  heat: 0,
  overheated: false,
  coolantBuffSec: 0,
  plasmaPct: 100,
  plasmaCooldown: 0,
  titanClass: 'vanguard',
  autoFireLocked: false,
  secondaryTargetInRange: false,
  score: 0,
  bestScore: 0,
  wave: 1,
  enemiesAlive: 0,
  enemiesAlerted: 0,
  relaysDestroyed: 0,
  relaysTotal: 3,
  relayStatuses: [],
  bossActive: false,
  bossName: 'Goliath Dreadnought',
  bossHpPct: 100,
  zoneName: 'Drop Zone Alpha',
  speed: 0,
  twistDeg: 0,
  bearingDeg: 0,
  cardinal: 'N',
  pointerLocked: false,
  repairPadActive: false,
  damageTier: 'intact',
  fracturesCaused: 0,
  bannerTitle: null,
  bannerSub: null,
  hitMarkerTick: 0,
  hitMarkerKill: false,
  damageFlashTick: 0,
  objectiveHint: 'Disable 3 Jammer Relays to lower the Command Shield',
  endRun: null,
  canopyCrackPaths: [],
  smallBoxesIntact: 25,
  smallBoxesTotal: 25,
  largeBoxesIntact: 10,
  largeBoxesTotal: 10,
  leftArmDamaged: false,
  rightArmDamaged: false,
  leftArmPct: 100,
  rightArmPct: 100,
  allies: [],
  enemyTitanClassesAlive: [],
  damageMap: [
    { zone: 'torso', hpPct: 100, intact: 10, total: 10, disabled: false },
    { zone: 'pelvis', hpPct: 100, intact: 3, total: 3, disabled: false },
    { zone: 'leftArm', hpPct: 100, intact: 5, total: 5, disabled: false },
    { zone: 'rightArm', hpPct: 100, intact: 5, total: 5, disabled: false },
    { zone: 'leftLeg', hpPct: 100, intact: 6, total: 6, disabled: false },
    { zone: 'rightLeg', hpPct: 100, intact: 6, total: 6, disabled: false },
  ],
  cockpitKickX: 0,
  cockpitKickY: 0,
  cockpitFlashOpacity: 0,
  cockpitFlashColor: 'rgba(255, 190, 95, 1)',
  cockpitPitchDeg: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<IronWaistEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const engine = new IronWaistEngine(container, (snap) => setHud(snap));
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleBindRadar = useCallback((canvas: HTMLCanvasElement | null) => {
    engineRef.current?.setRadarCanvas(canvas);
  }, []);

  const handleStart = useCallback(() => {
    engineRef.current?.startRun(true);
  }, []);

  const handleSelectTitan = useCallback((id: TitanClassId) => {
    engineRef.current?.setTitanClass(id);
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleRestart = useCallback(() => {
    engineRef.current?.startRun(true);
  }, []);

  const handleTitle = useCallback(() => {
    engineRef.current?.returnToTitle();
  }, []);

  const handleToggleView = useCallback(() => {
    engineRef.current?.toggleViewMode();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleMoveStick = useCallback((turn: number, forward: number) => {
    engineRef.current?.setMoveStick(turn, forward);
  }, []);

  const handleAimStick = useCallback((yaw: number, pitch: number) => {
    engineRef.current?.setAimStick(yaw, pitch);
  }, []);

  const handleFireChange = useCallback((active: boolean) => {
    engineRef.current?.setTouchFire(active);
  }, []);

  const handleTriggerPlasma = useCallback(() => {
    engineRef.current?.triggerPlasma();
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-stone-950">
      {/* Isolated WebGL canvas mount point */}
      <div ref={mountRef} className="w-full h-full" />

      {hud.phase === 'playing' && (
        <GameHud
          hud={hud}
          onBindRadar={handleBindRadar}
          onToggleView={handleToggleView}
          onToggleMute={handleToggleMute}
          onTogglePause={handleTogglePause}
          onRestart={handleRestart}
          onMoveStick={handleMoveStick}
          onAimStick={handleAimStick}
          onFireChange={handleFireChange}
          onTriggerPlasma={handleTriggerPlasma}
        />
      )}

      <Overlays
        hud={hud}
        onStart={handleStart}
        onSelectTitan={handleSelectTitan}
        onResume={handleResume}
        onRestart={handleRestart}
        onTitle={handleTitle}
      />
    </main>
  );
}
