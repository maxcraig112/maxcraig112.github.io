"""
Client connections to the relay. All share one non-blocking interface the game loop polls once per frame:
  send(message), poll() -> list of messages, status ("connecting" / "open" / "closed"), error, close()
"""
from __future__ import annotations

import os
import queue
import sys
import threading

from colour_wars.net import protocol
from colour_wars.net.protocol import Message

IS_BROWSER = sys.platform == "emscripten"

# The relay deployed from apps/colour-wars/relay (custom domain in infra/colour-wars.tf).
# Browser: add ?relay=ws://localhost:8787 to the page URL to use `npx wrangler dev` instead.
# Desktop: the COLOUR_WARS_RELAY environment variable overrides it.
DEFAULT_RELAY_URL = "wss://colour-wars-relay.maxcraig.me"


def relay_url() -> str:
    if IS_BROWSER:
        try:
            from platform import window  # pygbag's bridge to the page
            found = str(window.eval("new URLSearchParams(window.location.search).get('relay') || ''"))
            if found:
                return found.rstrip("/")
        except Exception:
            pass
        return DEFAULT_RELAY_URL
    return os.environ.get("COLOUR_WARS_RELAY", DEFAULT_RELAY_URL).rstrip("/")


class Connection:
    status = "connecting"
    error: str | None = None

    def send(self, message: Message) -> None:
        raise NotImplementedError

    def poll(self) -> list[Message]:
        raise NotImplementedError

    def close(self) -> None:
        pass


class DesktopConnection(Connection):
    """WebSocket on a background thread (websockets' sync client); messages are handed over through a queue."""

    def __init__(self, url: str):
        self.url = url
        self.inbox: queue.Queue[Message] = queue.Queue()
        self.socket = None
        self.status = "connecting"
        threading.Thread(target=self._run, daemon=True).start()

    def _run(self) -> None:
        try:
            from websockets.sync.client import connect
            with connect(self.url, open_timeout=10) as socket:
                self.socket = socket
                if self.status == "closed":  # closed while connecting
                    return
                self.status = "open"
                for text in socket:
                    self.inbox.put(protocol.decode(text))
        except ImportError:
            self.error = "Install the 'websockets' package for online play."
        except Exception as error:
            if self.status == "closed":
                return
            if self.status == "connecting":
                self.error = f"Could not reach the relay at {self.url}"
            elif self.status != "closed":
                self.error = f"Connection lost ({type(error).__name__})"
        self.status = "closed"

    def send(self, message: Message) -> None:
        if self.socket is not None and self.status == "open":
            try:
                self.socket.send(protocol.encode(message))
            except Exception:
                self.status = "closed"
                self.error = "Connection lost"

    def poll(self) -> list[Message]:
        messages = []
        while True:
            try:
                messages.append(self.inbox.get_nowait())
            except queue.Empty:
                return messages

    def close(self) -> None:
        self.status = "closed"
        if self.socket is not None:
            try:
                self.socket.close()
            except Exception:
                pass


_BROWSER_HELPER = r"""
window.cwNet = window.cwNet || {
  sockets: {}, next: 1,
  open(url) {
    const id = this.next++;
    const entry = {queue: [], status: "connecting", error: ""};
    try {
      const ws = new WebSocket(url);
      entry.ws = ws;
      ws.onopen = () => { entry.status = "open"; };
      ws.onmessage = (e) => { entry.queue.push(e.data); };
      ws.onerror = () => { if (entry.status === "connecting") entry.error = "Could not reach the relay at " + url; };
      ws.onclose = () => { if (entry.status === "open" && !entry.error) entry.error = "Connection lost"; entry.status = "closed"; };
    } catch (e) { entry.status = "closed"; entry.error = String(e); }
    this.sockets[id] = entry;
    return id;
  },
  send(id, text) { const s = this.sockets[id]; if (s && s.status === "open") s.ws.send(text); },
  poll(id) { const s = this.sockets[id]; if (!s) return "[]"; const out = JSON.stringify(s.queue); s.queue = []; return out; },
  status(id) { const s = this.sockets[id]; return s ? s.status : "closed"; },
  error(id) { const s = this.sockets[id]; return s ? s.error : ""; },
  close(id) { const s = this.sockets[id]; if (s && s.ws) s.ws.close(); delete this.sockets[id]; },
};
"""


class BrowserConnection(Connection):
    """WebSocket owned by the page: a small JS helper queues messages and Python polls them as JSON."""

    def __init__(self, url: str):
        import json
        from platform import window
        self._json = json
        self._window = window
        window.eval(_BROWSER_HELPER)
        self.id = int(window.eval(f"window.cwNet.open({json.dumps(url)})"))

    def _call(self, expression: str) -> str:
        return str(self._window.eval(expression))

    @property
    def status(self) -> str:
        return self._call(f"window.cwNet.status({self.id})")

    @property
    def error(self) -> str | None:
        return self._call(f"window.cwNet.error({self.id})") or None

    def send(self, message: Message) -> None:
        text = self._json.dumps(protocol.encode(message))
        self._window.eval(f"window.cwNet.send({self.id}, {text})")

    def poll(self) -> list[Message]:
        return [protocol.decode(text) for text in self._json.loads(self._call(f"window.cwNet.poll({self.id})"))]

    def close(self) -> None:
        self._window.eval(f"window.cwNet.close({self.id})")


def connect(path: str, base_url: str | None = None) -> Connection:
    url = (base_url or relay_url()) + path
    return BrowserConnection(url) if IS_BROWSER else DesktopConnection(url)
