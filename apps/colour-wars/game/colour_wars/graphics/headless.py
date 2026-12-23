from __future__ import annotations

from typing import TYPE_CHECKING

from colour_wars.graphics.graphics import Graphics

if TYPE_CHECKING:
    from colour_wars.game import Game, MoveRecord
    from colour_wars.player import Move, Player

class HeadlessGraphics(Graphics):
    """Draws nothing; used for agent-only games, simulations and tests."""

    def show(self, game: Game) -> None:
        pass

    def animate_move(self, game: Game, record: MoveRecord) -> None:
        pass

    def request_move(self, game: Game, player: Player) -> Move:
        raise RuntimeError(f"{player.name} needs input, but the game is running headless")

    def show_result(self, game: Game) -> bool:
        return False
