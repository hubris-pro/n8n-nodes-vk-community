# Changelog

## 0.2.1

- Wall → Create Post: the Link field is now called **Attachments** and explains how to attach a photo from an album (`photo-123456_457239017`) and how to combine several attachments. Workflows keep working: the parameter name did not change.
- README: how to attach an album photo to a wall post.

## 0.2.0

A rewrite for the current VK API. Check your workflows before updating.

- **Breaking:** the Wall → Edit Post operation is removed. VK gives no token that can edit posts to new apps.
- **Breaking:** the VK Community API credential no longer has the Confirmation String, Secret Key and Service Key fields. The trigger registers itself in the Callback API, confirms the address, generates a secret and removes everything when the workflow is deactivated.
- **Breaking:** the trigger output was `{ eventType, groupId, eventId, object, _rawBody }` and is now the Callback API update as VK sends it: `{ type, event_id, group_id, v, object }`. Expressions such as `$json.eventType`, `$json.groupId` and `$json._rawBody` stop working.
- **Breaking:** Get History and Get Posts used to return one item `{ count, items }`; they now return one item per message or post.
- **Breaking:** Get Posts and Delete Post need a VK ID OAuth2 API credential (the Service Key is gone).
- **Breaking:** an empty "Trigger On" list used to mean all events; the trigger now refuses to activate without at least one event.
- Wall → Create Post: `from_group` is always on. Publish Date is a date picker; a date without an offset is read in the workflow time zone, a number is still unix seconds. Files cannot be attached to wall posts with a community token, so Link only takes a link or an existing VK object.
- New credential **VK ID OAuth2 API**, used only by Wall → Get Posts and Delete Post.
- Message: Edit, Delete, Get, Get Conversations, Send Typing, Mark as Read, Pin, Unpin, Answer Button Press, Check If Messages Allowed. Send now builds keyboards in the UI, uploads photos and files from binary fields and returns `conversation_message_id`. Get History can return everything.
- Wall: Create Comment. User: Get. Group: Get Info, Get Members, Is Member, Enable Bot Features.
- Trigger: 23 Callback API events, secret check, optional "Bots capabilities" switch-on.
- Requests are retried on VK errors 6, 9 and 10; an expired VK ID token is refreshed once; error 912 explains how to enable bot features.
- The node can be used as an AI Agent tool.

## 0.1.2

Initial public version: Message Send and Get History, Wall Create/Get/Edit/Delete Post, and a Callback API trigger.
