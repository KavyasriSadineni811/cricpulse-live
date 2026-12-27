import type { Server } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import type { Ball, ChatMessage, DataStore } from "./db.js";

interface ClientState {
  socket: WebSocket;
  replaying: boolean;
  queued: Ball[];
  lastSent: number;
}

const BUFFER_LIMIT = 500;

export class WsHub {
  private readonly clients = new Map<string, Set<ClientState>>();
  private readonly buffers = new Map<string, Ball[]>();

  constructor(server: Server, private readonly store: DataStore) {
    const wss = new WebSocketServer({ noServer: true });
    server.on("upgrade", (request, socket, head) => {
      const url = new URL(request.url ?? "/", "http://localhost");
      if (url.pathname !== "/ws") {
        socket.destroy();
        return;
      }
      const matchId = url.searchParams.get("matchId");
      const sinceText = url.searchParams.get("since") ?? "0";
      const since = Number(sinceText);
      if (!matchId || !Number.isSafeInteger(since) || since < 0) {
        socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
        socket.destroy();
        return;
      }
      void this.store.getMatch(matchId).then((match) => {
        if (!match) {
          socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
          socket.destroy();
          return;
        }
        wss.handleUpgrade(request, socket, head, (client) => {
          this.subscribe(matchId, since, client);
        });
      }).catch(() => {
        socket.write("HTTP/1.1 503 Service Unavailable\r\n\r\n");
        socket.destroy();
      });
    });
  }

  publish(ball: Ball): void {
    const buffer = this.buffers.get(ball.matchId) ?? [];
    if (!buffer.some((entry) => entry.seq === ball.seq)) {
      buffer.push(ball);
      buffer.sort((left, right) => left.seq - right.seq);
      if (buffer.length > BUFFER_LIMIT) buffer.splice(0, buffer.length - BUFFER_LIMIT);
      this.buffers.set(ball.matchId, buffer);
    }
    for (const client of this.clients.get(ball.matchId) ?? []) {
      if (client.replaying) {
        client.queued.push(ball);
      } else {
        this.send(client, ball);
      }
    }
  }

  publishChat(matchId: string, message: ChatMessage): void {
    const payload = JSON.stringify({ type: "chat", message });
    for (const client of this.clients.get(matchId) ?? []) {
      if (client.socket.readyState === WebSocket.OPEN) client.socket.send(payload);
    }
  }

  private subscribe(matchId: string, since: number, socket: WebSocket): void {
    const state: ClientState = { socket, replaying: true, queued: [], lastSent: since };
    const clients = this.clients.get(matchId) ?? new Set<ClientState>();
    clients.add(state);
    this.clients.set(matchId, clients);
    socket.on("close", () => {
      clients.delete(state);
      if (clients.size === 0) this.clients.delete(matchId);
    });
    socket.on("error", () => {
      clients.delete(state);
    });

    void this.store.getBallsSince(matchId, since).then((history) => {
      const buffered = (this.buffers.get(matchId) ?? []).filter((ball) => ball.seq > since);
      const replay = new Map<number, Ball>();
      for (const ball of [...history, ...buffered, ...state.queued]) {
        if (ball.seq > since) replay.set(ball.seq, ball);
      }
      for (const ball of [...replay.values()].sort((left, right) => left.seq - right.seq)) {
        this.send(state, ball);
      }
      state.replaying = false;
      state.queued = [];
    }).catch(() => {
      socket.close(1011, "Unable to replay match history");
      clients.delete(state);
    });
  }

  private send(client: ClientState, ball: Ball): void {
    if (ball.seq <= client.lastSent || client.socket.readyState !== WebSocket.OPEN) return;
    client.socket.send(JSON.stringify({ type: "ball", ball }));
    client.lastSent = ball.seq;
  }
}

export function attachWebSocketHub(server: Server, store: DataStore): WsHub {
  return new WsHub(server, store);
}
