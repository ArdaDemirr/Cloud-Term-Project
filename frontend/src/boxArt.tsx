import { ReactNode, useEffect, useMemo, useState } from "react";
import { GameRecord, Platform } from "./types";

const PLATFORM_SYSTEM_MAP: Record<Platform, string[]> = {
  NES: ["Nintendo_-_Nintendo_Entertainment_System"],
  SNES: ["Nintendo_-_Super_Nintendo_Entertainment_System"],
  N64: ["Nintendo_-_Nintendo_64"],
  ATARI2600: ["Atari_-_2600"],
  GAMEBOY: ["Nintendo_-_Game_Boy_Advance", "Nintendo_-_Game_Boy", "Nintendo_-_Game_Boy_Color"],
  UNKNOWN: ["Nintendo_-_Nintendo_Entertainment_System"],
};

function cleanBaseName(raw: string): string {
  return raw
    .replace(/\.[^.]+$/, "")
    .replace(/_s\b/gi, "'s")
    .replace(/_/g, " ")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function expandRegionTags(name: string): string[] {
  const results = new Set<string>();
  const regionMap: Array<[RegExp, string]> = [
    [/\(U\)/gi, "(USA)"],
    [/\(E\)/gi, "(Europe)"],
    [/\(J\)/gi, "(Japan)"],
    [/\(JU\)/gi, "(Japan, USA)"],
    [/\(UE\)/gi, "(USA, Europe)"],
    [/\(W\)/gi, "(World)"],
  ];

  let expanded = name;
  for (const [pattern, replacement] of regionMap) {
    expanded = expanded.replace(pattern, replacement);
  }
  results.add(expanded.trim());

  const stripped = name.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  const baseVariants = [stripped];
  if (/\bBros\b(?!\.)/i.test(stripped)) {
    baseVariants.push(stripped.replace(/\bBros\b(?!\.)/gi, "Bros."));
  }

  for (const base of baseVariants) {
    if (!base) continue;
    for (const region of ["(USA)", "(World)", "(Europe)", "(USA, Europe)", "(Japan)", "(Japan, USA)"]) {
      results.add(`${base} ${region}`);
    }
    results.add(base);
  }

  return Array.from(results);
}

export function getBoxArtCandidates(game: GameRecord): string[] {
  const systems = PLATFORM_SYSTEM_MAP[game.platform] ?? PLATFORM_SYSTEM_MAP.UNKNOWN;
  const rawNames = [cleanBaseName(game.title), cleanBaseName(game.filename)].filter(Boolean);

  const candidates = new Set<string>();
  for (const system of systems) {
    for (const rawName of rawNames) {
      for (const variant of expandRegionTags(rawName)) {
        const encodedFile = encodeURIComponent(`${variant}.png`);
        candidates.add(
          `https://raw.githubusercontent.com/libretro-thumbnails/${system}/master/Named_Boxarts/${encodedFile}`
        );
      }
    }
  }
  return Array.from(candidates);
}

interface BoxArtImageProps {
  game: GameRecord;
  className?: string;
  fallback: ReactNode;
}

export function BoxArtImage({ game, className = "", fallback }: BoxArtImageProps) {
  const candidates = useMemo(() => getBoxArtCandidates(game), [game]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [game.game_id, game.title, game.filename]);

  if (index >= candidates.length) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={candidates[index]}
      alt={`${game.title} box art`}
      className={className}
      loading="lazy"
      draggable={false}
      onError={() => setIndex((prev) => prev + 1)}
    />
  );
}
