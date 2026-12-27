import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, test } from "node:test";
import request from "supertest";
import WebSocket from "ws";
import {
  advanceMatchState,
  type Ball, type ChatMessage, type DataStore, type LeaderboardEntry, type Match,
  type NewBall, type PredictionInput, type User,
} from "../src/db.js";
import { createApp } from "../src/index.js";
import { attachWebSocketHub } from "../src/wsHub.js";

process.env.JWT_SECRET = "test-secret-with-more-than-thirty-two-characters";

class MemoryStore implements DataStore {
  users = new Map<string, User>();
  balls: Ball[] = [];
  predictions = new Map<string, { userId: string; input: PredictionInput }>();
  chats: ChatMessage[] = [];
  match: Match = {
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

  async health(): Promise<void> {}
  async getMatches(): Promise<Match[]> { return [this.match]; }
  async getMatch(id: string): Promise<Match | null> { return id === "demo" ? this.match : null; }
  async getBallsSince(matchId: string, since: number): Promise<Ball[]> {
    return this.balls.filter((ball) => ball.matchId === matchId && ball.seq > since);
  }
  async appendBall(matchId: string, input: NewBall): Promise<Ball | null> {
    if (matchId !== "demo" || this.match.status === "completed") return null;
    const ball: Ball = {
      ...input,
      seq: this.balls.length + 1,
      matchId,
      innings: this.match.innings,
      over: Math.floor(this.match.legalBalls / 6) + 1,
      ball: (this.match.legalBalls % 6) + 1,
      createdAt: new Date().toISOString(),
    };
    this.balls.push(ball);
    this.match = {
      ...this.match,
      legalBalls: this.match.legalBalls + 1,
      score: this.match.score + input.runs,
      wickets: this.match.wickets + Number(input.wicket),
    };
    return ball;
  }
  async findUserByEmail(email: string): Promise<User | null> {
    return [...this.users.values()].find((user) => user.email === email) ?? null;
  }
  async findUserById(id: string): Promise<User | null> { return this.users.get(id) ?? null; }
  async createUser(input: Omit<User, "id">): Promise<User> {
    const user = { ...input, id: randomUUID() };
    this.users.set(user.id, user);
    return user;
  }
  async createPrediction(matchId: string, userId: string, input: PredictionInput): Promise<void> {
    this.predictions.set(`${matchId}:${userId}`, { userId, input });
  }
  async getLeaderboard(_matchId: string): Promise<LeaderboardEntry[]> {
    return [...this.predictions.values()].map(({ userId }) => ({
      userId,
      username: this.users.get(userId)!.username,
      points: 0,
    }));
  }
  async createChat(_matchId: string, userId: string, message: string): Promise<ChatMessage> {
    const user = this.users.get(userId)!;
    const result = {
      id: randomUUID(), userId, username: user.username, message, createdAt: new Date().toISOString(),
    };
    this.chats.push(result);
    return result;
  }
}

const store = new MemoryStore();
const app = createApp({
  store,
  simulate: async () => ({
    seq: 1, matchId: "demo", innings: 1, over: 1, ball: 1,
    batter: "Rohit Sharma", bowler: "Deepak Chahar", runs: 4, wicket: false,
    commentary: "Four!", createdAt: new Date().toISOString(),
  }),
});

test("HTTP API contracts cover auth, matches, predictions, chat, ask, and admin simulation", async () => {
  const health = await request(app).get("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.body.database, "connected");

  const signup = await request(app).post("/api/auth/signup").send({
    username: "Cricket Fan", email: "fan@example.com", password: "passphrase123",
  });
  assert.equal(signup.status, 201);
  assert.equal(typeof signup.body.token, "string");
  const token = signup.body.token as string;
  const login = await request(app).post("/api/auth/login").send({
    email: "fan@example.com", password: "passphrase123",
  });
  assert.equal(login.status, 200);

  const matches = await request(app).get("/api/matches");
  assert.equal(matches.status, 200);
  assert.equal(matches.body.matches[0].homeCode, "MI");
  assert.equal(matches.body.matches[0].awayCode, "CSK");
  assert.deepEqual((await request(app).get("/api/matches/demo/balls?since=0")).body.balls, []);
  assert.equal((await request(app).get("/api/matches/demo/balls?since=-1")).status, 400);
  assert.equal((await request(app).post("/api/matches/demo/predictions").send({})).status, 401);
  assert.equal((await request(app).post("/api/matches/demo/predictions")
    .set("Authorization", `Bearer ${token}`).send({ winner: "MI", totalRuns: 175 })).status, 201);
  assert.equal((await request(app).get("/api/matches/demo/leaderboard")).body.leaderboard.length, 1);

  for (let index = 0; index < 5; index += 1) {
    assert.equal((await request(app).post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${token}`).send({ message: `Good match ${index}` })).status, 201);
  }
  assert.equal((await request(app).post("/api/matches/demo/chat")
    .set("Authorization", `Bearer ${token}`).send({ message: "one more" })).status, 429);
  assert.equal((await request(app).post("/api/matches/demo/chat")
    .set("Authorization", `Bearer ${token}`).send({ message: "I hate speech" })).status, 422);

  const ask = await request(app).post("/api/matches/demo/ask").send({ question: "What is happening?" });
  assert.equal(ask.status, 200);
  assert.equal(ask.body.source, "refusal");
  assert.equal(typeof ask.body.stats.score, "number");
  assert.equal((await request(app).post("/api/matches/demo/ask").send({ question: "" })).status, 400);

  assert.equal((await request(app).post("/api/matches/demo/simulate")
    .set("Authorization", `Bearer ${token}`)).status, 403);
  process.env.ADMIN_EMAILS = "admin@example.com";
  const adminSignup = await request(app).post("/api/auth/signup").send({
    username: "Match Admin", email: "admin@example.com", password: "admin-passphrase-1",
  });
  assert.equal(adminSignup.status, 201);
  assert.equal((await request(app).post("/api/matches/demo/simulate")
    .set("Authorization", `Bearer ${adminSignup.body.token}`)).status, 201);
  assert.equal((await request(app).post("/api/matches/missing/simulate")
    .set("Authorization", `Bearer ${adminSignup.body.token}`)).status, 404);
  delete process.env.ADMIN_EMAILS;
});

test("Gemini moderation allows ordinary cheers and only blocks explicit BLOCK results", async () => {
  const moderationApp = createApp({ store, geminiApiKey: "test-key" });
  const account = await request(app).post("/api/auth/signup").send({
    username: "Gemini Tester", email: "gemini@example.com", password: "safe-passphrase-1",
  });
  const originalFetch = globalThis.fetch;
  let decision = "ALLOW";
  let requestedUrl = "";
  globalThis.fetch = async (input) => {
    requestedUrl = String(input);
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: decision }] } }],
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const auth = { Authorization: `Bearer ${account.body.token}` };
    const cheer = await request(moderationApp).post("/api/matches/demo/chat")
      .set(auth).send({ message: "Go MI! What a match!" });
    assert.equal(cheer.status, 201);
    assert.match(requestedUrl, /gemini-2\.5-flash/);

    const ordinary = await request(moderationApp).post("/api/matches/demo/chat")
      .set(auth).send({ message: "Class innings from both teams" });
    assert.equal(ordinary.status, 201);

    decision = "This message might be unsafe";
    const nonDecision = await request(moderationApp).post("/api/matches/demo/chat")
      .set(auth).send({ message: "What a close finish" });
    assert.equal(nonDecision.status, 201);

    decision = "BLOCK: abusive language";
    const blocked = await request(moderationApp).post("/api/matches/demo/chat")
      .set(auth).send({ message: "That was a rough over" });
    assert.equal(blocked.status, 422);

    globalThis.fetch = async () => { throw new Error("Gemini timeout"); };
    const failOpen = await request(moderationApp).post("/api/matches/demo/chat")
      .set(auth).send({ message: "What a finish!" });
    assert.equal(failOpen.status, 201);

    const profanity = await request(moderationApp).post("/api/matches/demo/chat")
      .set(auth).send({ message: "That was shit play" });
    assert.equal(profanity.status, 422);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("innings transition after five overs or ten wickets and end the target chase", () => {
  const legalBall: NewBall = {
    innings: 1, batter: "Rohit Sharma", bowler: "Deepak Chahar",
    runs: 1, wicket: false, commentary: "Single",
  };
  const fiveOverState = advanceMatchState({ ...store.match, legalBalls: 29, score: 142 }, legalBall);
  assert.equal(fiveOverState.innings, 2);
  assert.equal(fiveOverState.score, 0);
  assert.equal(fiveOverState.target, 144);

  const allOutState = advanceMatchState({ ...store.match, wickets: 9, score: 80 }, {
    ...legalBall, runs: 0, wicket: true,
  });
  assert.equal(allOutState.innings, 2);
  assert.equal(allOutState.target, 81);

  const chaseState = advanceMatchState({
    ...store.match, innings: 2, score: 143, legalBalls: 29, target: 144,
  }, { ...legalBall, innings: 2, runs: 1 });
  assert.equal(chaseState.status, "completed");
  assert.equal(chaseState.winner, "CSK");
});

test("WebSocket reconnect replays sequence history once and streams the next ball", async () => {
  await store.appendBall("demo", {
    innings: 1, batter: "Rohit Sharma", bowler: "Deepak Chahar",
    runs: 1, wicket: false, commentary: "Single",
  });
  const server = createServer();
  const hub = attachWebSocketHub(server, store);
  server.listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const socket = new WebSocket(`ws://127.0.0.1:${address.port}/ws?matchId=demo&since=0`);
  const received: number[] = [];
  socket.on("message", (payload) => {
    received.push((JSON.parse(payload.toString()) as { ball: Ball }).ball.seq);
  });
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Timed out waiting for replay")), 2000);
    socket.once("open", () => {
      const onMessage = () => {
        clearTimeout(timeout);
        socket.off("message", onMessage);
        resolve();
      };
      socket.on("message", onMessage);
    });
    socket.once("error", reject);
  });
  assert.deepEqual(received, [1]);

  const next = await store.appendBall("demo", {
    innings: 1, batter: "Ishan Kishan", bowler: "Deepak Chahar",
    runs: 2, wicket: false, commentary: "Two runs",
  });
  assert.ok(next);
  hub.publish(next);
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Timed out waiting for live ball")), 2000);
    const check = () => {
      if (received.length === 2) {
        clearTimeout(timeout);
        socket.off("message", check);
        resolve();
      }
    };
    socket.on("message", check);
  });
  assert.deepEqual(received, [1, 2]);
  socket.close();
  await once(socket, "close");
  server.close();
  await once(server, "close");
});

after(() => {
  process.env.ADMIN_EMAILS = "";
});
