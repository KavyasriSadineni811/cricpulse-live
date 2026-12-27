import { createServer } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import express, { type Request, type Response } from "express";
import type { ChatMessage, DataStore, Match } from "./db.js";
import { pool, store } from "./db.js";
import { hashPassword, issueToken, requireAuth, verifyPassword } from "./auth.js";
import { simulateBall, startSimulator, inningsSummary } from "./simulator.js";
import { attachWebSocketHub, type WsHub } from "./wsHub.js";

const CHAT_WINDOW_MS = 10_000;
const CHAT_LIMIT = 5;
const blockedWords = ["kill yourself", "racial slur", "hate speech"];
const refusal = "I can’t answer that from the available match data.";
const chatAttempts = new Map<string, number[]>();

interface AppOptions {
  store: DataStore;
  geminiApiKey?: string;
  simulate?: () => Promise<unknown>;
  onChat?: (matchId: string, message: ChatMessage) => void;
}

function matchLabel(match: Match, code: string): boolean {
  return code === match.homeCode || code === match.awayCode;
}

function getMatchId(request: Request): string {
  const id = request.params.id;
  return Array.isArray(id) ? id[0] ?? "" : id;
}

function validEmail(value: unknown): value is string {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function gemini(prompt: string, apiKey: string): Promise<string> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!response.ok) throw new Error(`Gemini request failed (${response.status})`);
  const data = await response.json() as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim() ?? "";
}

export function createApp(options: AppOptions) {
  const app = express();
  const allowedOrigins = (process.env.CLIENT_ORIGIN ?? "http://localhost:5173")
    .split(",").map((origin) => origin.trim());
  app.use((request, response, next) => {
    const origin = request.header("origin");
    if (origin && allowedOrigins.includes(origin)) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Vary", "Origin");
    }
    response.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
    if (request.method === "OPTIONS") {
      response.sendStatus(204);
      return;
    }
    next();
  });
  app.use(express.json({ limit: "32kb" }));
  const authenticate = requireAuth(options.store);
  const adminOnly = requireAuth(options.store, true);

  app.get("/api/health", async (_request, response) => {
    try {
      await options.store.health();
      response.json({ status: "ok", database: "connected" });
    } catch {
      response.status(503).json({ status: "error", database: "unavailable" });
    }
  });

  app.post("/api/auth/signup", async (request, response) => {
    const { username, email, password } = request.body ?? {};
    if (typeof username !== "string" || username.trim().length < 2 || username.length > 40 ||
        !validEmail(email) || typeof password !== "string" || password.length < 8 || password.length > 128) {
      response.status(400).json({ error: "Provide a username, valid email, and password (8-128 characters)" });
      return;
    }
    try {
      if (await options.store.findUserByEmail(email.toLowerCase())) {
        response.status(409).json({ error: "Email is already registered" });
        return;
      }
      const adminEmails = (process.env.ADMIN_EMAILS ?? "").toLowerCase().split(",").map((item) => item.trim());
      const user = await options.store.createUser({
        username: username.trim(),
        email: email.toLowerCase(),
        passwordHash: await hashPassword(password),
        role: adminEmails.includes(email.toLowerCase()) ? "admin" : "user",
      });
      response.status(201).json({
        token: issueToken(user),
        user: { id: user.id, username: user.username, email: user.email, role: user.role },
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes("JWT_SECRET")) {
        response.status(503).json({ error: error.message });
        return;
      }
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
        response.status(409).json({ error: "Email is already registered" });
        return;
      }
      response.status(500).json({ error: "Unable to create account" });
    }
  });

  app.post("/api/auth/login", async (request, response) => {
    const { email, password } = request.body ?? {};
    if (!validEmail(email) || typeof password !== "string") {
      response.status(400).json({ error: "Provide a valid email and password" });
      return;
    }
    const user = await options.store.findUserByEmail(email.toLowerCase());
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      response.status(401).json({ error: "Invalid email or password" });
      return;
    }
    try {
      response.json({
        token: issueToken(user),
        user: { id: user.id, username: user.username, email: user.email, role: user.role },
      });
    } catch (error) {
      response.status(503).json({ error: error instanceof Error ? error.message : "Authentication unavailable" });
    }
  });

  app.get("/api/matches", async (_request, response) => {
    response.json({ matches: await options.store.getMatches() });
  });

  app.get("/api/matches/:id/balls", async (request, response) => {
    const match = await options.store.getMatch(getMatchId(request));
    if (!match) {
      response.status(404).json({ error: "Match not found" });
      return;
    }
    const sinceText = request.query.since ?? "0";
    const since = Number(sinceText);
    if (!Number.isSafeInteger(since) || since < 0) {
      response.status(400).json({ error: "since must be a non-negative integer sequence" });
      return;
    }
    response.json({ balls: await options.store.getBallsSince(match.id, since) });
  });

  app.post("/api/matches/:id/predictions", authenticate, async (request, response) => {
    const match = await options.store.getMatch(getMatchId(request));
    const { winner, totalRuns } = request.body ?? {};
    if (!match) {
      response.status(404).json({ error: "Match not found" });
      return;
    }
    if (match.status === "completed") {
      response.status(409).json({ error: "Predictions are closed for this match" });
      return;
    }
    if (typeof winner !== "string" || !matchLabel(match, winner) ||
        !Number.isInteger(totalRuns) || totalRuns < 0 || totalRuns > 500) {
      response.status(400).json({ error: "winner must be a team code and totalRuns must be between 0 and 500" });
      return;
    }
    await options.store.createPrediction(match.id, request.authUser!.id, { winner, totalRuns });
    response.status(201).json({ saved: true });
  });

  app.get("/api/matches/:id/leaderboard", async (request, response) => {
    const matchId = getMatchId(request);
    if (!(await options.store.getMatch(matchId))) {
      response.status(404).json({ error: "Match not found" });
      return;
    }
    response.json({ leaderboard: await options.store.getLeaderboard(matchId) });
  });

  app.post("/api/matches/:id/chat", authenticate, async (request, response) => {
    const match = await options.store.getMatch(getMatchId(request));
    const { message } = request.body ?? {};
    if (!match) {
      response.status(404).json({ error: "Match not found" });
      return;
    }
    if (typeof message !== "string" || message.trim().length < 1 || message.length > 500) {
      response.status(400).json({ error: "message must contain 1-500 characters" });
      return;
    }
    const normalized = message.toLowerCase();
    if (blockedWords.some((word) => normalized.includes(word))) {
      response.status(422).json({ error: "Message was rejected by moderation" });
      return;
    }
    const now = Date.now();
    const userId = request.authUser!.id;
    const attempts = (chatAttempts.get(userId) ?? []).filter((time) => now - time < CHAT_WINDOW_MS);
    if (attempts.length >= CHAT_LIMIT) {
      response.setHeader("Retry-After", String(Math.ceil((CHAT_WINDOW_MS - (now - attempts[0])) / 1000)));
      response.status(429).json({ error: "Chat rate limit exceeded: 5 messages per 10 seconds" });
      return;
    }
    attempts.push(now);
    chatAttempts.set(userId, attempts);
    if (options.geminiApiKey) {
      let decision: string;
      try {
        decision = await gemini(
          `Moderate this user message. Reply only SAFE or UNSAFE. Mark threats, hate, harassment, sexual exploitation, or targeted abuse UNSAFE. Message: ${message}`,
          options.geminiApiKey,
        );
      } catch {
        response.status(503).json({ error: "Message moderation is temporarily unavailable" });
        return;
      }
      if (decision.toUpperCase().includes("UNSAFE")) {
        response.status(422).json({ error: "Message was rejected by moderation" });
        return;
      }
    }
    const saved = await options.store.createChat(match.id, userId, message.trim());
    options.onChat?.(match.id, saved);
    response.status(201).json({ message: saved });
  });

  app.post("/api/matches/:id/ask", async (request, response) => {
    const match = await options.store.getMatch(getMatchId(request));
    const { question } = request.body ?? {};
    if (!match) {
      response.status(404).json({ error: "Match not found" });
      return;
    }
    if (typeof question !== "string" || question.trim().length < 1 || question.length > 500) {
      response.status(400).json({ error: "question must contain 1-500 characters" });
      return;
    }
    const balls = await options.store.getBallsSince(match.id, 0);
    const stats = {
      match: `${match.homeTeam} (${match.homeCode}) vs ${match.awayTeam} (${match.awayCode})`,
      innings: match.innings,
      score: match.score,
      wickets: match.wickets,
      overs: `${Math.floor(match.legalBalls / 6)}.${match.legalBalls % 6}`,
      target: match.target,
      status: match.status,
      boundaries: balls.filter((ball) => ball.runs === 4 || ball.runs === 6).length,
      wicketsFallen: balls.filter((ball) => ball.wicket).length,
    };
    let answer = refusal;
    let source = "refusal";
    if (options.geminiApiKey) {
      try {
        const generated = await gemini(
          `Answer using only these verified live match statistics. If the question cannot be answered from them, reply exactly REFUSE. Stats: ${JSON.stringify(stats)}. Question: ${question.trim()}`,
          options.geminiApiKey,
        );
        if (generated && !/^refuse\b/i.test(generated) && generated.length < 1200) {
          answer = generated;
          source = "gemini";
        }
      } catch {
        answer = refusal;
      }
    }
    let summary = inningsSummary(match, balls);
    if (summary && options.geminiApiKey) {
      try {
        const generated = await gemini(
          `Write exactly three concise bullet points summarizing this completed cricket innings. Use only these verified inputs: ${JSON.stringify({ summary, stats })}. If the innings is not complete, summarize the completed innings and current chase state.`,
          options.geminiApiKey,
        );
        const bullets = generated.split(/\r?\n/)
          .map((line) => line.trim().replace(/^(?:[-*•]|\d+[.)])\s*/, ""))
          .filter(Boolean);
        if (bullets.length === 3) summary = bullets;
      } catch {
        // Keep the deterministic three-point summary when generation is unavailable.
      }
    }
    response.json({ answer, source, stats, inningsSummary: summary });
  });

  app.post("/api/matches/:id/simulate", adminOnly, async (request, response) => {
    const matchId = getMatchId(request);
    const match = await options.store.getMatch(matchId);
    if (!match) {
      response.status(404).json({ error: "Match not found" });
      return;
    }
    if (matchId !== "demo") {
      response.status(400).json({ error: "Only the demo match can be simulated" });
      return;
    }
    const result = options.simulate ? await options.simulate() : await simulateBall(options.store);
    if (!result) {
      response.status(409).json({ error: "Match simulation is already complete" });
      return;
    }
    response.status(201).json({ ball: result });
  });

  app.use((error: unknown, _request: Request, response: Response, _next: unknown) => {
    console.error("Unhandled request error", error);
    response.status(500).json({ error: "Internal server error" });
  });
  return app;
}

export function createLiveServer(options: AppOptions = { store }) {
  let hub: WsHub;
  const app = createApp({
    ...options,
    onChat: (matchId, message) => {
      options.onChat?.(matchId, message);
      hub?.publishChat(matchId, message);
    },
  });
  const server = createServer(app);
  hub = attachWebSocketHub(server, options.store);
  return { app, server, hub };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error("Set JWT_SECRET to a random value of at least 32 characters");
  }
  await store.initialize?.();
  const { server, hub } = createLiveServer({
    store,
    geminiApiKey: process.env.GEMINI_API_KEY,
    simulate: async () => {
      const ball = await simulateBall(store);
      if (ball) hub.publish(ball);
      return ball;
    },
  });
  const stopSimulator = startSimulator(store, (ball) => hub.publish(ball));
  const port = Number(process.env.PORT ?? 4000);
  server.listen(port, () => console.log(`CricPulse Live API listening on ${port}`));
  const shutdown = () => {
    stopSimulator();
    server.close(() => void pool.end());
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
