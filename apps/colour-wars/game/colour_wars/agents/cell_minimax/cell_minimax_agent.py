from colour_wars.agents.cell_minimax.cell_eval_strategy import CellEvalStrategy
from colour_wars.agents.minimax.minimax_agent import DEFAULT_DEPTH, MinimaxAgent


class CellMinimaxAgent(MinimaxAgent):
    """Minimax agent scored by owned-cell difference."""

    def __init__(self, player_id: int, name: str, symbol: str, depth: int = DEFAULT_DEPTH, seed: int | None = None):
        super().__init__(player_id, name, symbol, CellEvalStrategy(), depth, seed)
