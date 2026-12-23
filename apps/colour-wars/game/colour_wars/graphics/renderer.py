from __future__ import annotations

import numpy as np
import pygame

from colour_wars.graphics import theme
from colour_wars.graphics.animation import Phase, Position

SS = theme.SUPERSAMPLE

DOT_LAYOUTS = {
    1: [(0, 0)],
    2: [(-1, 0), (1, 0)],
    3: [(0, -0.85), (-1, 0.65), (1, 0.65)],
    4: [(-1, -1), (1, -1), (-1, 1), (1, 1)],
    5: [(-1, -1), (1, -1), (0, 0), (-1, 1), (1, 1)],
    6: [(-1, -1.1), (1, -1.1), (-1, 0), (1, 0), (-1, 1.1), (1, 1.1)],
}


class Layout:
    """Fits an n x n board into the fixed window: tiles shrink as the board grows (4x4 up to 10x10)."""

    def __init__(self, size: int):
        self.size = size
        unit = theme.BOARD_AREA / (size + (size - 1) * theme.TILE_GAP_RATIO)
        self.tile = min(theme.MAX_TILE_SIZE, int(unit))
        self.gap = max(3, round(self.tile * theme.TILE_GAP_RATIO))
        self.radius = max(4, round(self.tile * theme.TILE_RADIUS_RATIO))
        self.board_px = size * self.tile + (size - 1) * self.gap
        self.width, self.height = theme.WINDOW_SIZE
        self.left = (self.width - self.board_px) // 2
        self.top = (self.height - self.board_px) // 2
        self.pitch = self.tile + self.gap

    def cell_rect(self, row: int, col: int) -> pygame.Rect:
        return pygame.Rect(self.left + col * self.pitch, self.top + row * self.pitch, self.tile, self.tile)

    def cell_centre(self, row: float, col: float) -> tuple[float, float]:
        half = self.tile / 2
        return self.left + col * self.pitch + half, self.top + row * self.pitch + half

    def cell_at(self, x: float, y: float) -> Position | None:
        col, rem_x = divmod(x - self.left, self.pitch)
        row, rem_y = divmod(y - self.top, self.pitch)
        if 0 <= row < self.size and 0 <= col < self.size and rem_x < self.tile and rem_y < self.tile:
            return int(row), int(col)
        return None

    def exit_rect(self) -> pygame.Rect:
        return pygame.Rect(14, 10, 64, 28)

    def over_exit(self, x: float, y: float) -> bool:
        return self.exit_rect().collidepoint(x, y)


class Renderer:
    def __init__(self, layout: Layout):
        self.layout = layout
        self.canvas = pygame.Surface((layout.width * SS, layout.height * SS))
        self.score_font = theme.font(17 * SS, bold=True)
        self.exit_font = theme.font(14 * SS, bold=True)
        self.banner_font = theme.font(34 * SS, bold=True)
        self.hint_font = theme.font(15 * SS)
        self.piece_font = theme.font(max(10, layout.tile // 3) * SS, bold=True)
        self.status_font = theme.font(18 * SS)

    def draw(
        self,
        screen: pygame.Surface,
        owners: np.ndarray,
        dots: np.ndarray,
        phase: Phase | None,
        t: float,
        highlight_id: int | None,
        hover: Position | None,
        scores: list[tuple[int, int]],
        winner: tuple[int, str] | None,
        status: str | None = None,
        hint: str = "click to play again",
    ) -> None:
        canvas = self.canvas
        canvas.fill(theme.BACKGROUND)
        scales = phase.scales(t) if phase else {}

        for row in range(self.layout.size):
            for col in range(self.layout.size):
                self._draw_tile(row, col, int(owners[row, col]), highlight_id, hover)

        for row in range(self.layout.size):
            for col in range(self.layout.size):
                owner = int(owners[row, col])
                if owner:
                    x, y = self.layout.cell_centre(row, col)
                    self._draw_piece(x, y, owner, int(dots[row, col]), scales.get((row, col), 1.0))

        if phase:
            for row_f, col_f, owner, count in phase.flying(t):
                x, y = self.layout.cell_centre(row_f, col_f)
                self._draw_piece(x, y, owner, count, 0.55 if count == 1 else 0.75)

        self._draw_scores(scores)
        self._draw_exit_button()
        if status and not winner:
            label = self.status_font.render(status, True, theme.TEXT)
            canvas.blit(label, label.get_rect(center=(canvas.get_width() / 2, self.layout.top * SS / 2)))
        if winner:
            self._draw_winner(*winner, hint)

        pygame.transform.smoothscale(canvas, screen.get_size(), screen)

    def _draw_tile(self, row: int, col: int, owner: int, highlight_id: int | None, hover: Position | None) -> None:
        colour = theme.TILE
        if owner and owner == highlight_id:
            colour = theme.PLAYER_TINTS[owner]
        elif hover == (row, col):
            colour = theme.TILE_HOVER
        rect = self.layout.cell_rect(row, col)
        scaled = pygame.Rect(rect.x * SS, rect.y * SS, rect.w * SS, rect.h * SS)
        pygame.draw.rect(self.canvas, colour, scaled, border_radius=self.layout.radius * SS)

    def _draw_piece(self, x: float, y: float, owner: int, dots: int, scale: float) -> None:
        if scale <= 0.01:
            return
        tile = self.layout.tile
        radius = tile * theme.PIECE_RADIUS * scale * SS
        centre = (x * SS, y * SS)
        pygame.draw.circle(self.canvas, theme.PLAYER_COLOURS[owner], centre, radius)
        spread = tile * theme.DOT_SPREAD * scale * SS
        dot_radius = tile * theme.DOT_RADIUS * scale * SS
        if dots not in DOT_LAYOUTS:
            label = self.piece_font.render(str(dots), True, theme.DOT)
            label = pygame.transform.smoothscale_by(label, scale)
            self.canvas.blit(label, label.get_rect(center=centre))
            return
        for dx, dy in DOT_LAYOUTS[dots]:
            pygame.draw.circle(self.canvas, theme.DOT, (centre[0] + dx * spread, centre[1] + dy * spread), dot_radius)

    def _draw_scores(self, scores: list[tuple[int, int]]) -> None:
        """One row under the board: a coloured dot and tile count per player, centred."""
        labels = [(player_id, self.score_font.render(str(count), True, theme.TEXT)) for player_id, count in scores]
        dot, gap, spacing = 8 * SS, 8 * SS, 32 * SS
        total = sum(2 * dot + gap + label.get_width() for _, label in labels) + spacing * (len(labels) - 1)
        x = (self.canvas.get_width() - total) / 2
        y = (self.layout.top + self.layout.board_px + (self.layout.height - self.layout.top - self.layout.board_px) / 2) * SS
        for player_id, label in labels:
            pygame.draw.circle(self.canvas, theme.PLAYER_COLOURS[player_id], (x + dot, y), dot)
            x += 2 * dot + gap
            self.canvas.blit(label, label.get_rect(midleft=(x, y)))
            x += label.get_width() + spacing

    def _draw_exit_button(self) -> None:
        rect = self.layout.exit_rect()
        scaled = pygame.Rect(rect.x * SS, rect.y * SS, rect.w * SS, rect.h * SS)
        pygame.draw.rect(self.canvas, theme.TEXT, scaled, width=2 * SS, border_radius=theme.BUTTON_RADIUS * SS)
        label = self.exit_font.render("Exit", True, theme.TEXT)
        self.canvas.blit(label, label.get_rect(center=scaled.center))

    def _draw_winner(self, player_id: int, name: str, hint_text: str) -> None:
        shade = pygame.Surface(self.canvas.get_size(), pygame.SRCALPHA)
        shade.fill(theme.OVERLAY)
        self.canvas.blit(shade, (0, 0))

        title = self.banner_font.render(f"{name.upper()} WINS", True, theme.PLAYER_COLOURS[player_id])
        hint = self.hint_font.render(hint_text, True, theme.MUTED_TEXT)
        cx, cy = self.canvas.get_width() / 2, self.canvas.get_height() / 2
        pill = pygame.Rect(0, 0, title.get_width() + 60 * SS, title.get_height() + hint.get_height() + 40 * SS)
        pill.center = (cx, cy)
        pygame.draw.rect(self.canvas, theme.BACKGROUND, pill, border_radius=theme.BUTTON_RADIUS * SS)
        pygame.draw.rect(self.canvas, theme.TEXT, pill, width=2 * SS, border_radius=theme.BUTTON_RADIUS * SS)
        self.canvas.blit(title, title.get_rect(midtop=(cx, pill.top + 16 * SS)))
        self.canvas.blit(hint, hint.get_rect(midbottom=(cx, pill.bottom - 16 * SS)))
