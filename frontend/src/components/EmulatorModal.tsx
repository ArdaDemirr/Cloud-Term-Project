import {
  Clock,
  Cloud,
  CloudDownload,
  CloudUpload,
  Loader2,
  ShieldCheck,
  Trophy,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { trackEvent } from "../analytics";
import {
  getPlayUrls,
  requestSaveStateUploadUrl,
  updateGameSession,
  uploadBytesToPresignedUrl,
} from "../api";
import { BoxArtImage } from "../boxArt";
import { GameRecord, Platform } from "../types";

interface EmulatorModalProps {
  game: GameRecord;
  onClose: (updatedGame?: GameRecord) => void;
  onGameUpdated: (game: GameRecord) => void;
}

const PLATFORM_TO_CORE: Record<Platform, string> = {
  NES: "nes",
  SNES: "snes",
  N64: "n64",
  ATARI2600: "atari2600",
  GAMEBOY: "gba",
  UNKNOWN: "nes",
};

function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function buildDefaultControls(): Record<number, Record<number, { value: string; value2: string }>> {
  const controls: Record<number, Record<number, { value: string; value2: string }>> = {};
  for (let player = 0; player < 4; player += 1) {
    controls[player] = {};
    for (let idx = 0; idx < 30; idx += 1) {
      controls[player][idx] = { value: "", value2: "" };
    }
  }
  controls[0] = {
    ...controls[0],
    0: { value: "j", value2: "BUTTON_2" },
    1: { value: "u", value2: "BUTTON_4" },
    2: { value: "shift", value2: "SELECT" },
    3: { value: "enter", value2: "START" },
    4: { value: "w", value2: "DPAD_UP" },
    5: { value: "s", value2: "DPAD_DOWN" },
    6: { value: "a", value2: "DPAD_LEFT" },
    7: { value: "d", value2: "DPAD_RIGHT" },
    8: { value: "k", value2: "BUTTON_1" },
    9: { value: "i", value2: "BUTTON_3" },
    10: { value: "q", value2: "LEFT_TOP_SHOULDER" },
    11: { value: "e", value2: "RIGHT_TOP_SHOULDER" },
    24: { value: "1", value2: "" },
    25: { value: "2", value2: "" },
    26: { value: "3", value2: "" },
  };
  return controls;
}

function buildEmulatorSrcdoc(
  romUrl: string,
  core: string,
  gameTitle: string,
  filename: string
): string {
  const safeRom = JSON.stringify(romUrl);
  const safeCore = JSON.stringify(core);
  const safeTitle = JSON.stringify(gameTitle);
  const defaultControls = JSON.stringify(buildDefaultControls());
  const isPal = /\(E\)|\(Europe\)/i.test(filename);
  const defaultOptions: Record<string, string> = {};
  if (core === "nes" && isPal) {
    defaultOptions.fceumm_region = "PAL";
  }
  const safeOptions = JSON.stringify(defaultOptions);

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body, #game {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        background: #000;
        overflow: hidden;
      }
    </style>
  </head>
  <body>
    <div id="game"></div>
    <script>
      try {
        if (!localStorage.getItem("cra_controls_v3")) {
          Object.keys(localStorage).forEach(function (k) {
            var lower = k.toLowerCase();
            if (lower.endsWith("-settings") || lower.indexOf("control") !== -1 || lower.indexOf("ejs") !== -1) {
              localStorage.removeItem(k);
            }
          });
          localStorage.setItem("cra_controls_v3", "1");
        }
      } catch (e) {}
      window.EJS_player = "#game";
      window.EJS_core = ${safeCore};
      window.EJS_gameName = ${safeTitle};
      window.EJS_gameUrl = ${safeRom};
      window.EJS_pathtodata = "https://cdn.emulatorjs.org/stable/data/";
      window.EJS_startOnLoaded = true;
      window.EJS_color = "#6366f1";
      window.EJS_defaultControls = ${defaultControls};
      window.EJS_defaultOptions = ${safeOptions};
    </script>
    <script src="https://cdn.emulatorjs.org/stable/data/loader.js"></script>
  </body>
</html>`;
}

type KeyHighlight = {
  label: string;
  role?: "move" | "action" | "system";
  hint?: string;
  width?: string;
};

const KEYBOARD_ROWS: KeyHighlight[][] = [
  [
    { label: "Q", role: "system", hint: "L" },
    { label: "W", role: "move", hint: "UP" },
    { label: "E", role: "system", hint: "R" },
    { label: "R" },
    { label: "T" },
    { label: "Y" },
    { label: "U", role: "action", hint: "Y" },
    { label: "I", role: "action", hint: "X" },
    { label: "O" },
    { label: "P" },
  ],
  [
    { label: "A", role: "move", hint: "LEFT" },
    { label: "S", role: "move", hint: "DOWN" },
    { label: "D", role: "move", hint: "RIGHT" },
    { label: "F" },
    { label: "G" },
    { label: "H" },
    { label: "J", role: "action", hint: "B" },
    { label: "K", role: "action", hint: "A" },
    { label: "L" },
    { label: "Enter", role: "system", hint: "START", width: "flex-1" },
  ],
  [
    { label: "Shift", role: "system", hint: "SEL", width: "w-14" },
    { label: "Z" },
    { label: "X" },
    { label: "C" },
    { label: "V" },
    { label: "B" },
    { label: "N" },
    { label: "M" },
  ],
];

function MiniKeyboard({ platform }: { platform: Platform }) {
  return (
    <div className="rounded-xl border border-slate-800/90 bg-slate-950/75 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
          Keyboard Controls
        </span>
        <span className="text-[10px] font-medium text-indigo-300">{platform} Layout</span>
      </div>

      <div className="space-y-1.5 select-none">
        {KEYBOARD_ROWS.map((row, rIdx) => (
          <div key={rIdx} className="flex items-center gap-1">
            {row.map((k) => {
              const baseStyle =
                k.role === "move"
                  ? "border-indigo-400/60 bg-indigo-500/20 text-indigo-200 shadow-[0_0_8px_rgba(99,102,241,0.2)]"
                  : k.role === "action"
                    ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200 shadow-[0_0_8px_rgba(16,185,129,0.2)]"
                    : k.role === "system"
                      ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                      : "border-slate-800 bg-slate-900/90 text-slate-600";

              return (
                <div
                  key={k.label}
                  title={k.hint ? `${k.label}: ${k.hint}` : k.label}
                  className={`flex h-7 flex-col items-center justify-center rounded border text-[10px] font-semibold leading-none ${
                    k.width ? `${k.width} px-1.5` : "w-6"
                  } ${baseStyle}`}
                >
                  <span>{k.label}</span>
                  {k.hint && (
                    <span className="mt-0.5 text-[7px] font-bold uppercase opacity-75">
                      {k.hint}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-x-2 gap-y-1 border-t border-slate-800/80 pt-2 text-[10px] text-slate-400">
        <div>
          <span className="font-semibold text-indigo-300">W A S D</span> Move
        </div>
        <div>
          <span className="font-semibold text-emerald-300">J / K</span> B &amp; A
        </div>
        <div>
          <span className="font-semibold text-emerald-300">U / I</span> Y &amp; X
        </div>
        <div>
          <span className="font-semibold text-amber-300">Enter / Shift</span> Start / Sel
        </div>
      </div>
    </div>
  );
}

export function EmulatorModal({ game, onClose, onGameUpdated }: EmulatorModalProps) {
  const [romUrl, setRomUrl] = useState<string | null>(null);
  const [saveStateUrl, setSaveStateUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [scoreInput, setScoreInput] = useState("");
  const [busy, setBusy] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const syncedSecondsRef = useRef(0);
  const elapsedRef = useRef(0);
  const latestGameRef = useRef<GameRecord>(game);

  useEffect(() => {
    latestGameRef.current = game;
  }, [game]);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const res = await getPlayUrls(game.game_id);
        const romResp = await fetch(res.rom_url);
        if (!romResp.ok) {
          throw new Error(`Failed to fetch ROM (${romResp.status})`);
        }
        const romBuf = await romResp.arrayBuffer();
        const blob = new Blob([romBuf], { type: "application/octet-stream" });
        objectUrl = URL.createObjectURL(blob);

        if (!active) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        setRomUrl(objectUrl);
        setSaveStateUrl(res.save_state_url);
        trackEvent("launch_game", {
          game_id: game.game_id,
          platform: game.platform,
          title: game.title,
        });
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to fetch ROM data");
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [game.game_id, game.platform, game.title]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => {
        const next = prev + 1;
        elapsedRef.current = next;
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const srcdoc = useMemo(() => {
    if (!romUrl) return "";
    const core = PLATFORM_TO_CORE[game.platform] || "nes";
    return buildEmulatorSrcdoc(romUrl, core, game.title, game.filename);
  }, [romUrl, game.platform, game.title, game.filename]);

  const flushPlayTime = async () => {
    const delta = elapsedRef.current - syncedSecondsRef.current;
    if (delta <= 0) return latestGameRef.current;
    try {
      const updated = await updateGameSession(game.game_id, {
        play_time_delta_seconds: delta,
      });
      syncedSecondsRef.current = elapsedRef.current;
      latestGameRef.current = updated;
      onGameUpdated(updated);
      return updated;
    } catch {
      return latestGameRef.current;
    }
  };

  const handleClose = async () => {
    const updated = await flushPlayTime();
    onClose(updated);
  };

  const handleSaveToCloud = async () => {
    const win = iframeRef.current?.contentWindow as
      | (Window & { EJS_emulator?: { gameManager?: { getState: () => Uint8Array } } })
      | null;
    const gm = win?.EJS_emulator?.gameManager;
    if (!gm || typeof gm.getState !== "function") {
      setStatusMsg("Wait for the game to finish booting before saving.");
      return;
    }
    setBusy(true);
    setStatusMsg("Uploading save state to Private AWS S3...");
    try {
      const stateBytes = gm.getState();
      const blob = new Blob([new Uint8Array(stateBytes)], { type: "application/octet-stream" });
      const { upload_url, game: updated } = await requestSaveStateUploadUrl(game.game_id);
      await uploadBytesToPresignedUrl(upload_url, blob);
      latestGameRef.current = updated;
      onGameUpdated(updated);
      trackEvent("save_state", {
        game_id: game.game_id,
        platform: game.platform,
      });
      setStatusMsg("Save state synced to Private AWS S3!");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Cloud save failed");
    } finally {
      setBusy(false);
    }
  };

  const handleLoadFromCloud = async () => {
    if (!saveStateUrl) {
      setStatusMsg("No cloud save state exists for this game yet.");
      return;
    }
    const win = iframeRef.current?.contentWindow as
      | (Window & {
          EJS_emulator?: { gameManager?: { loadState: (data: Uint8Array) => void } };
        })
      | null;
    const gm = win?.EJS_emulator?.gameManager;
    if (!gm || typeof gm.loadState !== "function") {
      setStatusMsg("Wait for the game to finish booting before loading.");
      return;
    }
    setBusy(true);
    setStatusMsg("Downloading save state from AWS S3...");
    try {
      const resp = await fetch(saveStateUrl);
      if (!resp.ok) throw new Error("Failed to download cloud save");
      const buf = new Uint8Array(await resp.arrayBuffer());
      gm.loadState(buf);
      setStatusMsg("Cloud save state loaded!");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Load cloud save failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitScore = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number.parseInt(scoreInput, 10);
    if (Number.isNaN(numeric) || numeric < 0) return;

    setBusy(true);
    try {
      const delta = Math.max(0, elapsedRef.current - syncedSecondsRef.current);
      const updated = await updateGameSession(game.game_id, {
        play_time_delta_seconds: delta,
        score: numeric,
        note: "Recorded from session",
      });
      syncedSecondsRef.current = elapsedRef.current;
      latestGameRef.current = updated;
      onGameUpdated(updated);
      setScoreInput("");
      trackEvent("submit_score", {
        game_id: game.game_id,
        platform: game.platform,
        score: numeric,
      });
      setStatusMsg(`Score ${numeric.toLocaleString()} saved to Firestore!`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to save score");
    } finally {
      setBusy(false);
    }
  };

  const liveGame = latestGameRef.current;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-5 backdrop-blur-md">
      <div className="flex h-[88vh] w-full max-w-[1440px] gap-5">
        {/* Panel 1: Standalone Side Panel (Box Art + Info + Visual Keyboard) */}
        <aside className="hidden w-[340px] shrink-0 flex-col justify-between rounded-2xl border border-slate-700/50 bg-[#101420]/95 p-5 shadow-2xl md:flex">
          <div className="space-y-3.5">
            {/* Box Art Showcase Frame */}
            <div className="flex h-52 w-full items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#090c14] p-2 shadow-inner">
              <BoxArtImage
                game={game}
                className="h-full w-full rounded-lg object-contain"
                fallback={
                  <div className="flex h-full w-full flex-col justify-between rounded-lg bg-gradient-to-br from-slate-900 via-indigo-950/60 to-slate-950 p-4">
                    <span className="self-start rounded border border-indigo-400/30 bg-black/40 px-2 py-0.5 text-[10px] font-bold text-indigo-300 uppercase">
                      {game.platform}
                    </span>
                    <div className="text-lg font-extrabold text-white">{game.title}</div>
                    <div className="truncate text-[10px] text-slate-400 uppercase">
                      {game.filename}
                    </div>
                  </div>
                }
              />
            </div>

            {/* Title & Compact Stats */}
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-300">
                  {game.platform}
                </span>
                <span className="truncate text-[11px] text-slate-500">{game.filename}</span>
              </div>
              <h2 className="mt-1 truncate text-lg font-bold text-white">{game.title}</h2>

              <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg border border-slate-800/90 bg-slate-900/55 px-2.5 py-2">
                  <div className="flex items-center gap-1 text-[10px] text-slate-500 uppercase">
                    <Clock className="h-3 w-3 text-indigo-400" /> Total Time
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-200">
                    {formatDuration(liveGame.play_time_seconds + elapsedSeconds)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800/90 bg-slate-900/55 px-2.5 py-2">
                  <div className="flex items-center gap-1 text-[10px] text-slate-500 uppercase">
                    <Trophy className="h-3 w-3 text-amber-400" /> High Score
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-200">
                    {liveGame.high_score.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800/90 bg-slate-900/55 px-2.5 py-2">
                  <div className="flex items-center gap-1 text-[10px] text-slate-500 uppercase">
                    <Cloud className="h-3 w-3 text-sky-400" /> Cloud Save
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-200">
                    {liveGame.has_save_state ? "Synced" : "None"}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800/90 bg-slate-900/55 px-2.5 py-2">
                  <div className="flex items-center gap-1 text-[10px] text-slate-500 uppercase">
                    <ShieldCheck className="h-3 w-3 text-emerald-400" /> SHA-256
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-slate-300">
                    {game.sha256 ? `${game.sha256.slice(0, 8)}…` : "Verified"}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Visual Mini Keyboard */}
          <MiniKeyboard platform={game.platform} />
        </aside>

        {/* Panel 2: Standalone Game Screen Panel */}
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-700/50 bg-[#0d1018] shadow-2xl">
          {/* Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 px-5 py-3">
            <div className="flex items-center gap-3">
              <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-xs font-bold text-indigo-300 md:hidden">
                {game.platform}
              </span>
              <h3 className="text-sm font-bold text-white md:hidden">{game.title}</h3>
              <span className="flex items-center gap-1.5 text-xs text-slate-400">
                <Clock className="h-3.5 w-3.5 text-indigo-400" />
                Session: <strong className="text-slate-200">{formatDuration(elapsedSeconds)}</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy || loading}
                onClick={handleSaveToCloud}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-100 transition hover:border-indigo-400/50 hover:bg-slate-800 disabled:opacity-40"
              >
                <CloudUpload className="h-3.5 w-3.5 text-indigo-400" />
                Save to Cloud
              </button>
              <button
                type="button"
                disabled={busy || loading || !saveStateUrl}
                onClick={handleLoadFromCloud}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-100 transition hover:border-emerald-400/50 hover:bg-slate-800 disabled:opacity-40"
              >
                <CloudDownload className="h-3.5 w-3.5 text-emerald-400" />
                Load Cloud Save
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 transition hover:text-white"
                aria-label="Close emulator"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Emulator Canvas Area */}
          <div className="relative flex-1 bg-black">
            {loading && (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-slate-400">
                <Loader2 className="h-7 w-7 animate-spin text-indigo-400" />
                <span>Fetching ROM via Presigned S3 URL...</span>
              </div>
            )}
            {error && (
              <div className="flex h-full items-center justify-center p-6 text-sm text-red-400">
                {error}
              </div>
            )}
            {!loading && !error && srcdoc && (
              <iframe
                ref={iframeRef}
                title={game.title}
                srcDoc={srcdoc}
                className="h-full w-full border-0"
                allow="autoplay; fullscreen; gamepad"
              />
            )}
          </div>

          {/* Bottom Score & Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/90 bg-slate-950/85 px-5 py-2.5 text-xs">
            <div className="text-slate-400">
              {statusMsg ||
                "Controls: WASD to move, J / K for B & A, Enter for Start, Shift for Select."}
            </div>

            <form onSubmit={handleSubmitScore} className="flex items-center gap-2">
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              <input
                type="number"
                min={0}
                value={scoreInput}
                onChange={(e) => setScoreInput(e.target.value)}
                placeholder="Record score..."
                className="w-36 rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !scoreInput}
                className="rounded-md bg-indigo-500 px-3.5 py-1.5 font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-40"
              >
                Save Score
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
