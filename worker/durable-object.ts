import { DurableObject } from "cloudflare:workers";
import type { AppEnv } from "./types";

interface SocketAttachment {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

export interface RoomBroadcastEvent {
  type: string;
  payload: unknown;
  ts?: string;
}

export class ChatRoomDO extends DurableObject<AppEnv> {
  constructor(ctx: DurableObjectState, env: AppEnv) {
    super(ctx, env);
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const url = new URL(request.url);
    const userId = url.searchParams.get("userId") || "anonymous";
    const name = url.searchParams.get("name") || "Member";
    const avatarUrl = url.searchParams.get("avatarUrl") || null;

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    const attachment: SocketAttachment = { userId, name, avatarUrl };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(attachment);

    // Send current presence snapshot to everyone
    this.broadcastPresence();

    return new Response(null, { status: 101, webSocket: client });
  }

  async broadcast(event: RoomBroadcastEvent): Promise<number> {
    const message = JSON.stringify({ ...event, ts: event.ts || new Date().toISOString() });
    const sockets = this.ctx.getWebSockets();
    let delivered = 0;

    for (const ws of sockets) {
      try {
        ws.send(message);
        delivered++;
      } catch {
        try {
          ws.close(1011, "Send failed");
        } catch {
          // ignore
        }
      }
    }
    return delivered;
  }

  private getOnlineUsers(): SocketAttachment[] {
    const unique = new Map<string, SocketAttachment>();
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (att && att.userId) {
        unique.set(att.userId, att);
      }
    }
    return Array.from(unique.values());
  }

  private broadcastPresence(): void {
    const users = this.getOnlineUsers();
    const payload = JSON.stringify({
      type: "presence:update",
      payload: { users },
      ts: new Date().toISOString(),
    });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(payload);
      } catch {
        // ignore closed sockets
      }
    }
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") return;
    let parsed: { type?: string; payload?: Record<string, unknown> };
    try {
      parsed = JSON.parse(message);
    } catch {
      return;
    }

    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att) return;

    if (parsed.type === "ping") {
      try {
        ws.send(JSON.stringify({ type: "pong", ts: new Date().toISOString() }));
      } catch {
        // ignore
      }
      return;
    }

    if (parsed.type === "typing") {
      const outgoing = JSON.stringify({
        type: "typing",
        payload: {
          userId: att.userId,
          name: att.name,
          isTyping: Boolean(parsed.payload?.isTyping),
          channelId: typeof parsed.payload?.channelId === "string" ? parsed.payload.channelId : null,
        },
        ts: new Date().toISOString(),
      });
      for (const peer of this.ctx.getWebSockets()) {
        if (peer === ws) continue;
        try {
          peer.send(outgoing);
        } catch {
          // ignore
        }
      }
    }
  }

  override async webSocketClose(): Promise<void> {
    this.broadcastPresence();
  }

  override async webSocketError(): Promise<void> {
    this.broadcastPresence();
  }
}
