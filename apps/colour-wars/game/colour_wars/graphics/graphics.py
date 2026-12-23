from __future__ import annotations

from abc import ABC, abstractmethod
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from colour_wars.game import Game, MoveRecord
    from colour_wars.player import Move, Player


class ExitGame(Exception):
    """Raised by a Graphics implementation when the user asks to leave."""


class LeaveGame(ExitGame):
    """The user left the current game (Exit button / Esc) but not the app: the menu catches this and returns to itself."""


class Graphics(ABC):
    """The interface Game.play uses to show the game and collect human moves."""

    def start(self, game: Game) -> None:
        pass

    @abstractmethod
    def show(self, game: Game) -> None:
        ...

    @abstractmethod
    def animate_move(self, game: Game, record: MoveRecord) -> None:
        ...

    @abstractmethod
    def request_move(self, game: Game, player: Player) -> Move:
        ...

    @abstractmethod
    def show_result(self, game: Game) -> bool:
        """Displays the outcome; returns True if the user wants a rematch."""

    def wait_for_agent(self, game: Game, player: Player) -> None:
        pass

    def close(self) -> None:
        pass
