from __future__ import annotations

import time
from typing import TYPE_CHECKING

from colour_wars.graphics.graphics import ExitGame, Graphics

if TYPE_CHECKING:
    from colour_wars.game import Game, MoveRecord
    from colour_wars.player import Move, Player

EXIT_WORDS = {"q", "quit", "exit"}


class TerminalGraphics(Graphics):
    def __init__(self, agent_delay: float = 0.0):
        self.agent_delay = agent_delay

    def show(self, game: Game) -> None:
        symbols = {p.player_id: p.symbol for p in game.players}
        scores = "  |  ".join(f"{p.name} ({p.symbol}): {p.tile_count(game.board)}" for p in game.players)
        status = "Game over" if game.is_over() else f"Turn {game.turn + 1} - {game.current_player.name} to move"
        print(f"{scores}\n{game.board.render(symbols)}\n{status}\n")

    def animate_move(self, game: Game, record: MoveRecord) -> None:
        player = game.player_by_id(record.player_id)
        row, col = record.move
        chain = f" ({record.explosions} bursts)" if record.explosions else ""
        print(f"{player.name} played {row + 1} {col + 1}{chain}\n")

    def request_move(self, game: Game, player: Player) -> Move:
        legal = set(game.legal_moves(player))
        while True:
            raw = input(f"{player.name} ({player.symbol}) enter 'row col' or 'q': ").strip().lower()
            if raw in EXIT_WORDS:
                raise ExitGame
            try:
                row, col = (int(x) - 1 for x in raw.split())
            except ValueError:
                print("Please enter two numbers, e.g. '3 2'.")
                continue
            if (row, col) in legal:
                return row, col
            print(f"Illegal move, pick {'one of your own cells' if player.has_placed else 'an empty cell'}.")

    def show_result(self, game: Game) -> bool:
        print(f"{game.winner.name} wins!" if game.winner else "No winner.")
        try:
            return input("Play again? [y/N]: ").strip().lower() in {"y", "yes"}
        except EOFError:
            return False

    def wait_for_agent(self, game: Game, player: Player) -> None:
        if self.agent_delay:
            time.sleep(self.agent_delay)
