from __future__ import annotations

import random
from abc import abstractmethod
from typing import TYPE_CHECKING

from colour_wars.player import Move, Player

if TYPE_CHECKING:
    from colour_wars.game import Game


class Agent(Player):
    """Base class for automated players. Implement choose_move using game.legal_moves(), game.simulate() and game.observation()."""

    def __init__(self, player_id: int, name: str, symbol: str, seed: int | None = None):
        super().__init__(player_id, name, symbol)
        self.rng = random.Random(seed)

    @abstractmethod
    def choose_move(self, game: Game) -> Move:
        ...
