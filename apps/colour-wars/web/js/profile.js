/** The player's chosen name, remembered in this browser. */
import { cleanName } from "./protocol.js";

const KEY = "colour-wars-name";

export function savedName() {
  try {
    return cleanName(localStorage.getItem(KEY) ?? "");
  } catch {
    return "";
  }
}

export function saveName(name) {
  try {
    if (cleanName(name)) localStorage.setItem(KEY, cleanName(name));
    else localStorage.removeItem(KEY);
  } catch {
    // storage unavailable (private mode): the name lasts for this visit only
  }
}

const ID_KEY = "colour-wars-player";

/** A random id for this browser, so the relay can give you your seat back if you drop out and rejoin. */
export function playerId() {
  try {
    let id = localStorage.getItem(ID_KEY);
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(ID_KEY, id);
    }
    return id;
  } catch {
    return ""; // storage blocked: rejoining still works, just without a preferred seat
  }
}
