from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from colour_wars.board import Board

EMPTY = 0
CRITICAL_MASS = 4


class Cell:
    """A view onto a single position of a Board; reads and writes go straight to the board's matrices."""

    def __init__(self, board: Board, row: int, col: int):
        self.board = board
        self.row = row
        self.col = col

    @property
    def position(self) -> tuple[int, int]:
        return self.row, self.col

    @property
    def owner(self) -> int:
        return int(self.board.owners[self.row, self.col])

    @owner.setter
    def owner(self, player_id: int) -> None:
        self.board.owners[self.row, self.col] = player_id

    @property
    def dots(self) -> int:
        return int(self.board.dots[self.row, self.col])

    @dots.setter
    def dots(self, value: int) -> None:
        self.board.dots[self.row, self.col] = value

    def is_empty(self) -> bool:
        return self.owner == EMPTY

    def is_owned_by(self, player_id: int) -> bool:
        return self.owner == player_id

    def is_critical(self) -> bool:
        return self.dots >= CRITICAL_MASS

    def claim(self, player_id: int, dots: int) -> None:
        self.owner = player_id
        self.dots = dots

    def add_dot(self, player_id: int) -> None:
        self.owner = player_id
        self.dots = self.dots + 1

    def clear(self) -> None:
        self.owner = EMPTY
        self.dots = 0

    def neighbours(self) -> list[Cell]:
        return [self.board.cell(r, c) for r, c in self.board.neighbour_positions(self.row, self.col)]

    def __repr__(self) -> str:
        return f"Cell(row={self.row}, col={self.col}, owner={self.owner}, dots={self.dots})"
