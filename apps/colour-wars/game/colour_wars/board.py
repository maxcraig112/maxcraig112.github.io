from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass

import numpy as np

from colour_wars.cell import CRITICAL_MASS, EMPTY, Cell

DEFAULT_SIZE = 5
MIN_SIZE = 4
MAX_SIZE = 10
STARTING_DOTS = 3
MAX_CHAIN_WAVES = 1000


@dataclass(frozen=True)
class Frame:
    """Board state after one wave of simultaneous bursts. The first frame of a move has no bursts."""

    bursts: tuple[tuple[int, int], ...]
    owners: np.ndarray
    dots: np.ndarray


class Board:
    """
    The game grid stored as two matrices:
      owners[r, c] -> player id owning the cell (0 = empty)
      dots[r, c]   -> number of dots on the cell
    """

    def __init__(self, size: int = DEFAULT_SIZE):
        if not MIN_SIZE <= size <= MAX_SIZE:
            raise ValueError(f"board size must be between {MIN_SIZE} and {MAX_SIZE}, got {size}")
        self.size = size
        self.owners = np.zeros((size, size), dtype=np.int8)
        self.dots = np.zeros((size, size), dtype=np.int64)
        self.last_frames: list[Frame] = []
        self.record_frames = True

    def in_bounds(self, row: int, col: int) -> bool:
        return 0 <= row < self.size and 0 <= col < self.size

    def cell(self, row: int, col: int) -> Cell:
        if not self.in_bounds(row, col):
            raise IndexError(f"({row}, {col}) is outside a {self.size}x{self.size} board")
        return Cell(self, row, col)

    def cells(self) -> Iterator[Cell]:
        for row in range(self.size):
            for col in range(self.size):
                yield Cell(self, row, col)

    def neighbour_positions(self, row: int, col: int) -> list[tuple[int, int]]:
        candidates = ((row - 1, col), (row + 1, col), (row, col - 1), (row, col + 1))
        return [(r, c) for r, c in candidates if self.in_bounds(r, c)]

    def empty_positions(self) -> list[tuple[int, int]]:
        return [tuple(p) for p in np.argwhere(self.owners == EMPTY).tolist()]

    def positions_owned_by(self, player_id: int) -> list[tuple[int, int]]:
        return [tuple(p) for p in np.argwhere(self.owners == player_id).tolist()]

    def tile_count(self, player_id: int) -> int:
        return int(np.count_nonzero(self.owners == player_id))

    def dot_count(self, player_id: int) -> int:
        return int(self.dots[self.owners == player_id].sum())

    def owners_present(self) -> set[int]:
        return {int(p) for p in np.unique(self.owners) if p != EMPTY}

    def place(self, row: int, col: int, player_id: int, dots: int = STARTING_DOTS) -> int:
        self.cell(row, col).claim(player_id, dots)
        return self.resolve_explosions(player_id)

    def add_dot(self, row: int, col: int, player_id: int) -> int:
        self.cell(row, col).add_dot(player_id)
        return self.resolve_explosions(player_id)

    def explode(self, row: int, col: int, player_id: int) -> None:
        """Empties the cell and gives each neighbour (dots - 3): a 4 sends 1 each, a 6 sends 3 each, a 7 sends 4 each."""
        spread = int(self.dots[row, col]) - (CRITICAL_MASS - 1)
        self.dots[row, col] = 0
        self.owners[row, col] = EMPTY
        for r, c in self.neighbour_positions(row, col):
            self.owners[r, c] = player_id
            self.dots[r, c] += spread

    def resolve_explosions(self, player_id: int) -> int:
        """Bursts critical cells in waves until stable. When record_frames is set, each wave is kept in last_frames."""
        self.last_frames = [self.snapshot(())] if self.record_frames else []
        explosions = 0
        for _ in range(MAX_CHAIN_WAVES):
            critical = np.argwhere(self.dots >= CRITICAL_MASS)
            if len(critical) == 0:
                break
            bursts = tuple((int(r), int(c)) for r, c in critical)
            for row, col in bursts:
                self.explode(row, col, player_id)
            explosions += len(bursts)
            finished = self.owners_present() == {player_id}
            if finished:
                self.dots = np.minimum(self.dots, CRITICAL_MASS - 1)
            if self.record_frames:
                self.last_frames.append(self.snapshot(bursts))
            if finished:
                break
        return explosions

    def snapshot(self, bursts: tuple[tuple[int, int], ...] = ()) -> Frame:
        return Frame(bursts, self.owners.copy(), self.dots.copy())

    def copy(self) -> Board:
        clone = Board.__new__(Board)
        clone.size = self.size
        clone.last_frames = []
        clone.owners = self.owners.copy()
        clone.dots = self.dots.copy()
        clone.record_frames = self.record_frames
        return clone

    def to_matrix(self) -> np.ndarray:
        """Signed matrix: +dots for player 1, -dots for player 2 (handy for 2-player agents)."""
        signed = self.dots.astype(np.int64)
        signed[self.owners == 2] *= -1
        signed[self.owners > 2] = 0
        return signed

    def encode(self, player_order: list[int]) -> np.ndarray:
        """Stack of dot planes, one per player, in the given order (shape: players x size x size)."""
        return np.stack([np.where(self.owners == pid, self.dots, 0) for pid in player_order]).astype(np.int64)

    def render(self, symbols: dict[int, str] | None = None) -> str:
        symbols = symbols or {}
        header = "    " + " ".join(f"{c + 1:^3}" for c in range(self.size))
        lines = [header]
        for row in range(self.size):
            tokens = []
            for col in range(self.size):
                owner = int(self.owners[row, col])
                if owner == EMPTY:
                    tokens.append(" . ")
                else:
                    tokens.append(f"{symbols.get(owner, str(owner))}{self.dots[row, col]} ".rjust(3))
            lines.append(f"{row + 1:>3} " + " ".join(tokens))
        return "\n".join(lines)

    def __str__(self) -> str:
        return self.render()

    def __eq__(self, other: object) -> bool:
        return (
            isinstance(other, Board)
            and np.array_equal(self.owners, other.owners)
            and np.array_equal(self.dots, other.dots)
        )
