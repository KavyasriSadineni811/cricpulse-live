import { Pool } from "pg";

export interface User {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  role: "user" | "admin";
}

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

export interface NewBall {
  innings: 1 | 2;
  batter: string;
  bowler: string;
  runs: number;
  wicket: boolean;
  commentary: string;
}

export type MatchAfterBall = Pick<
  Match, "status" | "innings" | "score" | "wickets" | "legalBalls" | "target" | "winner"
>;

export function advanceMatchState(match: Match, ball: NewBall): MatchAfterBall {
  const score = match.score + ball.runs;
  const wickets = match.wickets + Number(ball.wicket);
  const legalBalls = match.legalBalls + 1;
  const inningsEnded = legalBalls >= 30 || wickets >= 10;

  if (match.innings === 1 && inningsEnded) {
    return {
      status: "in_progress",
      innings: 2,
      score: 0,
      wickets: 0,
      legalBalls: 0,
      target: score + 1,
      winner: null,
    };
  }

  if (match.innings === 2 && (score >= (match.target ?? Number.POSITIVE_INFINITY) || inningsEnded)) {
    return {
      status: "completed",
      innings: 2,
      score,
      wickets,
      legalBalls,
      target: match.target,
      winner: score >= (match.target ?? Number.POSITIVE_INFINITY)
        ? match.awayCode
        : score === (match.target ?? 0) - 1 ? "Tie" : match.homeCode,
    };
  }

  return {
    status: match.status,
    innings: match.innings,
    score,
    wickets,
    legalBalls,
    target: match.target,
    winner: match.winner,
  };
}

export interface PredictionInput {
  winner: string;
  totalRuns: number;
}

export interface LeaderboardEntry {
  userId: string;
  username: string;
  points: number;
}

export interface ChatMessage {
  id: string;
  userId: string;
  username: string;
  message: string;
  createdAt: string;
}

export interface DataStore {
  initialize?(): Promise<void>;
  health(): Promise<void>;
  getMatches(): Promise<Match[]>;
  getMatch(id: string): Promise<Match | null>;
  getBallsSince(matchId: string, since: number): Promise<Ball[]>;
  appendBall(matchId: string, ball: NewBall): Promise<Ball | null>;
  findUserByEmail(email: string): Promise<User | null>;
  findUserById(id: string): Promise<User | null>;
  createUser(input: Omit<User, "id">): Promise<User>;
  createPrediction(matchId: string, userId: string, input: PredictionInput): Promise<void>;
  getLeaderboard(matchId: string): Promise<LeaderboardEntry[]>;
  createChat(matchId: string, userId: string, message: string): Promise<ChatMessage>;
}

const schema = `
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin'))
);
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  home_team TEXT NOT NULL,
  home_code TEXT NOT NULL,
  away_team TEXT NOT NULL,
  away_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_progress',
  innings SMALLINT NOT NULL DEFAULT 1,
  score INTEGER NOT NULL DEFAULT 0,
  wickets INTEGER NOT NULL DEFAULT 0,
  legal_balls INTEGER NOT NULL DEFAULT 0,
  target INTEGER,
  winner TEXT,
  next_seq BIGINT NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS balls (
  match_id TEXT NOT NULL REFERENCES matches(id),
  seq BIGINT NOT NULL,
  innings SMALLINT NOT NULL,
  over_number INTEGER NOT NULL,
  ball_number INTEGER NOT NULL,
  batter TEXT NOT NULL,
  bowler TEXT NOT NULL,
  runs SMALLINT NOT NULL,
  wicket BOOLEAN NOT NULL DEFAULT FALSE,
  commentary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (match_id, seq)
);
CREATE TABLE IF NOT EXISTS predictions (
  match_id TEXT NOT NULL REFERENCES matches(id),
  user_id UUID NOT NULL REFERENCES users(id),
  winner TEXT NOT NULL,
  total_runs INTEGER NOT NULL,
  PRIMARY KEY (match_id, user_id)
);
CREATE TABLE IF NOT EXISTS chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id TEXT NOT NULL REFERENCES matches(id),
  user_id UUID NOT NULL REFERENCES users(id),
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS balls_match_seq_idx ON balls(match_id, seq);
`;

const mapMatch = (row: Record<string, unknown>): Match => ({
  id: String(row.id),
  homeTeam: String(row.home_team),
  homeCode: String(row.home_code),
  awayTeam: String(row.away_team),
  awayCode: String(row.away_code),
  status: row.status as Match["status"],
  innings: Number(row.innings) as Match["innings"],
  score: Number(row.score),
  wickets: Number(row.wickets),
  legalBalls: Number(row.legal_balls),
  target: row.target === null ? null : Number(row.target),
  winner: row.winner === null ? null : String(row.winner),
});

const mapBall = (row: Record<string, unknown>): Ball => ({
  seq: Number(row.seq),
  matchId: String(row.match_id),
  innings: Number(row.innings) as Ball["innings"],
  over: Number(row.over_number),
  ball: Number(row.ball_number),
  batter: String(row.batter),
  bowler: String(row.bowler),
  runs: Number(row.runs),
  wicket: Boolean(row.wicket),
  commentary: String(row.commentary),
  createdAt: new Date(String(row.created_at)).toISOString(),
});

export class PostgresStore implements DataStore {
  constructor(private readonly pool: Pool) {}

  async initialize(): Promise<void> {
    await this.pool.query(schema);
    await this.pool.query(
      `INSERT INTO matches (id, home_team, home_code, away_team, away_code)
       VALUES ('demo', 'Mumbai Indians', 'MI', 'Chennai Super Kings', 'CSK')
       ON CONFLICT (id) DO NOTHING`,
    );
  }

  async health(): Promise<void> {
    await this.pool.query("SELECT 1");
  }

  async getMatches(): Promise<Match[]> {
    const result = await this.pool.query("SELECT * FROM matches ORDER BY id");
    return result.rows.map(mapMatch);
  }

  async getMatch(id: string): Promise<Match | null> {
    const result = await this.pool.query("SELECT * FROM matches WHERE id = $1", [id]);
    return result.rows[0] ? mapMatch(result.rows[0]) : null;
  }

  async getBallsSince(matchId: string, since: number): Promise<Ball[]> {
    const result = await this.pool.query(
      "SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq",
      [matchId, since],
    );
    return result.rows.map(mapBall);
  }

  async appendBall(matchId: string, newBall: NewBall): Promise<Ball | null> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const selected = await client.query("SELECT * FROM matches WHERE id = $1 FOR UPDATE", [matchId]);
      if (!selected.rows[0]) {
        await client.query("ROLLBACK");
        return null;
      }

      const match = mapMatch(selected.rows[0]);
      if (match.status === "completed") {
        await client.query("ROLLBACK");
        return null;
      }

      const seq = Number(selected.rows[0].next_seq);
      const nextState = advanceMatchState(match, newBall);
      const over = Math.floor(match.legalBalls / 6) + 1;
      const ballNumber = (match.legalBalls % 6) + 1;
      const inserted = await client.query(
        `INSERT INTO balls
          (match_id, seq, innings, over_number, ball_number, batter, bowler, runs, wicket, commentary)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [matchId, seq, match.innings, over, ballNumber, newBall.batter, newBall.bowler,
          newBall.runs, newBall.wicket, newBall.commentary],
      );

      await client.query(
        `UPDATE matches SET status = $2, innings = $3, score = $4, wickets = $5,
          legal_balls = $6, target = $7, winner = $8, next_seq = next_seq + 1
         WHERE id = $1`,
        [matchId, nextState.status, nextState.innings, nextState.score, nextState.wickets,
          nextState.legalBalls, nextState.target, nextState.winner],
      );
      await client.query("COMMIT");
      return mapBall(inserted.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async findUserByEmail(email: string): Promise<User | null> {
    const result = await this.pool.query("SELECT * FROM users WHERE email = $1", [email]);
    return result.rows[0] ? this.mapUser(result.rows[0]) : null;
  }

  async findUserById(id: string): Promise<User | null> {
    const result = await this.pool.query("SELECT * FROM users WHERE id = $1", [id]);
    return result.rows[0] ? this.mapUser(result.rows[0]) : null;
  }

  async createUser(input: Omit<User, "id">): Promise<User> {
    const result = await this.pool.query(
      `INSERT INTO users (username, email, password_hash, role)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [input.username, input.email, input.passwordHash, input.role],
    );
    return this.mapUser(result.rows[0]);
  }

  async createPrediction(matchId: string, userId: string, input: PredictionInput): Promise<void> {
    await this.pool.query(
      `INSERT INTO predictions (match_id, user_id, winner, total_runs)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (match_id, user_id) DO UPDATE
       SET winner = EXCLUDED.winner, total_runs = EXCLUDED.total_runs`,
      [matchId, userId, input.winner, input.totalRuns],
    );
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const result = await this.pool.query(
      `SELECT u.id AS user_id, u.username,
        CASE WHEN m.status = 'completed' AND p.winner = m.winner THEN
          10 + GREATEST(0, 5 - ABS(p.total_runs - m.score))
        ELSE 0 END AS points
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       JOIN matches m ON m.id = p.match_id
       WHERE p.match_id = $1
       ORDER BY points DESC, u.username ASC`,
      [matchId],
    );
    return result.rows.map((row) => ({
      userId: String(row.user_id),
      username: String(row.username),
      points: Number(row.points),
    }));
  }

  async createChat(matchId: string, userId: string, message: string): Promise<ChatMessage> {
    const result = await this.pool.query(
      `INSERT INTO chat_messages (match_id, user_id, message)
       VALUES ($1, $2, $3)
       RETURNING id, user_id, message, created_at`,
      [matchId, userId, message],
    );
    const user = await this.findUserById(userId);
    if (!user) throw new Error("Chat author disappeared after message creation");
    return {
      id: String(result.rows[0].id),
      userId: String(result.rows[0].user_id),
      username: user.username,
      message: String(result.rows[0].message),
      createdAt: new Date(String(result.rows[0].created_at)).toISOString(),
    };
  }

  private mapUser(row: Record<string, unknown>): User {
    return {
      id: String(row.id),
      username: String(row.username),
      email: String(row.email),
      passwordHash: String(row.password_hash),
      role: row.role as User["role"],
    };
  }
}

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const store = new PostgresStore(pool);
