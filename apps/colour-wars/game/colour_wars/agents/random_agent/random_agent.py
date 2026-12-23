from __future__ import annotations

from typing import TYPE_CHECKING

from colour_wars.agents.agent import Agent

if TYPE_CHECKING:
    from colour_wars.game import Game
    from colour_wars.player import Move


class RandomAgent(Agent):
    """Picks uniformly from the legal moves."""

    def choose_move(self, game: Game) -> Move:
        return self.rng.choice(game.legal_moves())
