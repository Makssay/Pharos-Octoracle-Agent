export function evaluatePolicy(intent, policies, options = {}) {
  const risk = options.execute && String(intent.risk || "").startsWith("write") ? "write_execute" : intent.risk || "unknown";
  const price = priceForIntent(intent.type, risk, policies);
  const isMainnet = intent.network === "mainnet" || intent.network === "compare";
  const wantsExecution = risk === "write_execute" || options.execute === true;
  const confirmations = [];
  const blockers = [...(intent.missing || [])];
  const warnings = [];

  if (intent.type === "unknown") {
    blockers.push("Octoracle could not map the request to a supported Pharos workflow.");
  }

  if (policies?.execution?.noPrivateKeyInChat && /private[_\s-]?key\s*[:=]\s*[a-f0-9]{20,}/i.test(intent.goal)) {
    blockers.push("Private key-like text was detected in the prompt. Put secrets in .env instead.");
  }

  if (risk === "write_plan") {
    warnings.push("This is a write-capable workflow, but Octoracle will run only planning/generation by default.");
  }

  if (wantsExecution) {
    if (policies?.execution?.requireConfirmationForWrites) {
      confirmations.push("Explicit write confirmation is required.");
    }
    if (isMainnet) {
      const phrase = policies?.execution?.mainnetConfirmationPhrase || "CONFIRM_MAINNET_EXECUTION";
      if (options.confirm !== phrase) {
        blockers.push(`Mainnet execution requires --confirm "${phrase}".`);
      }
    }
  }

  return {
    risk,
    price,
    canRun: blockers.length === 0,
    willExecuteWrite: blockers.length === 0 && wantsExecution,
    blockers,
    warnings,
    confirmations
  };
}

function priceForIntent(type, risk, policies) {
  const freeReadOnly = policies?.billing?.freeReadOnly !== false;
  if (freeReadOnly && risk === "read_only") return 0;
  const prices = policies?.billing?.prices || {};
  if (type === "erc20_launch" && risk === "write_execute") return prices.erc20_deploy ?? 0;
  if (type === "erc20_launch") return prices.erc20_launch_plan ?? 0;
  if (type === "prospixel_action" && risk === "write_execute") return prices.prospixel_execute ?? 0;
  if (type === "prospixel_action") return prices.prospixel_plan ?? 0;
  return prices[type] ?? 0;
}
