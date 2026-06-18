# Octoracle

Octoracle is a chat-based Pharos onchain operations agent. It turns a user goal into a safe plan, routes it to the right reusable Pharos Skill, runs read-only checks automatically, and blocks mainnet writes unless the user explicitly confirms execution.

## What It Can Do

- Audit wallet readiness across Pharos mainnet and Atlantic testnet.
- Diagnose failed transactions with read-only receipt, calldata, revert, and gas checks.
- Inspect contracts, metadata, proxy slots, ABI shape, and risky methods.
- Generate agent-ready mini skills from contract ABIs.
- Plan ERC20 launches and optionally execute guarded deployments.
- Plan ProsPixel drawings and optionally execute bounded pixel transactions.

`pharos-dex-swap-agent` is intentionally not part of the core Octoracle flow yet because real FaroSwap/DODO swaps need a fresh route/quote source.

## Install

```powershell
cd "F:\Pharos\делаем скиллы\octoracle-agent"
npm install --no-audit --no-fund
```

No dependencies are required for the MVP, but `npm install` is harmless and keeps the workflow familiar.

## Run

Interactive chat:

```powershell
npm run start
```

Single goal:

```powershell
npm run goal -- "Audit wallet 0xf337687dD73c1A13EFE39393a000f55a95B1ac54 across Pharos mainnet and testnet"
```

Ask what Octoracle can do:

```powershell
npm run goal -- "расскажи что ты умеешь"
```

Failed transaction diagnosis:

```powershell
npm run goal -- "Diagnose failed Pharos transaction 0xffa0b64fc62734873951e89ecba0917442573fea714f8fce84b72a7641a54d95"
```

ERC20 launch planning:

```powershell
npm run goal -- "Plan ERC20 token launch on mainnet. Name: Octoracle Test Token. Symbol: OCTO. Supply: 1000000. Owner: 0xf337687dD73c1A13EFE39393a000f55a95B1ac54. Deployer: 0xf337687dD73c1A13EFE39393a000f55a95B1ac54."
```

## Mainnet Writes

Read-only tasks run without private keys. Write execution is blocked unless all of this is true:

- `PRIVATE_KEY` is set locally in the environment or `.env` of the underlying skill project.
- The command is run with `--execute`.
- Mainnet execution includes `--confirm CONFIRM_MAINNET_EXECUTION`.

Octoracle does not ask for private keys in chat and should never print them.

## Model

The MVP uses deterministic routing for Pharos actions and a conversational fallback for help/general agent questions. If an OpenAI-compatible ZAN endpoint is configured, Octoracle can also answer unsupported general questions through the model.

After credits are available, keep these values ready:

```env
OCTORACLE_MODEL_PROVIDER=openai-compatible
OCTORACLE_MODEL_NAME=qwen3.7-plus
OCTORACLE_MODEL_BASE_URL=...
OCTORACLE_API_KEY=...
```

The initial recommended model is `qwen3.7-plus`: cheap enough for testing and stronger than ultra-low-cost flash models for routing and safety review.
