from __future__ import annotations

from typing import TYPE_CHECKING

from colour_wars.agents.agent import Agent

if TYPE_CHECKING:
    from colour_wars.game import Game
    from colour_wars.player import Move


class GreedyAgent(Agent):
    """Picks the move that maximises (own tiles - opponent tiles) one ply ahead, winning immediately if possible."""

    def evaluate(self, game: Game) -> float:
        if game.winner is not None:
            return float("inf") if game.winner.player_id == self.player_id else float("-inf")
        scores = game.scores()
        own = scores.pop(self.player_id)
        return own - sum(scores.values())

    def choose_move(self, game: Game) -> Move:
        moves = game.legal_moves()
        scored = [(self.evaluate(game.simulate(m)), m) for m in moves]
        best = max(score for score, _ in scored)
        return self.rng.choice([m for score, m in scored if score == best])
