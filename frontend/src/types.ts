export type Platform = "NES" | "SNES" | "N64" | "ATARI2600" | "GAMEBOY" | "UNKNOWN";

export interface GameRecord {
  game_id: string;
  user_id: string;
  title: string;
  filename: string;
  platform: Platform;
  s3_key: string;
  save_state_key?: string;
  status: "PROCESSING" | "READY";
  sha256: string | null;
  size_bytes: number | null;
  header_info: Record<string, unknown>;
  play_time_seconds: number;
  high_score: number;
  recent_scores: Array<{
    score: number;
    note: string;
    recorded_at: string;
  }>;
  has_save_state: boolean;
  save_state_updated_at: string | null;
  last_played_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlayUrlsResponse {
  game: GameRecord;
  rom_url: string;
  save_state_url: string | null;
}
