"""
Turns relay messages into game state. Kept free of pygame so lockstep play can be tested headlessly.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from colour_wars.game import Game, MoveRecord
from colour_wars.net import protocol
from colour_wars.net.protocol import Message
from colour_wars.net.remote_player import NetworkPlayer
from colour_wars.player_factory import DEFAULT_SEATS


def seat_name(seat: int) -> str:
    return DEFAULT_SEATS[(seat - 1) % len(DEFAULT_SEATS)][0]


def _bots(message: Message) -> dict[int, dict]:
    return {b["seat"]: {"agent": b["agent"], "depth": b["depth"]} for b in message.get("bots", [])}


@dataclass
class Event:
    kind: str                      # "move", "left", "start", "lobby", "closed", "error"
    record: MoveRecord | None = None
    seat: int | None = None
    text: str = ""


@dataclass
class OnlineSession:
    """State of one client in a room: its seat, the lobby, and the current game."""

    seat: int | None = None
    host_seat: int | None = None
    code: str = ""
    size: int = 5
    max_players: int = 2
    lobby_seats: list[int] = field(default_factory=list)
    lobby_bots: dict[int, dict] = field(default_factory=dict)   # seat -> {"agent", "depth"}
    bot_seats: dict[int, dict] = field(default_factory=dict)    # bots in the running game
    game: Game | None = None
    pending_seat: int | None = None      # seat whose move we sent and are waiting to see echoed

    @property
    def pending_move(self) -> bool:
        return self.pending_seat is not None

    @property
    def is_host(self) -> bool:
        return self.seat is not None and self.seat == self.host_seat

    @property
    def my_turn(self) -> bool:
        return self._turn_of(self.seat)

    @property
    def bot_to_move(self) -> int | None:
        """The bot seat whose move this client should compute now (only the host runs bots), else None."""
        if not self.is_host or self.game is None or self.game.is_over():
            return None
        seat = self.game.current_player.player_id
        return seat if seat in self.bot_seats and self._turn_of(seat) else None

    def _turn_of(self, seat: int | None) -> bool:
        game = self.game
        return (game is not None and not game.is_over() and not self.pending_move
                and game.current_player.player_id == seat)

    def player_label(self, seat: int) -> str:
        return f"{seat_name(seat)} (bot)" if seat in self.bot_seats else seat_name(seat)

    def apply(self, message: Message) -> Event | None:
        kind = message.get("type")
        if kind == "welcome":
            self.seat, self.host_seat, self.code = message["seat"], message["host_seat"], message["code"]
        elif kind == "lobby":
            self.code, self.size, self.max_players = message["code"], message["size"], message["max_players"]
            self.host_seat, self.lobby_seats = message["host_seat"], list(message["seats"])
            self.lobby_bots = _bots(message)
            return Event("lobby")
        elif kind == "start":
            self.size = message["size"]
            self.bot_seats = _bots(message)
            self.lobby_bots = dict(self.bot_seats)
            self.lobby_seats = [s for s in message["seats"] if s not in self.bot_seats]
            players = [NetworkPlayer(s, self.player_label(s), seat_name(s)[0], is_local=(s == self.seat))
                       for s in message["seats"]]
            self.game = Game(players, board_size=self.size)
            self.pending_seat = None
            return Event("start")
        elif kind == "move":
            return self._apply_move(message)
        elif kind == "left":
            self.host_seat = message.get("host_seat", self.host_seat)
            seat = message["seat"]
            self.lobby_seats = [s for s in self.lobby_seats if s != seat]
            if self.game and any(p.player_id == seat for p in self.game.players):
                self.game.forfeit(seat)
            return Event("left", seat=seat, text=f"{seat_name(seat)} left the game")
        elif kind == "closed":
            return Event("closed", text=message.get("reason", "The room closed."))
        elif kind == "error":
            return Event("error", text=message.get("message", "Something went wrong."))
        return None

    def _apply_move(self, message: Message) -> Event | None:
        game = self.game
        seat = message.get("seat")
        if game is None or game.is_over():
            return None
        move = (message.get("row"), message.get("col"))
        if message.get("turn") != game.turn or game.current_player.player_id != seat or not game.is_legal(move):
            if seat == self.pending_seat:
                self.pending_seat = None
            return None  # every client rejects the same stale/invalid move, so boards stay in sync
        self.pending_seat = None  # the turn has moved on, so anything we sent is settled
        return Event("move", record=game.step(move), seat=seat)

    def move_message(self, move: tuple[int, int], seat: int | None = None) -> Message:
        """Builds our move, or (host only) a bot seat's move, and marks it as waiting for the echo."""
        self.pending_seat = seat if seat is not None else self.seat
        return protocol.move(self.game.turn, *move, seat=seat)
