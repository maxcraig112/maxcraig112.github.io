"""Online multiplayer screens: connecting, the lobby, the networked game and its result."""
from __future__ import annotations

import pygame

from colour_wars.agents import registry
from colour_wars.agents.agent import Agent
from colour_wars.app.menus import BotChoice, bot_picker, size_label
from colour_wars.app.ui import CENTRE_X, Ui, message_screen
from colour_wars.graphics import theme
from colour_wars.graphics.graphics import LeaveGame
from colour_wars.graphics.pygame_graphics import PygameGraphics
from colour_wars.net import protocol
from colour_wars.net.connection import Connection
from colour_wars.net.session import OnlineSession, seat_name


class RoomClosed(Exception):
    pass


def _drain(connection: Connection, session: OnlineSession) -> list:
    """Applies every waiting message; raises RoomClosed with a reason if the room or connection ended."""
    events = []
    for message in connection.poll():
        event = session.apply(message)
        if event is None:
            continue
        if event.kind in ("closed", "error"):
            raise RoomClosed(event.text)
        events.append(event)
    if connection.status == "closed":
        raise RoomClosed(connection.error or "Disconnected from the relay.")
    return events


async def run_room(ui: Ui, connection: Connection, bot_choice: BotChoice | None = None) -> None:
    """Connect -> lobby -> games, until the player leaves or the room closes."""
    session = OnlineSession()
    try:
        try:
            await _lobby(ui, connection, session, bot_choice or BotChoice())
            graphics = PygameGraphics()
            while True:
                await _play(connection, session, graphics)
                if not await _result(connection, session, graphics):
                    return
        except RoomClosed as closed:
            await message_screen(ui, "Room closed", str(closed))
    finally:
        connection.close()


async def _lobby(ui: Ui, connection: Connection, session: OnlineSession, bot_choice: BotChoice) -> None:
    """Waits in the lobby until the host starts. Back / Esc raises LeaveGame."""
    while True:
        add_bot_seat = None
        for event in _drain(connection, session):
            if event.kind == "start":
                return
        ui.begin()
        if session.seat is None:
            ui.title("Connecting...", 260)
        else:
            ui.text("ROOM CODE", ui.small_font, theme.MUTED_TEXT, (CENTRE_X, 70))
            ui.text(session.code, ui.code_font, theme.TEXT, (CENTRE_X, 115))
            taken = len(session.lobby_seats) + len(session.lobby_bots)
            ui.text(f"{size_label(session.size)} grid  -  {taken}/{session.max_players} players",
                    ui.small_font, theme.MUTED_TEXT, (CENTRE_X, 160))
            for i, seat in enumerate(range(1, session.max_players + 1)):
                if _lobby_row(ui, connection, session, seat, 210 + i * 54):
                    add_bot_seat = seat
            if session.is_host:
                ready = len(session.lobby_seats) + len(session.lobby_bots) >= protocol.MIN_PLAYERS
                if ui.button("Start", (CENTRE_X + 120, 500), 200, enabled=ready, primary=True):
                    connection.send(protocol.start())
                hint = "Share the code, then press Start" if ready else "Share the code with your friends"
            else:
                hint = "Waiting for the host to start"
            ui.text(hint, ui.small_font, theme.MUTED_TEXT, (CENTRE_X, 440))
        if ui.button("Leave", (CENTRE_X - 120 if session.is_host else CENTRE_X, 500), 200):
            raise LeaveGame
        await ui.end()
        if add_bot_seat is not None:
            try:
                choice = await bot_picker(ui, bot_choice, seat_name(add_bot_seat))
                connection.send(protocol.add_bot(add_bot_seat, choice.agent_key, choice.depth))
            except LeaveGame:
                pass  # cancelled: back to the lobby


def bot_description(bot: dict) -> str:
    try:
        entry = registry.get(bot["agent"])
    except KeyError:
        return bot["agent"]
    return f"{entry.display_name} (depth {bot['depth']})" if entry.takes_depth else entry.display_name


def build_bot(session: OnlineSession, seat: int) -> Agent:
    """The host's local agent for a bot seat. An agent this build doesn't know falls back to Random."""
    bot = session.bot_seats.get(seat, {})
    try:
        entry = registry.get(bot.get("agent", "random"))
    except KeyError:
        entry = registry.get("random")
    return entry.build(seat, seat_name(seat), seat_name(seat)[0], depth=bot.get("depth"))


def _lobby_row(ui: Ui, connection: Connection, session: OnlineSession, seat: int, y: float) -> bool:
    """One seat: a player, a bot or an open seat. The host gets a button to add a bot / remove a bot or player.
    Returns True when the host clicked Add bot on this seat."""
    pill = pygame.Rect(0, 0, 400, 44)
    pill.center = (CENTRE_X, y)
    is_bot, is_human = seat in session.lobby_bots, seat in session.lobby_seats
    if is_human or is_bot:
        pygame.draw.rect(ui.screen, theme.TILE, pill, border_radius=theme.BUTTON_RADIUS)
        pygame.draw.circle(ui.screen, theme.PLAYER_COLOURS[seat], (pill.left + 22, pill.centery), 8)
    else:
        pygame.draw.rect(ui.screen, theme.DISABLED, pill, width=2, border_radius=theme.BUTTON_RADIUS)
    if is_human:
        tags = [t for t, on in (("you", seat == session.seat), ("host", seat == session.host_seat)) if on]
        label, colour = seat_name(seat) + (f"  ({', '.join(tags)})" if tags else ""), theme.TEXT
    elif is_bot:
        label, colour = f"{seat_name(seat)}  -  {bot_description(session.lobby_bots[seat])}", theme.TEXT
    else:
        label, colour = "Open", theme.MUTED_TEXT
    ui.text(label, ui.body_font, colour, (pill.left + 42 + ui.body_font.size(label)[0] / 2, pill.centery))

    if not session.is_host:
        return False
    button = (pill.right - 54, pill.centery)
    if is_bot and ui.button("Remove", button, 92, 32):
        connection.send(protocol.remove_bot(seat))
    elif is_human and seat != session.seat and ui.button("Remove", button, 92, 32):
        connection.send(protocol.kick(seat))
    elif not is_human and not is_bot:
        return ui.button("Add bot", button, 92, 32)
    return False


def _status(session: OnlineSession) -> str:
    game = session.game
    me = next((p for p in game.players if p.player_id == session.seat), None)
    if me is None or not me.is_alive():
        return "You're out - spectating"
    if session.pending_move:
        return "Sending..."
    if session.my_turn:
        return f"Your turn ({me.name})"
    if game.current_player.player_id in session.bot_seats:
        return f"{game.current_player.name} is thinking"
    return f"Waiting for {game.current_player.name}"


async def _play(connection: Connection, session: OnlineSession, graphics: PygameGraphics) -> None:
    game = session.game
    graphics.start(game)
    bots: dict[int, Agent] = {}
    while not session.game.is_over():
        if session.game is not game:  # the host restarted
            game, bots = session.game, {}
            graphics.start(game)
        for event in _drain(connection, session):
            if event.kind == "move" and session.game is game:
                graphics.status = None
                await graphics.animate_move(game, event.record)
            elif event.kind == "left" and session.game is game:
                graphics.resync(game)
        if game.is_over():
            break
        graphics.status = _status(session)
        graphics.highlight_id = game.current_player.player_id
        bot_seat = session.bot_to_move
        if bot_seat is not None:  # we are the host: think for the bot, then send its move like anyone else's
            await graphics.wait_for_agent(game, game.current_player)
            agent = bots.setdefault(bot_seat, build_bot(session, bot_seat))
            connection.send(session.move_message(agent.choose_move(game), seat=bot_seat))
            continue
        legal = set(game.legal_moves()) if session.my_turn else None
        for event in await graphics.tick(game, legal):
            if legal and event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
                cell = graphics.layout.cell_at(*event.pos)
                if cell in legal:
                    connection.send(session.move_message(cell))
                    legal = None
    graphics.status = None


async def _result(connection: Connection, session: OnlineSession, graphics: PygameGraphics) -> bool:
    """Shows the winner. The host clicks to start a rematch; everyone else waits. False if the player leaves."""
    game = session.game
    winner = game.winner
    graphics.winner_banner = (winner.player_id, winner.name) if winner else None
    graphics.highlight_id = None
    try:
        while True:
            for event in _drain(connection, session):
                if event.kind == "start":
                    graphics.winner_banner = None
                    return True
            enough = len(session.lobby_seats) + len(session.bot_seats) >= protocol.MIN_PLAYERS
            if session.is_host:
                graphics.result_hint = "click for a rematch" if enough else "everyone else left - Esc to leave"
            else:
                graphics.result_hint = "waiting for the host... (Esc to leave)"
            for event in await graphics.tick(game):
                if session.is_host and enough and event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
                    connection.send(protocol.start())
    except LeaveGame:
        return False
