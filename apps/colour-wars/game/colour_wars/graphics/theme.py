BACKGROUND = (247, 246, 243)
TILE = (229, 227, 221)
TILE_HOVER = (212, 209, 201)
DOT = (255, 255, 255)
OVERLAY = (247, 246, 243, 190)

PLAYER_COLOURS = {
    1: (241, 98, 89),
    2: (20, 186, 232),
    3: (110, 196, 88),
    4: (247, 186, 52),
}

PLAYER_TINTS = {
    1: (247, 200, 192),
    2: (164, 222, 242),
    3: (196, 232, 182),
    4: (250, 226, 170),
}

SUPERSAMPLE = 2
FPS = 60

BOARD_AREA = 520
MAX_TILE_SIZE = 96
TILE_GAP_RATIO = 0.156
TILE_RADIUS_RATIO = 0.17
PIECE_RADIUS = 0.36
DOT_RADIUS = 0.075
DOT_SPREAD = 0.15

SIDE_MARGIN = 72
VERTICAL_MARGIN = 48
WINDOW_SIZE = (BOARD_AREA + 2 * SIDE_MARGIN, BOARD_AREA + 2 * VERTICAL_MARGIN)

TEXT = (34, 38, 46)
MUTED_TEXT = (118, 122, 130)
DISABLED = (196, 194, 188)
BUTTON_HOVER = (62, 68, 80)
BUTTON_RADIUS = 8

FONT_NAMES = "segoeui,helveticaneue,helvetica,arial"

POP_DURATION = 0.18
SWELL_DURATION = 0.12
FLY_DURATION = 0.22
LAND_DURATION = 0.14
AGENT_DELAY = 0.45


def font(size: int, bold: bool = False):
    """System font where available; pygame's bundled font in the browser, which has no system fonts."""
    import sys

    import pygame
    if sys.platform == "emscripten":
        return pygame.font.Font(None, round(size * 1.3))
    return pygame.font.SysFont(FONT_NAMES, size, bold=bold)
