import { AccountInfo } from "@azure/msal-browser";
import { Gamepad2, LogOut, Plus, RefreshCw } from "lucide-react";

interface HudVisorTopbarProps {
  account: AccountInfo | null;
  gameCount: number;
  loadingGames: boolean;
  onRefresh: () => void;
  onOpenUpload: () => void;
  onSignOut: () => void;
}

export function HudVisorTopbar({
  account,
  gameCount,
  loadingGames,
  onRefresh,
  onOpenUpload,
  onSignOut,
}: HudVisorTopbarProps) {
  return (
    <header className="relative h-28 w-full shrink-0 select-none overflow-hidden">
      {/* Biomon-inspired Curved HUD Visor SVG */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 1440 112"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="arcadeVisorBezel" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#161d2e" />
            <stop offset="25%" stopColor="#1e273d" />
            <stop offset="50%" stopColor="#26314d" />
            <stop offset="75%" stopColor="#1e273d" />
            <stop offset="100%" stopColor="#161d2e" />
          </linearGradient>

          <linearGradient id="arcadeLeftWing" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#111726" stopOpacity="0.92" />
            <stop offset="65%" stopColor="#171f33" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#1d263d" stopOpacity="0.98" />
          </linearGradient>

          <linearGradient id="arcadeRightWing" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1d263d" stopOpacity="0.98" />
            <stop offset="35%" stopColor="#171f33" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#111726" stopOpacity="0.92" />
          </linearGradient>

          <linearGradient id="arcadeUnderShadow" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.22" />
            <stop offset="45%" stopColor="#0f172a" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#0b0f1a" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Soft under-visor shadow */}
        <path
          d="M 0,68 Q 300,66 560,78 L 720,108 L 880,78 Q 1140,66 1440,68 L 1440,112 L 0,112 Z"
          fill="url(#arcadeUnderShadow)"
        />

        {/* Left wing ribbon */}
        <path
          d="M 0,0 L 580,0 L 555,70 Q 300,60 0,62 Z"
          fill="url(#arcadeLeftWing)"
        />

        {/* Right wing ribbon */}
        <path
          d="M 860,0 L 1440,0 L 1440,62 Q 1140,60 885,70 Z"
          fill="url(#arcadeRightWing)"
        />

        {/* Wide Center V-cradle bezel */}
        <path
          d="M 525,0 L 915,0 L 882,72 L 720,98 L 558,72 Z"
          fill="url(#arcadeVisorBezel)"
        />

        {/* Crisp metallic hairline strokes */}
        <path
          d="M 0,62 Q 300,60 558,72 L 720,98 L 882,72 Q 1140,60 1440,62"
          fill="none"
          stroke="rgba(148, 163, 184, 0.34)"
          strokeWidth="1.25"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d="M 558,72 L 720,98 L 882,72"
          fill="none"
          stroke="rgba(129, 140, 248, 0.65)"
          strokeWidth="1.6"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      {/* Symmetric Wing Controls */}
      <div className="relative z-10 mx-auto flex h-full max-w-[1440px] items-start justify-between px-6 pt-3.5">
        {/* Left Wing: Vault Status & Refresh */}
        <div className="flex w-1/3 items-center gap-3 pt-0.5">
          {account ? (
            <>
              <div className="flex items-center gap-2 rounded-full border border-slate-700/60 bg-slate-900/80 px-4 py-1.5 text-xs font-medium tracking-wide text-slate-200 backdrop-blur">
                <span className="h-2 w-2 rounded-full bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.8)]" />
                <span className="text-[11px] font-semibold tracking-widest uppercase">
                  {gameCount} {gameCount === 1 ? "GAME" : "GAMES"}
                </span>
              </div>
              <button
                type="button"
                onClick={onRefresh}
                title="Refresh library"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700/60 bg-slate-900/80 text-slate-300 transition hover:border-indigo-400/50 hover:text-white"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingGames ? "animate-spin" : ""}`} />
              </button>
            </>
          ) : (
            <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400">
              AWS S3 + GCP
            </span>
          )}
        </div>

        {/* Center Cradle: Emblem & Title */}
        <div className="flex w-1/3 flex-col items-center justify-center pt-1 text-center">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-400/40 bg-indigo-500/20 text-indigo-300 shadow-[0_0_22px_rgba(99,102,241,0.35)]">
            <Gamepad2 className="h-4 w-4" />
          </div>
          <span className="mt-1.5 whitespace-nowrap text-[11px] font-bold tracking-[0.26em] text-slate-100 uppercase">
            Cloud Retro Arcade
          </span>
        </div>

        {/* Right Wing: Upload, Entra User & Sign Out */}
        <div className="flex w-1/3 items-center justify-end gap-2.5 pt-0.5">
          {account ? (
            <>
              <button
                type="button"
                onClick={onOpenUpload}
                className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500 px-4 py-1.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:bg-indigo-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Upload ROM
              </button>
              <div className="hidden items-center gap-2 rounded-full border border-slate-700/60 bg-slate-900/80 px-3.5 py-1.5 text-xs text-slate-200 backdrop-blur lg:flex">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                <span className="max-w-[150px] truncate">{account.name || account.username}</span>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700/60 bg-slate-900/80 text-slate-300 transition hover:border-red-400/50 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400">
              ENTRA ID AUTH
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
