from __future__ import annotations

from typing import TYPE_CHECKING

from colour_wars.player import Move, Player

if TYPE_CHECKING:
    from colour_wars.game import Game


class NetworkPlayer(Player):
    """A seat in an online game. Its moves, the local player's included, arrive from the relay in order."""

    requires_input = True

    def __init__(self, player_id: int, name: str, symbol: str, is_local: bool = False):
        super().__init__(player_id, name, symbol)
        self.is_local = is_local

    def choose_move(self, game: Game) -> Move:
        raise RuntimeError("NetworkPlayer moves come from the relay")
