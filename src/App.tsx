import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Gamepad2,
  Languages,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DifficultyMode, GameScreenState, HudSnapshot, PacManGameEngine } from './game/engine';
import { Direction } from './game/maze';
import { ArcadeSoundEngine } from './game/sound';
import {
  ControlPreferences,
  ControlSetupModal,
} from './components/ControlSetupModal';
import { LiveTranslatorDrawer } from './components/LiveTranslatorDrawer';
import { useLiveTranslator } from './hooks/useLiveTranslator';

const BACKDROP_IMAGE = '/src/assets/images/atari_arcade_backdrop_1797472206536.jpg';
const CONTROLS_STORAGE_KEY = 'atari_pacman_controls_v1';
const CONTROLS_CONFIGURED_KEY = 'atari_pacman_controls_configured_v1';

const DEFAULT_CONTROLS: ControlPreferences = {
  layoutMode: 'split',
  splitOrder: 'lr_left_ud_right',
  singleSide: 'right',
};

function loadControlPreferences(): { prefs: ControlPreferences; configured: boolean } {
  try {
    const raw = localStorage.getItem(CONTROLS_STORAGE_KEY);
    const configured = localStorage.getItem(CONTROLS_CONFIGURED_KEY) === '1';
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ControlPreferences>;
      return {
        prefs: {
          layoutMode:
            parsed.layoutMode === 'single' || parsed.layoutMode === 'hidden'
              ? parsed.layoutMode
              : 'split',
          splitOrder:
            parsed.splitOrder === 'ud_left_lr_right' ? 'ud_left_lr_right' : 'lr_left_ud_right',
          singleSide:
            parsed.singleSide === 'left' || parsed.singleSide === 'center'
              ? parsed.singleSide
              : 'right',
        },
        configured,
      };
    }
    return { prefs: DEFAULT_CONTROLS, configured };
  } catch {
    return { prefs: DEFAULT_CONTROLS, configured: false };
  }
}

function PacManLifeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path
        d="M12 2a10 10 0 1 0 7.07 17.07L12 12l7.07-7.07A9.96 9.96 0 0 0 12 2z"
        fill="#facc15"
      />
    </svg>
  );
}

function AtariPacTitleLockup() {
  return (
    <svg
      viewBox="0 0 420 126"
      className="w-full max-w-[380px] h-auto select-none"
      role="img"
      aria-label="باك-مان الأتاري"
    >
      <defs>
        <linearGradient id="pacGold" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="55%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#ea580c" />
        </linearGradient>
      </defs>
      {/* Classic Atari double-line frame */}
      <rect
        x="4"
        y="4"
        width="412"
        height="118"
        rx="12"
        fill="#050816"
        fillOpacity="0.88"
        stroke="#3b82f6"
        strokeWidth="3"
      />
      <rect
        x="11"
        y="11"
        width="398"
        height="104"
        rx="8"
        fill="none"
        stroke="#1d4ed8"
        strokeWidth="1.5"
      />
      {/* Chomp emblem */}
      <circle cx="52" cy="63" r="22" fill="#facc15" />
      <polygon points="52,63 76,49 76,77" fill="#050816" />
      <circle cx="88" cy="63" r="4" fill="#fde68a" />
      <circle cx="104" cy="63" r="4" fill="#fde68a" />
      {/* Arabic + Arcade Title */}
      <text
        x="262"
        y="60"
        textAnchor="middle"
        fill="url(#pacGold)"
        fontFamily="Cairo, sans-serif"
        fontWeight="800"
        fontSize="38"
      >
        باك-مان الأتاري
      </text>
      <text
        x="262"
        y="94"
        textAnchor="middle"
        fill="#93c5fd"
        fontFamily="Chakra Petch, sans-serif"
        fontWeight="700"
        fontSize="18"
        letterSpacing="5"
      >
        BACMAN
      </text>
    </svg>
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PacManGameEngine | null>(null);
  const soundRef = useRef<ArcadeSoundEngine | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const [difficulty, setDifficulty] = useState<DifficultyMode>('classic');
  const [initialControls] = useState(() => loadControlPreferences());
  const [controlPrefs, setControlPrefs] = useState<ControlPreferences>(initialControls.prefs);
  const [controlsConfigured, setControlsConfigured] = useState<boolean>(initialControls.configured);
  const [controlModalOpen, setControlModalOpen] = useState<boolean>(false);
  const [pendingStartAfterSetup, setPendingStartAfterSetup] = useState<boolean>(false);
  const [muted, setMuted] = useState(false);
  const [translatorOpen, setTranslatorOpen] = useState(false);
  const [backdropFailed, setBackdropFailed] = useState(false);

  const [hud, setHud] = useState<HudSnapshot>({
    score: 0,
    highScore: 0,
    lives: 3,
    level: 1,
    pelletsLeft: 0,
    totalPellets: 0,
    state: 'TITLE_MENU',
    frightenedRemaining: 0,
  });

  const translator = useLiveTranslator();

  // Mount isolated 60fps Canvas engine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const sound = new ArcadeSoundEngine();
    soundRef.current = sound;

    const engine = new PacManGameEngine(canvas, sound, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    engine.startLoop();

    const handleResize = () => engine.resize();
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  // Re-measure canvas when entering play view or toggling on-screen controls
  useEffect(() => {
    if (hud.state === 'PLAYING') {
      requestAnimationFrame(() => {
        engineRef.current?.resize();
      });
    }
  }, [hud.state, controlPrefs.layoutMode]);

  const saveControlPreferences = useCallback((prefs: ControlPreferences) => {
    setControlPrefs(prefs);
    setControlsConfigured(true);
    try {
      localStorage.setItem(CONTROLS_STORAGE_KEY, JSON.stringify(prefs));
      localStorage.setItem(CONTROLS_CONFIGURED_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleStartGame = useCallback(() => {
    if (!controlsConfigured && hud.state === 'TITLE_MENU') {
      setPendingStartAfterSetup(true);
      setControlModalOpen(true);
      return;
    }
    engineRef.current?.startNewGame(difficulty);
  }, [controlsConfigured, difficulty, hud.state]);

  const openControlCustomizer = useCallback(
    (forStart = false) => {
      if (hud.state === 'PLAYING') {
        engineRef.current?.togglePause();
      }
      setPendingStartAfterSetup(forStart);
      setControlModalOpen(true);
    },
    [hud.state]
  );

  const handleConfirmControls = useCallback(() => {
    saveControlPreferences(controlPrefs);
    setControlModalOpen(false);
    if (pendingStartAfterSetup) {
      setPendingStartAfterSetup(false);
      engineRef.current?.startNewGame(difficulty);
    }
  }, [controlPrefs, difficulty, pendingStartAfterSetup, saveControlPreferences]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleDirection = useCallback((dir: Direction) => {
    engineRef.current?.queueDirection(dir);
  }, []);

  // Keyboard controls (Arrows + WASD + Enter/Space/Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      const key = e.key.toLowerCase();
      const state: GameScreenState = hud.state;

      if (controlModalOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setControlModalOpen(false);
          setPendingStartAfterSetup(false);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          handleConfirmControls();
        }
        return;
      }

      if (state === 'TITLE_MENU') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleStartGame();
        }
        return;
      }

      if (state === 'GAME_OVER') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleStartGame();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          engineRef.current?.returnToTitle();
        }
        return;
      }

      if (e.key === 'ArrowUp' || e.code === 'KeyW' || key === 'w') {
        e.preventDefault();
        handleDirection('up');
      } else if (e.key === 'ArrowDown' || e.code === 'KeyS' || key === 's') {
        e.preventDefault();
        handleDirection('down');
      } else if (e.key === 'ArrowLeft' || e.code === 'KeyA' || key === 'a') {
        e.preventDefault();
        handleDirection('left');
      } else if (e.key === 'ArrowRight' || e.code === 'KeyD' || key === 'd') {
        e.preventDefault();
        handleDirection('right');
      } else if (e.code === 'Space' || e.key === ' ' || e.code === 'KeyP' || key === 'p') {
        e.preventDefault();
        engineRef.current?.togglePause();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (state === 'PLAYING') {
          engineRef.current?.togglePause();
        } else if (state === 'PAUSED') {
          engineRef.current?.returnToTitle();
        }
      } else if (e.code === 'KeyM' || key === 'm') {
        handleToggleMute();
      }
    };

    const onWindowBlur = () => {
      // Auto-pause when window loses focus during active gameplay
      if (hud.state === 'PLAYING') {
        engineRef.current?.togglePause();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [
    controlModalOpen,
    handleConfirmControls,
    handleDirection,
    handleStartGame,
    handleToggleMute,
    hud.state,
  ]);

  const showTitle = hud.state === 'TITLE_MENU';

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#05060b] text-[#f4f4f5] flex flex-col select-none">
      {/* TITLE SCREEN */}
      {showTitle && (
        <main className="relative flex-1 w-full h-full flex items-center overflow-hidden">
          {/* Fallback gradient mesh behind backdrop */}
          <div
            className="absolute inset-0 bg-[radial-gradient(circle_at_72%_48%,rgba(37,99,235,0.22),rgba(5,6,11,0.98)_65%)]"
            aria-hidden="true"
          />
          {!backdropFailed && (
            <img
              src={BACKDROP_IMAGE}
              alt="شاشة لعبة باك-مان الكلاسيكية على جهاز الأتاري"
              referrerPolicy="no-referrer"
              onError={() => setBackdropFailed(true)}
              className="absolute inset-0 w-full h-full object-cover object-center opacity-85"
            />
          )}
          <div
            className="absolute inset-0 bg-gradient-to-l from-[#05060b]/95 via-[#05060b]/75 to-transparent"
            aria-hidden="true"
          />
          <div className="crt-scanlines pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />

          <div className="relative z-10 w-full max-w-6xl mx-auto px-6 md:px-12 flex flex-col items-start gap-6">
            <AtariPacTitleLockup />

            <p className="max-w-md text-sm md:text-base text-slate-300 leading-relaxed">
              اجمع النقاط الذهبية داخل متاهة الأتاري الكلاسيكية، وتفادَ الأشباح الأربعة أو التقط حبوب القوة لمطاردتها.
            </p>

            {/* Speed / Mode Switch */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0b1024]/90 border border-blue-500/25">
              <button
                type="button"
                onClick={() => {
                  setDifficulty('relaxed');
                  engineRef.current?.setDifficulty('relaxed');
                }}
                className={`px-3.5 py-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  difficulty === 'relaxed'
                    ? 'bg-[#facc15] text-[#05060b]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                سرعة هادئة
              </button>
              <button
                type="button"
                onClick={() => {
                  setDifficulty('classic');
                  engineRef.current?.setDifficulty('classic');
                }}
                className={`px-3.5 py-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  difficulty === 'classic'
                    ? 'bg-[#facc15] text-[#05060b]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                سرعة كلاسيكية
              </button>
              <button
                type="button"
                onClick={() => {
                  setDifficulty('turbo');
                  engineRef.current?.setDifficulty('turbo');
                }}
                className={`px-3.5 py-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  difficulty === 'turbo'
                    ? 'bg-[#facc15] text-[#05060b]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                سرعة توربو
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleStartGame}
                className="flex items-center gap-2.5 px-7 py-3.5 rounded-lg bg-[#facc15] hover:bg-[#fde047] text-[#05060b] font-extrabold text-base transition-transform active:scale-95 whitespace-nowrap shrink-0"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>ابدأ اللعب</span>
              </button>

              <button
                type="button"
                onClick={() => openControlCustomizer(false)}
                className="flex items-center gap-2 px-4 py-3.5 rounded-lg bg-[#0b1024]/90 hover:bg-[#131b3a] border border-blue-500/30 text-slate-200 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Gamepad2 className="w-4 h-4 text-[#facc15]" />
                <span>أماكن الأسهم</span>
              </button>

              <button
                type="button"
                onClick={() => setTranslatorOpen(true)}
                className="flex items-center gap-2 px-4 py-3.5 rounded-lg bg-[#0b1024]/90 hover:bg-[#131b3a] border border-blue-500/30 text-slate-200 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Languages className="w-4 h-4 text-[#facc15]" />
                <span>الترجمة الصوتية</span>
              </button>

              <button
                type="button"
                onClick={handleToggleMute}
                className="p-3.5 rounded-lg bg-[#0b1024]/90 hover:bg-[#131b3a] border border-blue-500/30 text-slate-200 transition-colors"
                aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
              >
                {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-[#facc15]" />}
              </button>
            </div>

            {/* Single flat control-hint line + High Score */}
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
              <span>الأسهم أو WASD للحركة</span>
              <span aria-hidden="true">·</span>
              <span>Space للإيقاف</span>
              <span aria-hidden="true">·</span>
              <span>Esc للقائمة</span>
              {hud.highScore > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#facc15] font-mono-num">
                    أعلى نتيجة: {hud.highScore}
                  </span>
                </>
              )}
            </div>
          </div>
        </main>
      )}

      {/* ACTIVE GAMEPLAY VIEW */}
      <div className={`${showTitle ? 'hidden' : 'flex'} flex-1 flex-col h-full w-full overflow-hidden`}>
        {/* Perimeter HUD Bar (Outside Canvas, Zero Occlusion) */}
        <header className="w-full max-w-4xl mx-auto px-4 pt-3 pb-2 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-4 md:gap-6 text-xs md:text-sm">
            <div>
              <span className="text-slate-400 ml-1.5">النتيجة</span>
              <span className="font-mono-num font-bold text-[#facc15] text-base md:text-lg">
                {hud.score}
              </span>
            </div>
            <span className="text-slate-600" aria-hidden="true">/</span>
            <div>
              <span className="text-slate-400 ml-1.5">الأعلى</span>
              <span className="font-mono-num font-bold text-slate-200">
                {hud.highScore}
              </span>
            </div>
            <span className="text-slate-600 hidden sm:inline" aria-hidden="true">·</span>
            <div className="hidden sm:block">
              <span className="text-slate-400 ml-1.5">المرحلة</span>
              <span className="font-mono-num font-bold text-blue-400">{hud.level}</span>
            </div>
            {hud.frightenedRemaining > 0 && (
              <div className="hidden md:block text-cyan-300 font-mono-num font-bold">
                مطاردة {Math.ceil(hud.frightenedRemaining)}ث
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Lives */}
            <div className="flex items-center gap-1.5 ml-2" aria-label={`الأرواح المتبقية: ${hud.lives}`}>
              {Array.from({ length: Math.max(0, hud.lives) }).map((_, i) => (
                <PacManLifeIcon key={i} />
              ))}
            </div>

            <button
              type="button"
              onClick={() => openControlCustomizer(false)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0b1024] border border-white/15 text-slate-200 hover:bg-white/10 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              title="تخصيص أماكن الأسهم"
              aria-label="تخصيص أماكن الأسهم"
            >
              <Gamepad2 className="w-3.5 h-3.5 text-[#facc15]" />
              <span className="hidden sm:inline">أماكن الأسهم</span>
            </button>

            <button
              type="button"
              onClick={() => setTranslatorOpen(true)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                translator.status === 'active'
                  ? 'bg-emerald-950/60 border-emerald-400/50 text-emerald-200'
                  : 'bg-[#0b1024] border-white/15 text-slate-200 hover:bg-white/10'
              }`}
              aria-label="فتح الترجمة الصوتية"
            >
              <Languages className="w-3.5 h-3.5 text-[#facc15]" />
              <span className="hidden sm:inline">ترجمة</span>
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              className="p-2 rounded-lg bg-[#0b1024] border border-white/15 text-slate-200 hover:bg-white/10 transition-colors"
              aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
            >
              {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-[#facc15]" />}
            </button>

            <button
              type="button"
              onClick={() => engineRef.current?.togglePause()}
              className="p-2 rounded-lg bg-[#0b1024] border border-white/15 text-slate-200 hover:bg-white/10 transition-colors"
              aria-label={hud.state === 'PAUSED' ? 'استمرار' : 'إيقاف مؤقت'}
            >
              {hud.state === 'PAUSED' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Isolated Canvas Playfield Container (85%+ unobstructed) */}
        <div
          className="relative flex-1 w-full flex items-center justify-center px-3 pb-2 overflow-hidden touch-none"
          onTouchStart={(e) => {
            const touch = e.touches[0];
            if (touch) {
              touchStartRef.current = { x: touch.clientX, y: touch.clientY };
            }
          }}
          onTouchMove={(e) => {
            const start = touchStartRef.current;
            const touch = e.touches[0];
            if (!start || !touch) return;
            const dx = touch.clientX - start.x;
            const dy = touch.clientY - start.y;
            if (Math.hypot(dx, dy) >= 16) {
              if (Math.abs(dx) > Math.abs(dy)) {
                handleDirection(dx > 0 ? 'right' : 'left');
              } else {
                handleDirection(dy > 0 ? 'down' : 'up');
              }
              touchStartRef.current = { x: touch.clientX, y: touch.clientY };
            }
          }}
          onTouchEnd={() => {
            touchStartRef.current = null;
          }}
        >
          <canvas
            ref={canvasRef}
            className="rounded-xl border border-blue-500/30 shadow-[0_0_40px_rgba(37,99,235,0.16)] block"
          />
        </div>

        {/* Ergonomic On-Screen Arcade Controls: Customizable Split (left/right side choice) or Single-Hand Pad */}
        {controlPrefs.layoutMode === 'split' && (
          <div
            className="w-full max-w-2xl mx-auto px-4 pb-3 pt-1 flex items-center justify-between gap-4 shrink-0"
            dir="ltr"
          >
            {controlPrefs.splitOrder === 'lr_left_ud_right' ? (
              <>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleDirection('left');
                    }}
                    className="w-14 h-14 rounded-xl bg-[#0b1024] border border-blue-500/35 flex items-center justify-center active:bg-blue-600/40 active:scale-95 transition-transform touch-manipulation"
                    aria-label="يسار"
                  >
                    <ChevronLeft className="w-7 h-7 text-[#facc15]" />
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleDirection('right');
                    }}
                    className="w-14 h-14 rounded-xl bg-[#0b1024] border border-blue-500/35 flex items-center justify-center active:bg-blue-600/40 active:scale-95 transition-transform touch-manipulation"
                    aria-label="يمين"
                  >
                    <ChevronRight className="w-7 h-7 text-[#facc15]" />
                  </button>
                </div>

                <div className="hidden sm:block text-[11px] text-slate-400 text-center">
                  اسحب بإصبع واحد على الشاشة أو استخدم الأزرار بكلتا اليدين
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleDirection('up');
                    }}
                    className="w-14 h-14 rounded-xl bg-[#0b1024] border border-blue-500/35 flex items-center justify-center active:bg-blue-600/40 active:scale-95 transition-transform touch-manipulation"
                    aria-label="أعلى"
                  >
                    <ChevronUp className="w-7 h-7 text-[#facc15]" />
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleDirection('down');
                    }}
                    className="w-14 h-14 rounded-xl bg-[#0b1024] border border-blue-500/35 flex items-center justify-center active:bg-blue-600/40 active:scale-95 transition-transform touch-manipulation"
                    aria-label="أسفل"
                  >
                    <ChevronDown className="w-7 h-7 text-[#facc15]" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleDirection('up');
                    }}
                    className="w-14 h-14 rounded-xl bg-[#0b1024] border border-blue-500/35 flex items-center justify-center active:bg-blue-600/40 active:scale-95 transition-transform touch-manipulation"
                    aria-label="أعلى"
                  >
                    <ChevronUp className="w-7 h-7 text-[#facc15]" />
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleDirection('down');
                    }}
                    className="w-14 h-14 rounded-xl bg-[#0b1024] border border-blue-500/35 flex items-center justify-center active:bg-blue-600/40 active:scale-95 transition-transform touch-manipulation"
                    aria-label="أسفل"
                  >
                    <ChevronDown className="w-7 h-7 text-[#facc15]" />
                  </button>
                </div>

                <div className="hidden sm:block text-[11px] text-slate-400 text-center">
                  اسحب بإصبع واحد على الشاشة أو استخدم الأزرار بكلتا اليدين
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleDirection('left');
                    }}
                    className="w-14 h-14 rounded-xl bg-[#0b1024] border border-blue-500/35 flex items-center justify-center active:bg-blue-600/40 active:scale-95 transition-transform touch-manipulation"
                    aria-label="يسار"
                  >
                    <ChevronLeft className="w-7 h-7 text-[#facc15]" />
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleDirection('right');
                    }}
                    className="w-14 h-14 rounded-xl bg-[#0b1024] border border-blue-500/35 flex items-center justify-center active:bg-blue-600/40 active:scale-95 transition-transform touch-manipulation"
                    aria-label="يمين"
                  >
                    <ChevronRight className="w-7 h-7 text-[#facc15]" />
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {controlPrefs.layoutMode === 'single' && (
          <div
            className={`w-full max-w-2xl mx-auto pb-3 pt-1 px-4 flex shrink-0 ${
              controlPrefs.singleSide === 'left'
                ? 'justify-start'
                : controlPrefs.singleSide === 'right'
                  ? 'justify-end'
                  : 'justify-center'
            }`}
            dir="ltr"
          >
            <div className="grid grid-cols-3 gap-1.5 w-[176px]">
              <div />
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleDirection('up');
                }}
                className="h-12 rounded-xl bg-[#0b1024] border border-blue-500/35 flex items-center justify-center active:bg-blue-600/40 touch-manipulation"
                aria-label="أعلى"
              >
                <ChevronUp className="w-6 h-6 text-[#facc15]" />
              </button>
              <div />
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleDirection('left');
                }}
                className="h-12 rounded-xl bg-[#0b1024] border border-blue-500/35 flex items-center justify-center active:bg-blue-600/40 touch-manipulation"
                aria-label="يسار"
              >
                <ChevronLeft className="w-6 h-6 text-[#facc15]" />
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleDirection('down');
                }}
                className="h-12 rounded-xl bg-[#0b1024] border border-blue-500/35 flex items-center justify-center active:bg-blue-600/40 touch-manipulation"
                aria-label="أسفل"
              >
                <ChevronDown className="w-6 h-6 text-[#facc15]" />
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleDirection('right');
                }}
                className="h-12 rounded-xl bg-[#0b1024] border border-blue-500/35 flex items-center justify-center active:bg-blue-600/40 touch-manipulation"
                aria-label="يمين"
              >
                <ChevronRight className="w-6 h-6 text-[#facc15]" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* PAUSE MODAL */}
      {hud.state === 'PAUSED' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#05060b]/80 p-4">
          <div className="w-full max-w-sm rounded-xl bg-[#0b1024] border border-blue-500/30 p-6 text-center space-y-5 shadow-2xl">
            <h2 className="text-2xl font-extrabold text-[#facc15]">اللعبة متوقفة</h2>
            <p className="text-sm text-slate-300 font-mono-num">
              النتيجة الحالية: {hud.score} · المرحلة: {hud.level}
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="w-full py-3 rounded-lg bg-[#facc15] hover:bg-[#fde047] text-[#05060b] font-bold text-sm transition-colors"
              >
                متابعة اللعب
              </button>
              <button
                type="button"
                onClick={handleStartGame}
                className="w-full py-3 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold text-sm transition-colors"
              >
                إعادة المرحلة من البداية
              </button>
              <button
                type="button"
                onClick={() => openControlCustomizer(false)}
                className="w-full py-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 text-sm font-semibold transition-colors"
              >
                تخصيص أماكن الأسهم
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="w-full py-2.5 rounded-lg text-slate-300 hover:text-white text-sm transition-colors"
              >
                العودة للشاشة الرئيسية
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER MODAL */}
      {hud.state === 'GAME_OVER' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#05060b]/85 p-4">
          <div className="w-full max-w-sm rounded-xl bg-[#0b1024] border border-red-500/35 p-6 text-center space-y-5 shadow-2xl">
            <h2 className="text-2xl font-extrabold text-red-400">انتهت اللعبة</h2>
            <div className="space-y-1.5 text-sm">
              <div className="text-slate-300">
                النتيجة النهائية:{' '}
                <span className="font-mono-num font-bold text-[#facc15] text-lg">{hud.score}</span>
              </div>
              <div className="text-slate-400">
                أعلى نتيجة: <span className="font-mono-num font-bold text-white">{hud.highScore}</span>
              </div>
              <div className="text-slate-400">
                المرحلة التي وصلت إليها: <span className="font-mono-num font-bold text-blue-400">{hud.level}</span>
              </div>
            </div>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleStartGame}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-[#facc15] hover:bg-[#fde047] text-[#05060b] font-bold text-sm transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>العب مجدداً</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="w-full py-2.5 rounded-lg text-slate-300 hover:text-white text-sm transition-colors"
              >
                الشاشة الرئيسية
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONTROL SETUP MODAL */}
      <ControlSetupModal
        open={controlModalOpen}
        pendingStart={pendingStartAfterSetup}
        value={controlPrefs}
        onChange={setControlPrefs}
        onConfirm={handleConfirmControls}
        onClose={() => {
          setControlModalOpen(false);
          setPendingStartAfterSetup(false);
        }}
      />

      {/* LIVE TRANSLATOR DRAWER */}
      <LiveTranslatorDrawer
        open={translatorOpen}
        onClose={() => setTranslatorOpen(false)}
        status={translator.status}
        error={translator.error}
        targetLang={translator.targetLang}
        onTargetLangChange={translator.setTargetLang}
        voice={translator.voice}
        onVoiceChange={translator.setVoice}
        transcripts={translator.transcripts}
        onStart={translator.start}
        onStop={translator.stop}
        onClear={translator.clearTranscripts}
      />
    </div>
  );
}
