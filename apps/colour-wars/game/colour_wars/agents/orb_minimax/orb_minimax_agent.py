from colour_wars.agents.orb_minimax.orb_eval_strategy import OrbEvalStrategy
from colour_wars.agents.minimax.minimax_agent import DEFAULT_DEPTH, MinimaxAgent


class OrbMinimaxAgent(MinimaxAgent):
    """Minimax agent scored by dot (orb) difference."""

    def __init__(self, player_id: int, name: str, symbol: str, depth: int = DEFAULT_DEPTH, seed: int | None = None):
        super().__init__(player_id, name, symbol, OrbEvalStrategy(), depth, seed)
