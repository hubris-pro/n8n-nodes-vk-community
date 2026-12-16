# n8n-nodes-vk-community

[n8n](https://n8n.io) community nodes for [VK](https://vk.com) (VKontakte) communities. Send messages with keyboards and files, publish wall posts and comments, read members, and start workflows from Callback API events. The trigger registers itself in your community, so there is no confirmation string or secret to copy.

> Unofficial community node. Not affiliated with, endorsed by or sponsored by VK.

The package contains two nodes:

- **VK Community**: messages, wall, users and community. It can also be used as a tool by the AI Agent node.
- **VK Community Trigger**: starts a workflow on Callback API events (new message, button press, new member, new wall post and more).

Russian version: [README.ru.md](README.ru.md)

## Installation

Go to *Settings → Community Nodes → Install*, enter `n8n-nodes-vk-community` and confirm.

## Credentials

### VK Community API (required)

1. Open your community, then *Manage → API usage → Access tokens → Create token*.
2. Select the rights **manage**, **messages**, **photos**, **docs** and **wall**.
3. Paste the token into a **VK Community API** credential in n8n. Leave the API version at `5.199` unless VK asks you to change it.

### VK ID OAuth2 API (only for reading and deleting wall posts)

VK does not let community tokens read or delete wall posts. Wall → Get Posts and Delete Post use the account of a community administrator, connected through VK ID:

1. Create an app of type **Web** at [id.vk.ru/about/business/go](https://id.vk.ru/about/business/go).
2. In the app, set **Trusted Redirect URL** to the *OAuth Redirect URL* shown in the n8n credential.
3. Paste the app's **App ID** into the **VK ID OAuth2 API** credential and click *Connect*.

## Operations

**Message** (community token): Send, Edit, Delete, Get, Get History, Get Conversations, Send Typing, Mark as Read, Pin, Unpin, Answer Button Press, Check If Messages Allowed.

- Send takes a user ID or `2000000000 + chat number` as Peer ID. Buttons (text, callback, open link, location) are built in the UI or passed as raw JSON. Photos (JPEG, PNG, GIF) and other files are uploaded from binary fields. The result contains `message_id` and `conversation_message_id`; use the latter to edit, delete or pin the message.
- Answer Button Press answers a callback button with `event_id` from the trigger (a snackbar or a link).

**Wall**: Create Post and Create Comment (community token), Get Posts and Delete Post (VK ID account).

**User**: Get. **Group**: Get Info, Get Members, Is Member, Enable Bot Features.

All operations accept several input items, support *Continue On Fail* and keep item pairing.

## VK Community Trigger

Choose the events in *Trigger On*. When the workflow is activated the trigger adds a server to the community's *Callback API*, subscribes it to the events, confirms the address and checks a secret on every request. When the workflow is deactivated the server is removed. The Test mode of n8n works the same way with the test URL.

Your n8n must be reachable from the internet over HTTPS. A community can have up to 10 Callback API servers; if the limit is reached the trigger tells you so.

The output is the VK event as it arrives: `type`, `event_id`, `group_id`, `v`, `object`.

The option **Enable Bot Features** (on by default) turns on "Bots capabilities" in the community, which keyboards need.

## Limits of VK worth knowing

- **Keyboards need "Bots capabilities"** (*Manage → Messages → Bot settings*). Without it VK answers error 912. The trigger or Group → Enable Bot Features switch it on.
- **No photos or files on the wall.** VK does not give new apps the wall and photos rights through VK ID, and a community token cannot upload wall photos. Create Post attaches objects already on VK through **Attachments**, see below.
- **A photo from an album** goes into Create Post → Additional Fields → **Attachments** as `photo<owner_id>_<id>`, for example `photo-123456_457239017`. Copy it from the photo's address on VK (in a long address, take the part before `%2F`). Separate several attachments with commas: `photo-123456_457239017,https://example.com`. A link to the photo page does not work: VK answers "No photo given". A community token cannot list albums (error 27), so the ID comes from you or from an earlier step.
- **No post editing.** VK gives no token that can edit wall posts.
- **Pin works only in group chats** (Peer ID from 2000000000). A personal dialog answers "peer_id is invalid".
- Get Posts and Delete Post need the numeric community ID of the wall (for example `-123456`) because the VK ID token cannot look it up; Group → Get Info shows it.
- Request limits: 20 per second for a community token, 3 per second for a user token. The node waits and retries on VK errors 6, 9 and 10 up to three times.

## Compatibility

Requires n8n 1.x or later. Tested on n8n 2.50. Node.js 22 or newer.

## Changelog

### 0.2.0

- Breaking: the trigger output is now `{ type, event_id, group_id, v, object }` instead of `{ eventType, groupId, eventId, object, _rawBody }`.
- Breaking: Get History and Get Posts return one item per message or post instead of one `{ count, items }` item.
- Breaking: Get Posts and Delete Post need the VK ID credential (no Service Key); enter the Owner ID again.
- Breaking: Wall → Edit Post is removed.
- Breaking: the credential no longer has Confirmation String, Secret Key and Service Key; the trigger registers itself. An empty "Trigger On" list is no longer "all events".
- New: VK ID credential, many message, wall, user and group operations, keyboards, file upload, 23 trigger events. See [CHANGELOG.md](CHANGELOG.md).

## Maintainer

Developed and maintained by [Wildbots](https://wildbots.ru), the team behind [Hubris](https://hubris.pro). The source lives in our GitHub organization [hubris-pro](https://github.com/hubris-pro).

## License

MIT
