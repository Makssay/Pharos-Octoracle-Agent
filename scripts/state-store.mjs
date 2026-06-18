import fs from "node:fs";
import path from "node:path";

const STATE_FILE = "octoracle-session-state.json";

export function loadSessionState(agentRoot) {
  const file = path.join(agentRoot, "reports", STATE_FILE);
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

export function saveSessionState(agentRoot, state) {
  const dir = path.join(agentRoot, "reports");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, STATE_FILE), JSON.stringify({ updatedAt: new Date().toISOString(), ...state }, null, 2));
}

export function rememberWritePlan(agentRoot, intent, route) {
  if (!["erc20_launch", "prospixel_action"].includes(intent.type)) return;
  if (intent.risk !== "write_plan") return;
  const state = loadSessionState(agentRoot);
  state.lastWritePlan = {
    savedAt: new Date().toISOString(),
    type: intent.type,
    network: intent.network,
    details: intent.details,
    addresses: intent.addresses,
    txHashes: intent.txHashes,
    route: route?.ok
      ? {
          skill: route.skill,
          executable: route.executable,
          args: route.args
        }
      : null
  };
  saveSessionState(agentRoot, state);
}

export function restoreFollowUpIntent(agentRoot, intent) {
  if (!isExecutionFollowUp(intent.goal)) return intent;
  const state = loadSessionState(agentRoot);
  const last = state.lastWritePlan;
  if (!last) return intent;
  if (last.type !== "erc20_launch" && last.type !== "prospixel_action") return intent;
  return {
    ...intent,
    type: last.type,
    network: last.network || intent.network,
    addresses: last.addresses || intent.addresses,
    txHashes: last.txHashes || intent.txHashes,
    risk: "write_execute",
    details: {
      ...(last.details || {}),
      wantsExecution: true,
      restoredFromPreviousPlan: true,
      restoredAt: new Date().toISOString()
    }
  };
}

export function followUpHint(intent) {
  if (intent.type === "erc20_launch" && intent.risk === "write_plan") {
    return [
      "",
      "Next step:",
      "If the plan looks correct, enable `allow write execution`, put `CONFIRM_MAINNET_EXECUTION` into the confirmation field, and send:",
      "deploy token",
      "",
      "Octoracle will reuse this last ERC20 plan, then the underlying launch skill will require the local PRIVATE_KEY."
    ].join("\n");
  }
  if (intent.type === "prospixel_action" && intent.risk === "write_plan") {
    return [
      "",
      "Next step:",
      "If the pixel plan looks correct, enable `allow write execution`, put `CONFIRM_MAINNET_EXECUTION` into the confirmation field, and send:",
      "execute pixel plan"
    ].join("\n");
  }
  return "";
}

function isExecutionFollowUp(goal) {
  const lower = String(goal || "").toLowerCase();
  return [
    "деплой токен",
    "деплой",
    "задеплой",
    "deploy token",
    "deploy it",
    "execute it",
    "выполни",
    "подтверждаю",
    "confirm",
    "execute pixel plan"
  ].some((phrase) => lower.includes(phrase));
}
