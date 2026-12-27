export interface Match {
  id: string;
  homeTeam: string;
  homeCode: string;
  awayTeam: string;
  awayCode: string;
  status: "in_progress" | "completed";
  innings: 1 | 2;
  score: number;
  wickets: number;
  legalBalls: number;
  target: number | null;
  winner: string | null;
}

export interface Ball {
  seq: number;
  matchId: string;
  innings: 1 | 2;
  over: number;
  ball: number;
  batter: string;
  bowler: string;
  runs: number;
  wicket: boolean;
  commentary: string;
  createdAt: string;
}

export interface FanMessage {
  id: string;
  userId: string;
  username: string;
  message: string;
  createdAt: string;
}

export interface User {
  id: string;
  username: string;
  email: string;
  role: "user" | "admin";
}

export interface LeaderboardEntry {
  userId: string;
  username: string;
  points: number;
}

export interface AskResponse {
  answer: string;
  source: "gemini" | "refusal";
  stats: Record<string, string | number | null>;
  inningsSummary: string[] | null;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

export const demoFallback: Match = {
  id: "demo",
  homeTeam: "Mumbai Indians",
  homeCode: "MI",
  awayTeam: "Chennai Super Kings",
  awayCode: "CSK",
  status: "in_progress",
  innings: 1,
  score: 0,
  wickets: 0,
  legalBalls: 0,
  target: null,
  winner: null,
};
