---
title: Colour Wars
description: Play Colour Wars in the browser, against minimax bots or online with friends.
---
# Colour Wars

A browser version of my [Colour Wars](https://github.com/maxcraig112/solving-colour-wars) engine, written in Python and running entirely in your browser through WebAssembly ([pygbag](https://github.com/pygame-web/pygbag)). It takes a few seconds to load the first time.

<iframe src="/games/colour-wars/index.html" title="Colour Wars" width="680" height="640" style="border: 0; max-width: 100%;" allow="autoplay"></iframe>

[Open the game in its own tab](/games/colour-wars/index.html)

## How to play

- On your first turn, place a tile with 3 dots on any empty cell.
- After that, add a dot to one of your own cells each turn.
- A cell with 4 dots bursts, sending a dot to each orthogonal neighbour and turning it your colour. Bursts chain.
- Wipe every other player off the board to win.

## Singleplayer

Pick a bot (random, greedy, or a minimax search scored by tiles or dots), how deep it searches, up to 3 opponents, and a grid from 4x4 to 10x10.

## Multiplayer

Host a game to get a 4-letter room code and share it. Friends join with the code, and the host can fill empty seats with bots or remove players before starting. Moves are relayed through a small Cloudflare Worker, and every player's browser runs the same game, so the boards stay in sync.
