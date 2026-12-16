# End-to-end scripts

Checks of the nodes against a real n8n instance and a real VK community. They are not part of the npm package.

Install the package into the n8n instance first, then set:

| Variable | Meaning |
| --- | --- |
| `N8N_URL` | Public HTTPS address of the n8n instance (VK must reach its webhooks) |
| `N8N_E2E_EMAIL`, `N8N_E2E_PASSWORD` | Owner account of that instance |
| `VK_TOKEN_FILE` | File with a community access token (rights: manage, messages, photos, docs, wall) |
| `PEER_ID` | VK user who allowed messages from the community; test messages go to this dialog |
| `VKID_CRED` | Optional: name of a connected "VK ID OAuth2 API" credential in n8n, for Get Posts and Delete Post |
| `ONLY` | Optional: regular expression, runs only the matching checks |

- `node scripts/e2e-ops.mjs` runs every operation of the VK Community node and deletes what it created.
- `STAGE=up|check|down node scripts/e2e-trigger.mjs` activates the trigger workflow and checks the Callback API server, lists the received events, then deactivates it and checks that only its own server was removed.

`e2e-ops.mjs` reads two files from `/home/node/.n8n-files` inside the n8n container: `e2e.png` and `e2e.txt`.
