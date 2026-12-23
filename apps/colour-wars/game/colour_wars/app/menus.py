"""Menu screens. Each is a coroutine that returns the player's choice, or raises LeaveGame on Back / Esc."""
from __future__ import annotations

from dataclasses import dataclass

import pygame

from colour_wars.agents import registry
from colour_wars.board import MAX_SIZE, MIN_SIZE
from colour_wars.app.ui import CENTRE_X, TextBox, Ui
from colour_wars.graphics import theme
from colour_wars.graphics.graphics import LeaveGame
from colour_wars.net import protocol
from colour_wars.net.connection import IS_BROWSER

DEFAULT_BOARD_SIZE = 5
DEFAULT_SEARCH_DEPTH = 3
# Python in the browser (WebAssembly) is several times slower, so deep searches are capped there.
MAX_SEARCH_DEPTH = 5 if IS_BROWSER else 8



def size_label(size: int) -> str:
    return f"{size} x {size}"


@dataclass
class SingleplayerSettings:
    agent_key: str = "cell"
    depth: int = DEFAULT_SEARCH_DEPTH
    opponents: int = 1
    size: int = DEFAULT_BOARD_SIZE


@dataclass
class HostSettings:
    size: int = DEFAULT_BOARD_SIZE
    max_players: int = 2


@dataclass
class BotChoice:
    """The last bot picked in the lobby, so the next Add bot starts from it."""
    agent_key: str = "cell"
    depth: int = DEFAULT_SEARCH_DEPTH


async def main_menu(ui: Ui) -> str:
    """Returns 'single' or 'multi'."""
    while True:
        ui.begin(back_on_escape=False)
        ui.text("Colour Wars", ui.title_font, theme.TEXT, (CENTRE_X, 190))
        if ui.button("Singleplayer", (CENTRE_X, 300), 260, primary=True):
            return "single"
        if ui.button("Multiplayer", (CENTRE_X, 364), 260, primary=True):
            return "multi"
        await ui.end()


async def singleplayer_setup(ui: Ui, settings: SingleplayerSettings) -> SingleplayerSettings:
    entries = registry.all_entries()
    keys = [e.key for e in entries]
    index = keys.index(settings.agent_key) if settings.agent_key in keys else 0
    settings.depth = min(settings.depth, MAX_SEARCH_DEPTH)
    while True:
        ui.begin()
        ui.title("Singleplayer")
        ui.text("Opponent", ui.small_font, theme.MUTED_TEXT, (CENTRE_X, 125))
        index = ui.picker([e.display_name for e in entries], index, 160)
        entry = entries[index]
        ui.wrapped(entry.description, ui.small_font, theme.MUTED_TEXT, CENTRE_X, 200, 400)
        settings.depth = ui.stepper("Search depth", settings.depth, 1, MAX_SEARCH_DEPTH, 270,
                                    shown=str(settings.depth) if entry.takes_depth else "-",
                                    enabled=entry.takes_depth)
        settings.opponents = ui.stepper("Opponents", settings.opponents, 1, protocol.MAX_PLAYERS - 1, 330)
        settings.size = ui.stepper("Grid size", settings.size, MIN_SIZE, MAX_SIZE, 390, size_label(settings.size))
        if ui.button("Back", (CENTRE_X - 120, 500), 200):
            raise LeaveGame
        if ui.button("Start", (CENTRE_X + 120, 500), 200, primary=True):
            settings.agent_key = entry.key
            return settings
        await ui.end()


async def multiplayer_menu(ui: Ui) -> str:
    """Returns 'host' or 'join'."""
    while True:
        ui.begin()
        ui.title("Multiplayer", 150)
        if ui.button("Host a game", (CENTRE_X, 270), 260, primary=True):
            return "host"
        if ui.button("Join a game", (CENTRE_X, 334), 260, primary=True):
            return "join"
        if ui.button("Back", (CENTRE_X, 470), 200):
            raise LeaveGame
        await ui.end()


async def host_setup(ui: Ui, settings: HostSettings) -> HostSettings:
    while True:
        ui.begin()
        ui.title("Host a game")
        settings.size = ui.stepper("Grid size", settings.size, MIN_SIZE, MAX_SIZE, 200, size_label(settings.size))
        settings.max_players = ui.stepper("Players", settings.max_players, protocol.MIN_PLAYERS,
                                          protocol.MAX_PLAYERS, 270)
        if ui.button("Back", (CENTRE_X - 120, 500), 200):
            raise LeaveGame
        if ui.button("Create room", (CENTRE_X + 120, 500), 200, primary=True):
            return settings
        await ui.end()


async def bot_picker(ui: Ui, choice: BotChoice, seat_name: str) -> BotChoice:
    """Picks the agent and depth for one bot seat, like the singleplayer opponent. Cancel / Esc raises LeaveGame."""
    entries = registry.all_entries()
    keys = [e.key for e in entries]
    index = keys.index(choice.agent_key) if choice.agent_key in keys else 0
    choice.depth = min(choice.depth, MAX_SEARCH_DEPTH)
    while True:
        ui.begin()
        ui.title(f"Add bot ({seat_name})")
        index = ui.picker([e.display_name for e in entries], index, 180)
        entry = entries[index]
        ui.wrapped(entry.description, ui.small_font, theme.MUTED_TEXT, CENTRE_X, 220, 400)
        choice.depth = ui.stepper("Search depth", choice.depth, 1, MAX_SEARCH_DEPTH, 300,
                                  shown=str(choice.depth) if entry.takes_depth else "-",
                                  enabled=entry.takes_depth)
        if ui.button("Cancel", (CENTRE_X - 120, 500), 200):
            raise LeaveGame
        if ui.button("Add bot", (CENTRE_X + 120, 500), 200, primary=True):
            choice.agent_key = entry.key
            return choice
        await ui.end()


async def join_setup(ui: Ui) -> str:
    box = TextBox(max_length=protocol.CODE_LENGTH)
    while True:
        ui.begin()
        ui.title("Join a game")
        submitted = box.handle(ui.events, protocol.CODE_ALPHABET)
        for i in range(protocol.CODE_LENGTH):
            x = CENTRE_X + (i - (protocol.CODE_LENGTH - 1) / 2) * 76

            slot = pygame.Rect(0, 0, 64, 80)
            slot.center = (x, 250)
            pygame.draw.rect(ui.screen, theme.TEXT, slot, width=2, border_radius=theme.BUTTON_RADIUS)
            if i < len(box.value):
                ui.text(box.value[i], ui.code_font, theme.TEXT, slot.center)
        ready = protocol.is_valid_code(box.value)
        if ui.button("Back", (CENTRE_X - 120, 500), 200):
            raise LeaveGame
        if ui.button("Join", (CENTRE_X + 120, 500), 200, enabled=ready, primary=True) or (
                submitted and ready):
            return box.value
        await ui.end()
