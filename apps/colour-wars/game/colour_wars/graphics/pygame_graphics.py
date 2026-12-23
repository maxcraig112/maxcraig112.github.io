from __future__ import annotations

import asyncio
from typing import TYPE_CHECKING

import pygame

from colour_wars.graphics import theme
from colour_wars.graphics.animation import Animator, Position, build_move_phases
from colour_wars.graphics.graphics import ExitGame, LeaveGame
from colour_wars.graphics.renderer import Layout, Renderer

if TYPE_CHECKING:
    from colour_wars.game import Game, MoveRecord
    from colour_wars.player import Move, Player


def open_window(title: str = "Colour Wars") -> pygame.Surface:
    """Creates (or returns) the single fixed-size window shared by the menus and the board."""
    if not pygame.get_init():
        pygame.init()
    pygame.display.set_caption(title)
    surface = pygame.display.get_surface()
    if surface is None or surface.get_size() != theme.WINDOW_SIZE:
        surface = pygame.display.set_mode(theme.WINDOW_SIZE)
    return surface


async def next_frame(clock: pygame.time.Clock) -> float:
    """Shows the drawn frame and yields to the event loop (required in the browser). Returns seconds elapsed."""
    pygame.display.flip()
    await asyncio.sleep(0)
    return clock.tick(theme.FPS) / 1000


class PygameGraphics:
    """
    Windowed renderer with dot pops and burst animations, driven by Game.play_async.
    Every method that draws is a coroutine so the same code runs on the desktop and in the browser (pygbag).
    Window close raises ExitGame; the Exit button or Esc raises LeaveGame.
    """

    def __init__(self, title: str = "Colour Wars"):
        self.title = title
        self.screen: pygame.Surface | None = None
        self.layout: Layout | None = None
        self.renderer: Renderer | None = None
        self.animator: Animator | None = None
        self.clock = pygame.time.Clock()
        self.highlight_id: int | None = None
        self.hover: Position | None = None
        self.winner_banner: tuple[int, str] | None = None
        self.cursor: int | None = None
        self.status: str | None = None
        self.result_hint = "click to play again"

    def start(self, game: Game) -> None:
        self.screen = open_window(self.title)
        if self.layout is None or self.layout.size != game.board.size:
            self.layout = Layout(game.board.size)
            self.renderer = Renderer(self.layout)
        self.animator = Animator(game.board.owners, game.board.dots)
        self.highlight_id = game.current_player.player_id
        self.winner_banner = None

    def resync(self, game: Game) -> None:
        """Snaps the display to the board without animating (used after a player forfeits)."""
        self.animator = Animator(game.board.owners, game.board.dots)

    async def show(self, game: Game) -> None:
        self.highlight_id = None if game.is_over() else game.current_player.player_id
        await self.tick(game)

    async def animate_move(self, game: Game, record: MoveRecord) -> None:
        self.highlight_id = record.player_id
        self.hover = None
        self.animator.play(build_move_phases(list(record.frames), record.move, record.player_id, record.placement))
        while self.animator.busy():
            await self.tick(game)

    async def request_move(self, game: Game, player: Player) -> Move:
        legal = set(game.legal_moves(player))
        while True:
            for event in await self.tick(game, legal):
                if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
                    cell = self.layout.cell_at(*event.pos)
                    if cell in legal:
                        return cell

    async def wait_for_agent(self, game: Game, player: Player) -> None:
        waited = 0.0
        while waited < theme.AGENT_DELAY:
            waited += await self.tick(game, return_dt=True)

    async def show_result(self, game: Game) -> bool:
        """Returns True on a click (play again) and False if the player leaves via EXIT / Esc."""
        winner = game.winner
        self.winner_banner = (winner.player_id, winner.name) if winner else None
        self.highlight_id = None
        try:
            while True:
                for event in await self.tick(game):
                    if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
                        return True
        except LeaveGame:
            return False

    def close(self) -> None:
        if pygame.get_init():
            pygame.quit()
        self.screen = None
        self.layout = None

    async def tick(self, game: Game, hoverable: set[Position] | None = None, return_dt: bool = False):
        """Handles window events, advances animations and draws one frame. Returns unconsumed events (or dt)."""
        events = []
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                raise ExitGame
            if event.type == pygame.KEYDOWN and event.key == pygame.K_ESCAPE:
                raise LeaveGame
            if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1 and self.layout.over_exit(*event.pos):
                raise LeaveGame
            events.append(event)

        cell = self.layout.cell_at(*pygame.mouse.get_pos())
        self.hover = cell if hoverable and cell in hoverable else None
        over_exit = self.layout.over_exit(*pygame.mouse.get_pos())
        self._set_cursor(pygame.SYSTEM_CURSOR_HAND if self.hover or over_exit else pygame.SYSTEM_CURSOR_ARROW)

        owners, dots = self.animator.display_state()
        phase, t = self.animator.current()
        scores = [(p.player_id, int((owners == p.player_id).sum())) for p in game.players]
        self.renderer.draw(self.screen, owners, dots, phase, t, self.highlight_id, self.hover, scores,
                           self.winner_banner, self.status, self.result_hint)
        dt = await next_frame(self.clock)
        self.animator.update(dt)
        return dt if return_dt else events

    def _set_cursor(self, cursor: int) -> None:
        if cursor == self.cursor:
            return
        self.cursor = cursor
        try:
            pygame.mouse.set_cursor(cursor)
        except (pygame.error, AttributeError):
            pass
