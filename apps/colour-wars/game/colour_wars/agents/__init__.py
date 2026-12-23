from colour_wars.agents.agent import Agent
from colour_wars.agents.cell_minimax import CellEvalStrategy, CellMinimaxAgent
from colour_wars.agents.greedy import GreedyAgent
from colour_wars.agents.minimax import DEFAULT_DEPTH, EvalStrategy, MinimaxAgent
from colour_wars.agents.orb_minimax import OrbEvalStrategy, OrbMinimaxAgent
from colour_wars.agents.random_agent import RandomAgent

__all__ = [
    "DEFAULT_DEPTH",
    "Agent",
    "CellEvalStrategy",
    "CellMinimaxAgent",
    "EvalStrategy",
    "GreedyAgent",
    "MinimaxAgent",
    "OrbEvalStrategy",
    "OrbMinimaxAgent",
    "RandomAgent",
]
