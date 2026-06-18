# Confirmation Policy

For mainnet write actions, require this exact phrase:

```text
CONFIRM_MAINNET_EXECUTION
```

Before accepting confirmation, show:

- selected skill
- target network
- wallet/deployer/signer when known
- native value or estimated gas
- generated command
- whether `PRIVATE_KEY` is required
- audit report destination

Do not execute if the phrase is missing.
