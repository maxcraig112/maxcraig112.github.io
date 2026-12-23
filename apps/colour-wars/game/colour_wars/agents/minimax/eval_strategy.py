from __future__ import annotations

from abc import ABC, abstractmethod
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from colour_wars.game import Game


class EvalStrategy(ABC):
    """Scores a non-terminal position from one player's point of view (higher is better for them)."""

    name: str = "eval"

    @abstractmethod
    def evaluate(self, game: Game, player_id: int) -> float:
        ...
