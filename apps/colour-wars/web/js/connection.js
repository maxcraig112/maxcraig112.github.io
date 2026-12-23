/**
 * WebSocket connection to the relay with the interface the screens poll once per frame:
 *   send(message), poll() -> messages, status ("connecting" / "open" / "closed"), error, close()
 */
import { playerId } from "./profile.js";
import * as protocol from "./protocol.js";

// The relay deployed from apps/colour-wars/relay (custom domain in infra/colour-wars.tf).
// Add ?relay=ws://localhost:8787 to the page URL to use `npx wrangler dev` instead.
export const DEFAULT_RELAY_URL = "wss://colour-wars-relay.maxcraig.me";

export function relayUrl() {
  try {
    const found = new URLSearchParams(window.location.search).get("relay");
    if (found) return found.replace(/\/+$/, "");
  } catch {
    // no window (tests)
  }
  return DEFAULT_RELAY_URL;
}

export class Connection {
  constructor(url) {
    this.url = url;
    this.queue = [];
    this.status = "connecting";
    this.error = null;
    try {
      this.socket = new WebSocket(url);
    } catch (error) {
      this.socket = null;
      this.status = "closed";
      this.error = String(error?.message ?? error);
      return;
    }
    this.socket.onopen = () => {
      if (this.status === "connecting") this.status = "open";
    };
    this.socket.onmessage = (event) => {
      try {
        this.queue.push(protocol.decode(event.data));
      } catch {
        // ignore anything that is not a protocol message
      }
    };
    this.socket.onerror = () => {
      if (this.status === "connecting") this.error = `Could not reach the relay at ${url}`;
    };
    this.socket.onclose = () => {
      if (this.status === "open" && !this.error) this.error = "Connection lost";
      if (this.status === "connecting" && !this.error) this.error = `Could not reach the relay at ${url}`;
      this.status = "closed";
    };
  }

  send(message) {
    if (this.socket && this.status === "open") {
      try {
        this.socket.send(protocol.encode(message));
      } catch {
        this.status = "closed";
        this.error = "Connection lost";
      }
    }
  }

  poll() {
    const messages = this.queue;
    this.queue = [];
    return messages;
  }

  close() {
    const wasOpen = this.status !== "closed";
    this.status = "closed";
    if (wasOpen && this.socket) {
      try {
        this.socket.close();
      } catch {
        // already closed
      }
    }
  }
}

export function connect(path, baseUrl = null, player = null) {
  const id = player ?? (typeof localStorage === "undefined" ? "" : playerId());
  const query = id ? `${path.includes("?") ? "&" : "?"}player=${encodeURIComponent(id)}` : "";
  return new Connection((baseUrl ?? relayUrl()) + path + query);
}
