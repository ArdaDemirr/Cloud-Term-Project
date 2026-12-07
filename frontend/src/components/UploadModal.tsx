import { Loader2, Upload, X } from "lucide-react";
import { useState } from "react";
import { trackEvent } from "../analytics";
import { requestUploadUrl, uploadBytesToPresignedUrl } from "../api";
import { GameRecord } from "../types";

interface UploadModalProps {
  onClose: () => void;
  onUploaded: (game: GameRecord) => void;
}

const SUPPORTED_EXT = [".nes", ".smc", ".sfc", ".z64", ".n64", ".v64", ".a26", ".gb", ".gbc", ".gba"];

function stripExtensionAndRegion(filename: string): string {
  return filename.replace(/\.[^.]+$/, "").replace(/\s*[\[(][^\])]*[\])]/g, "").trim();
}

export function UploadModal({ onClose, onUploaded }: UploadModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (selected: File | null) => {
    setError(null);
    setFile(selected);
    if (selected && !title) {
      setTitle(stripExtensionAndRegion(selected.name));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !title.trim()) return;

    const lower = file.name.toLowerCase();
    if (!SUPPORTED_EXT.some((ext) => lower.endsWith(ext))) {
      setError(`Supported extensions: ${SUPPORTED_EXT.join(", ")}`);
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const { game, upload_url } = await requestUploadUrl({
        title: title.trim(),
        filename: file.name,
      });
      await uploadBytesToPresignedUrl(upload_url, file);
      trackEvent("upload_rom", {
        game_id: game.game_id,
        platform: game.platform,
        filename: file.name,
      });
      onUploaded(game);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#11141d] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Upload ROM to Vault</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-1 text-xs text-zinc-400">
          Your ROM goes straight to Private AWS S3 via Presigned URL, then AWS Lambda verifies its
          header & SHA-256 checksum.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">ROM File</label>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-700 bg-zinc-900/60 px-4 py-6 text-center transition hover:border-indigo-400">
              <Upload className="mb-2 h-6 w-6 text-indigo-400" />
              <span className="text-xs font-medium text-zinc-200">
                {file ? file.name : "Choose .nes, .smc, .sfc, .z64, .a26, .gba"}
              </span>
              <input
                type="file"
                accept={SUPPORTED_EXT.join(",")}
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">Game Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Super Mario Bros"
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white placeholder-zinc-600 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-800 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!file || !title.trim() || uploading}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-40"
            >
              {uploading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {uploading ? "Uploading to S3..." : "Upload ROM"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
