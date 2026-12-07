import { ChevronLeft, ChevronRight, Clock, Cloud, Play, ShieldCheck, Trash2, Trophy } from "lucide-react";
import { useEffect } from "react";
import { BoxArtImage } from "../boxArt";
import { GameRecord, Platform } from "../types";

interface CircularLibraryProps {
  games: GameRecord[];
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  onPlay: (game: GameRecord) => void;
  onDelete: (game: GameRecord) => void;
}

const PLATFORM_THEME: Record<
  Platform,
  {
    label: string;
    gradient: string;
    spine: string;
    accent: string;
    seal: string;
    boxAspect: string;
  }
> = {
  NES: {
    label: "NES",
    gradient: "from-zinc-900 via-neutral-800 to-red-950",
    spine: "bg-red-700",
    accent: "text-red-400 border-red-500/40",
    seal: "8-BIT ENTERTAINMENT SYSTEM",
    boxAspect: "w-56 h-80",
  },
  SNES: {
    label: "SNES",
    gradient: "from-slate-900 via-indigo-950 to-purple-950",
    spine: "bg-indigo-700",
    accent: "text-indigo-300 border-indigo-400/40",
    seal: "16-BIT SUPER SYSTEM",
    boxAspect: "w-64 h-64",
  },
  N64: {
    label: "N64",
    gradient: "from-zinc-900 via-emerald-950 to-sky-950",
    spine: "bg-emerald-700",
    accent: "text-emerald-300 border-emerald-400/40",
    seal: "64-BIT ULTRA EDITION",
    boxAspect: "w-64 h-64",
  },
  ATARI2600: {
    label: "ATARI 2600",
    gradient: "from-stone-900 via-amber-950 to-orange-950",
    spine: "bg-amber-700",
    accent: "text-amber-300 border-amber-400/40",
    seal: "VIDEO COMPUTER SYSTEM",
    boxAspect: "w-56 h-76",
  },
  GAMEBOY: {
    label: "GAME BOY",
    gradient: "from-slate-900 via-teal-950 to-cyan-950",
    spine: "bg-teal-700",
    accent: "text-teal-300 border-teal-400/40",
    seal: "PORTABLE CARTRIDGE",
    boxAspect: "w-60 h-60",
  },
  UNKNOWN: {
    label: "RETRO",
    gradient: "from-zinc-900 via-zinc-800 to-zinc-950",
    spine: "bg-zinc-600",
    accent: "text-zinc-300 border-zinc-500/40",
    seal: "CLOUD VAULT ROM",
    boxAspect: "w-56 h-76",
  },
};

function formatPlayTime(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatSize(bytes: number | null): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function circularDelta(index: number, active: number, length: number): number {
  let diff = index - active;
  if (diff > length / 2) diff -= length;
  if (diff < -length / 2) diff += length;
  return diff;
}

export function CircularLibrary({
  games,
  activeIndex,
  onChangeIndex,
  onPlay,
  onDelete,
}: CircularLibraryProps) {
  const total = games.length;

  useEffect(() => {
    if (total === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === "ArrowLeft") {
        onChangeIndex((activeIndex - 1 + total) % total);
      } else if (e.key === "ArrowRight") {
        onChangeIndex((activeIndex + 1) % total);
      } else if (e.key === "Enter") {
        const current = games[activeIndex];
        if (current && current.status === "READY") {
          onPlay(current);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, games, onChangeIndex, onPlay, total]);

  if (total === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="mb-5 flex h-24 w-20 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/70 shadow-2xl">
          <Play className="h-8 w-8 text-zinc-500" />
        </div>
        <h2 className="text-xl font-semibold tracking-tight text-zinc-100">
          Your cloud vault is empty
        </h2>
        <p className="mt-2 max-w-md text-sm text-zinc-400">
          Upload a ROM (<code className="text-zinc-300">.nes</code>,{" "}
          <code className="text-zinc-300">.smc</code>,{" "}
          <code className="text-zinc-300">.z64</code>,{" "}
          <code className="text-zinc-300">.a26</code>) to Private AWS S3. AWS Lambda will verify
          the header and place your 3D game box here.
        </p>
      </div>
    );
  }

  const activeGame = games[activeIndex] ?? games[0];
  const activeTheme = PLATFORM_THEME[activeGame.platform] ?? PLATFORM_THEME.UNKNOWN;

  const stepPrev = () => onChangeIndex((activeIndex - 1 + total) % total);
  const stepNext = () => onChangeIndex((activeIndex + 1) % total);

  return (
    <div className="flex flex-1 flex-col items-center justify-center overflow-hidden px-4 pb-8 pt-1">
      {/* 3D Circular Stage */}
      <div className="perspective-stage relative flex h-[400px] w-full max-w-6xl items-center justify-center select-none">
        {total > 1 && (
          <>
            <button
              type="button"
              onClick={stepPrev}
              aria-label="Previous game"
              className="absolute left-3 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900/80 text-zinc-300 backdrop-blur transition hover:border-zinc-600 hover:bg-zinc-800 hover:text-white md:left-8"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={stepNext}
              aria-label="Next game"
              className="absolute right-3 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900/80 text-zinc-300 backdrop-blur transition hover:border-zinc-600 hover:bg-zinc-800 hover:text-white md:right-8"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}

        {games.map((game, idx) => {
          const delta = circularDelta(idx, activeIndex, total);
          const absDelta = Math.abs(delta);
          const isCenter = delta === 0;
          const visible = absDelta <= 3;

          if (!visible) return null;

          const theme = PLATFORM_THEME[game.platform] ?? PLATFORM_THEME.UNKNOWN;
          const translateX = delta * 240;
          const translateZ = isCenter ? 75 : -absDelta * 130;
          const rotateY = isCenter ? -10 : delta < 0 ? 34 : -34;
          const scale = isCenter ? 1.07 : Math.max(0.68, 0.9 - absDelta * 0.11);
          const opacity = isCenter ? 1 : Math.max(0.28, 0.85 - absDelta * 0.22);
          const zIndex = 30 - absDelta * 5;
          const isReady = game.status === "READY";

          return (
            <div
              key={game.game_id}
              style={{
                transform: `translateX(${translateX}px) translateZ(${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`,
                opacity,
                zIndex,
              }}
              className="preserve-3d absolute flex flex-col items-center transition-all duration-500 ease-out"
            >
              <div className={isCenter ? "animate-float-box" : ""}>
                <button
                  type="button"
                  onClick={() => {
                    if (isCenter) {
                      if (isReady) onPlay(game);
                    } else {
                      onChangeIndex(idx);
                    }
                  }}
                  className={`preserve-3d group relative cursor-pointer text-left focus:outline-none ${theme.boxAspect}`}
                  title={
                    isCenter
                      ? isReady
                        ? `Launch ${game.title}`
                        : "Processing ROM in AWS Lambda..."
                      : `Focus ${game.title}`
                  }
                >
                  {/* 3D Left Spine */}
                  <div
                    className={`absolute inset-y-0 left-0 w-7 origin-left rounded-l-sm border-y border-l border-white/15 ${theme.spine} brightness-75`}
                    style={{ transform: "rotateY(-84deg) translateX(-28px)" }}
                  >
                    <div className="flex h-full items-center justify-center">
                      <span className="rotate-90 whitespace-nowrap text-[9px] font-bold tracking-[0.22em] text-white/75 uppercase">
                        {theme.label}
                      </span>
                    </div>
                  </div>

                  {/* 3D Box Front Cover */}
                  <div
                    className={`relative flex h-full w-full flex-col justify-between overflow-hidden rounded-md border border-white/20 bg-gradient-to-br ${theme.gradient} shadow-[0_28px_50px_-14px_rgba(0,0,0,0.9)] transition-transform duration-300 group-hover:brightness-110`}
                  >
                    {/* Full-bleed Box Art (with gradient fallback) */}
                    <BoxArtImage
                      game={game}
                      className="absolute inset-0 h-full w-full object-cover"
                      fallback={
                        <div className="flex h-full w-full flex-col justify-center p-5">
                          <div className="mb-2 h-0.5 w-10 bg-white/30" />
                          <h3 className="line-clamp-3 text-xl font-extrabold leading-tight tracking-tight text-white drop-shadow">
                            {game.title}
                          </h3>
                          <p className="mt-2 truncate text-[11px] font-medium text-white/55">
                            {game.filename}
                          </p>
                        </div>
                      }
                    />

                    {/* Realistic Plastic Sheen + Spine Crease */}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-black/25 via-white/[0.05] to-white/[0.16]" />
                    <div className="pointer-events-none absolute inset-y-0 left-0 w-3.5 bg-gradient-to-r from-black/55 to-transparent" />

                    {/* Top Cartridge Strip */}
                    <div className="relative z-10 flex items-center justify-between p-3">
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-bold tracking-widest uppercase backdrop-blur-md ${theme.accent} bg-black/65`}
                      >
                        {theme.label}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase backdrop-blur-md ${
                          isReady
                            ? "bg-emerald-950/80 text-emerald-300 border border-emerald-500/30"
                            : "animate-pulse bg-amber-950/80 text-amber-300 border border-amber-500/30"
                        }`}
                      >
                        {isReady ? "READY" : "LAMBDA..."}
                      </span>
                    </div>

                    {/* Bottom Official Seal Strip */}
                    <div className="relative z-10 mt-auto flex items-center justify-between bg-gradient-to-t from-black/85 via-black/45 to-transparent px-3 pb-3 pt-6 text-[9px] font-semibold tracking-widest text-white/75 uppercase">
                      <span className="truncate pr-2">{theme.seal}</span>
                      {isCenter && isReady && (
                        <span className="flex shrink-0 items-center gap-1 rounded bg-indigo-500/90 px-2.5 py-1 text-[10px] font-bold text-white shadow">
                          <Play className="h-2.5 w-2.5 fill-current" /> PLAY
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              </div>

              {/* Floating Floor Shadow */}
              {isCenter && (
                <div className="animate-float-shadow mt-5 h-4 w-52 rounded-full bg-black/80 blur-md" />
              )}
            </div>
          );
        })}
      </div>

      {/* Larger Centered Active Game Metadata & Stats Card */}
      <div className="mt-3 w-full max-w-4xl rounded-2xl border border-zinc-800/90 bg-zinc-900/65 px-8 py-6 shadow-2xl backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-extrabold tracking-tight text-white">
                {activeGame.title}
              </h1>
              <span
                className={`rounded-md border px-2.5 py-0.5 text-xs font-bold uppercase ${activeTheme.accent} bg-black/30`}
              >
                {activeTheme.label}
              </span>
            </div>
            <p className="mt-1 text-sm text-zinc-400">
              {activeGame.status === "READY"
                ? "Click the floating box above (or press Enter) to launch in browser."
                : "AWS Lambda is verifying ROM header & SHA-256 checksum..."}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={activeGame.status !== "READY"}
              onClick={() => onPlay(activeGame)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Play className="h-4 w-4 fill-current" />
              Play Now
            </button>
            <button
              type="button"
              onClick={() => onDelete(activeGame)}
              title="Delete ROM & Save State"
              className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-2.5 text-zinc-400 transition hover:border-red-500/40 hover:text-red-400"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-zinc-800/80 pt-5 sm:grid-cols-4">
          <div className="flex items-center gap-3 rounded-xl border border-zinc-800/60 bg-zinc-950/40 px-4 py-3 text-zinc-300">
            <Clock className="h-5 w-5 shrink-0 text-indigo-400" />
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Play Time
              </div>
              <div className="text-base font-bold text-white">
                {formatPlayTime(activeGame.play_time_seconds)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-zinc-800/60 bg-zinc-950/40 px-4 py-3 text-zinc-300">
            <Cloud className="h-5 w-5 shrink-0 text-sky-400" />
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Cloud Save
              </div>
              <div className="text-base font-bold text-white">
                {activeGame.has_save_state ? "Saved in S3" : "None yet"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-zinc-800/60 bg-zinc-950/40 px-4 py-3 text-zinc-300">
            <Trophy className="h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                High Score
              </div>
              <div className="text-base font-bold text-white">
                {activeGame.high_score.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-zinc-800/60 bg-zinc-950/40 px-4 py-3 text-zinc-300">
            <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" />
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                SHA-256 ({formatSize(activeGame.size_bytes)})
              </div>
              <div className="truncate font-mono text-sm font-semibold text-zinc-200">
                {activeGame.sha256 ? `${activeGame.sha256.slice(0, 12)}…` : "Pending"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Circular Dot Indicator */}
      {total > 1 && (
        <div className="mt-4 flex items-center gap-2">
          {games.map((g, i) => (
            <button
              key={g.game_id}
              type="button"
              onClick={() => onChangeIndex(i)}
              aria-label={`Select ${g.title}`}
              className={`h-2 rounded-full transition-all ${
                i === activeIndex ? "w-6 bg-indigo-400" : "w-2 bg-zinc-700 hover:bg-zinc-500"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
