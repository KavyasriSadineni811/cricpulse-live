import { useCallback, useEffect, useRef, useState } from "react";
import {
  askMatch as askMatchApi, cachedBalls, cachedChats, cachedMatch, fetchBalls, fetchMatch, mergeBalls, refreshLeaderboard, saveBalls, saveChats,
  saveMatch, sendChat, syncPredictions, websocketUrl,
} from "../api";
import type { AskResponse, Ball, FanMessage, LeaderboardEntry, Match } from "../types";
import { ApiError, demoFallback } from "../types";

const defaultSummary = [
  "Live ball-by-ball updates are flowing into the innings view.",
  "A three-point innings recap appears at the break.",
  "Ask the Match for answers grounded in the current scorecard.",
];

export function useLiveMatch() {
  const [match, setMatch] = useState<Match>(cachedMatch() ?? demoFallback);
  const [balls, setBalls] = useState<Ball[]>(cachedBalls);
  const [chats, setChats] = useState<FanMessage[]>(cachedChats);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [summary, setSummary] = useState<string[]>(defaultSummary);
  const [connected, setConnected] = useState(false);
  const [serverOnline, setServerOnline] = useState(false);
  const [lastAsk, setLastAsk] = useState<AskResponse | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const seqRef = useRef(cachedBalls().reduce((latest, ball) => Math.max(latest, ball.seq), 0));
  const summaryInningsRef = useRef<number | null>(null);
  const onWicketRef = useRef<((ball: Ball) => void) | null>(null);

  const addBall = useCallback((ball: Ball, fromSocket = false) => {
    const isNew = ball.seq > seqRef.current;
    if (isNew) seqRef.current = ball.seq;
    setBalls((current) => {
      if (current.some((entry) => entry.seq === ball.seq)) return current;
      const merged = mergeBalls(current, [ball]);
      saveBalls(merged);
      return merged;
    });
    if (fromSocket && isNew && ball.wicket && Date.now() - Date.parse(ball.createdAt) < 30_000) {
      onWicketRef.current?.(ball);
    }
  }, []);

  const addChat = useCallback((message: FanMessage) => {
    setChats((current) => {
      if (current.some((entry) => entry.id === message.id)) return current;
      const updated = [...current, message].slice(-100);
      saveChats(updated);
      return updated;
    });
  }, []);

  const refresh = useCallback(async () => {
    const [{ match: latest, online }, ballResult, ranking] = await Promise.all([
      fetchMatch(),
      fetchBalls(seqRef.current),
      refreshLeaderboard(),
    ]);
    setMatch(latest);
    saveMatch(latest);
    setServerOnline(online || ballResult.online);
    for (const ball of ballResult.balls) addBall(ball);
    setLeaderboard(ranking);
    const inningsToSummarize = latest.status === "completed" ? 2 : latest.innings === 2 ? 1 : null;
    if (inningsToSummarize && summaryInningsRef.current !== inningsToSummarize) {
      summaryInningsRef.current = inningsToSummarize;
      try {
        const result = await askMatchApi("Summarize the completed innings in three concise points.");
        if (result.inningsSummary?.length === 3) setSummary(result.inningsSummary);
      } catch {
        setSummary([
          `${latest.homeCode} first innings: ${latest.target ? latest.target - 1 : latest.score} runs.`,
          "The chase is underway; live totals continue to update from the scorecard.",
          "Ask the Match for a grounded answer about the current game.",
        ]);
      }
    }
  }, [addBall]);

  const setWicketHandler = useCallback((handler: (ball: Ball) => void) => {
    onWicketRef.current = handler;
  }, []);

  const postChat = useCallback(async (token: string, message: string) => {
    const saved = await sendChat(token, message);
    addChat(saved);
  }, [addChat]);

  const ask = useCallback(async (question: string) => {
    let result: AskResponse;
    try {
      result = await askMatchApi(question);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 0) throw error;
      result = {
        answer: "I can’t answer that while offline. This saved scorecard is available, but a grounded response needs the live API.",
        source: "refusal",
        stats: {
          match: `${match.homeTeam} vs ${match.awayTeam}`,
          innings: match.innings,
          score: match.score,
          wickets: match.wickets,
          overs: `${Math.floor(match.legalBalls / 6)}.${match.legalBalls % 6}`,
          target: match.target,
          boundaries: balls.filter((ball) => ball.runs === 4 || ball.runs === 6).length,
        },
        inningsSummary: summary,
      };
    }
    setLastAsk(result);
    if (result.inningsSummary?.length === 3) setSummary(result.inningsSummary);
    return result;
  }, [balls, match, summary]);

  useEffect(() => {
    let stopped = false;
    let reconnectTimer: number | undefined;
    let pollTimer: number | undefined;
    let currentSocket: WebSocket | null = null;
    void refresh();
    void refreshLeaderboard().then(setLeaderboard);
    void syncPredictions();

    const connect = () => {
      if (stopped || !navigator.onLine) return;
      const socket = new WebSocket(websocketUrl(seqRef.current));
      currentSocket = socket;
      socketRef.current = socket;
      socket.onopen = () => setConnected(true);
      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data)) as
            | { type: "ball"; ball: Ball }
            | { type: "chat"; message: FanMessage };
          if (data.type === "ball") addBall(data.ball, true);
          if (data.type === "chat") addChat(data.message);
        } catch {
          // Ignore malformed messages; the next persisted replay restores the ball timeline.
        }
      };
      socket.onclose = () => {
        setConnected(false);
        if (!stopped) reconnectTimer = window.setTimeout(connect, 2500);
      };
      socket.onerror = () => socket.close();
    };
    connect();
    pollTimer = window.setInterval(() => void refresh(), 5000);
    const onOnline = () => {
      void syncPredictions();
      if (currentSocket?.readyState !== WebSocket.OPEN) connect();
      void refresh();
    };
    window.addEventListener("online", onOnline);
    return () => {
      stopped = true;
      window.clearTimeout(reconnectTimer);
      window.clearInterval(pollTimer);
      window.removeEventListener("online", onOnline);
      currentSocket?.close();
      socketRef.current = null;
    };
  }, [addBall, addChat, refresh]);

  return {
    match, balls, chats, leaderboard, summary, connected, serverOnline, lastAsk,
    addChat, postChat, ask, refresh, setWicketHandler,
  };
}
