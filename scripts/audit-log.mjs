import fs from "node:fs";
import path from "node:path";

export function saveAuditLog(agentRoot, payload) {
  const dir = path.join(agentRoot, "reports");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = path.join(dir, `audit-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify({ savedAt: new Date().toISOString(), ...payload }, null, 2));
  return file;
}

export function trimOutput(value, max = 50000) {
  const text = String(value || "");
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n...[trimmed ${text.length - max} chars]`;
}
