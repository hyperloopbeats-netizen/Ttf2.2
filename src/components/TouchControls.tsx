import { useCallback, useEffect, useRef, useState } from 'react';

interface VirtualThumbstickProps {
  label: string;
  accent: 'amber' | 'sky';
  ariaLabel: string;
  onChange: (x: number, y: number) => void;
}

/**
 * Multi-touch safe analog virtual thumbstick using Pointer Capture.
 * Reports normalized x in [-1, 1] (right positive) and y in [-1, 1] (up positive).
 */
function VirtualThumbstick({ label, accent, ariaLabel, onChange }: VirtualThumbstickProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const maxRadius = 40;
  const deadzone = 0.08;

  const updateFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const pad = padRef.current;
      if (!pad) return;
      const rect = pad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        const s = maxRadius / dist;
        dx *= s;
        dy *= s;
      }
      setKnob({ x: dx, y: dy, active: true });

      const nx = dx / maxRadius;
      const ny = -dy / maxRadius; // invert DOM Y so pushing up yields +1
      const mag = Math.hypot(nx, ny);
      if (mag < deadzone) {
        onChange(0, 0);
      } else {
        const scaled = (mag - deadzone) / (1 - deadzone);
        onChange((nx / mag) * scaled, (ny / mag) * scaled);
      }
    },
    [onChange],
  );

  const release = useCallback(() => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onChange(0, 0);
  }, [onChange]);

  useEffect(() => {
    const onBlur = () => release();
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      onChange(0, 0);
    };
  }, [onChange, release]);

  const isAmber = accent === 'amber';
  const ringBorder = isAmber
    ? knob.active
      ? 'border-amber-400/90'
      : 'border-amber-400/50'
    : knob.active
      ? 'border-sky-400/90'
      : 'border-sky-400/50';
  const tickColor = isAmber ? 'bg-amber-400/65' : 'bg-sky-400/65';
  const knobBg = isAmber
    ? knob.active
      ? 'bg-amber-400 border-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.65)]'
      : 'bg-amber-500/75 border-amber-200/80'
    : knob.active
      ? 'bg-sky-400 border-sky-100 shadow-[0_0_16px_rgba(56,189,248,0.65)]'
      : 'bg-sky-500/75 border-sky-200/80';
  const labelColor = isAmber ? 'text-amber-300/90' : 'text-sky-300/90';

  return (
    <div
      ref={padRef}
      data-touch-control="true"
      data-testid={isAmber ? 'stick-move' : 'stick-aim'}
      role="application"
      aria-label={ariaLabel}
      onPointerDown={(e) => {
        if (pointerIdRef.current !== null) return;
        e.stopPropagation();
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        release();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        release();
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative w-[98px] h-[98px] sm:w-[104px] sm:h-[104px] lg:w-[132px] lg:h-[132px] rounded-full bg-stone-950/60 border-2 ${ringBorder} flex items-center justify-center touch-none cursor-grab active:cursor-grabbing pointer-events-auto shadow-[0_6px_22px_rgba(0,0,0,0.5)] transition-colors`}
    >
      {/* Inner calibration ring */}
      <div
        className={`absolute w-[62%] h-[62%] rounded-full border ${
          isAmber ? 'border-amber-400/20' : 'border-sky-400/20'
        } pointer-events-none`}
      />
      {/* 4 cardinal direction ticks */}
      <div className={`absolute top-2 left-1/2 -translate-x-1/2 w-[3px] h-2.5 rounded-full ${tickColor} pointer-events-none`} />
      <div className={`absolute bottom-2 left-1/2 -translate-x-1/2 w-[3px] h-2.5 rounded-full ${tickColor} pointer-events-none`} />
      <div className={`absolute left-2 top-1/2 -translate-y-1/2 h-[3px] w-2.5 rounded-full ${tickColor} pointer-events-none`} />
      <div className={`absolute right-2 top-1/2 -translate-y-1/2 h-[3px] w-2.5 rounded-full ${tickColor} pointer-events-none`} />

      {/* Center micro label */}
      <div
        className={`absolute bottom-3 lg:bottom-4 left-1/2 -translate-x-1/2 text-[8px] lg:text-[9px] font-mono-tech tracking-[0.2em] ${labelColor} pointer-events-none`}
      >
        {label}
      </div>

      {/* Tactile draggable thumb knob */}
      <div
        className={`w-10 h-10 sm:w-11 sm:h-11 lg:w-14 lg:h-14 rounded-full border-2 ${knobBg} flex items-center justify-center pointer-events-none will-change-transform`}
        style={{
          transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
        }}
      >
        <div className="w-3.5 h-3.5 lg:w-4 lg:h-4 rounded-full border border-stone-950/50 bg-stone-950/25" />
      </div>
    </div>
  );
}

interface FireLookPadProps {
  overheated: boolean;
  leftArmDamaged: boolean;
  onAimStick: (yaw: number, pitch: number) => void;
  onFireChange: (active: boolean) => void;
}

/**
 * Combined Fire Button + Directional Look Pad.
 * Holding anywhere on the pad fires the primary weapon immediately;
 * dragging rotates the Titan torso and aim directionally.
 */
function FireLookPad({ overheated, leftArmDamaged, onAimStick, onFireChange }: FireLookPadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const maxRadius = 42;
  const deadzone = 0.08;

  const updateFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const pad = padRef.current;
      if (!pad) return;
      const rect = pad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        const s = maxRadius / dist;
        dx *= s;
        dy *= s;
      }
      setKnob({ x: dx, y: dy, active: true });

      const nx = dx / maxRadius;
      const ny = -dy / maxRadius; // invert DOM Y so dragging up pitches up
      const mag = Math.hypot(nx, ny);
      if (mag < deadzone) {
        onAimStick(0, 0);
      } else {
        const scaled = (mag - deadzone) / (1 - deadzone);
        onAimStick((nx / mag) * scaled, (ny / mag) * scaled);
      }
    },
    [onAimStick],
  );

  const release = useCallback(() => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onAimStick(0, 0);
    onFireChange(false);
  }, [onAimStick, onFireChange]);

  useEffect(() => {
    const onBlur = () => release();
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      onAimStick(0, 0);
      onFireChange(false);
    };
  }, [onAimStick, onFireChange, release]);

  const blocked = leftArmDamaged || overheated;
  const ringBorder = blocked
    ? knob.active
      ? 'border-red-400'
      : 'border-red-500/65'
    : knob.active
      ? 'border-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.52)]'
      : 'border-amber-400/65';
  const knobBg = blocked
    ? knob.active
      ? 'bg-red-700 border-red-200 text-red-100'
      : 'bg-red-900/80 border-red-400/85 text-red-200'
    : knob.active
      ? 'bg-amber-400 border-amber-50 text-stone-950 shadow-[0_0_22px_rgba(251,191,36,0.75)]'
      : 'bg-amber-500/85 border-amber-100/90 text-stone-950';
  const tickColor = blocked ? 'bg-red-400/65' : 'bg-amber-400/70';

  return (
    <div
      ref={padRef}
      data-touch-control="true"
      data-testid="stick-fire-look"
      role="application"
      aria-label="Fire and directional look button: hold to fire, drag to aim"
      onPointerDown={(e) => {
        if (pointerIdRef.current !== null) return;
        e.stopPropagation();
        e.preventDefault();
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        onFireChange(true);
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        release();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        release();
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative w-[108px] h-[108px] sm:w-[116px] sm:h-[116px] lg:w-[144px] lg:h-[144px] rounded-full bg-stone-950/65 border-2 ${ringBorder} flex items-center justify-center touch-none cursor-crosshair pointer-events-auto shadow-[0_6px_24px_rgba(0,0,0,0.55)] transition-colors`}
    >
      {/* Inner directional aim ring */}
      <div
        className={`absolute w-[68%] h-[68%] rounded-full border ${
          blocked ? 'border-red-400/25' : 'border-amber-400/25'
        } pointer-events-none`}
      />
      {/* 4 directional chevron ticks */}
      <div className={`absolute top-2 left-1/2 -translate-x-1/2 w-[3px] h-2.5 rounded-full ${tickColor} pointer-events-none`} />
      <div className={`absolute bottom-2 left-1/2 -translate-x-1/2 w-[3px] h-2.5 rounded-full ${tickColor} pointer-events-none`} />
      <div className={`absolute left-2 top-1/2 -translate-y-1/2 h-[3px] w-2.5 rounded-full ${tickColor} pointer-events-none`} />
      <div className={`absolute right-2 top-1/2 -translate-y-1/2 h-[3px] w-2.5 rounded-full ${tickColor} pointer-events-none`} />

      {/* Micro label tucked along bottom rim */}
      <div
        className={`absolute bottom-2.5 lg:bottom-3.5 left-1/2 -translate-x-1/2 text-[7px] lg:text-[8px] font-mono-tech tracking-[0.16em] whitespace-nowrap ${
          blocked ? 'text-red-300/90' : 'text-amber-300/90'
        } pointer-events-none`}
      >
        {leftArmDamaged ? 'MAIN OFF' : overheated ? 'OVERHEAT' : 'FIRE · LOOK'}
      </div>

      {/* Draggable Fire + Reticle Trigger Knob */}
      <div
        className={`w-12 h-12 sm:w-14 sm:h-14 lg:w-16 lg:h-16 rounded-full border-2 ${knobBg} flex flex-col items-center justify-center pointer-events-none will-change-transform`}
        style={{
          transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
        }}
      >
        <svg viewBox="0 0 24 24" className="w-5 h-5 lg:w-6 lg:h-6 fill-none stroke-current pointer-events-none" strokeWidth="2.2">
          <circle cx="12" cy="12" r="7" />
          <line x1="12" y1="2" x2="12" y2="6" />
          <line x1="12" y1="18" x2="12" y2="22" />
          <line x1="2" y1="12" x2="6" y2="12" />
          <line x1="18" y1="12" x2="22" y2="12" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
        </svg>
        <span className="text-[8px] lg:text-[9px] font-mono-tech font-bold leading-none mt-0.5 tracking-wider pointer-events-none">
          {leftArmDamaged ? 'L-OFF' : overheated ? 'LOCK' : 'FIRE'}
        </span>
      </div>
    </div>
  );
}

interface TouchControlsProps {
  overheated: boolean;
  leftArmDamaged: boolean;
  rightArmDamaged: boolean;
  plasmaPct: number;
  plasmaCooldown: number;
  onMoveStick: (turn: number, forward: number) => void;
  onAimStick: (yaw: number, pitch: number) => void;
  onFireChange: (active: boolean) => void;
  onTriggerPlasma: () => void;
}

export function TouchControls({
  overheated,
  leftArmDamaged,
  rightArmDamaged,
  plasmaPct,
  plasmaCooldown,
  onMoveStick,
  onAimStick,
  onFireChange,
  onTriggerPlasma,
}: TouchControlsProps) {
  const podsReady = plasmaCooldown <= 0;
  const ringRadius = 26;
  const ringCirc = 2 * Math.PI * ringRadius;
  const dashOffset = ringCirc * (1 - Math.max(0, Math.min(1, plasmaPct / 100)));

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-30 pointer-events-none flex items-end justify-between px-3 pb-3 sm:px-5 sm:pb-4 lg:px-6 lg:pb-6"
      style={{
        paddingLeft: 'max(12px, env(safe-area-inset-left))',
        paddingRight: 'max(12px, env(safe-area-inset-right))',
        paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
      }}
    >
      {/* Bottom-Left: Directional Movement Thumbstick */}
      <VirtualThumbstick
        label="MOVE"
        accent="amber"
        ariaLabel="Movement thumbstick: pushes Titan directly in the pointed direction"
        onChange={onMoveStick}
      />

      {/* Bottom-Right: Shoulder Pods Button + Combined Fire & Directional Look Pad */}
      <div className="relative flex items-end gap-2.5 lg:gap-3.5">
        <button
          type="button"
          data-touch-control="true"
          data-testid="btn-pods"
          aria-label={podsReady ? 'Fire shoulder missile pods' : `Missile pods recharging, ${plasmaCooldown.toFixed(1)} seconds`}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onTriggerPlasma();
          }}
          onContextMenu={(e) => e.preventDefault()}
          className={`relative w-12 h-12 sm:w-14 sm:h-14 lg:w-16 lg:h-16 mb-1.5 rounded-full flex flex-col items-center justify-center touch-none cursor-pointer active:scale-95 transition pointer-events-auto shadow-[0_6px_18px_rgba(0,0,0,0.48)] ${
            rightArmDamaged
              ? 'bg-red-950/85 border-2 border-red-400 text-red-200'
              : podsReady
                ? 'bg-sky-500/80 border-2 border-sky-200 text-stone-950'
                : 'bg-stone-950/75 border-2 border-sky-500/35 text-sky-300'
          }`}
        >
          <svg viewBox="0 0 60 60" className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none">
            <circle cx="30" cy="30" r={ringRadius} fill="none" stroke="rgba(14,165,233,0.18)" strokeWidth="4" />
            <circle
              cx="30"
              cy="30"
              r={ringRadius}
              fill="none"
              stroke={podsReady ? '#e0f2fe' : '#38bdf8'}
              strokeWidth="4"
              strokeDasharray={ringCirc}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
            />
          </svg>
          <svg viewBox="0 0 24 24" className="w-4 h-4 lg:w-5 lg:h-5 fill-current pointer-events-none">
            <rect x="4" y="6" width="16" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
            <circle cx="8.5" cy="10" r="1.4" />
            <circle cx="12" cy="10" r="1.4" />
            <circle cx="15.5" cy="10" r="1.4" />
            <circle cx="8.5" cy="14" r="1.4" />
            <circle cx="12" cy="14" r="1.4" />
            <circle cx="15.5" cy="14" r="1.4" />
          </svg>
          <span className="text-[8px] lg:text-[9px] font-mono-tech font-bold leading-none mt-0.5 pointer-events-none">
            {rightArmDamaged ? 'R-OFF' : podsReady ? 'AUTO' : `${plasmaCooldown.toFixed(1)}`}
          </span>
        </button>

        <FireLookPad
          overheated={overheated}
          leftArmDamaged={leftArmDamaged}
          onAimStick={onAimStick}
          onFireChange={onFireChange}
        />
      </div>
    </div>
  );
}
