// Runs bot searches off the page's main thread so animations and the online connection keep going.
import { computeMove } from "./agents.js";

self.onmessage = (event) => {
  const { id, request } = event.data;
  try {
    self.postMessage({ id, move: computeMove(request) });
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
};
