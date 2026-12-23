from __future__ import annotations

from abc import ABC, abstractmethod
from typing import TYPE_CHECKING

from colour_wars.board import Board

if TYPE_CHECKING:
    from colour_wars.game import Game

Move = tuple[int, int]


class Player(ABC):
    """Base class for anything that takes turns. Subclass and implement choose_move to build an agent."""

    requires_input = False

    def __init__(self, player_id: int, name: str, symbol: str):
        if player_id <= 0:
            raise ValueError("player_id must be a positive integer (0 means empty)")
        self.player_id = player_id
        self.name = name
        self.symbol = symbol
        self.has_placed = False
        self.eliminated = False
        self.moves_made = 0

    @abstractmethod
    def choose_move(self, game: Game) -> Move:
        ...

    def tile_count(self, board: Board) -> int:
        return board.tile_count(self.player_id)

    def dot_count(self, board: Board) -> int:
        return board.dot_count(self.player_id)

    def is_alive(self) -> bool:
        return not self.eliminated

    def record_move(self) -> None:
        self.has_placed = True
        self.moves_made += 1

    def reset(self) -> None:
        self.has_placed = False
        self.eliminated = False
        self.moves_made = 0

    def __repr__(self) -> str:
        return f"{type(self).__name__}(id={self.player_id}, name={self.name!r})"
