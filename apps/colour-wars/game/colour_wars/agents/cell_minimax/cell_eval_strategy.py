from __future__ import annotations

from typing import TYPE_CHECKING

from colour_wars.agents.minimax.eval_strategy import EvalStrategy

if TYPE_CHECKING:
    from colour_wars.game import Game


class CellEvalStrategy(EvalStrategy):
    """Number of cells owned by the player minus the number owned by their opponents."""

    name = "cell"

    def evaluate(self, game: Game, player_id: int) -> float:
        owners = game.board.owners
        own = (owners == player_id).sum()
        others = ((owners != player_id) & (owners != 0)).sum()
        return float(own - others)
