from __future__ import annotations

from dataclasses import dataclass

from colour_wars.agents import registry
from colour_wars.agents.minimax import DEFAULT_DEPTH
from colour_wars.human_player import HumanPlayer
from colour_wars.player import Player

DEFAULT_SEATS = [("Red", "R"), ("Blue", "B"), ("Green", "G"), ("Yellow", "Y")]


@dataclass(frozen=True)
class PlayerSpec:
    """A parsed player string such as 'human', 'random', 'greedy', 'cell:5' or 'orb:3'."""

    kind: str
    depth: int | None = None

    @property
    def label(self) -> str:
        return f"{self.kind}:{self.depth}" if self.depth is not None else self.kind

    @property
    def is_human(self) -> bool:
        return self.kind == "human"

    def build(self, player_id: int, name: str | None = None, symbol: str | None = None,
              seed: int | None = None) -> Player:
        seat_name, seat_symbol = DEFAULT_SEATS[(player_id - 1) % len(DEFAULT_SEATS)]
        name, symbol = name or seat_name, symbol or seat_symbol
        if self.is_human:
            return HumanPlayer(player_id, name, symbol)
        return registry.get(self.kind).build(player_id, name, symbol, depth=self.depth, seed=seed)


def available_specs() -> str:
    names = ["human"] + [e.key + ("[:depth]" if e.takes_depth else "") for e in registry.all_entries()]
    return ", ".join(names)


def parse_player_spec(text: str) -> PlayerSpec:
    kind, _, depth = text.strip().lower().partition(":")
    if kind == "human" and not depth:
        return PlayerSpec(kind)
    try:
        entry = registry.get(kind)
    except KeyError:
        raise ValueError(f"unknown player '{text}' (choose from {available_specs()})") from None
    if not entry.takes_depth:
        if depth:
            raise ValueError(f"'{kind}' does not take a depth")
        return PlayerSpec(kind)
    if depth and not (depth.isdigit() and int(depth) >= 1):
        raise ValueError(f"depth in '{text}' must be a positive integer")
    return PlayerSpec(kind, int(depth) if depth else DEFAULT_DEPTH)
