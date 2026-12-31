import { useEffect, useRef } from 'react';
import { getTitanClass } from '../game/titanClasses';
import type { HudSnapshot, ZoneDamageHud } from '../game/types';
import { TouchControls } from './TouchControls';

function getZoneStyle(zone: ZoneDamageHud | undefined): { fill: string; stroke: string } {
  if (!zone) return { fill: 'rgba(16,185,129,0.55)', stroke: '#34d399' };
  if (zone.disabled || zone.hpPct <= 0) {
    return { fill: 'rgba(127,29,29,0.88)', stroke: '#ef4444' };
  }
  if (zone.hpPct <= 35) {
    return { fill: 'rgba(234,88,12,0.78)', stroke: '#fb923c' };
  }
  if (zone.hpPct <= 65) {
    return { fill: 'rgba(217,119,6,0.72)', stroke: '#fbbf24' };
  }
  return { fill: 'rgba(16,185,129,0.6)', stroke: '#34d399' };
}

interface GameHudProps {
  hud: HudSnapshot;
  onBindRadar: (canvas: HTMLCanvasElement | null) => void;
  onToggleView: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onMoveStick: (turn: number, forward: number) => void;
  onAimStick: (yaw: number, pitch: number) => void;
  onFireChange: (active: boolean) => void;
  onTriggerPlasma: () => void;
}

export function GameHud({
  hud,
  onBindRadar,
  onToggleView,
  onToggleMute,
  onTogglePause,
  onRestart,
  onMoveStick,
  onAimStick,
  onFireChange,
  onTriggerPlasma,
}: GameHudProps) {
  const radarRef = useRef<HTMLCanvasElement | null>(null);
  const hitMarkerRef = useRef<HTMLDivElement | null>(null);
  const damageFlashRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onBindRadar(radarRef.current);
    return () => onBindRadar(null);
  }, [onBindRadar]);

  // Brief hitmarker flash synced to hit ticks
  useEffect(() => {
    if (hud.hitMarkerTick === 0 || !hitMarkerRef.current) return;
    const el = hitMarkerRef.current;
    el.style.opacity = '1';
    el.style.transform = 'translate(-50%, -50%) scale(1.18)';
    const timer = window.setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translate(-50%, -50%) scale(1)';
    }, 105);
    return () => window.clearTimeout(timer);
  }, [hud.hitMarkerTick]);

  // Damage red vignette flash
  useEffect(() => {
    if (hud.damageFlashTick === 0 || !damageFlashRef.current) return;
    const el = damageFlashRef.current;
    el.style.opacity = '1';
    const timer = window.setTimeout(() => {
      el.style.opacity = '0';
    }, 160);
    return () => window.clearTimeout(timer);
  }, [hud.damageFlashTick]);

  const hpPct = Math.max(0, Math.round((hud.hp / hud.maxHp) * 100));
  const ghostPct = Math.max(0, Math.round((hud.ghostHp / hud.maxHp) * 100));
  const lowHpOpacity = hpPct < 35 ? (1 - hpPct / 35) * 0.48 : 0;
  const titanDef = getTitanClass(hud.titanClass);
  const zoneByKey = new Map(hud.damageMap.map((z) => [z.zone, z]));
  const zTorso = getZoneStyle(zoneByKey.get('torso'));
  const zPelvis = getZoneStyle(zoneByKey.get('pelvis'));
  const zLeftArm = getZoneStyle(zoneByKey.get('leftArm'));
  const zRightArm = getZoneStyle(zoneByKey.get('rightArm'));
  const zLeftLeg = getZoneStyle(zoneByKey.get('leftLeg'));
  const zRightLeg = getZoneStyle(zoneByKey.get('rightLeg'));
  const cockpitFlashAlpha = Math.max(0, Math.min(0.85, hud.cockpitFlashOpacity));
  const pitchOffset = Math.max(-24, Math.min(24, hud.cockpitPitchDeg * 0.65));

  return (
    <>
      {/* Atmospheric subtle vignette & low-HP peripheral alert */}
      <div className="hud-vignette fixed inset-0 z-10 pointer-events-none" />
      <div
        className="fixed inset-0 z-10 pointer-events-none transition-opacity duration-200"
        style={{
          opacity: lowHpOpacity,
          background:
            'radial-gradient(circle at center, transparent 44%, rgba(190, 28, 28, 0.72) 100%)',
        }}
      />

      {/* Red impact damage flash */}
      <div
        ref={damageFlashRef}
        className="fixed inset-0 z-20 pointer-events-none transition-opacity duration-150"
        style={{
          opacity: 0,
          background:
            'radial-gradient(circle at center, transparent 36%, rgba(220, 38, 38, 0.62) 100%)',
        }}
      />

      {/* Weapon & Impact Flashback Glare Layer (stronger in 1st-person cockpit) */}
      <div
        className="fixed inset-0 z-20 pointer-events-none"
        style={{
          opacity: hud.viewMode === '1st' ? cockpitFlashAlpha : cockpitFlashAlpha * 0.32,
          background: `radial-gradient(circle at 50% 62%, ${hud.cockpitFlashColor} 0%, transparent 64%)`,
        }}
        aria-hidden="true"
      />

      {/* 1st-Person Glass Canopy Seam Lines, Holographic Arcs & Recursive Cracks (layered over real 3D cockpit!) */}
      <div
        className="fixed inset-0 z-20 pointer-events-none transition-opacity duration-200 overflow-hidden"
        style={{ opacity: hud.viewMode === '1st' ? 1 : 0 }}
        aria-hidden="true"
      >
        <div
          className="w-full h-full will-change-transform"
          style={{
            transform: `translate3d(${-hud.cockpitKickX}px, ${hud.cockpitKickY}px, 0) scale(1.02)`,
          }}
        >
          <svg className="w-full h-full" viewBox="0 0 1600 900" preserveAspectRatio="none">
            {/* Signature thin diagonal armored canopy glass seams from reference Image 4 */}
            <path d="M295,0 L415,215 L442,615 L365,900" fill="none" stroke="rgba(16,18,20,0.82)" strokeWidth="5" />
            <path d="M1305,0 L1185,215 L1158,615 L1235,900" fill="none" stroke="rgba(16,18,20,0.82)" strokeWidth="5" />
            {/* Thin cyan/amber holographic inner visor bracket */}
            <path d="M350,235 L430,175 L1170,175 L1250,235" fill="none" stroke="rgba(148,210,235,0.28)" strokeWidth="2" />
            <path d="M390,680 L470,730 L1130,730 L1210,680" fill="none" stroke="rgba(245,180,90,0.22)" strokeWidth="1.5" />
            {/* Delicate side vertical pitch rails */}
            <g transform={`translate(0, ${pitchOffset})`} stroke="rgba(220,236,248,0.25)" strokeWidth="1.5">
              <line x1="360" y1="360" x2="392" y2="360" />
              <line x1="368" y1="450" x2="404" y2="450" />
              <line x1="360" y1="540" x2="392" y2="540" />
              <line x1="1208" y1="360" x2="1240" y2="360" />
              <line x1="1196" y1="450" x2="1232" y2="450" />
              <line x1="1208" y1="540" x2="1240" y2="540" />
            </g>
            {/* Subtle top heading readout tucked under 3D overhead beam */}
            <text x="800" y="138" textAnchor="middle" fill="rgba(248,238,210,0.88)" fontFamily="Share Tech Mono, monospace" fontSize="14" letterSpacing="2.5">
              {String(hud.bearingDeg).padStart(3, '0')}° {hud.cardinal} · PCH {hud.cockpitPitchDeg >= 0 ? '+' : ''}{hud.cockpitPitchDeg.toFixed(0)}°
            </text>
            {/* Recursive Fractal Glass Cracks */}
            {hud.canopyCrackPaths.map((crack, idx) => (
              <path
                key={idx}
                d={crack.d}
                fill="none"
                stroke="rgba(238, 248, 255, 0.92)"
                strokeWidth={crack.width}
                strokeOpacity={crack.opacity}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </svg>
        </div>
      </div>

      {/* Main Perimeter HUD Layer (keeps center playfield & both bottom thumbstick corners clear!) */}
      <div
        className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4"
        style={{
          paddingTop: 'max(10px, env(safe-area-inset-top))',
          paddingLeft: 'max(10px, env(safe-area-inset-left))',
          paddingRight: 'max(10px, env(safe-area-inset-right))',
        }}
      >
        {/* TOP ROW */}
        <div className="flex items-start justify-between gap-2">
          {/* Top-Left: Compact Mission Stats + Live Tactical Minimap tucked below */}
          <div className="flex flex-col items-start gap-2">
            <div className="hud-frame rounded-md px-2.5 py-1.5 sm:px-3.5 sm:py-2 flex flex-col gap-1">
              <div className="flex items-baseline gap-2.5 sm:gap-4">
                <div>
                  <div className="text-[9px] sm:text-[10px] tracking-[0.16em] text-amber-400/90 font-mono-tech">
                    SCORE
                  </div>
                  <div className="text-base sm:text-xl font-bold leading-none text-amber-50 tabular-nums font-mono-tech">
                    {String(hud.score).padStart(4, '0')}
                  </div>
                </div>
                <div className="h-5 w-px bg-amber-500/25" />
                <div>
                  <div className="text-[9px] sm:text-[10px] tracking-[0.16em] text-amber-400/90 font-mono-tech">
                    RELAYS
                  </div>
                  <div className="text-base sm:text-xl font-bold leading-none text-orange-400 tabular-nums font-mono-tech">
                    {hud.relaysDestroyed}/{hud.relaysTotal}
                  </div>
                </div>
                <div className="h-5 w-px bg-amber-500/25" />
                <div>
                  <div className="text-[9px] sm:text-[10px] tracking-[0.16em] text-amber-400/90 font-mono-tech">
                    HOSTILES
                  </div>
                  <div className="text-base sm:text-xl font-bold leading-none text-red-400 tabular-nums font-mono-tech">
                    {String(hud.enemiesAlive).padStart(2, '0')}
                  </div>
                </div>
              </div>
              <div className="text-[10px] sm:text-[11px] font-mono-tech text-amber-100/80 truncate max-w-[205px] sm:max-w-[250px]">
                {hud.zoneName} · {hud.bearingDeg.toString().padStart(3, '0')}° {hud.cardinal}
              </div>
            </div>

            {/* Compact Live Tactical Terrain & A* Pathway Radar */}
            <div className="hud-frame rounded-md p-1 bg-[#181410]">
              <canvas
                ref={radarRef}
                width={108}
                height={108}
                className="block rounded-sm bg-[#181410] w-[78px] h-[78px] sm:w-[108px] sm:h-[108px]"
                aria-label="Tactical terrain radar showing cover, relays, and enemy patrol pathways"
              />
            </div>

            {/* Compact Allied Titan Squad Strip (mixed classes) */}
            {hud.allies.length > 0 && (
              <div className="hud-frame rounded-md px-2 py-1.5 w-[108px] sm:w-[144px] flex flex-col gap-1">
                <div className="text-[8px] sm:text-[9px] font-mono-tech tracking-[0.16em] text-sky-300/90">
                  ALLY SQUAD
                </div>
                {hud.allies.map((ally) => {
                  const allyDef = getTitanClass(ally.titanClass);
                  return (
                    <div key={ally.id} className={ally.alive ? '' : 'opacity-45'}>
                      <div className="flex items-center justify-between text-[8px] sm:text-[9px] font-mono-tech leading-tight">
                        <span className="flex items-center gap-1 truncate pr-1">
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: ally.alive ? allyDef.accentHex : '#78716c' }}
                          />
                          <span className={ally.alive ? 'text-sky-100 truncate' : 'text-stone-400 line-through truncate'}>
                            {ally.name}
                          </span>
                        </span>
                        <span className="flex items-center gap-0.5 shrink-0 tabular-nums">
                          {ally.alive && ally.leftArmDamaged && (
                            <span className="text-[7px] text-red-400 font-bold" title="Main weapon offline">L</span>
                          )}
                          {ally.alive && ally.rightArmDamaged && (
                            <span className="text-[7px] text-red-400 font-bold" title="Secondary weapon offline">R</span>
                          )}
                          <span className={ally.alive ? 'text-sky-200/85' : 'text-stone-500'}>
                            {ally.alive ? `${ally.hpPct}%` : 'KIA'}
                          </span>
                        </span>
                      </div>
                      <div className="w-full h-1 bg-black/70 overflow-hidden mt-0.5">
                        <div
                          className={`h-full origin-left ${ally.alive ? 'bg-sky-400' : 'bg-stone-600'}`}
                          style={{ width: '100%', transform: `scaleX(${ally.alive ? Math.max(0, ally.hpPct / 100) : 0})` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Top-Center: Boss Integrity Bar */}
          {hud.bossActive && (
            <div className="hud-frame rounded-md px-3 py-1.5 w-44 sm:w-80 text-center">
              <div className="flex justify-between text-[10px] sm:text-[11px] font-mono-tech text-red-300 mb-1">
                <span className="font-semibold tracking-wider truncate">{hud.bossName}</span>
                <span className="tabular-nums">{hud.bossHpPct}%</span>
              </div>
              <div className="w-full h-2 bg-black/70 overflow-hidden border border-red-500/40">
                <div
                  className="h-full bg-red-500 transition-transform duration-100 origin-left"
                  style={{ transform: `scaleX(${Math.max(0, hud.bossHpPct / 100)})` }}
                />
              </div>
            </div>
          )}

          {/* Top-Right: Compact Utility Square Buttons + Live 6-Zone Titan Damage Map */}
          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-auto">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleView();
                }}
                aria-label={`Switch camera view, currently ${hud.viewMode === '3rd' ? 'third person' : 'first person cockpit'}`}
                title="Toggle 3rd / 1st Person View (V)"
                className="hud-frame rounded-md h-9 sm:h-10 px-2.5 sm:px-3 flex items-center gap-1 text-[11px] sm:text-xs font-mono-tech text-amber-100 hover:bg-amber-500/25 active:scale-95 transition whitespace-nowrap cursor-pointer"
              >
                <span>{hud.viewMode === '3rd' ? '3RD' : '1ST'}</span>
                <span className="hidden sm:inline text-[10px] text-amber-400">V</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                title="Mute / Unmute Audio (M)"
                className="hud-frame rounded-md w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center hover:bg-amber-500/25 active:scale-95 transition cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-amber-200" strokeWidth="2">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="rgba(230,145,40,0.22)" />
                  {hud.muted ? (
                    <>
                      <line x1="22" y1="9" x2="16" y2="15" stroke="#f87171" />
                      <line x1="16" y1="9" x2="22" y2="15" stroke="#f87171" />
                    </>
                  ) : (
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14" stroke="#34d399" />
                  )}
                </svg>
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTogglePause();
                }}
                aria-label="Pause game"
                title="Pause (P / Esc)"
                className="hud-frame rounded-md w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center hover:bg-amber-500/25 active:scale-95 transition cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-amber-200">
                  <rect x="6" y="5" width="4" height="14" rx="1" />
                  <rect x="14" y="5" width="4" height="14" rx="1" />
                </svg>
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRestart();
                }}
                aria-label="Restart mission"
                title="Restart (R)"
                className="hud-frame rounded-md w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center hover:bg-amber-500/25 active:scale-95 transition cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-amber-200" strokeWidth="2">
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <polyline points="3 3 3 8 8 8" />
                </svg>
              </button>
            </div>

            {/* Live Anatomical 6-Zone Titan Damage Map */}
            <div
              className="hud-frame rounded-md p-1.5 sm:p-2 w-[88px] sm:w-[116px] flex flex-col items-center"
              aria-label="Titan armor damage map"
              data-testid="damage-map"
            >
              <div className="w-full flex justify-between items-center text-[7px] sm:text-[8px] font-mono-tech tracking-[0.14em] text-amber-300/90 mb-0.5">
                <span>DMG MAP</span>
                <span className="tabular-nums text-amber-50">{hpPct}%</span>
              </div>
              <svg viewBox="0 0 92 104" className="w-[62px] h-[70px] sm:w-[84px] sm:h-[94px]">
                {/* Torso */}
                <polygon
                  points="29,14 63,14 59,46 33,46"
                  fill={zTorso.fill}
                  stroke={zTorso.stroke}
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                {/* Head / Optic cap */}
                <rect x="38" y="4" width="16" height="9" rx="2" fill={zTorso.fill} stroke={zTorso.stroke} strokeWidth="1.5" />
                {/* Left Arm (Main Weapon) */}
                <path
                  d="M27,16 L13,20 L9,50 L20,51 L24,30 Z"
                  fill={zLeftArm.fill}
                  stroke={zLeftArm.stroke}
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                {/* Right Arm (Big Secondary Gun) */}
                <path
                  d="M65,16 L79,20 L83,50 L72,51 L68,30 Z"
                  fill={zRightArm.fill}
                  stroke={zRightArm.stroke}
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                {/* Pelvis */}
                <polygon
                  points="33,48 59,48 56,61 36,61"
                  fill={zPelvis.fill}
                  stroke={zPelvis.stroke}
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                {/* Left Leg */}
                <path
                  d="M35,63 L45,63 L43,96 L31,96 Z"
                  fill={zLeftLeg.fill}
                  stroke={zLeftLeg.stroke}
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                {/* Right Leg */}
                <path
                  d="M47,63 L57,63 L61,96 L49,96 Z"
                  fill={zRightLeg.fill}
                  stroke={zRightLeg.stroke}
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <text x="14" y="61" textAnchor="middle" fill={hud.leftArmDamaged ? '#f87171' : '#e7e5e4'} fontSize="7" fontFamily="Share Tech Mono, monospace">L</text>
                <text x="78" y="61" textAnchor="middle" fill={hud.rightArmDamaged ? '#f87171' : '#e7e5e4'} fontSize="7" fontFamily="Share Tech Mono, monospace">R</text>
              </svg>
              <div className="w-full flex justify-between text-[7px] sm:text-[8px] font-mono-tech tabular-nums mt-0.5 text-stone-200/90">
                <span>S {hud.smallBoxesIntact}/{hud.smallBoxesTotal}</span>
                <span>L {hud.largeBoxesIntact}/{hud.largeBoxesTotal}</span>
              </div>
              <div className="w-full flex justify-between text-[7px] sm:text-[8px] font-mono-tech font-bold leading-tight mt-0.5">
                <span className={hud.leftArmDamaged ? 'text-red-400' : 'text-emerald-300'}>
                  {hud.leftArmDamaged ? 'MAIN!' : 'MAIN'}
                </span>
                <span className={hud.rightArmDamaged ? 'text-red-400' : 'text-sky-300'}>
                  {hud.rightArmDamaged ? 'BIG!' : 'BIG'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* CENTER RETICLE (crisp curved tactical arcs matching reference art!) */}
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 120 120"
            className={`w-20 h-20 sm:w-24 sm:h-24 transition-transform duration-75 ${hud.autoFireLocked ? 'scale-90' : 'scale-100'}`}
          >
            {/* Outer segmented tactical arcs */}
            <path
              d="M24,42 A40,40 0 0 1 42,24"
              fill="none"
              stroke={hud.autoFireLocked ? '#f87171' : 'rgba(230,242,250,0.82)'}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M78,24 A40,40 0 0 1 96,42"
              fill="none"
              stroke={hud.autoFireLocked ? '#f87171' : 'rgba(230,242,250,0.82)'}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M96,78 A40,40 0 0 1 78,96"
              fill="none"
              stroke={hud.autoFireLocked ? '#f87171' : 'rgba(251,191,36,0.85)'}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M42,96 A40,40 0 0 1 24,78"
              fill="none"
              stroke={hud.autoFireLocked ? '#f87171' : 'rgba(251,191,36,0.85)'}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Inner curved lock ring & crosshair ticks */}
            <circle
              cx="60"
              cy="60"
              r="18"
              fill="none"
              stroke={hud.autoFireLocked ? 'rgba(248,113,113,0.92)' : 'rgba(186,230,253,0.58)'}
              strokeWidth="1.4"
              strokeDasharray="16 12"
            />
            <line x1="60" y1="36" x2="60" y2="48" stroke={hud.autoFireLocked ? '#fca5a5' : '#fde68a'} strokeWidth="2" />
            <line x1="60" y1="72" x2="60" y2="84" stroke={hud.autoFireLocked ? '#fca5a5' : '#fde68a'} strokeWidth="2" />
            <line x1="36" y1="60" x2="48" y2="60" stroke={hud.autoFireLocked ? '#fca5a5' : '#fde68a'} strokeWidth="2" />
            <line x1="72" y1="60" x2="84" y2="60" stroke={hud.autoFireLocked ? '#fca5a5' : '#fde68a'} strokeWidth="2" />
            <circle cx="60" cy="60" r="2.2" fill={hud.autoFireLocked ? '#ef4444' : '#fde68a'} />
          </svg>
          <div
            ref={hitMarkerRef}
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 transition-all duration-75"
            style={{ opacity: 0 }}
          >
            <svg
              viewBox="0 0 40 40"
              className="w-full h-full"
              stroke={hud.hitMarkerKill ? '#ef4444' : '#fde68a'}
              strokeWidth="2.8"
            >
              <line x1="6" y1="6" x2="14" y2="14" />
              <line x1="34" y1="6" x2="26" y2="14" />
              <line x1="6" y1="34" x2="14" y2="26" />
              <line x1="34" y1="34" x2="26" y2="26" />
            </svg>
          </div>
          {(hud.leftArmDamaged || hud.rightArmDamaged) && (
            <div className="absolute left-1/2 top-[calc(100%+6px)] -translate-x-1/2 flex items-center gap-1.5 whitespace-nowrap font-mono-tech text-[9px] font-bold tracking-wider hud-text-shadow">
              {hud.leftArmDamaged && <span className="text-red-400">MAIN OFF</span>}
              {hud.rightArmDamaged && <span className="text-red-400">BIG OFF</span>}
            </div>
          )}
        </div>

        {/* Transient Event Banner (Relay Down / Boss / Cryo) */}
        {hud.bannerTitle && (
          <div className="fixed left-1/2 top-16 sm:top-20 -translate-x-1/2 text-center pointer-events-none px-2">
            <div className="text-[10px] sm:text-[11px] font-mono-tech tracking-[0.22em] text-amber-300 hud-text-shadow">
              {hud.bannerSub}
            </div>
            <div className="text-xl sm:text-3xl font-bold tracking-wider text-amber-50 hud-text-shadow whitespace-nowrap">
              {hud.bannerTitle}
            </div>
          </div>
        )}

        {/* BOTTOM-CENTER STATUS DOCK (segmented emerald armor bar matching cockpit references!) */}
        <div className="self-center flex items-end gap-1.5 lg:gap-2.5 mb-28 sm:mb-1 sm:-ml-12 lg:ml-0">
          {/* Desktop / Landscape: Segmented Armor Panel + Weapon/Titan Silhouette Icons */}
          <div className="hidden sm:flex items-center gap-1.5 lg:gap-2">
            {/* Miniature Titan & Weapon Silhouette Badge */}
            <div className="hud-frame rounded-md px-2 py-1.5 flex items-center gap-2">
              <div className="w-7 h-7 rounded-sm bg-black/55 border border-amber-400/35 flex items-center justify-center">
                <svg viewBox="0 0 28 28" className="w-5 h-5" aria-hidden="true">
                  <rect x="9" y="5" width="10" height="8" rx="1.5" fill={titanDef.accentHex} fillOpacity="0.85" />
                  <path d="M7,7 L3,14 L6,15 L9,10 Z M21,7 L25,14 L22,15 L19,10 Z" fill="#cbd5e1" />
                  <rect x="10" y="14" width="8" height="4" rx="1" fill="#94a3b8" />
                  <path d="M10,18 L8,26 L12,26 L13,19 Z M18,18 L20,26 L16,26 L15,19 Z" fill="#cbd5e1" />
                </svg>
              </div>
              <div className="hidden md:flex flex-col">
                <span className="text-[8px] font-mono-tech tracking-[0.14em] text-slate-300 leading-none">
                  {titanDef.name.toUpperCase()}
                </span>
                <svg viewBox="0 0 46 16" className="w-11 h-4 mt-0.5" aria-hidden="true">
                  <rect x="2" y="5" width="18" height="5" rx="1" fill="#cbd5e1" />
                  <rect x="20" y="4" width="14" height="7" rx="1" fill="#94a3b8" />
                  <rect x="34" y="6" width="10" height="3" rx="0.5" fill="#e2e8f0" />
                  <rect x="22" y="11" width="6" height="4" rx="1" fill="#64748b" />
                  <rect x="10" y="10" width="4" height="3" rx="0.5" fill="#f59e0b" />
                </svg>
              </div>
            </div>

            {/* Segmented Emerald Armor Bar matching reference images */}
            <div className="hud-frame rounded-md px-2.5 py-1.5 lg:px-3.5 lg:py-2 w-48 lg:w-64">
              <div className="flex justify-between items-baseline mb-1">
                <span className="text-[9px] lg:text-[10px] font-mono-tech tracking-[0.16em] text-amber-200/90">
                  {hud.repairPadActive ? 'REPAIR' : 'ARMOR'}
                </span>
                <span className="text-[11px] lg:text-xs font-bold font-mono-tech tabular-nums text-emerald-50">
                  {hpPct}% <span className="text-slate-400 font-normal">· S{hud.smallBoxesIntact} L{hud.largeBoxesIntact}</span>
                </span>
              </div>
              <div className="grid grid-cols-20 gap-[2px] h-2 lg:h-2.5 bg-black/75 p-[2px] rounded-xs border border-slate-400/25" aria-label={`Armor ${hpPct} percent`}>
                {Array.from({ length: 20 }).map((_, idx) => {
                  const threshold = (idx + 1) * 5;
                  const active = hpPct >= threshold - 2;
                  const ghost = !active && ghostPct >= threshold - 2;
                  const cellColor = active
                    ? hpPct > 55
                      ? 'bg-emerald-400 shadow-[0_0_4px_rgba(52,211,153,0.45)]'
                      : hpPct > 28
                        ? 'bg-amber-400'
                        : 'bg-red-500'
                    : ghost
                      ? 'bg-red-400/45'
                      : 'bg-slate-800/80';
                  return <div key={idx} className={`h-full rounded-[1px] transition-colors duration-75 ${cellColor}`} />;
                })}
              </div>
              <div className="mt-1 flex justify-between items-center text-[8px] lg:text-[9px] font-mono-tech tabular-nums">
                <span className={hud.leftArmDamaged ? 'text-red-400 font-bold' : 'text-emerald-200/90'}>
                  L:{hud.leftArmDamaged ? 'OFF' : `${hud.leftArmPct}%`}
                </span>
                <span className="hidden lg:inline text-slate-300/80">{hud.speed.toFixed(1)} m/s</span>
                <span className={hud.rightArmDamaged ? 'text-red-400 font-bold' : 'text-sky-200/90'}>
                  R:{hud.rightArmDamaged ? 'OFF' : hud.plasmaCooldown <= 0 ? `${hud.rightArmPct}%` : `${hud.plasmaCooldown.toFixed(1)}s`}
                </span>
              </div>
            </div>

            {/* Independent Legs/Waist Sync Diagram (lg+ so phone landscape stays airy) */}
            <div className="hidden lg:flex hud-frame-subtle rounded-md px-2 py-1 flex-col items-center">
              <svg width="46" height="46" viewBox="-46 -46 92 92" aria-label="Legs and torso alignment">
                <circle cx="0" cy="0" r="38" fill="rgba(12,16,20,0.78)" stroke="rgba(186,200,214,0.28)" strokeWidth="1.5" />
                <path d="M 0,0 L -14,-34 A 36 36 0 0 1 14,-34 Z" fill="rgba(230,145,40,0.22)" />
                <g transform={`rotate(${hud.twistDeg})`}>
                  <rect x="-12" y="-11" width="6" height="22" rx="1.5" fill="rgba(56,189,248,0.82)" />
                  <rect x="6" y="-11" width="6" height="22" rx="1.5" fill="rgba(56,189,248,0.82)" />
                  <polygon points="0,-30 -5,-19 5,-19" fill="#38bdf8" />
                </g>
                <polygon points="0,-10 13,-3 10,9 -10,9 -13,-3" fill="rgba(230,145,40,0.9)" stroke="#fff7ed" strokeWidth="1" />
              </svg>
              <div className="text-[7px] font-mono-tech text-slate-300/80 tracking-wider">
                LEGS/WAIST
              </div>
            </div>

            {/* Compact Weapon Heat Bar */}
            <div className="hud-frame rounded-md px-2.5 py-1.5 lg:px-3 lg:py-2 w-28 lg:w-40">
              <div className="flex justify-between text-[9px] lg:text-[10px] font-mono-tech mb-1">
                <span className="text-slate-200 truncate pr-1">HEAT</span>
                <span className={hud.leftArmDamaged ? 'text-red-400 font-bold' : hud.overheated ? 'text-red-400' : hud.coolantBuffSec > 0 ? 'text-cyan-300' : hud.autoFireLocked ? 'text-red-300' : 'text-amber-300'}>
                  {hud.leftArmDamaged ? 'L-OFF' : hud.overheated ? 'LOCK' : hud.coolantBuffSec > 0 ? `CRYO ${hud.coolantBuffSec.toFixed(0)}s` : `${hud.heat}%`}
                </span>
              </div>
              <div className="w-full h-1.5 lg:h-2 bg-black/75 overflow-hidden border border-slate-400/25 rounded-xs">
                <div
                  className={`h-full transition-transform duration-75 origin-left ${hud.leftArmDamaged || hud.overheated ? 'bg-red-500' : hud.coolantBuffSec > 0 ? 'bg-cyan-400' : 'bg-amber-400'}`}
                  style={{ width: '100%', transform: `scaleX(${hud.heat / 100})` }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[8px] font-mono-tech text-slate-300/85">
                <span className={hud.autoFireLocked ? 'text-red-300 font-bold' : ''}>
                  {hud.autoFireLocked ? 'LOCKED' : 'MAIN'}
                </span>
                <span className={hud.secondaryTargetInRange && !hud.rightArmDamaged && hud.plasmaCooldown <= 0 ? 'text-sky-300 font-bold' : ''}>
                  {hud.rightArmDamaged ? 'BIG OFF' : hud.plasmaCooldown <= 0 ? 'BIG RDY' : `${hud.plasmaCooldown.toFixed(1)}s`}
                </span>
              </div>
            </div>
          </div>

          {/* Narrow Phone Portrait (< sm): ultra-compact segmented Armor + Heat + Box/Arm status */}
          <div className="sm:hidden hud-frame rounded-md px-2.5 py-1.5 w-48 flex flex-col gap-1">
            <div className="flex justify-between text-[9px] font-mono-tech">
              <span className="text-amber-200">{hud.repairPadActive ? 'REPAIR' : 'ARMOR'}</span>
              <span className="text-emerald-50 font-bold tabular-nums">{hpPct}% · S{hud.smallBoxesIntact} L{hud.largeBoxesIntact}</span>
            </div>
            <div className="grid grid-cols-12 gap-[2px] h-1.5 bg-black/75 p-[1px] border border-slate-400/25">
              {Array.from({ length: 12 }).map((_, idx) => {
                const threshold = ((idx + 1) / 12) * 100;
                const active = hpPct >= threshold - 4;
                const cellColor = active
                  ? hpPct > 55
                    ? 'bg-emerald-400'
                    : hpPct > 28
                      ? 'bg-amber-400'
                      : 'bg-red-500'
                  : 'bg-slate-800/80';
                return <div key={idx} className={`h-full ${cellColor}`} />;
              })}
            </div>
            <div className="flex justify-between text-[8px] font-mono-tech tabular-nums">
              <span className={hud.leftArmDamaged ? 'text-red-400 font-bold' : 'text-emerald-200/90'}>
                L:{hud.leftArmDamaged ? 'OFF' : `${hud.leftArmPct}%`}
              </span>
              <span className={hud.rightArmDamaged ? 'text-red-400 font-bold' : 'text-sky-300'}>
                R:{hud.rightArmDamaged ? 'OFF' : `${hud.rightArmPct}%`}
              </span>
              <span className={hud.overheated ? 'text-red-400 font-bold' : 'text-amber-300'}>
                H:{hud.overheated ? 'LCK' : `${hud.heat}%`}
              </span>
            </div>
            <div className="w-full h-1 bg-black/75 overflow-hidden border border-slate-400/25">
              <div
                className={`h-full origin-left ${hud.leftArmDamaged || hud.overheated ? 'bg-red-500' : hud.coolantBuffSec > 0 ? 'bg-cyan-400' : 'bg-amber-400'}`}
                style={{ width: '100%', transform: `scaleX(${hud.heat / 100})` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Dual Bottom-Corner Mobile Thumbsticks + Ergonomic FIRE / PODS Action Arc */}
      <TouchControls
        overheated={hud.overheated}
        leftArmDamaged={hud.leftArmDamaged}
        rightArmDamaged={hud.rightArmDamaged}
        plasmaPct={hud.plasmaPct}
        plasmaCooldown={hud.plasmaCooldown}
        onMoveStick={onMoveStick}
        onAimStick={onAimStick}
        onFireChange={onFireChange}
        onTriggerPlasma={onTriggerPlasma}
      />
    </>
  );
}
