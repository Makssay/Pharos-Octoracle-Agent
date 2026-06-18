const form = document.querySelector("#goal-form");
const goalInput = document.querySelector("#goal");
const messages = document.querySelector("#messages");
const runButton = document.querySelector("#run-button");
const executeButton = document.querySelector("#execute-button");
const walletButtons = [document.querySelector("#wallet-connect-chat")].filter(Boolean);
const walletStatus = document.querySelector("#wallet-status");
const walletHint = document.querySelector("#wallet-hint");

let connectedWallet = "";
let lastGoal = "";

for (const chatLink of document.querySelectorAll('a[href="#agent-chat"]')) {
  chatLink.addEventListener("click", (event) => {
    event.preventDefault();
    scrollToChat();
  });
}

for (const button of walletButtons) {
  button.addEventListener("click", connectWallet);
}

if (window.ethereum?.selectedAddress) {
  setWallet(window.ethereum.selectedAddress);
}

window.ethereum?.on?.("accountsChanged", (accounts) => {
  setWallet(accounts?.[0] || "");
});

if (window.location.hash === "#agent-chat") {
  window.setTimeout(scrollToChat, 80);
}

goalInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const goal = applyWallet(goalInput.value.trim());
  if (!goal) return;
  lastGoal = goal;
  await runGoal(goal, { execute: false });
});

executeButton.addEventListener("click", async () => {
  if (!lastGoal) return;
  executeButton.hidden = true;
  await runGoal(lastGoal, {
    execute: true,
    confirm: "CONFIRM_MAINNET_EXECUTION"
  });
});

async function runGoal(goal, options = {}) {
  const language = detectLanguage(goal);
  addMessage("user", "You", goal, { meta: language === "ru" ? "русский" : "english" });
  const thinking = addThinkingMessage(language);
  setBusy(true);

  try {
    const response = await fetch("/api/goal", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        goal,
        execute: options.execute === true,
        confirm: options.confirm || "",
        language,
        walletAddress: connectedWallet
      })
    });
    const result = await response.json();
    thinking.remove();

    const output = cleanOutput([result.stdout, result.stderr].filter(Boolean).join("\n\n"));
    const body = output || result.error || "No output.";
    addMessage(result.ok ? "agent" : "error", result.ok ? "Octoracle" : "Octoracle blocked", body, {
      meta: result.ok ? "complete" : "blocked"
    });

    updateExecutionButton(body, result.ok);
  } catch (error) {
    thinking.remove();
    addMessage("error", "Request failed", error.message, { meta: "network" });
  } finally {
    setBusy(false);
  }
}

async function connectWallet() {
  if (!window.ethereum) {
    addMessage("error", "Wallet unavailable", "No injected wallet was found. Install or unlock MetaMask/Rabby, then try again.", { meta: "wallet" });
    return;
  }

  try {
    const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
    setWallet(accounts?.[0] || "");
    addMessage("agent", "Wallet connected", `Using \`${shortAddress(connectedWallet)}\` as prompt address context.`, { meta: "wallet" });
  } catch (error) {
    addMessage("error", "Wallet connection failed", error.message || "The wallet rejected the request.", { meta: "wallet" });
  }
}

function setWallet(address) {
  connectedWallet = address || "";
  const label = connectedWallet ? `Connected: ${shortAddress(connectedWallet)}` : "Wallet not connected";
  for (const button of walletButtons) {
    button.textContent = connectedWallet ? shortAddress(connectedWallet) : "Connect wallet";
  }
  if (walletStatus) walletStatus.textContent = label;
  if (walletHint) {
    walletHint.textContent = connectedWallet
      ? "This address can be inserted into wallet audits, launch owners, and deployer fields."
      : "Connect wallet to use its address in prompts. Private keys stay server-side.";
  }
}

function applyWallet(text) {
  if (!text) return "";
  if (!connectedWallet) return text;
  return text.replaceAll("{{wallet}}", connectedWallet);
}

function addMessage(kind, title, body, options = {}) {
  const article = document.createElement("article");
  article.className = `message ${kind}`;

  const meta = document.createElement("div");
  meta.className = "message-meta";
  const strong = document.createElement("strong");
  strong.textContent = title;
  const span = document.createElement("span");
  span.textContent = options.meta || "";
  meta.append(strong, span);

  const content = document.createElement("div");
  content.className = "message-body";
  content.innerHTML = renderOutput(body);

  article.append(meta, content);
  messages.append(article);
  scrollMessages();
  return article;
}

function addThinkingMessage(language) {
  const text = language === "ru" ? "Octoracle думает" : "Octoracle is thinking";
  const article = document.createElement("article");
  article.className = "message agent thinking";
  article.innerHTML = `
    <div class="message-meta">
      <strong>Octoracle</strong>
      <span>${language === "ru" ? "анализ" : "analysis"}</span>
    </div>
    <div class="thinking-line">
      <span>${text}</span>
      <span class="thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span>
    </div>
  `;
  messages.append(article);
  scrollMessages();
  return article;
}

function setBusy(isBusy) {
  runButton.disabled = isBusy;
  executeButton.disabled = isBusy;
  runButton.textContent = isBusy ? "Running" : "Send";
}

function updateExecutionButton(output, ok) {
  const incomplete = /Missing required input|Route blocker|BLOCKER:/i.test(output);
  const needsApproval = /CONFIRMATION:|write-capable|Risk:\s*write|requires explicit/i.test(output);
  const alreadyRan = /Run:\s*yes|ONCHAIN DEPLOYMENT RESULT|Status:\s*deployed/i.test(output);
  executeButton.hidden = !(lastGoal && !alreadyRan && needsApproval && !incomplete);
}

function cleanOutput(text) {
  const lines = String(text || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      if (/^Audit saved:\s*/i.test(trimmed)) return false;
      if (/^Octoracle\s*-?\s*Pharos Onchain Operations Agent/i.test(trimmed)) return false;
      if (/^Octoracle$/i.test(trimmed)) return false;
      if (/^={8,}$/.test(trimmed)) return false;
      if (/^Goal:\s*/i.test(trimmed)) return false;
      if (/^Model:\s*/i.test(trimmed)) return false;
      if (/^Intent:\s*/i.test(trimmed)) return false;
      if (/^Network:\s*/i.test(trimmed)) return false;
      if (/^Risk:\s*/i.test(trimmed)) return false;
      if (/^Credits:\s*/i.test(trimmed)) return false;
      if (/^Addresses:\s*/i.test(trimmed)) return false;
      if (/^Tx hashes:\s*/i.test(trimmed)) return false;
      if (/^Skill:\s*/i.test(trimmed)) return false;
      if (/^Command:\s*/i.test(trimmed)) return false;
      if (/^Run:\s*/i.test(trimmed)) return false;
      return true;
    });

  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function renderOutput(input) {
  const text = cleanOutput(input);
  if (!text) return "";
  if (isConsoleReport(text)) {
    return `<pre><code>${escapeHtml(text)}</code></pre>`;
  }
  return renderMarkdown(text);
}

function isConsoleReport(text) {
  return /\n\+-{5,}/.test(text) || /PHAROS [A-Z0-9 -]+ PLAN/.test(text) || /PHAROS .* AUDIT/.test(text);
}

function renderMarkdown(input) {
  const text = cleanOutput(input);
  if (!text) return "";

  const fences = [];
  const withoutFences = text.replace(/```([\w.-]+)?\n([\s\S]*?)```/g, (_match, lang, code) => {
    const id = fences.length;
    fences.push(`<pre><code>${escapeHtml(code.trimEnd())}</code></pre>`);
    return `\n@@FENCE_${id}@@\n`;
  });

  const lines = withoutFences.split("\n");
  const html = [];
  let paragraph = [];
  let listType = "";

  const flushParagraph = () => {
    if (!paragraph.length) return;
    html.push(`<p>${renderInline(paragraph.join(" "))}</p>`);
    paragraph = [];
  };

  const closeList = () => {
    if (!listType) return;
    html.push(`</${listType}>`);
    listType = "";
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      flushParagraph();
      closeList();
      continue;
    }

    const fence = trimmed.match(/^@@FENCE_(\d+)@@$/);
    if (fence) {
      flushParagraph();
      closeList();
      html.push(fences[Number(fence[1])] || "");
      continue;
    }

    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      closeList();
      const level = Math.min(heading[1].length + 2, 5);
      html.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      continue;
    }

    const bullet = trimmed.match(/^[-*]\s+(.+)$/);
    if (bullet) {
      flushParagraph();
      if (listType !== "ul") {
        closeList();
        html.push("<ul>");
        listType = "ul";
      }
      html.push(`<li>${renderInline(bullet[1])}</li>`);
      continue;
    }

    const numbered = trimmed.match(/^\d+\.\s+(.+)$/);
    if (numbered) {
      flushParagraph();
      if (listType !== "ol") {
        closeList();
        html.push("<ol>");
        listType = "ol";
      }
      html.push(`<li>${renderInline(numbered[1])}</li>`);
      continue;
    }

    closeList();
    paragraph.push(trimmed);
  }

  flushParagraph();
  closeList();
  return html.join("");
}

function renderInline(text) {
  const links = [];
  const linked = escapeHtml(text).replace(/\[([^\]]+)]\((https?:\/\/[^)\s]+)\)/g, (_match, label, url) => {
    const id = links.length;
    links.push(`<a href="${url}" target="_blank" rel="noreferrer">${label}</a>`);
    return `@@LINK_${id}@@`;
  });

  return linked
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\b(https?:\/\/[^\s<]+)\b/g, '<a href="$1" target="_blank" rel="noreferrer">$1</a>')
    .replace(/@@LINK_(\d+)@@/g, (_match, id) => links[Number(id)] || "");
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function detectLanguage(text) {
  return /[А-Яа-яЁё]/.test(text) ? "ru" : "en";
}

function scrollMessages() {
  messages.scrollTop = messages.scrollHeight;
}

function shortAddress(address) {
  if (!address) return "";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function scrollToChat() {
  const chat = document.querySelector("#agent-chat");
  if (!chat) return;
  const top = chat.getBoundingClientRect().top + window.scrollY - 72;
  window.scrollTo({ top, behavior: "auto" });
  window.history.replaceState(null, "", "#agent-chat");
  window.setTimeout(() => goalInput.focus(), 80);
}
