from __future__ import annotations

import time
from dataclasses import dataclass
from enum import Enum

from typing import TYPE_CHECKING

from colour_wars.agents.agent import Agent
from colour_wars.agents.minimax.eval_strategy import EvalStrategy
from colour_wars.agents.opening import opening_move

if TYPE_CHECKING:
    from colour_wars.game import Game
    from colour_wars.player import Move

WIN_SCORE = 1_000_000.0
DEFAULT_DEPTH = 5


class Bound(Enum):
    EXACT = 0
    LOWER = 1
    UPPER = 2


@dataclass
class CacheEntry:
    depth: int
    value: float
    bound: Bound


@dataclass
class SearchStats:
    nodes: int = 0
    cache_hits: int = 0
    cutoffs: int = 0
    seconds: float = 0.0


class MinimaxAgent(Agent):
    """
    Depth-limited minimax with alpha-beta pruning, a transposition table and heuristic move ordering.
    The agent is the maximiser; every opponent is treated as a minimiser, so it also works with more than two players.
    The opening placement is not searched: it goes on a random cell away from the edge and other tiles.
    """

    def __init__(
        self,
        player_id: int,
        name: str,
        symbol: str,
        strategy: EvalStrategy,
        depth: int = DEFAULT_DEPTH,
        seed: int | None = None,
    ):
        super().__init__(player_id, name, symbol, seed)
        if depth < 1:
            raise ValueError("depth must be at least 1")
        self.strategy = strategy
        self.depth = depth
        self.cache: dict[tuple, CacheEntry] = {}
        self.last_stats = SearchStats()
        self.total_seconds = 0.0

    def choose_move(self, game: Game) -> Move:
        start = time.perf_counter()
        self.cache.clear()
        self.last_stats = SearchStats()
        if not game.current_player.has_placed:
            move = opening_move(game, self.rng)  # placing is the costliest search; see agents/opening.py
            self.last_stats.seconds = time.perf_counter() - start
            return move

        best_moves, best_value = [], -float("inf")
        alpha, beta = -float("inf"), float("inf")
        for move, child in self._ordered_children(game, maximising=True):
            value = self._search(child, self.depth - 1, alpha, beta)
            if value > best_value:
                best_value, best_moves = value, [move]
            elif value == best_value:
                best_moves.append(move)
            alpha = best_value - 0.5  # scores are integers: keeps ties exact so they can be broken randomly

        self.last_stats.seconds = time.perf_counter() - start
        self.total_seconds += self.last_stats.seconds
        return self.rng.choice(best_moves)

    def evaluate(self, game: Game, depth_left: int) -> float:
        if game.winner is not None:
            score = WIN_SCORE + depth_left
            return score if game.winner.player_id == self.player_id else -score
        if not game.player_by_id(self.player_id).is_alive():
            return -WIN_SCORE - depth_left
        return self.strategy.evaluate(game, self.player_id)

    def _search(self, game: Game, depth: int, alpha: float, beta: float) -> float:
        self.last_stats.nodes += 1
        if depth == 0 or game.is_over():
            return self.evaluate(game, depth)

        key = self._state_key(game)
        entry = self.cache.get(key)
        if entry and entry.depth >= depth:
            self.last_stats.cache_hits += 1
            if entry.bound is Bound.EXACT:
                return entry.value
            if entry.bound is Bound.LOWER:
                alpha = max(alpha, entry.value)
            else:
                beta = min(beta, entry.value)
            if alpha >= beta:
                return entry.value

        original_alpha, original_beta = alpha, beta
        maximising = game.current_player.player_id == self.player_id
        best = -float("inf") if maximising else float("inf")

        for _, child in self._ordered_children(game, maximising):
            value = self._search(child, depth - 1, alpha, beta)
            if maximising:
                best = max(best, value)
                alpha = max(alpha, best)
            else:
                best = min(best, value)
                beta = min(beta, best)
            if alpha >= beta:
                self.last_stats.cutoffs += 1
                break

        if best <= original_alpha:
            bound = Bound.UPPER
        elif best >= original_beta:
            bound = Bound.LOWER
        else:
            bound = Bound.EXACT
        self.cache[key] = CacheEntry(depth, best, bound)
        return best

    def _ordered_children(self, game: Game, maximising: bool) -> list[tuple[Move, Game]]:
        children = [(move, game.simulate(move)) for move in game.legal_moves()]
        children.sort(key=lambda mc: self.evaluate(mc[1], 0), reverse=maximising)
        return children

    @staticmethod
    def _state_key(game: Game) -> tuple:
        board = game.board
        flags = tuple((p.has_placed, p.eliminated) for p in game.players)
        return board.owners.tobytes(), board.dots.tobytes(), game.current_index, flags

    def __repr__(self) -> str:
        return f"{type(self).__name__}(id={self.player_id}, depth={self.depth})"
