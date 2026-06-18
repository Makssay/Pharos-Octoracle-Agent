const ADDRESS_RE = /\b0x[a-fA-F0-9]{40}\b/g;
const TX_HASH_RE = /\b0x[a-fA-F0-9]{64}\b/g;

export function classifyIntent(goal) {
  const text = String(goal || "").trim();
  const lower = text.toLowerCase();
  const addresses = uniqueMatches(text, ADDRESS_RE);
  const txHashes = uniqueMatches(text, TX_HASH_RE);
  const network = detectNetwork(lower);

  if (isChatRequest(lower)) {
    return baseIntent("chat", text, network, addresses, txHashes, { risk: "chat" });
  }

  const wantsExecution = hasAny(lower, [
    "execute",
    "broadcast",
    "deploy now",
    "run deploy",
    "send transaction",
    "отправь транзакцию",
    "сделай транзакцию",
    "задеплой сейчас",
    "выполни транзакцию"
  ]);

  if (txHashes.length && hasAny(lower, ["fail", "failed", "revert", "ошиб", "почему", "упал", "откат", "reverted"])) {
    return baseIntent("failed_tx_diagnosis", text, network, addresses, txHashes, { risk: "read_only" });
  }

  if (hasAny(lower, ["prospixel", "pros pixel", "pixel", "пиксел", "draw", "image", "рисун", "нарис", "canvas"])) {
    const details = {
      text: extractField(text, ["text", "текст"]),
      image: extractField(text, ["image", "картинка", "изображение"]),
      bounds: extractBounds(text),
      maxTotalPros: extractNumberAfter(lower, ["max pros", "pros cap", "лимит pros", "макс pros"]),
      wantsExecution
    };
    return baseIntent("prospixel_action", text, network, addresses, txHashes, {
      risk: wantsExecution ? "write_execute" : "write_plan",
      details
    });
  }

  if (hasAny(lower, ["erc20", "token launch", "launch token", "deploy token", "create token", "токен", "запусти токен", "создай токен", "саплай", "тикер"])) {
    const details = inferErc20Details(text, lower, addresses, wantsExecution);
    return baseIntent("erc20_launch", text, network, addresses, txHashes, {
      risk: wantsExecution ? "write_execute" : "write_plan",
      details
    });
  }

  if (hasAny(lower, ["abi", "generate skill", "agent skill", "сгенер", "сделай скилл", "abi-to-agent"])) {
    const details = {
      skillName: extractField(text, ["skill name", "name", "название"]) || "pharos-generated-contract-agent"
    };
    return baseIntent("abi_skill_generation", text, network, addresses, txHashes, { risk: "read_only", details });
  }

  if (addresses.length && hasAny(lower, ["contract", "debug", "inspect", "proxy", "bytecode", "контракт", "дебаг", "проверь контракт", "методы"])) {
    return baseIntent("contract_debug", text, network, addresses, txHashes, { risk: "read_only" });
  }

  if (addresses.length && hasAny(lower, ["wallet", "balance", "audit", "readiness", "кошел", "баланс", "актив", "готов", "проверь адрес"])) {
    return baseIntent("wallet_audit", text, network, addresses, txHashes, { risk: "read_only" });
  }

  if (txHashes.length) {
    return baseIntent("failed_tx_diagnosis", text, network, addresses, txHashes, { risk: "read_only" });
  }

  if (addresses.length) {
    return baseIntent("wallet_audit", text, network, addresses, txHashes, { risk: "read_only" });
  }

  return baseIntent("unknown", text, network, addresses, txHashes, { risk: "chat" });
}

function inferErc20Details(text, lower, addresses, wantsExecution) {
  const symbolFromTicker = extractField(text, ["symbol", "ticker", "тикер"]);
  const supplyFromField = extractField(text, ["supply", "саплай", "эмиссия"]);
  const ownerFromField = extractAddressField(text, ["owner", "владелец"]);
  const deployerFromField = extractAddressField(text, ["deployer", "деплоер", "signer"]);
  const bareSupply = supplyFromField || extractNumberAfter(lower, ["саплай", "supply"]);
  const explicitName = extractField(text, ["name", "token name", "название", "имя"]) || extractWordAfterLabels(text, ["name", "название", "имя"]);
  const bareName = normalizeTokenName(explicitName || inferNameFromTicker(symbolFromTicker || extractTickerFromText(text)));
  const bareSymbol = symbolFromTicker || extractTickerFromText(text) || inferSymbolFromName(bareName);

  return {
    name: bareName,
    symbol: bareSymbol,
    supply: bareSupply,
    owner: ownerFromField || addresses[0],
    deployer: deployerFromField || addresses[1] || addresses[0],
    wantsExecution
  };
}

function baseIntent(type, goal, network, addresses, txHashes, extra = {}) {
  return {
    type,
    goal,
    network,
    addresses,
    txHashes,
    risk: extra.risk || "read_only",
    details: extra.details || {},
    missing: extra.missing || []
  };
}

function uniqueMatches(text, re) {
  return [...new Set(String(text || "").match(re) || [])];
}

function hasAny(lower, words) {
  return words.some((word) => lower.includes(word));
}

function isChatRequest(lower) {
  return hasAny(lower, [
    "что ты умеешь",
    "что умеешь",
    "расскажи",
    "помощь",
    "привет",
    "help",
    "what can you do",
    "capabilities",
    "commands",
    "who are you"
  ]);
}

function detectNetwork(lower) {
  const mentionsMainnet = hasAny(lower, ["mainnet", "мейннет", "main net"]);
  const mentionsTestnet = hasAny(lower, ["testnet", "atlantic", "тестнет", "тест"]);
  const wantsCompare = hasAny(lower, ["compare", "across", "both", "сравн", "обе", "оба", "testnet and mainnet", "mainnet and testnet"]);
  if ((mentionsMainnet && mentionsTestnet) || wantsCompare) return "compare";
  if (mentionsTestnet) return "atlantic-testnet";
  return "mainnet";
}

function extractField(text, labels) {
  for (const label of labels) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const patterns = [
      new RegExp(`${escaped}\\s*[:=]\\s*([^\\n\\r,.;]+)`, "i"),
      new RegExp(`-\\s*${escaped}\\s*[:=]\\s*([^\\n\\r,.;]+)`, "i")
    ];
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match?.[1]) return cleanupValue(match[1]);
    }
  }
  return "";
}

function extractAddressField(text, labels) {
  const value = extractField(text, labels);
  const match = value.match(ADDRESS_RE);
  return match?.[0] || "";
}

function extractBounds(text) {
  const match = text.match(/bounds?\s*[:=]\s*([0-9,\s;xX-]+)/i);
  return match?.[1]?.trim() || "";
}

function extractNumberAfter(lower, labels) {
  for (const label of labels) {
    const idx = lower.indexOf(label);
    if (idx >= 0) {
      const chunk = lower.slice(idx, idx + 80);
      const match = chunk.match(/([0-9]+(?:[.,][0-9]+)?)/);
      if (match) return match[1].replace(",", ".");
    }
  }
  const generic = lower.match(/\b(?:supply|саплай)\s+([0-9]+(?:[.,][0-9]+)?)\b/i);
  return generic?.[1]?.replace(",", ".") || "";
}

function extractTickerFromText(text) {
  const tickerMatch = text.match(/\b(?:тикер|ticker|symbol)\s+([A-Za-z0-9]{2,12})\b/i);
  if (tickerMatch?.[1]) return tickerMatch[1].toUpperCase();
  const uppercase = [...text.matchAll(/\b[A-Z0-9]{2,12}\b/g)].map((match) => match[0]);
  return uppercase.find((word) => !/^\d+$/.test(word) && !["ERC20", "PROS", "PHRS"].includes(word)) || "";
}

function inferNameFromTicker(symbol) {
  if (!symbol) return "";
  return `${symbol} Token`;
}

function extractWordAfterLabels(text, labels) {
  for (const label of labels) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = text.match(new RegExp(`${escaped}\\s+([A-Za-zА-Яа-я0-9][A-Za-zА-Яа-я0-9 -]{1,40})`, "i"));
    if (match?.[1]) return cleanupValue(match[1].split(/,|\.|;|\bтикер\b|\bsymbol\b|\bsupply\b|\bсаплай\b/i)[0]);
  }
  return "";
}

function normalizeTokenName(name) {
  const value = cleanupValue(name);
  if (!value) return "";
  if (/\btoken\b/i.test(value)) return titleCase(value);
  if (/^[A-Za-z0-9]{2,16}$/.test(value)) return `${titleCase(value)} Token`;
  return titleCase(value);
}

function inferSymbolFromName(name) {
  const words = String(name || "")
    .replace(/\btoken\b/gi, "")
    .match(/[A-Za-z0-9]+/g) || [];
  const joined = words.join("");
  if (!joined) return "";
  return joined.slice(0, 8).toUpperCase();
}

function titleCase(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\b[a-zа-я0-9]/gi, (char) => char.toUpperCase());
}

function cleanupValue(value) {
  return String(value || "")
    .replace(/^["']|["']$/g, "")
    .replace(/\s+#.*$/g, "")
    .trim();
}
