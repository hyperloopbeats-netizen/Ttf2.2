import { TITAN_CLASSES } from '../game/titanClasses';
import type { HudSnapshot, TitanClassId } from '../game/types';

interface OverlaysProps {
  hud: HudSnapshot;
  onStart: () => void;
  onSelectTitan: (id: TitanClassId) => void;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export function Overlays({ hud, onStart, onSelectTitan, onResume, onRestart, onTitle }: OverlaysProps) {
  if (hud.phase === 'playing') return null;

  if (hud.phase === 'title') {
    const activeTitan = TITAN_CLASSES.find((t) => t.id === hud.titanClass) ?? TITAN_CLASSES[0];
    return (
      <div className="fixed inset-0 z-40 pointer-events-none flex flex-col justify-between p-3 sm:p-6 lg:p-11 [@media(max-height:500px)]:p-3">
        {/* Upper-left negative space emblem lockup + compact 6-Titan hangar selector */}
        <div className="max-w-[300px] sm:max-w-md pointer-events-auto [@media(max-height:500px)]:max-w-[290px]">
          <svg
            viewBox="0 0 420 112"
            className="w-[185px] sm:w-[300px] lg:w-[380px] [@media(max-height:500px)]:w-[185px] h-auto mb-2 [@media(max-height:500px)]:mb-1.5 drop-shadow-[0_6px_18px_rgba(0,0,0,0.62)]"
            role="img"
            aria-label="Iron Waist"
          >
            <polygon points="0,14 14,0 412,0 412,84 396,100 0,100" fill="rgba(18,15,12,0.78)" />
            <polygon points="0,14 14,0 412,0 412,84 396,100 0,100" fill="none" stroke="rgba(230,145,40,0.58)" strokeWidth="2" />
            <rect x="0" y="92" width="128" height="8" fill="#e69128" />
            <text
              x="24"
              y="66"
              fill="#f8efe2"
              fontFamily="Chakra Petch, sans-serif"
              fontSize="58"
              fontWeight="700"
              letterSpacing="5"
            >
              IRON WAIST
            </text>
          </svg>

          <p className="hidden [@media(min-height:501px)]:inline-block px-3 py-1.5 rounded bg-stone-950/65 text-[11px] sm:text-sm text-stone-100 mb-3 leading-snug border border-amber-500/20">
            Sector 04: Redrock Relay Basin. Disable 3 Jammer Relays to drop the command shield.
          </p>

          {/* Compact 6-Titan Class Roster (live swaps the 3D mech right on the pad) */}
          <div
            className="grid grid-cols-3 gap-1.5 mb-2.5 sm:mb-3 [@media(max-height:500px)]:gap-1 [@media(max-height:500px)]:mb-2 max-w-[340px] [@media(max-height:500px)]:max-w-[285px]"
            role="radiogroup"
            aria-label="Select Titan class"
          >
            {TITAN_CLASSES.map((t) => {
              const selected = t.id === hud.titanClass;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-titan-btn={t.id}
                  onClick={() => onSelectTitan(t.id)}
                  className={`px-2 py-1.5 [@media(max-height:500px)]:px-1.5 [@media(max-height:500px)]:py-1 rounded border text-left transition cursor-pointer ${
                    selected
                      ? 'bg-stone-900/90 border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.35)]'
                      : 'bg-stone-950/65 border-stone-600/50 hover:border-amber-400/55'
                  }`}
                >
                  <div className="flex items-center gap-1.5 [@media(max-height:500px)]:gap-1">
                    <span
                      className="w-2 h-2 [@media(max-height:500px)]:w-1.5 [@media(max-height:500px)]:h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: t.accentHex }}
                    />
                    <span className={`text-[11px] [@media(max-height:500px)]:text-[10px] font-bold font-mono-tech truncate ${selected ? 'text-amber-200' : 'text-stone-200'}`}>
                      {t.name}
                    </span>
                  </div>
                  <div className="text-[9px] [@media(max-height:500px)]:text-[8px] font-mono-tech text-stone-400 truncate mt-0.5">
                    {t.role}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="px-5 py-2 sm:px-8 sm:py-3 [@media(max-height:500px)]:px-5 [@media(max-height:500px)]:py-2 bg-amber-500 hover:bg-amber-400 active:scale-95 text-stone-950 font-bold text-sm sm:text-base [@media(max-height:500px)]:text-xs tracking-[0.14em] rounded-md shadow-[0_8px_28px_rgba(0,0,0,0.45)] transition cursor-pointer whitespace-nowrap"
            >
              Deploy {activeTitan.name}
            </button>
            <div className="hidden sm:flex flex-col text-[10px] [@media(max-height:500px)]:text-[9px] font-mono-tech text-amber-100/85 bg-stone-950/60 px-2.5 py-1.5 [@media(max-height:500px)]:px-2 [@media(max-height:500px)]:py-1 rounded border border-amber-500/20 leading-tight whitespace-nowrap">
              <span>HP {activeTitan.maxHp} · SPD {activeTitan.moveSpeed.toFixed(0)}</span>
              <span className="text-sky-300">{activeTitan.weaponName} · Auto Pods</span>
            </div>
          </div>
        </div>

        {/* Single flat borderless inline control hint along bottom safe margin */}
        <div className="self-start px-3 py-1 [@media(max-height:500px)]:px-2 [@media(max-height:500px)]:py-0.5 rounded bg-stone-950/65 text-[10px] sm:text-xs [@media(max-height:500px)]:text-[9px] font-mono-tech text-amber-100 tracking-wide">
          Left Stick Move · Fire-Look Pad Shoot/Aim · Touch Screen Free-Look · V Cockpit
        </div>
      </div>
    );
  }

  if (hud.phase === 'paused') {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-stone-950/65 p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mission paused"
          className="hud-frame rounded-lg w-full max-w-sm p-7 text-center"
        >
          <h2 className="text-3xl font-bold tracking-wider text-amber-50 mb-1">Paused</h2>
          <p className="text-xs font-mono-tech text-amber-200/75 mb-6">
            {hud.zoneName} · {hud.relaysDestroyed}/{hud.relaysTotal} Relays Disabled
          </p>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold tracking-wider rounded-md transition cursor-pointer"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="w-full py-2.5 bg-stone-800 hover:bg-stone-700 text-amber-100 font-semibold tracking-wider rounded-md border border-amber-500/25 transition cursor-pointer"
            >
              Restart Mission
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="w-full py-2.5 bg-transparent hover:bg-stone-800/80 text-stone-300 font-medium tracking-wider rounded-md transition cursor-pointer"
            >
              Return to Title
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Game Over (Victory or Defeat)
  const end = hud.endRun;
  const isVictory = end?.outcome === 'victory';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-stone-950/75 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isVictory ? 'Sector cleared' : 'Rig destroyed'}
        className={`hud-frame rounded-lg w-full max-w-md p-8 text-center ${
          isVictory ? 'border-emerald-400/50' : 'border-red-500/50'
        }`}
      >
        <div
          className={`text-xs font-mono-tech tracking-[0.22em] mb-1.5 ${
            isVictory ? 'text-emerald-400' : 'text-red-400'
          }`}
        >
          {isVictory ? 'SECTOR 04 SECURED' : 'CHASSIS INTEGRITY LOST'}
        </div>
        <h2 className="text-4xl font-bold tracking-wider text-amber-50 mb-5">
          {isVictory ? 'Victory' : 'Defeat'}
        </h2>

        {end && (
          <div className="grid grid-cols-3 gap-2.5 mb-6 bg-black/45 p-4 rounded-md border border-amber-500/20 font-mono-tech">
            <div>
              <div className="text-[10px] text-stone-400">SCORE</div>
              <div className="text-xl font-bold text-amber-300 tabular-nums">{end.score}</div>
              <div className="text-[10px] text-stone-500 tabular-nums">Best {end.bestScore}</div>
            </div>
            <div>
              <div className="text-[10px] text-stone-400">
                {isVictory ? 'CLEAR TIME' : 'RELAYS'}
              </div>
              <div className="text-xl font-bold text-sky-300 tabular-nums">
                {isVictory
                  ? `${Math.floor(end.clearTimeSec / 60)}:${String(end.clearTimeSec % 60).padStart(2, '0')}`
                  : `${end.relaysDestroyed}/${end.relaysTotal}`}
              </div>
              <div className="text-[10px] text-stone-500 tabular-nums">
                {end.enemiesEliminated} Kills
              </div>
            </div>
            <div>
              <div className="text-[10px] text-stone-400">
                {isVictory ? 'DMG TAKEN' : 'BOSS HP'}
              </div>
              <div className="text-xl font-bold text-emerald-300 tabular-nums">
                {isVictory ? end.damageTaken : `${end.bossHpPctRemaining}%`}
              </div>
              <div className="text-[10px] text-stone-500 tabular-nums">
                {end.fracturesCaused} Fractures
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="flex-1 py-3 bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold tracking-wider rounded-md transition cursor-pointer"
          >
            {isVictory ? 'Play Again' : 'Try Again'}
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="py-3 px-5 bg-stone-800 hover:bg-stone-700 text-amber-100 font-semibold tracking-wider rounded-md border border-amber-500/25 transition cursor-pointer"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
}
