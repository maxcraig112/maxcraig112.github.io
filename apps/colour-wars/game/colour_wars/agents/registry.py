"""
Registry of every automated player the menus, CLI and benchmark can build.

Adding an agent is one call:

    register(AgentEntry("mine", "My Agent", "What it does.", MyAgent, takes_depth=True))

The factory is called as factory(player_id, name, symbol, seed=seed) plus depth=... when takes_depth is set.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from colour_wars.agents.agent import Agent
from colour_wars.agents.cell_minimax import CellMinimaxAgent
from colour_wars.agents.greedy import GreedyAgent
from colour_wars.agents.orb_minimax import OrbMinimaxAgent
from colour_wars.agents.random_agent import RandomAgent


@dataclass(frozen=True)
class AgentEntry:
    key: str
    display_name: str
    description: str
    factory: Callable[..., Agent]
    takes_depth: bool = False

    def build(self, player_id: int, name: str, symbol: str, depth: int | None = None,
              seed: int | None = None) -> Agent:
        if self.takes_depth:
            from colour_wars.agents.minimax import DEFAULT_DEPTH
            return self.factory(player_id, name, symbol, depth=depth or DEFAULT_DEPTH, seed=seed)
        return self.factory(player_id, name, symbol, seed=seed)


_REGISTRY: dict[str, AgentEntry] = {}


def register(entry: AgentEntry) -> AgentEntry:
    key = entry.key.lower()
    if key == "human":
        raise ValueError("'human' is reserved")
    if key in _REGISTRY:
        raise ValueError(f"agent '{key}' is already registered")
    _REGISTRY[key] = entry
    return entry


def get(key: str) -> AgentEntry:
    try:
        return _REGISTRY[key.lower()]
    except KeyError:
        raise KeyError(f"unknown agent '{key}' (choose from {', '.join(_REGISTRY)})") from None


def all_entries() -> list[AgentEntry]:
    return list(_REGISTRY.values())


register(AgentEntry("random", "Random", "Plays any legal move at random.", RandomAgent))
register(AgentEntry("greedy", "Greedy", "Grabs the most tiles it can this turn.", GreedyAgent))
register(AgentEntry("cell", "Cell Minimax", "Looks ahead with minimax, scoring by tiles owned.",
                    CellMinimaxAgent, takes_depth=True))
register(AgentEntry("orb", "Orb Minimax", "Looks ahead with minimax, scoring by dots owned.",
                    OrbMinimaxAgent, takes_depth=True))
