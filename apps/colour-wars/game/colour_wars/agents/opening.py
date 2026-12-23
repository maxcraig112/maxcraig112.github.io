"""
Opening placement for search agents. The first move can go on any empty cell, so searching it is by far the
most expensive move (every player's placement multiplies the tree; a 10x10 board has 100 choices each).
Instead the agent places at random on a "safe" cell: off the edge, not orthogonally next to any tile, and if
possible at least 2 cells from every other tile (diagonals included).
"""
from __future__ import annotations

import random
from typing import TYPE_CHECKING

from colour_wars.cell import EMPTY

if TYPE_CHECKING:
    from colour_wars.game import Game
    from colour_wars.player import Move


def opening_candidates(game: Game) -> list[Move]:
    """Empty cells in order of preference, relaxing the rules only when nothing qualifies:
    off-edge and not touching a tile -> not touching a tile -> off-edge -> any empty cell."""
    board = game.board
    empty = board.empty_positions()
    last = board.size - 1

    def off_edge(cell: Move) -> bool:
        return 0 < cell[0] < last and 0 < cell[1] < last

    def isolated(cell: Move) -> bool:
        return all(board.owners[r, c] == EMPTY for r, c in board.neighbour_positions(*cell))

    for rule in (lambda c: off_edge(c) and isolated(c), isolated, off_edge):
        cells = [c for c in empty if rule(c)]
        if cells:
            return cells
    return empty


MIN_GAP = 2


def spaced_from_tiles(game: Game, cells: list[Move], gap: int = MIN_GAP) -> list[Move]:
    """The cells at least `gap` steps from every tile, diagonals included, so a full cell lies between them.
    Falls back to all the given cells if none qualify."""
    tiles = [(int(r), int(c)) for r, c in zip(*game.board.owners.nonzero())]
    spaced = [cell for cell in cells
              if all(max(abs(cell[0] - r), abs(cell[1] - c)) >= gap for r, c in tiles)]
    return spaced or cells


def opening_move(game: Game, rng: random.Random) -> Move:
    return rng.choice(spaced_from_tiles(game, opening_candidates(game)))
