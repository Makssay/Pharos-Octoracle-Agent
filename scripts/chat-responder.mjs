import { chatWithModel } from "./model-adapter.mjs";

export async function answerChat(goal, config, status) {
  const language = preferredLanguage(goal);

  if (isCapabilityQuestion(goal)) {
    const base = capabilitiesText(status, language);
    if (!status.enabled) return base;
    return withModelNote(
      base,
      await tryModel(config, [
        {
          role: "system",
          content:
            `You are Octoracle, a Pharos onchain operations agent. Answer in ${languageName(language)}. ` +
            "Add 2-4 concise practical examples of what you can help with. Do not ask for private keys."
        },
        { role: "user", content: goal }
      ])
    );
  }

  const modelAnswer = await tryModel(config, [
    {
      role: "system",
      content:
        `You are Octoracle, a Pharos onchain operations agent. Answer briefly in ${languageName(language)}. ` +
        "You can explain your abilities and help the user form safe Pharos goals. " +
        "Never ask for private keys in chat. For onchain writes, say that explicit confirmation is required."
    },
    { role: "user", content: goal }
  ]);

  return modelAnswer || capabilitiesText(status, language);
}

async function tryModel(config, messages) {
  try {
    return await chatWithModel(config, messages);
  } catch (error) {
    return `AI model call failed: ${error.message}`;
  }
}

function withModelNote(base, modelAnswer) {
  if (!modelAnswer) return base;
  return `${base}\n\nAI model check:\n${modelAnswer}`;
}

export function capabilitiesText(status, language = "ru") {
  const modelLine = status.enabled
    ? `AI fallback: enabled (${status.model}).`
    : `AI fallback: not active yet (${status.reason}).`;

  if (language === "en") {
    return [
      "I am Octoracle, an AI agent for Pharos onchain operations.",
      "",
      "What I can do:",
      "- Audit wallets: balance, nonce, gas readiness, activity score, and known tokens across mainnet/testnet.",
      "- Diagnose failed transactions: receipt status, gas usage, calldata selector, revert reason, and safe next actions.",
      "- Review contracts: bytecode, ABI/metadata, proxy slots, read/write methods, and risky functions.",
      "- Prepare ERC20 launches: token parameters, safety checks, generated launch project, and guarded mainnet deployment.",
      "- Plan ProsPixel actions: images, text, bounds, 400-pixel batches, and cost guards.",
      "- Generate agent-ready Skills from ABI files or verified contract addresses.",
      "",
      "How I work:",
      "1. Understand the goal.",
      "2. Pick the right Pharos Skill.",
      "3. Run read-only preflight checks.",
      "4. Require explicit confirmation for mainnet writes.",
      "5. Save a local audit log.",
      "",
      "Examples:",
      "- Audit wallet 0x... across Pharos mainnet and testnet",
      "- Diagnose failed Pharos transaction 0x...",
      "- Check contract 0x... on Pharos mainnet",
      "- Plan ERC20 token launch on mainnet. Name: ... Symbol: ... Supply: ... Owner: 0x... Deployer: 0x...",
      "",
      modelLine
    ].join("\n");
  }

  return [
    "Я Octoracle, AI-агент для Pharos onchain operations.",
    "",
    "Что я умею:",
    "- Проверять кошельки: баланс, nonce, gas readiness, activity score и known tokens на mainnet/testnet.",
    "- Диагностировать failed transactions: receipt status, gas usage, calldata selector, revert reason и безопасные next actions.",
    "- Проверять контракты: bytecode, ABI/metadata, proxy slots, read/write методы и risky functions.",
    "- Готовить ERC20 launches: параметры токена, safety checks, generated launch project и guarded mainnet deployment.",
    "- Планировать ProsPixel actions: картинки, текст, bounds, batches по 400 pixels и cost guards.",
    "- Генерировать agent-ready Skills из ABI файлов или verified contract addresses.",
    "",
    "Как я работаю:",
    "1. Понимаю цель.",
    "2. Выбираю нужный Pharos Skill.",
    "3. Делаю read-only preflight checks.",
    "4. Для mainnet write требую явное подтверждение.",
    "5. Сохраняю local audit log.",
    "",
    "Примеры:",
    "- Audit wallet 0x... across Pharos mainnet and testnet",
    "- Diagnose failed Pharos transaction 0x...",
    "- Check contract 0x... on Pharos mainnet",
    "- Plan ERC20 token launch on mainnet. Name: ... Symbol: ... Supply: ... Owner: 0x... Deployer: 0x...",
    "",
    modelLine
  ].join("\n");
}

function isCapabilityQuestion(goal) {
  const lower = String(goal || "").toLowerCase();
  return [
    "что ты умеешь",
    "что умеешь",
    "расскажи что ты умеешь",
    "кто ты",
    "помощь",
    "help",
    "what can you do",
    "capabilities",
    "commands"
  ].some((needle) => lower.includes(needle));
}

function preferredLanguage(goal) {
  const envLanguage = String(process.env.OCTORACLE_REPLY_LANGUAGE || "").toLowerCase();
  if (envLanguage === "ru" || envLanguage === "en") return envLanguage;
  return /[А-Яа-яЁё]/.test(String(goal || "")) ? "ru" : "en";
}

function languageName(language) {
  return language === "ru" ? "Russian" : "English";
}
