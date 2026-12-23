"""
JSON messages exchanged with the relay. relay/src/index.ts implements the same protocol.

Connect:  <relay>/rooms/new/ws?size=6&max=4   (host: creates a room)
          <relay>/rooms/ABCD/ws               (join)

Client -> relay
  {"type": "start"}                                host only; starts (or restarts) with everyone connected
  {"type": "move", "turn": 7, "row": 2, "col": 3}
  {"type": "move", "turn": 8, "row": 0, "col": 1, "seat": 3}    host only: a move for a bot seat
  {"type": "add_bot", "seat": 3, "agent": "cell", "depth": 3}   host, lobby only
  {"type": "remove_bot", "seat": 3} / {"type": "kick", "seat": 2}  host, lobby only

Relay -> client
  {"type": "welcome", "code": "ABCD", "seat": 2, "host_seat": 1}
  {"type": "lobby", "code", "size", "max_players", "host_seat", "seats": [1, 2],
   "bots": [{"seat": 3, "agent": "cell", "depth": 3}]}
  {"type": "start", "size": 6, "seats": [1, 2, 3], "bots": [{"seat": 3, "agent": "cell", "depth": 3}]}
  {"type": "move", "seat": 2, "turn": 7, "row": 2, "col": 3}    echoed to everyone, sender included
  {"type": "left", "seat": 3, "host_seat": 1}                     a player dropped out of a running game
  {"type": "closed", "reason": "..."}                             the room is gone (host left the lobby) or you were removed
  {"type": "error", "message": "..."}

Every client runs the same deterministic Game and applies moves in the order the relay sends them,
so all boards stay identical. A move whose seat or turn does not match the local game is ignored by everyone.
In the lobby the host can put bots in empty seats and remove players. The host's client computes the bots' moves.
"""
from __future__ import annotations

import json
import re
from typing import Any

from colour_wars.board import MAX_SIZE, MIN_SIZE

MIN_PLAYERS = 2
MAX_PLAYERS = 4
CODE_LENGTH = 4
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"
MAX_BOT_DEPTH = 10
BOT_KEY_PATTERN = re.compile(r"^[a-z0-9_-]{1,24}$")

Message = dict[str, Any]


def encode(message: Message) -> str:
    return json.dumps(message, separators=(",", ":"))


def decode(text: str) -> Message:
    message = json.loads(text)
    if not isinstance(message, dict) or not isinstance(message.get("type"), str):
        raise ValueError(f"not a protocol message: {text!r}")
    return message


def normalise_code(text: str) -> str:
    return "".join(ch for ch in text.upper() if ch in CODE_ALPHABET)[:CODE_LENGTH]


def is_valid_code(code: str) -> bool:
    return len(code) == CODE_LENGTH and all(ch in CODE_ALPHABET for ch in code)


def parse_bot(agent, depth) -> dict:
    """Validates the bot settings in an add_bot message. Raises ValueError if they are malformed."""
    if not isinstance(agent, str) or not BOT_KEY_PATTERN.match(agent):
        raise ValueError(f"'{agent}' is not a bot name")
    depth = depth if isinstance(depth, int) else 1
    if not 1 <= depth <= MAX_BOT_DEPTH:
        raise ValueError(f"bot depth must be between 1 and {MAX_BOT_DEPTH}")
    return {"agent": agent, "depth": depth}


def host_path(size: int, max_players: int) -> str:
    if not MIN_SIZE <= size <= MAX_SIZE:
        raise ValueError(f"size must be between {MIN_SIZE} and {MAX_SIZE}")
    if not MIN_PLAYERS <= max_players <= MAX_PLAYERS:
        raise ValueError(f"max players must be between {MIN_PLAYERS} and {MAX_PLAYERS}")
    return f"/rooms/new/ws?size={size}&max={max_players}"


def join_path(code: str) -> str:
    if not is_valid_code(code):
        raise ValueError(f"'{code}' is not a room code")
    return f"/rooms/{code}/ws"


def start() -> Message:
    return {"type": "start"}


def add_bot(seat: int, agent: str, depth: int) -> Message:
    return {"type": "add_bot", "seat": seat, "agent": agent, "depth": depth}


def remove_bot(seat: int) -> Message:
    return {"type": "remove_bot", "seat": seat}


def kick(seat: int) -> Message:
    return {"type": "kick", "seat": seat}


def move(turn: int, row: int, col: int, seat: int | None = None) -> Message:
    message = {"type": "move", "turn": turn, "row": row, "col": col}
    if seat is not None:
        message["seat"] = seat
    return message
