/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HighwayGameEngine } from './game/engine';
import { CAR_COLORS, HudSnapshot } from './game/types';

function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${Math.floor(meters)} m`;
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'menu',
  score: 0,
  distanceMeters: 0,
  speedKmh: 0,
  gear: 1,
  rpmRatio: 0,
  bestScore: 0,
  bestDistanceMeters: 0,
  isNewBest: false,
  nearMissCount: 0,
  nearMissBanner: null,
  topSpeedKmh: 0,
  muted: false,
  isBraking: false,
  isAccelerating: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HighwayGameEngine | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);
  const dragOriginXRef = useRef<number>(0);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [selectedColor, setSelectedColor] = useState<string>(CAR_COLORS[0].hex);
  const [contextLost, setContextLost] = useState(false);
  const [pressedUI, setPressedUI] = useState({
    brake: false,
    accelerate: false,
    left: false,
    right: false,
  });

  // Mount Three.js engine once inside isolated container ref
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new HighwayGameEngine(
      mount,
      (snapshot) => setHud(snapshot),
      CAR_COLORS[0].hex,
      (lost) => setContextLost(lost),
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Keyboard controls for desktop playtesting and accessibility
  useEffect(() => {
    const setKey = (key: string, down: boolean, e: KeyboardEvent) => {
      const eng = engineRef.current;
      if (!eng) return;

      const lower = key.toLowerCase();
      if (
        ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(lower)
      ) {
        e.preventDefault();
      }

      if (down && lower === 'm') {
        setHud((prev) => {
          eng.setMuted(!prev.muted);
          return prev;
        });
        return;
      }

      if (down && (lower === 'p' || lower === 'escape')) {
        eng.togglePause();
        return;
      }

      if (down && lower === 'enter') {
        setHud((prev) => {
          if (prev.phase === 'menu') eng.startGame();
          else if (prev.phase === 'gameover') eng.restartGame();
          return prev;
        });
        return;
      }

      if (lower === 'arrowleft' || lower === 'a') {
        eng.setControl({ left: down });
        setPressedUI((p) => (p.left === down ? p : { ...p, left: down }));
      } else if (lower === 'arrowright' || lower === 'd') {
        eng.setControl({ right: down });
        setPressedUI((p) => (p.right === down ? p : { ...p, right: down }));
      } else if (lower === 'arrowup' || lower === 'w') {
        eng.setControl({ accelerate: down });
        setPressedUI((p) =>
          p.accelerate === down ? p : { ...p, accelerate: down },
        );
      } else if (lower === 'arrowdown' || lower === 's' || lower === ' ') {
        eng.setControl({ brake: down });
        setPressedUI((p) => (p.brake === down ? p : { ...p, brake: down }));
      }
    };

    const onDown = (e: KeyboardEvent) => setKey(e.key, true, e);
    const onUp = (e: KeyboardEvent) => setKey(e.key, false, e);
    const onBlur = () => {
      engineRef.current?.setControl({
        brake: false,
        accelerate: false,
        left: false,
        right: false,
        dragSteer: 0,
      });
      setPressedUI({ brake: false, accelerate: false, left: false, right: false });
    };

    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Multi-touch safe control button binder
  const bindControlButton = useCallback(
    (control: 'brake' | 'accelerate' | 'left' | 'right') => ({
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        engineRef.current?.setControl({ [control]: true });
        setPressedUI((p) => ({ ...p, [control]: true }));
      },
      onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        engineRef.current?.setControl({ [control]: false });
        setPressedUI((p) => ({ ...p, [control]: false }));
      },
      onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        engineRef.current?.setControl({ [control]: false });
        setPressedUI((p) => ({ ...p, [control]: false }));
      },
      onLostPointerCapture: () => {
        engineRef.current?.setControl({ [control]: false });
        setPressedUI((p) => ({ ...p, [control]: false }));
      },
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    }),
    [],
  );

  // Smooth touch-drag steering across the open highway viewport
  const handleRoadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (hud.phase !== 'playing') return;
    if (dragPointerIdRef.current !== null) return;
    dragPointerIdRef.current = e.pointerId;
    dragOriginXRef.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleRoadPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    const dx = e.clientX - dragOriginXRef.current;
    const steer = Math.max(-1, Math.min(1, dx / 72));
    engineRef.current?.setControl({ dragSteer: steer });
  };

  const handleRoadPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    dragPointerIdRef.current = null;
    engineRef.current?.setControl({ dragSteer: 0 });
  };

  const handleSelectColor = (hex: string) => {
    setSelectedColor(hex);
    engineRef.current?.setCarColor(hex);
  };

  const handleStart = () => {
    setPressedUI({ brake: false, accelerate: false, left: false, right: false });
    engineRef.current?.startGame();
  };

  const handleRestart = () => {
    setPressedUI({ brake: false, accelerate: false, left: false, right: false });
    engineRef.current?.restartGame();
  };

  const handleMenu = () => {
    setPressedUI({ brake: false, accelerate: false, left: false, right: false });
    engineRef.current?.returnToMenu();
  };

  const rpmBars = 10;
  const activeRpmBars = Math.round(hud.rpmRatio * rpmBars);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#1a3e6b]">
      {/* Isolated WebGL canvas mount */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full z-0"
        aria-label="Real Highway Racing 3D viewport"
      />

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#0b1220] px-6 text-center">
          <h2 className="font-display text-2xl font-bold text-white mb-2">
            Graphics Context Interrupted
          </h2>
          <p className="text-sm text-slate-300 mb-6">
            Your device temporarily paused 3D rendering. Tap below to reload.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="px-6 py-3 bg-red-600 hover:bg-red-500 text-white font-display font-bold uppercase tracking-wider rounded-lg"
          >
            Reload Game
          </button>
        </div>
      )}

      {/* Invisible drag-to-steer touch layer during active racing */}
      {hud.phase === 'playing' && (
        <div
          className="absolute inset-0 z-10 touch-none"
          onPointerDown={handleRoadPointerDown}
          onPointerMove={handleRoadPointerMove}
          onPointerUp={handleRoadPointerEnd}
          onPointerCancel={handleRoadPointerEnd}
        />
      )}

      {/* ─────────────────── START MENU ─────────────────── */}
      {hud.phase === 'menu' && (
        <div className="absolute inset-0 z-20 flex flex-col justify-between pointer-events-none safe-top safe-bottom safe-x">
          {/* Top scrim keeps title razor sharp over the bright blue sky */}
          <div className="w-full flex flex-col items-center pt-5 sm:pt-9 text-center">
            <div className="px-4 py-2 rounded-xl bg-[#0a1426]/65 border border-white/15">
              <h1 className="font-display text-3xl sm:text-5xl md:text-6xl font-bold italic tracking-tight text-white drop-shadow-[0_3px_12px_rgba(0,0,0,0.45)] leading-none">
                REAL HIGHWAY RACING 3D
              </h1>
            </div>
            {hud.bestScore > 0 && (
              <div className="mt-2.5 flex items-center gap-2 text-xs sm:text-sm font-medium text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.75)] tabular-nums">
                <span>Best {hud.bestScore.toLocaleString()}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDistance(hud.bestDistanceMeters)}</span>
              </div>
            )}
          </div>

          {/* Center Start button leaving the gleaming 3D sports car framed below */}
          <div className="flex flex-col items-center justify-center my-auto pb-28 sm:pb-36 pointer-events-auto">
            <button
              onClick={handleStart}
              className="group relative min-w-[220px] sm:min-w-[260px] px-10 py-4 sm:py-5 rounded-xl bg-red-600 hover:bg-red-500 active:scale-95 text-white font-display text-2xl sm:text-3xl font-bold italic tracking-wider shadow-[0_10px_30px_rgba(200,30,40,0.55)] border border-red-300/40 transition-transform duration-150 cursor-pointer flex items-center justify-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Play className="w-7 h-7 fill-white" />
              <span>START</span>
            </button>
          </div>

          {/* Compact bottom bar: live car paint selector + audio toggle */}
          <div className="w-full flex items-center justify-between gap-4 pb-2 pointer-events-auto">
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0b1322]/78 border border-white/15">
              {CAR_COLORS.map((c) => {
                const active = selectedColor === c.hex;
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={`Select ${c.label} paint`}
                    onClick={() => handleSelectColor(c.hex)}
                    className={`w-6 h-6 sm:w-7 sm:h-7 rounded-md transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                      active
                        ? 'ring-2 ring-white scale-110'
                        : 'ring-1 ring-white/25 hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => engineRef.current?.setMuted(!hud.muted)}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              className="w-11 h-11 rounded-lg bg-[#0b1322]/78 hover:bg-[#15223a]/90 border border-white/15 flex items-center justify-center text-white cursor-pointer"
            >
              {hud.muted ? (
                <VolumeX className="w-5 h-5 text-slate-300" />
              ) : (
                <Volume2 className="w-5 h-5 text-white" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* ─────────────────── GAMEPLAY HUD ─────────────────── */}
      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <>
          {/* Compact Top Racing Telemetry Bar (<12% height on mobile) */}
          <header className="absolute top-0 left-0 right-0 z-20 flex items-start justify-between gap-2 safe-top safe-x pointer-events-none">
            {/* Score & Distance */}
            <div className="flex items-center gap-3 sm:gap-5 px-3.5 py-2 rounded-lg bg-[#0b1322]/82 border border-white/15">
              <div>
                <div className="text-[10px] font-medium text-slate-300 leading-none">
                  Score
                </div>
                <div className="font-display text-lg sm:text-2xl font-bold text-white tabular-nums leading-tight">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div className="w-px h-7 bg-white/15" />
              <div>
                <div className="text-[10px] font-medium text-slate-300 leading-none">
                  Distance
                </div>
                <div className="font-display text-lg sm:text-2xl font-bold text-amber-300 tabular-nums leading-tight">
                  {formatDistance(hud.distanceMeters)}
                </div>
              </div>
            </div>

            {/* Digital Speedometer & Gear */}
            <div className="px-3.5 py-2 rounded-lg bg-[#0b1322]/82 border border-white/15 flex flex-col items-center min-w-[92px] sm:min-w-[126px]">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-2xl sm:text-3xl font-bold italic text-white tabular-nums leading-none">
                  {hud.speedKmh}
                </span>
                <span className="text-[10px] font-semibold text-slate-300">
                  KM/H
                </span>
                <span className="hidden sm:inline text-xs font-display font-bold text-amber-400 ml-1">
                  G{hud.gear}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-[3px] w-full">
                {Array.from({ length: rpmBars }).map((_, i) => {
                  const lit = i < activeRpmBars;
                  const color =
                    i >= 8
                      ? 'bg-red-500'
                      : i >= 6
                        ? 'bg-amber-400'
                        : 'bg-emerald-400';
                  return (
                    <div
                      key={i}
                      className={`h-1.5 flex-1 rounded-[1px] ${
                        lit ? color : 'bg-white/15'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Audio & Pause */}
            <div className="flex items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={() => engineRef.current?.setMuted(!hud.muted)}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-lg bg-[#0b1322]/82 hover:bg-[#172640] border border-white/15 flex items-center justify-center text-white cursor-pointer"
              >
                {hud.muted ? (
                  <VolumeX className="w-5 h-5 text-slate-300" />
                ) : (
                  <Volume2 className="w-5 h-5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                aria-label={hud.phase === 'paused' ? 'Resume game' : 'Pause game'}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-lg bg-[#0b1322]/82 hover:bg-[#172640] border border-white/15 flex items-center justify-center text-white cursor-pointer"
              >
                {hud.phase === 'paused' ? (
                  <Play className="w-5 h-5 fill-white" />
                ) : (
                  <Pause className="w-5 h-5" />
                )}
              </button>
            </div>
          </header>

          {/* Near-miss bonus callout */}
          {hud.nearMissBanner && hud.phase === 'playing' && (
            <div
              key={hud.nearMissBanner.id}
              className="absolute top-20 sm:top-24 left-1/2 -translate-x-1/2 z-20 pointer-events-none animate-fade-in px-3.5 py-1 rounded-md bg-amber-500/92 text-[#0b1220] font-display text-sm sm:text-base font-bold italic tracking-wide shadow-md whitespace-nowrap"
            >
              Near Miss +{hud.nearMissBanner.bonus}
            </div>
          )}

          {/* Subtle bottom-center desktop keyboard hint */}
          <div className="hidden md:flex absolute bottom-5 left-1/2 -translate-x-1/2 z-20 pointer-events-none items-center gap-3 px-3.5 py-1.5 rounded-lg bg-[#0b1322]/65 border border-white/10 text-[11px] font-medium text-slate-200 whitespace-nowrap">
            <span>A / D or Arrows: Steer</span>
            <span aria-hidden="true">·</span>
            <span>W / Up: Accelerate</span>
            <span aria-hidden="true">·</span>
            <span>S / Down / Space: Brake</span>
          </div>

          {/* ─────────── MOBILE PEDAL & STEER CONTROLS ─────────── */}
          {hud.phase === 'playing' && (
            <>
              {/* LEFT SIDE: Steer Left + Large BRAKE Pedal */}
              <div className="absolute bottom-0 left-0 z-30 safe-bottom safe-x pb-3 sm:pb-5 flex flex-col items-start gap-2.5 pointer-events-none">
                <button
                  type="button"
                  aria-label="Steer Left"
                  className={`pointer-events-auto w-20 h-14 sm:w-24 sm:h-16 rounded-xl border flex items-center justify-center transition-transform duration-75 touch-none cursor-pointer ${
                    pressedUI.left
                      ? 'bg-sky-500/90 border-sky-200 scale-95 text-white'
                      : 'bg-[#0b1322]/80 border-white/25 text-white'
                  }`}
                  {...bindControlButton('left')}
                >
                  <ChevronLeft className="w-9 h-9 stroke-[2.8]" />
                </button>

                <button
                  type="button"
                  aria-label="Brake"
                  className={`pointer-events-auto pedal-surface w-[112px] h-[112px] sm:w-[138px] sm:h-[132px] rounded-2xl border-2 flex flex-col items-center justify-center gap-1 shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-transform duration-75 touch-none cursor-pointer ${
                    pressedUI.brake || hud.isBraking
                      ? 'bg-red-600 border-red-200 scale-95 translate-y-1'
                      : 'bg-red-700/88 border-red-300/60'
                  }`}
                  {...bindControlButton('brake')}
                >
                  <div className="w-12 h-1.5 rounded-full bg-red-200/70 mb-1" />
                  <span className="font-display text-lg sm:text-xl font-bold italic tracking-wider text-white whitespace-nowrap">
                    BRAKE
                  </span>
                  <div className="w-14 h-1 rounded-full bg-red-950/60 mt-1" />
                </button>
              </div>

              {/* RIGHT SIDE: Steer Right + Large ACCELERATOR Pedal */}
              <div className="absolute bottom-0 right-0 z-30 safe-bottom safe-x pb-3 sm:pb-5 flex flex-col items-end gap-2.5 pointer-events-none">
                <button
                  type="button"
                  aria-label="Steer Right"
                  className={`pointer-events-auto w-20 h-14 sm:w-24 sm:h-16 rounded-xl border flex items-center justify-center transition-transform duration-75 touch-none cursor-pointer ${
                    pressedUI.right
                      ? 'bg-sky-500/90 border-sky-200 scale-95 text-white'
                      : 'bg-[#0b1322]/80 border-white/25 text-white'
                  }`}
                  {...bindControlButton('right')}
                >
                  <ChevronRight className="w-9 h-9 stroke-[2.8]" />
                </button>

                <button
                  type="button"
                  aria-label="Accelerator"
                  className={`pointer-events-auto pedal-surface w-[112px] h-[112px] sm:w-[138px] sm:h-[132px] rounded-2xl border-2 flex flex-col items-center justify-center gap-1 shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-transform duration-75 touch-none cursor-pointer ${
                    pressedUI.accelerate || hud.isAccelerating
                      ? 'bg-emerald-500 border-emerald-100 scale-95 translate-y-1'
                      : 'bg-emerald-600/88 border-emerald-200/60'
                  }`}
                  {...bindControlButton('accelerate')}
                >
                  <div className="w-12 h-1.5 rounded-full bg-emerald-100/75 mb-1" />
                  <span className="font-display text-[13px] sm:text-base font-bold italic tracking-wide text-white whitespace-nowrap">
                    ACCELERATOR
                  </span>
                  <div className="w-14 h-1 rounded-full bg-emerald-950/60 mt-1" />
                </button>
              </div>
            </>
          )}
        </>
      )}

      {/* ─────────────────── PAUSED OVERLAY ─────────────────── */}
      {hud.phase === 'paused' && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#070d18]/65 px-5">
          <div className="w-full max-w-xs rounded-2xl bg-[#0d1626] border border-white/15 p-6 text-center shadow-2xl animate-fade-in">
            <h2 className="font-display text-3xl font-bold italic text-white mb-5">
              PAUSED
            </h2>
            <div className="flex flex-col gap-3">
              <button
                onClick={() => engineRef.current?.togglePause()}
                className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-display text-lg font-bold italic tracking-wider cursor-pointer"
              >
                RESUME
              </button>
              <button
                onClick={handleRestart}
                className="w-full py-3 rounded-xl bg-[#1a2942] hover:bg-[#233757] text-white font-display text-base font-semibold tracking-wide cursor-pointer"
              >
                Restart
              </button>
              <button
                onClick={handleMenu}
                className="w-full py-2.5 rounded-xl text-slate-300 hover:text-white text-sm font-medium cursor-pointer"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────── GAME OVER SCREEN ─────────────────── */}
      {hud.phase === 'gameover' && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#070d18]/72 px-5">
          <div className="w-full max-w-sm rounded-2xl bg-[#0d1626] border border-white/15 p-6 sm:p-8 text-center shadow-2xl animate-fade-in">
            <h2 className="font-display text-4xl sm:text-5xl font-bold italic text-red-500 tracking-tight leading-none">
              GAME OVER
            </h2>
            {hud.isNewBest && (
              <div className="mt-2 text-xs font-semibold uppercase tracking-widest text-amber-400">
                New Personal Best
              </div>
            )}

            <div className="mt-6 grid grid-cols-2 gap-3 text-left">
              <div className="rounded-xl bg-[#132036] p-3.5 border border-white/10">
                <div className="text-[11px] font-medium text-slate-300">
                  Final Score
                </div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums mt-0.5">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl bg-[#132036] p-3.5 border border-white/10">
                <div className="text-[11px] font-medium text-slate-300">
                  Distance
                </div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-amber-300 tabular-nums mt-0.5">
                  {formatDistance(hud.distanceMeters)}
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-center gap-2 text-xs text-slate-300 tabular-nums">
              <span>Best {hud.bestScore.toLocaleString()}</span>
              <span aria-hidden="true">·</span>
              <span>Top Speed {hud.topSpeedKmh} km/h</span>
              {hud.nearMissCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{hud.nearMissCount} Near Misses</span>
                </>
              )}
            </div>

            <button
              onClick={handleRestart}
              className="mt-6 w-full py-4 rounded-xl bg-red-600 hover:bg-red-500 active:scale-95 text-white font-display text-2xl font-bold italic tracking-wider shadow-[0_8px_24px_rgba(200,30,40,0.45)] border border-red-300/35 flex items-center justify-center gap-2.5 transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <RotateCcw className="w-6 h-6 stroke-[2.5]" />
              <span>RESTART</span>
            </button>

            <button
              onClick={handleMenu}
              className="mt-3 w-full py-2.5 text-sm font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Main Menu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
