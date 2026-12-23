from __future__ import annotations

from typing import TYPE_CHECKING

from colour_wars.agents.minimax.eval_strategy import EvalStrategy

if TYPE_CHECKING:
    from colour_wars.game import Game


class OrbEvalStrategy(EvalStrategy):
    """Total dots (orbs) owned by the player minus those owned by their opponents."""

    name = "orb"

    def evaluate(self, game: Game, player_id: int) -> float:
        board = game.board
        own = board.dots[board.owners == player_id].sum()
        others = board.dots[(board.owners != player_id) & (board.owners != 0)].sum()
        return float(own - others)
