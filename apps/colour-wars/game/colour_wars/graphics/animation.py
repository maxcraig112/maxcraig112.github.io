from __future__ import annotations

import math
from collections import deque
from dataclasses import dataclass, field

import numpy as np

from colour_wars.board import Frame
from colour_wars.cell import CRITICAL_MASS
from colour_wars.graphics import theme

Position = tuple[int, int]


def ease_out_cubic(t: float) -> float:
    return 1 - (1 - t) ** 3


def ease_out_back(t: float, overshoot: float = 1.7) -> float:
    t -= 1
    return 1 + (overshoot + 1) * t ** 3 + overshoot * t ** 2


def bump(t: float, height: float) -> float:
    return 1 + height * math.sin(math.pi * t)


@dataclass
class Projectile:
    start: Position
    end: Position
    owner: int
    dots: int


@dataclass
class Phase:
    """One timed step of an animation: the board to draw plus per-cell scale overrides and flying pieces."""

    duration: float
    owners: np.ndarray
    dots: np.ndarray
    popping: set[Position] = field(default_factory=set)
    growing: set[Position] = field(default_factory=set)
    swelling: set[Position] = field(default_factory=set)
    projectiles: list[Projectile] = field(default_factory=list)

    def scales(self, t: float) -> dict[Position, float]:
        scales = {}
        for pos in self.popping:
            scales[pos] = bump(t, 0.22)
        for pos in self.growing:
            scales[pos] = max(0.0, ease_out_back(t))
        for pos in self.swelling:
            scales[pos] = 1 + 0.25 * ease_out_cubic(t)
        return scales

    def flying(self, t: float) -> list[tuple[float, float, int, int]]:
        e = ease_out_cubic(t)
        return [
            (p.start[0] + (p.end[0] - p.start[0]) * e, p.start[1] + (p.end[1] - p.start[1]) * e, p.owner, p.dots)
            for p in self.projectiles
        ]


def neighbours(pos: Position, size: int) -> list[Position]:
    r, c = pos
    return [(nr, nc) for nr, nc in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)) if 0 <= nr < size and 0 <= nc < size]


def build_move_phases(frames: list[Frame], move: Position, player_id: int, placed: bool) -> list[Phase]:
    first = frames[0]
    size = first.owners.shape[0]
    tapped = {move}
    phases = [Phase(theme.POP_DURATION, first.owners, first.dots,
                    popping=set() if placed else tapped, growing=tapped if placed else set())]

    previous = first
    for frame in frames[1:]:
        bursts = set(frame.bursts)
        phases.append(Phase(theme.SWELL_DURATION, previous.owners, previous.dots, swelling=bursts))

        mid_owners, mid_dots = previous.owners.copy(), previous.dots.copy()
        for r, c in bursts:
            mid_owners[r, c] = 0
            mid_dots[r, c] = 0
        projectiles = [Projectile(b, n, player_id, int(previous.dots[b]) - (CRITICAL_MASS - 1))
                       for b in bursts for n in neighbours(b, size)]
        phases.append(Phase(theme.FLY_DURATION, mid_owners, mid_dots, projectiles=projectiles))

        receivers = {p.end for p in projectiles}
        appearing = {pos for pos in receivers if mid_owners[pos] == 0}
        phases.append(Phase(theme.LAND_DURATION, frame.owners, frame.dots,
                            popping=receivers - appearing, growing=appearing))
        previous = frame
    return phases


class Animator:
    def __init__(self, owners: np.ndarray, dots: np.ndarray):
        self.owners = owners.copy()
        self.dots = dots.copy()
        self.queue: deque[Phase] = deque()
        self.elapsed = 0.0

    def play(self, phases: list[Phase]) -> None:
        self.queue.extend(phases)

    def busy(self) -> bool:
        return bool(self.queue)

    def update(self, dt: float) -> None:
        self.elapsed += dt
        while self.queue and self.elapsed >= self.queue[0].duration:
            self.elapsed -= self.queue[0].duration
            finished = self.queue.popleft()
            self.owners, self.dots = finished.owners, finished.dots
        if not self.queue:
            self.elapsed = 0.0

    def current(self) -> tuple[Phase | None, float]:
        if not self.queue:
            return None, 0.0
        phase = self.queue[0]
        return phase, min(1.0, self.elapsed / phase.duration)

    def display_state(self) -> tuple[np.ndarray, np.ndarray]:
        phase, _ = self.current()
        return (phase.owners, phase.dots) if phase else (self.owners, self.dots)
