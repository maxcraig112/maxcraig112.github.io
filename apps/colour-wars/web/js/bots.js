/**
 * Asks a bot for its move. Searches run in a module Web Worker; if workers are unavailable (or the worker fails
 * to load) the search runs inline on the main thread instead.
 */
import { computeMove } from "./agents.js";

let worker = null;
let workerBroken = typeof Worker === "undefined";
let nextId = 1;
const pending = new Map();

function failWorker() {
  workerBroken = true;
  worker?.terminate();
  worker = null;
  for (const { request, resolve, reject } of pending.values()) {
    try {
      resolve(computeMove(request));
    } catch (error) {
      reject(error);
    }
  }
  pending.clear();
}

function getWorker() {
  if (workerBroken) return null;
  if (!worker) {
    try {
      worker = new Worker(new URL("./bot-worker.js", import.meta.url), { type: "module" });
    } catch {
      workerBroken = true;
      return null;
    }
    worker.onmessage = (event) => {
      const { id, move, error } = event.data;
      const job = pending.get(id);
      if (!job) return;
      pending.delete(id);
      if (error) job.reject(new Error(error));
      else job.resolve(move);
    };
    worker.onerror = (event) => {
      event.preventDefault?.();
      failWorker();
    };
  }
  return worker;
}

/** Resolves to [row, col] for game.currentPlayer, played by the bot `key` at `depth`. */
export function chooseBotMove(game, key, depth) {
  const request = { game: game.toJSON(), playerId: game.currentPlayer.id, key, depth };
  const target = getWorker();
  if (!target) {
    try {
      return Promise.resolve(computeMove(request));
    } catch (error) {
      return Promise.reject(error);
    }
  }
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { request, resolve, reject });
    target.postMessage({ id, request });
  });
}
