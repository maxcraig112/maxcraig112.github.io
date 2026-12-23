"""Minimal immediate-mode widgets for the menus: buttons, steppers, an option picker and a code entry box."""
from __future__ import annotations

from dataclasses import dataclass

import pygame

from colour_wars.graphics import theme
from colour_wars.graphics.graphics import ExitGame, LeaveGame
from colour_wars.graphics.pygame_graphics import next_frame, open_window

CENTRE_X = theme.WINDOW_SIZE[0] // 2


class Ui:
    def __init__(self):
        self.screen = open_window()
        self.clock = pygame.time.Clock()
        self.title_font = theme.font(44, bold=True)
        self.heading_font = theme.font(28, bold=True)
        self.button_font = theme.font(18, bold=True)
        self.body_font = theme.font(18)
        self.small_font = theme.font(15)
        self.code_font = theme.font(48, bold=True)
        self.events: list[pygame.event.Event] = []
        self.mouse = (0, 0)
        self.clicked = False
        self.hand = False

    def begin(self, back_on_escape: bool = True) -> None:
        """Starts a frame: reads events (window close -> ExitGame, Esc -> LeaveGame) and clears the screen."""
        self.events = []
        self.clicked = False
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                raise ExitGame
            if back_on_escape and event.type == pygame.KEYDOWN and event.key == pygame.K_ESCAPE:
                raise LeaveGame
            if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
                self.clicked = True
            self.events.append(event)
        self.mouse = pygame.mouse.get_pos()
        self.hand = False
        self.screen.fill(theme.BACKGROUND)

    async def end(self) -> None:
        try:
            pygame.mouse.set_cursor(pygame.SYSTEM_CURSOR_HAND if self.hand else pygame.SYSTEM_CURSOR_ARROW)
        except (pygame.error, AttributeError):
            pass
        await next_frame(self.clock)

    def text(self, text: str, font: pygame.font.Font, colour, centre: tuple[float, float]) -> pygame.Rect:
        surface = font.render(text, True, colour)
        rect = surface.get_rect(center=centre)
        self.screen.blit(surface, rect)
        return rect

    def wrapped(self, text: str, font: pygame.font.Font, colour, centre_x: float, top: float, width: int) -> None:
        line, y = "", top
        for word in text.split():
            trial = f"{line} {word}".strip()
            if font.size(trial)[0] > width and line:
                self.text(line, font, colour, (centre_x, y))
                line, y = word, y + font.get_linesize()
            else:
                line = trial
        if line:
            self.text(line, font, colour, (centre_x, y))

    def title(self, text: str, y: float = 70) -> None:
        self.text(text, self.heading_font, theme.TEXT, (CENTRE_X, y))

    def button(self, label: str, centre: tuple[float, float], width: int = 220, height: int = 48,
               enabled: bool = True, primary: bool = False) -> bool:
        """Draws a button (filled when primary, outlined otherwise) and returns True if it was clicked this frame."""
        rect = pygame.Rect(0, 0, width, height)
        rect.center = centre
        hovered = enabled and rect.collidepoint(self.mouse)
        radius = theme.BUTTON_RADIUS
        if primary and enabled:
            pygame.draw.rect(self.screen, theme.BUTTON_HOVER if hovered else theme.TEXT, rect, border_radius=radius)
            text_colour = theme.BACKGROUND
        else:
            if hovered:
                pygame.draw.rect(self.screen, theme.TILE, rect, border_radius=radius)
            text_colour = theme.TEXT if enabled else theme.DISABLED
            pygame.draw.rect(self.screen, text_colour, rect, width=2, border_radius=radius)
        self.text(label, self.button_font, text_colour, rect.center)
        self.hand |= hovered
        return hovered and self.clicked

    def stepper(self, label: str, value: int, low: int, high: int, y: float, shown: str | None = None,
                enabled: bool = True) -> int:
        """Label on the left, [-] value [+] on the right. Returns the (possibly changed) value."""
        self.text(label, self.body_font, theme.TEXT if enabled else theme.DISABLED, (CENTRE_X - 130, y))
        if self.button("-", (CENTRE_X + 50, y), 44, 40, enabled and value > low):
            value -= 1
        self.text(shown if shown is not None else str(value), self.button_font,
                  theme.TEXT if enabled else theme.DISABLED, (CENTRE_X + 125, y))
        if self.button("+", (CENTRE_X + 200, y), 44, 40, enabled and value < high):
            value += 1
        return value

    def picker(self, options: list[str], index: int, y: float) -> int:
        """< option > cycling through a list. Returns the new index."""
        if self.button("<", (CENTRE_X - 200, y), 44, 44):
            index = (index - 1) % len(options)
        if self.button(">", (CENTRE_X + 200, y), 44, 44):
            index = (index + 1) % len(options)
        self.text(options[index], self.heading_font, theme.TEXT, (CENTRE_X, y))
        return index


@dataclass
class TextBox:
    value: str = ""
    max_length: int = 4

    def handle(self, events: list[pygame.event.Event], allowed: str) -> bool:
        """Applies typed characters; returns True when Enter is pressed."""
        for event in events:
            if event.type != pygame.KEYDOWN:
                continue
            if event.key == pygame.K_BACKSPACE:
                self.value = self.value[:-1]
            elif event.key in (pygame.K_RETURN, pygame.K_KP_ENTER):
                return True
            else:
                char = (event.unicode or "").upper()
                if char and char in allowed and len(self.value) < self.max_length:
                    self.value += char
        return False


async def message_screen(ui: Ui, heading: str, body: str) -> None:
    """Shows a message until the player clicks OK (or presses Esc)."""
    try:
        while True:
            ui.begin()
            ui.title(heading, 220)
            ui.wrapped(body, ui.body_font, theme.MUTED_TEXT, CENTRE_X, 280, 480)
            if ui.button("OK", (CENTRE_X, 420)):
                return
            await ui.end()
    except LeaveGame:
        return
