---
title: Colour Wars
description: Play Colour Wars in the browser, against minimax bots or online with friends.
---
# Colour Wars

<img src="/games/colour-wars/preview.png" alt="Colour Wars">

A browser version of Colour Wars, originally created by JindoBlue on their "2 player game" mobile app [maxcraig112/colours-wars](https://github.com/maxcraig112/colours-wars).

<a href="/games/colour-wars/" target="_blank" rel="noopener"><strong>Play Colour Wars ↗</strong></a>

<p>
  <img src="/image/README/colour-wars-game.png" alt="A four-player Colour Wars game in progress" width="32%">
  <img src="/image/README/colour-wars-lobby.png" alt="An online lobby with a room code, two players and a bot" width="32%">
  <img src="/image/README/colour-wars-winner.png" alt="The end of a game with the Red Wins banner" width="32%">
</p>

## How to play

- On your first turn, place a tile with 3 dots on any empty cell.
- After that, add a dot to one of your own cells each turn.
- A cell with 4 dots bursts, sending a dot to each orthogonal neighbour and turning it your colour. Bursts chain.
- Wipe every other player off the board to win.

## Singleplayer

Pick a bot (random, greedy, or a minimax search scored by tiles or dots), how deep it searches, up to 3 opponents, and a grid from 4x4 to 10x10.

## Multiplayer

Choose local or online play. **Local play** passes one device between 2 to 4 players. In **online play**, host a game to get a 4-letter room code and share it. Friends join with the code, and the host can fill empty seats with bots or remove players before starting. Moves are relayed through a small Cloudflare Worker, and every player's browser runs the same game, so the boards stay in sync.
