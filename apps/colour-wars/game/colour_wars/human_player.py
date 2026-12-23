from __future__ import annotations

from typing import TYPE_CHECKING

from colour_wars.player import Move, Player

if TYPE_CHECKING:
    from colour_wars.game import Game


class HumanPlayer(Player):
    """Moves come from whichever Graphics is running the game (keyboard, mouse...)."""

    requires_input = True

    def choose_move(self, game: Game) -> Move:
        raise RuntimeError("HumanPlayer moves are supplied by Graphics.request_move")
