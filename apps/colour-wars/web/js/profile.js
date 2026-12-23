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
