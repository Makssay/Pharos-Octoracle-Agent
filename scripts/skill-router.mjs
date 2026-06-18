import path from "node:path";

export function buildSkillCommand(intent, registry, paths, options = {}) {
  const skill = findSkillForIntent(intent.type, registry);
  if (!skill) {
    return { ok: false, reason: `No registered skill for intent: ${intent.type}` };
  }

  const script = path.resolve(paths.skillsRoot, skill.path, skill.script || "");
  const args = [];
  const outputDir = path.resolve(paths.agentRoot, "reports");

  if (intent.type === "wallet_audit") {
    const address = intent.addresses[0];
    if (!address) return missing("wallet address");
    args.push(script);
    if (intent.network === "compare") {
      args.push("--address", address, "--compare-networks");
    } else {
      args.push("--address", address, "--network", normalizeNetwork(intent.network));
    }
    args.push("--format", "console", "--no-color", "--no-explorer");
    return command(skill, script, args);
  }

  if (intent.type === "failed_tx_diagnosis") {
    const tx = intent.txHashes[0];
    if (!tx) return missing("transaction hash");
    args.push(script, "--tx", tx, "--auto-network", "--format", "console", "--no-color");
    return command(skill, script, args);
  }

  if (intent.type === "contract_debug") {
    const contract = intent.addresses[0];
    if (!contract) return missing("contract address");
    args.push(
      script,
      "--contract",
      contract,
      "--network",
      normalizeNetwork(intent.network),
      "--fetch-metadata",
      "--probe-read",
      "--format",
      "console",
      "--no-color"
    );
    return command(skill, script, args);
  }

  if (intent.type === "abi_skill_generation") {
    const contract = intent.addresses[0];
    if (!contract) return missing("contract address or ABI file");
    const skillName = safeSlug(intent.details.skillName || "pharos-generated-contract-agent");
    args.push(
      script,
      "--contract",
      contract,
      "--network",
      normalizeNetwork(intent.network),
      "--fetch-abi",
      "--generate-skill",
      "--skill-name",
      skillName,
      "--output-dir",
      path.join(outputDir, "generated-agent-skills"),
      "--format",
      "console",
      "--no-color"
    );
    return command(skill, script, args);
  }

  if (intent.type === "erc20_launch") {
    const required = ["name", "symbol", "supply", "owner", "deployer"].filter((field) => !intent.details[field]);
    if (required.length) return missing(required, clarificationForErc20(required, intent.details));
    const projectDir = path.join(outputDir, `launch-${Date.now()}`);
    args.push(
      script,
      "--name",
      intent.details.name,
      "--symbol",
      intent.details.symbol,
      "--supply",
      intent.details.supply,
      "--owner",
      intent.details.owner,
      "--deployer",
      intent.details.deployer,
      "--network",
      normalizeNetwork(intent.network),
      "--generate",
      "--backend",
      "node",
      "--output-dir",
      projectDir,
      "--install-project-scripts",
      "--format",
      "console",
      "--no-color"
    );
    if (options.execute) {
      args.push("--deploy", "--deploy-backend", "node", "--yes");
      if (normalizeNetwork(intent.network) === "mainnet") args.push("--confirm-mainnet");
    }
    return command(skill, script, args);
  }

  if (intent.type === "prospixel_action") {
    const argsBase = [script, "--network", "mainnet", "--format", "console", "--no-color"];
    if (intent.details.text) {
      argsBase.push("--text", intent.details.text);
    } else if (intent.details.image) {
      argsBase.push("--image", intent.details.image);
    } else {
      return missing(["ProsPixel text or image path"], "Что именно нарисовать в ProsPixel: текст или путь к PNG/JPG изображению?");
    }
    if (intent.details.bounds) argsBase.push("--bounds", intent.details.bounds);
    if (intent.details.maxTotalPros) argsBase.push("--max-total-pros", intent.details.maxTotalPros);
    if (options.execute) argsBase.push("--execute", "--yes", "--confirm-mainnet");
    return command(skill, script, argsBase);
  }

  return { ok: false, reason: `Unsupported routed intent: ${intent.type}` };
}

function findSkillForIntent(intentType, registry) {
  for (const [id, entry] of Object.entries(registry?.skills || {})) {
    if (entry.intent === intentType) return { id, ...entry };
  }
  return null;
}

function normalizeNetwork(network) {
  if (network === "atlantic-testnet") return "atlantic-testnet";
  return "mainnet";
}

function command(skill, script, args) {
  return {
    ok: true,
    skill: skill.name || skill.id,
    script,
    executable: "node",
    args
  };
}

function missing(fields, clarification = "") {
  const list = Array.isArray(fields) ? fields : [fields];
  return {
    ok: false,
    reason: `Missing required input: ${list.join(", ")}`,
    missingFields: list,
    clarification
  };
}

function clarificationForErc20(required, details) {
  const labels = {
    name: "название токена",
    symbol: "тикер",
    supply: "supply",
    owner: "owner address",
    deployer: "deployer address"
  };
  const missing = required.map((field) => labels[field] || field).join(", ");
  const lines = [`Мне не хватает данных для ERC20 launch plan: ${missing}.`];
  if (!details.name && details.symbol) lines.push(`Могу взять имя по умолчанию: ${details.symbol} Token.`);
  lines.push("Пришли одной строкой, например:");
  lines.push("Name: Smart Token. Symbol: SMT. Supply: 10000. Owner: 0x... Deployer: 0x...");
  lines.push("Если owner и deployer один и тот же, можно указать один адрес и написать: owner/deployer 0x...");
  return lines.join("\n");
}

function safeSlug(value) {
  return String(value || "pharos-generated-contract-agent")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "pharos-generated-contract-agent";
}
