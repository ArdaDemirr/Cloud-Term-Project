import { msalInstance, loginRequest } from "./authConfig";
import { GameRecord, PlayUrlsResponse } from "./types";

const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:8080").replace(/\/$/, "");

async function getAccessToken(): Promise<string> {
  const accounts = msalInstance.getAllAccounts();
  if (accounts.length === 0) {
    throw new Error("Not authenticated");
  }
  try {
    const res = await msalInstance.acquireTokenSilent({
      ...loginRequest,
      account: accounts[0],
    });
    return res.accessToken;
  } catch {
    const res = await msalInstance.acquireTokenPopup({
      ...loginRequest,
      account: accounts[0],
    });
    return res.accessToken;
  }
}

async function authFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getAccessToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const msg = await res.text().catch(() => res.statusText);
    throw new Error(msg || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function listGames(): Promise<GameRecord[]> {
  const data = await authFetch<{ games: GameRecord[] }>("/api/games");
  return data.games;
}

export async function requestUploadUrl(payload: {
  title: string;
  filename: string;
}): Promise<{ game: GameRecord; upload_url: string }> {
  return authFetch("/api/games/upload-url", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function uploadBytesToPresignedUrl(
  presignedUrl: string,
  fileOrBlob: Blob
): Promise<void> {
  const res = await fetch(presignedUrl, {
    method: "PUT",
    headers: {
      "Content-Type": "application/octet-stream",
    },
    body: fileOrBlob,
  });
  if (!res.ok) {
    throw new Error(`Direct S3 upload failed (${res.status})`);
  }
}

export async function getPlayUrls(gameId: string): Promise<PlayUrlsResponse> {
  return authFetch(`/api/games/${gameId}/play-url`);
}

export async function requestSaveStateUploadUrl(
  gameId: string
): Promise<{ upload_url: string; game: GameRecord }> {
  return authFetch(`/api/games/${gameId}/save-state-url`, {
    method: "POST",
  });
}

export async function updateGameSession(
  gameId: string,
  payload: {
    play_time_delta_seconds: number;
    score?: number;
    note?: string;
  }
): Promise<GameRecord> {
  const data = await authFetch<{ game: GameRecord }>(`/api/games/${gameId}/session`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return data.game;
}

export async function deleteGame(gameId: string): Promise<void> {
  await authFetch(`/api/games/${gameId}`, { method: "DELETE" });
}
