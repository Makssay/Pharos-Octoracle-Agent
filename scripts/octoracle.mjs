import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { classifyIntent } from "./intent-engine.mjs";
import { evaluatePolicy } from "./safety-policy.mjs";
import { buildSkillCommand } from "./skill-router.mjs";
import { saveAuditLog, trimOutput } from "./audit-log.mjs";
import { modelStatus } from "./model-adapter.mjs";
import { answerChat } from "./chat-responder.mjs";
import { loadEnvFile } from "./env-loader.mjs";
import { followUpHint, rememberWritePlan, restoreFollowUpIntent } from "./state-store.mjs";

const agentRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const workspaceRoot = path.resolve(agentRoot, "..");
loadEnvFile(path.join(agentRoot, ".env"));

main().catch((error) => {
  console.error(`Octoracle failed: ${error.message}`);
  process.exit(1);
});

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const config = readJson("agent.config.json");
  const policies = readJson("policies.json");
  const registry = readJson("skills.registry.json");
  const skillsRoot = path.resolve(agentRoot, process.env.PHAROS_SKILLS_ROOT || config.skillsRoot || "../.agents/skills");
  const paths = { agentRoot, workspaceRoot, skillsRoot };

  if (!args.goal) {
    await runChat(config, policies, registry, paths, args);
    return;
  }

  const result = await runGoal(args.goal, config, policies, registry, paths, args);
  process.exitCode = result.exitCode || 0;
}

async function runChat(config, policies, registry, paths, args) {
  printHeader(config);
  console.log("Type a Pharos goal, or type exit.\n");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  for await (const line of rl) {
    const goal = line.trim();
    if (!goal) continue;
    if (["exit", "quit", "выход"].includes(goal.toLowerCase())) break;
    await runGoal(goal, config, policies, registry, paths, args);
    console.log("\nNext goal:");
  }
}

async function runGoal(goal, config, policies, registry, paths, args) {
  const status = modelStatus(config);
  const intent = restoreFollowUpIntent(paths.agentRoot, classifyIntent(goal));

  if (intent.type === "chat" || intent.type === "unknown") {
    const answer = await answerChat(goal, config, status);
    const auditFile = saveAuditLog(paths.agentRoot, { goal, model: status, intent, chat: { answer } });
    console.log(`\n${config.displayName || "Octoracle"}`);
    console.log("=".repeat(72));
    console.log(answer);
    console.log("=".repeat(72));
    console.log(`\nAudit saved: ${auditFile}`);
    return { exitCode: 0 };
  }

  const policy = evaluatePolicy(intent, policies, args);
  const route = buildSkillCommand(intent, registry, paths, { execute: args.execute });
  const shouldRun = policy.canRun && route.ok && !args.noRun;
  const audit = { goal, model: status, intent, policy, route };

  if (!route.ok && route.clarification) {
    const auditFile = saveAuditLog(paths.agentRoot, audit);
    console.log(`\n${config.displayName || "Octoracle"}`);
    console.log("=".repeat(72));
    console.log(route.clarification);
    console.log("=".repeat(72));
    console.log(`\nAudit saved: ${auditFile}`);
    return { exitCode: 0 };
  }

  printPlan(config, status, intent, policy, route, shouldRun);

  if (!shouldRun) {
    const auditFile = saveAuditLog(paths.agentRoot, audit);
    console.log(`\nAudit saved: ${auditFile}`);
    return { exitCode: route.ok && policy.canRun ? 0 : 1 };
  }

  const run = spawnSync(route.executable, route.args, {
    cwd: paths.workspaceRoot,
    env: process.env,
    encoding: "utf8",
    windowsHide: true
  });

  if (run.stdout) console.log(`\n${run.stdout.trimEnd()}`);
  if (run.stderr) console.error(`\n${run.stderr.trimEnd()}`);
  const deploymentResult = readDeploymentResult(route);
  if (deploymentResult) {
    console.log(formatDeploymentResult(deploymentResult));
  }
  const hint = followUpHint(intent);
  if (hint) console.log(hint);
  rememberWritePlan(paths.agentRoot, intent, route);

  audit.execution = {
    status: run.status,
    signal: run.signal,
    stdout: trimOutput(run.stdout),
    stderr: trimOutput(run.stderr),
    deploymentResult
  };
  const auditFile = saveAuditLog(paths.agentRoot, audit);
  console.log(`\nAudit saved: ${auditFile}`);
  return { exitCode: run.status || 0 };
}

function printHeader(config) {
  console.log(`\n${config.displayName || "Octoracle"}`);
  console.log("Pharos chat agent for read-only checks, guarded plans, and explicit onchain execution.\n");
}

function printPlan(config, status, intent, policy, route, shouldRun) {
  console.log(`\n${config.displayName || "Octoracle"}`);
  console.log("=".repeat(72));
  console.log(`Goal: ${intent.goal}`);
  console.log(`Model: ${status.model} (${status.reason})`);
  console.log(`Intent: ${intent.type}`);
  console.log(`Network: ${intent.network}`);
  console.log(`Risk: ${policy.risk}`);
  console.log(`Credits: ${policy.price}`);
  if (intent.addresses.length) console.log(`Addresses: ${intent.addresses.join(", ")}`);
  if (intent.txHashes.length) console.log(`Tx hashes: ${intent.txHashes.join(", ")}`);
  if (intent.details?.restoredFromPreviousPlan) console.log("Memory: restored last write plan from local session state.");
  for (const warning of policy.warnings) console.log(`WARN: ${warning}`);
  for (const confirmation of policy.confirmations) console.log(`CONFIRMATION: ${confirmation}`);
  for (const blocker of policy.blockers) console.log(`BLOCKER: ${blocker}`);
  if (route.ok) {
    console.log(`Skill: ${route.skill}`);
    console.log(`Command: ${route.executable} ${route.args.map(shellQuote).join(" ")}`);
  } else {
    console.log(`Route blocker: ${route.reason}`);
  }
  console.log(`Run: ${shouldRun ? "yes" : "no"}`);
  console.log("=".repeat(72));
}

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(agentRoot, name), "utf8"));
}

function parseArgs(argv) {
  const out = { goal: "", execute: false, noRun: false, confirm: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--goal") out.goal = argv[++i] || "";
    else if (arg === "--execute") out.execute = true;
    else if (arg === "--no-run") out.noRun = true;
    else if (arg === "--confirm") out.confirm = argv[++i] || "";
    else if (!out.goal) out.goal = arg;
  }
  return out;
}

function shellQuote(value) {
  const text = String(value);
  if (/^[A-Za-z0-9_./:\\-]+$/.test(text)) return text;
  return `"${text.replace(/"/g, '\\"')}"`;
}

function readDeploymentResult(route) {
  const args = route?.args || [];
  const outputDirIndex = args.indexOf("--output-dir");
  if (outputDirIndex < 0) return null;
  const outputDir = args[outputDirIndex + 1];
  if (!outputDir) return null;
  const file = path.join(outputDir, "deployment-result.json");
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function formatDeploymentResult(result) {
  return [
    "",
    "ONCHAIN DEPLOYMENT RESULT",
    "==========================",
    `Status: deployed`,
    `Network: ${result.network?.name || "unknown"} | chain ${result.network?.chainId || "unknown"}`,
    `Token: ${result.token?.name || "unknown"} (${result.token?.symbol || "unknown"})`,
    `Token address: ${result.contractAddress}`,
    `Deployment tx: ${result.transactionHash}`,
    `Block: ${result.blockNumber}`,
    `Gas used: ${result.gasUsed}`,
    `Deployer: ${result.deployer}`,
    `Owner: ${result.owner}`,
    `Explorer token: ${result.explorerAddressUrl}`,
    `Explorer tx: ${result.explorerTxUrl}`
  ].join("\n");
}
