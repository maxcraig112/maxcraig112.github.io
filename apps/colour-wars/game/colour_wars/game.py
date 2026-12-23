from __future__ import annotations

import copy
from dataclasses import dataclass

import numpy as np

from colour_wars.board import DEFAULT_SIZE, STARTING_DOTS, Board, Frame
from colour_wars.graphics.graphics import Graphics
from colour_wars.graphics.headless import HeadlessGraphics
from colour_wars.player import Move, Player


class IllegalMoveError(ValueError):
    pass


@dataclass(frozen=True)
class MoveRecord:
    turn: int
    player_id: int
    move: Move
    explosions: int
    placement: bool
    frames: tuple[Frame, ...]


class Game:
    """
    Turn order and rules:
      - A player's first move places a new tile with 3 dots on any empty cell.
      - Every later move adds one dot to a cell they own.
      - A cell with 4 dots bursts: it loses 4 dots and each orthogonal neighbour gains a dot
        and switches to the bursting player's colour. Bursts can chain.
      - A player who has placed and then owns no tiles is eliminated; the last one standing wins.
    """

    def __init__(self, players: list[Player], board_size: int = DEFAULT_SIZE):
        if len(players) < 2:
            raise ValueError("Colour Wars needs at least two players")
        if len({p.player_id for p in players}) != len(players):
            raise ValueError("player ids must be unique")
        self.players = players
        self.board = Board(board_size)
        self.current_index = 0
        self.turn = 0
        self.winner: Player | None = None
        self.history: list[MoveRecord] = []
        for player in players:
            player.reset()

    @property
    def current_player(self) -> Player:
        return self.players[self.current_index]

    def player_by_id(self, player_id: int) -> Player:
        return next(p for p in self.players if p.player_id == player_id)

    def alive_players(self) -> list[Player]:
        return [p for p in self.players if p.is_alive()]

    def is_over(self) -> bool:
        return self.winner is not None

    def legal_moves(self, player: Player | None = None) -> list[Move]:
        player = player or self.current_player
        if self.is_over() or not player.is_alive():
            return []
        if not player.has_placed:
            return self.board.empty_positions()
        return self.board.positions_owned_by(player.player_id)

    def is_legal(self, move: Move, player: Player | None = None) -> bool:
        return tuple(move) in self.legal_moves(player)

    def step(self, move: Move) -> MoveRecord:
        """Applies a move for the current player and advances the turn."""
        player = self.current_player
        row, col = move
        if not self.is_legal((row, col), player):
            raise IllegalMoveError(f"{player.name} cannot play {move}")

        placement = not player.has_placed
        if not placement:
            explosions = self.board.add_dot(row, col, player.player_id)
        else:
            explosions = self.board.place(row, col, player.player_id, STARTING_DOTS)

        player.record_move()
        record = MoveRecord(self.turn, player.player_id, (row, col), explosions, placement,
                            tuple(self.board.last_frames))
        self.history.append(record)
        self._update_eliminations()
        self._advance_turn()
        return record

    def _update_eliminations(self) -> None:
        for player in self.players:
            if player.has_placed and not player.eliminated and player.tile_count(self.board) == 0:
                player.eliminated = True
        alive = self.alive_players()
        everyone_started = all(p.has_placed or p.eliminated for p in self.players)
        if len(alive) == 1 and everyone_started:
            self.winner = alive[0]

    def forfeit(self, player_id: int) -> None:
        """Removes a player who left: their tiles are cleared and play moves on if it was their turn."""
        player = self.player_by_id(player_id)
        if player.eliminated or self.is_over():
            return
        player.eliminated = True
        self.board.owners[self.board.owners == player_id] = 0
        self.board.dots[self.board.owners == 0] = 0
        was_current = self.current_player is player
        self._update_eliminations()
        alive = self.alive_players()
        if not self.is_over() and len(alive) == 1:
            self.winner = alive[0]
        if was_current and not self.is_over():
            for _ in range(len(self.players)):
                self.current_index = (self.current_index + 1) % len(self.players)
                if self.current_player.is_alive():
                    break

    def _advance_turn(self) -> None:
        self.turn += 1
        if self.is_over():
            return
        for _ in range(len(self.players)):
            self.current_index = (self.current_index + 1) % len(self.players)
            if self.current_player.is_alive():
                return

    def play_turn(self, graphics: Graphics) -> MoveRecord:
        player = self.current_player
        if player.requires_input:
            move = graphics.request_move(self, player)
        else:
            graphics.wait_for_agent(self, player)
            move = player.choose_move(self)
        record = self.step(move)
        graphics.animate_move(self, record)
        return record

    def play(self, graphics: Graphics | None = None, max_turns: int = 10_000) -> Player | None:
        """Runs the game to completion through the given Graphics. ExitGame propagates if the user quits."""
        graphics = graphics or HeadlessGraphics()
        graphics.start(self)
        while not self.is_over() and self.turn < max_turns:
            graphics.show(self)
            self.play_turn(graphics)
        graphics.show(self)
        return self.winner

    async def play_turn_async(self, graphics) -> MoveRecord:
        player = self.current_player
        if player.requires_input:
            move = await graphics.request_move(self, player)
        else:
            await graphics.wait_for_agent(self, player)
            move = player.choose_move(self)
        record = self.step(move)
        await graphics.animate_move(self, record)
        return record

    async def play_async(self, graphics, max_turns: int = 10_000) -> Player | None:
        """Same as play() for graphics whose methods are coroutines (the pygame / browser front end)."""
        graphics.start(self)
        while not self.is_over() and self.turn < max_turns:
            await graphics.show(self)
            await self.play_turn_async(graphics)
        await graphics.show(self)
        return self.winner

    def clone(self, record_frames: bool = False) -> Game:
        """Independent copy for search-based agents. Players are shallow-copied so their turn state is isolated."""
        child = Game.__new__(Game)
        child.board = self.board.copy()
        child.board.record_frames = record_frames
        child.players = [copy.copy(p) for p in self.players]
        child.current_index = self.current_index
        child.turn = self.turn
        child.winner = child.players[self.players.index(self.winner)] if self.winner else None
        child.history = list(self.history)
        return child

    def simulate(self, move: Move) -> Game:
        child = self.clone()
        child.step(move)
        return child

    def scores(self) -> dict[int, int]:
        return {p.player_id: p.tile_count(self.board) for p in self.players}

    def observation(self, player: Player | None = None) -> np.ndarray:
        """Dot planes ordered from the given player's perspective (own plane first)."""
        player = player or self.current_player
        start = self.players.index(player)
        order = [p.player_id for p in self.players[start:] + self.players[:start]]
        return self.board.encode(order)
