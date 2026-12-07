import { AccountInfo } from "@azure/msal-browser";
import { Gamepad2, LogIn } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { deleteGame, listGames } from "./api";
import { loginRequest, msalInstance } from "./authConfig";
import { CircularLibrary } from "./components/CircularLibrary";
import { EmulatorModal } from "./components/EmulatorModal";
import { HudVisorTopbar } from "./components/HudVisorTopbar";
import { UploadModal } from "./components/UploadModal";
import { GameRecord } from "./types";

export function App() {
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [games, setGames] = useState<GameRecord[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadingGames, setLoadingGames] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [playingGame, setPlayingGame] = useState<GameRecord | null>(null);

  useEffect(() => {
    msalInstance.initialize().then(() => {
      const existing = msalInstance.getAllAccounts()[0] ?? null;
      setAccount(existing);
      setAuthReady(true);
    });
  }, []);

  const refreshGames = useCallback(async () => {
    if (!account) return;
    setLoadingGames(true);
    setError(null);
    try {
      const items = await listGames();
      setGames(items);
      setActiveIndex((prev) => (items.length === 0 ? 0 : Math.min(prev, items.length - 1)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load games");
    } finally {
      setLoadingGames(false);
    }
  }, [account]);

  useEffect(() => {
    if (account) {
      refreshGames();
    }
  }, [account, refreshGames]);

  // Poll while any ROM is still PROCESSING in AWS Lambda
  useEffect(() => {
    if (!account || !games.some((g) => g.status === "PROCESSING")) return;
    const id = window.setInterval(() => {
      listGames()
        .then((items) => setGames(items))
        .catch(() => {});
    }, 3000);
    return () => window.clearInterval(id);
  }, [account, games]);

  const handleSignIn = async () => {
    try {
      const res = await msalInstance.loginPopup(loginRequest);
      setAccount(res.account);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Microsoft sign-in failed");
    }
  };

  const handleSignOut = async () => {
    await msalInstance.logoutPopup();
    setAccount(null);
    setGames([]);
  };

  const handleDelete = async (game: GameRecord) => {
    if (!window.confirm(`Delete "${game.title}" and its cloud save state?`)) return;
    try {
      await deleteGame(game.game_id);
      setGames((prev) => {
        const next = prev.filter((g) => g.game_id !== game.game_id);
        setActiveIndex((idx) => (next.length === 0 ? 0 : Math.min(idx, next.length - 1)));
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete game");
    }
  };

  const handleGameUpdated = (updated: GameRecord) => {
    setGames((prev) => prev.map((g) => (g.game_id === updated.game_id ? updated : g)));
  };

  return (
    <div className="arcade-spatial-bg relative flex min-h-screen flex-col overflow-hidden text-zinc-100">
      <div className="arcade-spatial-floor" aria-hidden="true" />
      <div className="relative z-10 flex min-h-screen flex-col">
        <HudVisorTopbar
        account={account}
        gameCount={games.length}
        loadingGames={loadingGames}
        onRefresh={refreshGames}
        onOpenUpload={() => setShowUpload(true)}
        onSignOut={handleSignOut}
      />

      {error && (
        <div className="mx-auto mt-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Main Content */}
      {!authReady ? (
        <div className="flex flex-1 items-center justify-center text-sm text-zinc-500">
          Initializing Microsoft Entra ID...
        </div>
      ) : !account ? (
        <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/80 text-indigo-400 shadow-2xl">
            <Gamepad2 className="h-8 w-8" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Your Private Cloud Arcade
          </h1>
          <p className="mt-3 max-w-md text-sm text-zinc-400">
            Sign in with Microsoft Entra ID to browse your 3D cartridge shelf, store ROMs in
            Private AWS S3, verify headers via AWS Lambda, and sync saves on Google Cloud.
          </p>
          <button
            type="button"
            onClick={handleSignIn}
            className="mt-7 inline-flex items-center gap-2.5 rounded-xl bg-indigo-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:bg-indigo-400"
          >
            <LogIn className="h-4 w-4" />
            Sign in with Microsoft Entra ID
          </button>
        </main>
      ) : (
        <CircularLibrary
          games={games}
          activeIndex={activeIndex}
          onChangeIndex={setActiveIndex}
          onPlay={(g) => setPlayingGame(g)}
          onDelete={handleDelete}
        />
      )}

      {showUpload && (
        <UploadModal
          onClose={() => setShowUpload(false)}
          onUploaded={(newGame) => {
            setGames((prev) => [newGame, ...prev]);
            setActiveIndex(0);
          }}
        />
      )}

      {playingGame && (
        <EmulatorModal
          game={playingGame}
          onGameUpdated={handleGameUpdated}
          onClose={(updated) => {
            if (updated) handleGameUpdated(updated);
            setPlayingGame(null);
          }}
        />
      )}
      </div>
    </div>
  );
}

export default App;
