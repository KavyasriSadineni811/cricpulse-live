import type { AskResponse, Ball, FanMessage, LeaderboardEntry, Match, User } from "./types";
import { ApiError, demoFallback } from "./types";

export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:4000").replace(/\/+$/, "");

export function websocketUrl(since: number): string {
  const url = new URL(API_URL);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/ws";
  url.search = new URLSearchParams({ matchId: "demo", since: String(since) }).toString();
  return url.toString();
}

const storage = {
  get<T>(key: string): T | null {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) as T : null;
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage may be unavailable or full; the in-memory UI remains usable.
    }
  },
};

const cacheKey = {
  match: "cricpulse.cache.match.demo",
  balls: "cricpulse.cache.balls.demo",
  chats: "cricpulse.cache.chats.demo",
  leaderboard: "cricpulse.cache.leaderboard.demo",
  pendingPredictions: "cricpulse.pending-predictions.v1",
};

export const cache = storage;

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { "content-type": "application/json", ...init?.headers },
    });
  } catch {
    throw new ApiError("The CricPulse server is unreachable. Check your connection and API URL.", 0);
  }
  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    throw new ApiError(typeof body.error === "string" ? body.error : "Request failed", response.status);
  }
  return body as T;
}

function authHeader(token: string): HeadersInit {
  return { authorization: `Bearer ${token}` };
}

export async function fetchMatch(): Promise<{ match: Match; online: boolean }> {
  try {
    const data = await requestJson<{ matches: Match[] }>("/api/matches");
    const match = data.matches.find((item) => item.id === "demo") ?? demoFallback;
    storage.set(cacheKey.match, match);
    return { match, online: true };
  } catch {
    return { match: storage.get<Match>(cacheKey.match) ?? demoFallback, online: false };
  }
}

export async function fetchBalls(since: number): Promise<{ balls: Ball[]; online: boolean }> {
  try {
    const data = await requestJson<{ balls: Ball[] }>(`/api/matches/demo/balls?since=${since}`);
    const cached = storage.get<Ball[]>(cacheKey.balls) ?? [];
    storage.set(cacheKey.balls, mergeBalls(cached, data.balls));
    return { balls: data.balls, online: true };
  } catch {
    const cached = storage.get<Ball[]>(cacheKey.balls) ?? [];
    return { balls: cached.filter((ball) => ball.seq > since), online: false };
  }
}

export function mergeBalls(current: Ball[], incoming: Ball[]): Ball[] {
  const bySequence = new Map(current.map((ball) => [ball.seq, ball]));
  for (const ball of incoming) bySequence.set(ball.seq, ball);
  return [...bySequence.values()].sort((left, right) => left.seq - right.seq);
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  const result = await requestJson<{ leaderboard: LeaderboardEntry[] }>("/api/matches/demo/leaderboard");
  storage.set(cacheKey.leaderboard, result.leaderboard);
  return result.leaderboard;
}

export function cachedLeaderboard(): LeaderboardEntry[] {
  return storage.get<LeaderboardEntry[]>(cacheKey.leaderboard) ?? [];
}

export function cachedMatch(): Match | null {
  return storage.get<Match>(cacheKey.match);
}

export function cachedBalls(): Ball[] {
  return storage.get<Ball[]>(cacheKey.balls) ?? [];
}

export function cachedChats(): FanMessage[] {
  return storage.get<FanMessage[]>(cacheKey.chats) ?? [];
}

export function saveChats(chats: FanMessage[]): void {
  storage.set(cacheKey.chats, chats.slice(-100));
}

export async function sendChat(token: string, message: string): Promise<FanMessage> {
  const result = await requestJson<{ message: FanMessage }>("/api/matches/demo/chat", {
    method: "POST",
    headers: authHeader(token),
    body: JSON.stringify({ message }),
  });
  return result.message;
}

export async function savePrediction(
  token: string,
  winner: string,
  totalRuns: number,
): Promise<void> {
  await requestJson("/api/matches/demo/predictions", {
    method: "POST",
    headers: authHeader(token),
    body: JSON.stringify({ winner, totalRuns }),
  });
}

export function queuePrediction(payload: { token: string; winner: string; totalRuns: number }): void {
  const pending = storage.get<typeof payload[]>(cacheKey.pendingPredictions) ?? [];
  pending.push(payload);
  storage.set(cacheKey.pendingPredictions, pending.slice(-20));
}

export async function syncPredictions(): Promise<void> {
  const pending = storage.get<Array<{ token: string; winner: string; totalRuns: number }>>(
    cacheKey.pendingPredictions,
  ) ?? [];
  const remaining = [];
  for (const item of pending) {
    try {
      await savePrediction(item.token, item.winner, item.totalRuns);
    } catch (error) {
      if (error instanceof ApiError && error.status !== 0) continue;
      remaining.push(item);
    }
  }
  storage.set(cacheKey.pendingPredictions, remaining);
}

export async function askMatch(question: string): Promise<AskResponse> {
  const result = await requestJson<AskResponse>("/api/matches/demo/ask", {
    method: "POST",
    body: JSON.stringify({ question }),
  });
  return result;
}

export async function authenticate(
  mode: "login" | "signup",
  values: { email: string; password: string; username?: string },
): Promise<{ token: string; user: User }> {
  return requestJson(`/api/auth/${mode === "login" ? "login" : "signup"}`, {
    method: "POST",
    body: JSON.stringify(values),
  });
}

export async function refreshLeaderboard(): Promise<LeaderboardEntry[]> {
  try {
    return await fetchLeaderboard();
  } catch {
    return cachedLeaderboard();
  }
}

export function saveMatch(match: Match): void {
  storage.set(cacheKey.match, match);
}

export function saveBalls(balls: Ball[]): void {
  storage.set(cacheKey.balls, balls.slice(-500));
}
