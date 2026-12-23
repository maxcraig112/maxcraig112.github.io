"""Entry point of the windowed app: main menu -> singleplayer or online multiplayer, back to the menu after each."""
from __future__ import annotations

import pygame

from colour_wars.agents import registry
from colour_wars.app import menus
from colour_wars.app.online import run_room
from colour_wars.app.ui import Ui
from colour_wars.game import Game
from colour_wars.graphics.graphics import ExitGame, LeaveGame
from colour_wars.graphics.pygame_graphics import PygameGraphics
from colour_wars.human_player import HumanPlayer
from colour_wars.net import protocol
from colour_wars.net.connection import IS_BROWSER, connect
from colour_wars.player import Player
from colour_wars.player_factory import DEFAULT_SEATS, PlayerSpec


def build_singleplayer(settings: menus.SingleplayerSettings) -> list[Player]:
    entry = registry.get(settings.agent_key)
    players: list[Player] = [HumanPlayer(1, *DEFAULT_SEATS[0])]
    for player_id in range(2, settings.opponents + 2):
        name, symbol = DEFAULT_SEATS[player_id - 1]
        players.append(entry.build(player_id, name, symbol, depth=settings.depth if entry.takes_depth else None))
    return players


async def play_games(graphics: PygameGraphics, make_players, size: int) -> None:
    """Plays games with rematches until the player leaves (EXIT / Esc)."""
    try:
        while True:
            game = Game(make_players(), board_size=size)
            await game.play_async(graphics)
            if not await graphics.show_result(game):
                return
    except LeaveGame:
        return


async def singleplayer(ui: Ui, settings: menus.SingleplayerSettings) -> None:
    settings = await menus.singleplayer_setup(ui, settings)
    await play_games(PygameGraphics(), lambda: build_singleplayer(settings), settings.size)


async def multiplayer(ui: Ui, host_settings: menus.HostSettings, bot_choice: menus.BotChoice) -> None:
    choice = await menus.multiplayer_menu(ui)
    if choice == "host":
        settings = await menus.host_setup(ui, host_settings)
        path = protocol.host_path(settings.size, settings.max_players)
    else:
        path = protocol.join_path(await menus.join_setup(ui))
    await run_room(ui, connect(path), bot_choice)


async def run_app() -> None:
    ui = Ui()
    single = menus.SingleplayerSettings()
    host = menus.HostSettings()
    bot_choice = menus.BotChoice()
    try:
        while True:
            choice = await menus.main_menu(ui)
            try:
                if choice == "single":
                    await singleplayer(ui, single)
                else:
                    await multiplayer(ui, host, bot_choice)
            except LeaveGame:
                pass  # Back / Esc / EXIT: return to the main menu
    except ExitGame:
        pass
    finally:
        if not IS_BROWSER:
            pygame.quit()


async def run_direct(specs: list[PlayerSpec], size: int) -> None:
    """`main.py --gui cell:5 orb:3`: skip the menu and play the given line-up straight away."""
    graphics = PygameGraphics()
    try:
        await play_games(graphics, lambda: [s.build(i + 1) for i, s in enumerate(specs)], size)
    except ExitGame:
        pass
    finally:
        graphics.close()
