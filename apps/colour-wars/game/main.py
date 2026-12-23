# /// script
# dependencies = ["numpy"]
# ///
"""
Colour Wars.

    python main.py                       open the menu (singleplayer / online multiplayer)
    python main.py human cell:5          play in the terminal
    python main.py --gui cell:5 orb:3    skip the menu and play in a window

The same file is the browser entry point when packaged with pygbag (see apps/colour-wars/build_web.py).
Source: https://github.com/maxcraig112/solving-colour-wars
"""
import argparse
import asyncio
import sys

from colour_wars import ExitGame, Game, TerminalGraphics
from colour_wars.board import DEFAULT_SIZE, MAX_SIZE, MIN_SIZE
from colour_wars.player_factory import DEFAULT_SEATS, PlayerSpec, available_specs, parse_player_spec


def spec_argument(text: str) -> PlayerSpec:
    try:
        return parse_player_spec(text)
    except ValueError as error:
        raise argparse.ArgumentTypeError(str(error)) from error


def size_argument(text: str) -> int:
    if not (text.isdigit() and MIN_SIZE <= int(text) <= MAX_SIZE):
        raise argparse.ArgumentTypeError(f"size must be a whole number from {MIN_SIZE} to {MAX_SIZE}")
    return int(text)


def play_terminal(specs: list[PlayerSpec], size: int) -> None:
    graphics = TerminalGraphics()
    try:
        while True:
            game = Game([spec.build(i + 1) for i, spec in enumerate(specs)], board_size=size)
            game.play(graphics)
            if not graphics.show_result(game):
                break
    except (ExitGame, KeyboardInterrupt):
        pass
    finally:
        graphics.close()


async def main() -> None:
    from colour_wars.app.app import run_app, run_direct

    if sys.platform == "emscripten":
        await run_app()
        return

    parser = argparse.ArgumentParser(description="Play Colour Wars. With no arguments the menu opens.")
    parser.add_argument("players", nargs="*", type=spec_argument,
                        help=f"2-4 players in turn order: {available_specs()}")
    parser.add_argument("--size", type=size_argument, default=DEFAULT_SIZE,
                        help=f"board width/height, {MIN_SIZE}-{MAX_SIZE} (default {DEFAULT_SIZE})")
    parser.add_argument("--gui", action="store_true", help="play the given players in a window")
    args = parser.parse_args()

    if not args.players:
        await run_app()
        return
    if not 2 <= len(args.players) <= len(DEFAULT_SEATS):
        parser.error("choose between 2 and 4 players")
    if args.gui:
        await run_direct(args.players, args.size)
    else:
        play_terminal(args.players, args.size)


if __name__ == "__main__":
    asyncio.run(main())
