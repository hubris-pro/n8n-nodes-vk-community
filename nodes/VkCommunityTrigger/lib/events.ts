import { timingSafeEqual } from 'node:crypto';

export interface EventDefinition {
	name: string;
	value: string;
	description: string;
}

/** Callback API events a trigger can subscribe to. */
export const EVENTS: EventDefinition[] = [
	{
		name: 'Button Pressed (Message Event)',
		value: 'message_event',
		description: 'A user pressed a callback button',
	},
	{
		name: 'Community Settings Changed',
		value: 'group_change_settings',
		description: 'Community settings were changed',
	},
	{
		name: 'Like Added',
		value: 'like_add',
		description: 'A user liked a post, photo, video or comment',
	},
	{ name: 'Like Removed', value: 'like_remove', description: 'A user removed a like' },
	{ name: 'Member Joined', value: 'group_join', description: 'A user joined the community' },
	{ name: 'Member Left', value: 'group_leave', description: 'A user left the community' },
	{ name: 'Message Edited', value: 'message_edit', description: 'A message was edited' },
	{
		name: 'Message Reply Sent',
		value: 'message_reply',
		description: 'A message was sent by the community',
	},
	{
		name: 'Messages Allowed',
		value: 'message_allow',
		description: 'A user allowed messages from the community',
	},
	{
		name: 'Messages Denied',
		value: 'message_deny',
		description: 'A user denied messages from the community',
	},
	{
		name: 'New Comment on Wall Post',
		value: 'wall_reply_new',
		description: 'A comment was added under a wall post',
	},
	{ name: 'New Message', value: 'message_new', description: 'A new incoming message' },
	{ name: 'New Photo', value: 'photo_new', description: 'A photo was added to the community' },
	{ name: 'New Video', value: 'video_new', description: 'A video was added to the community' },
	{
		name: 'New Wall Post',
		value: 'wall_post_new',
		description: 'A new post on the community wall',
	},
	{ name: 'Poll Vote', value: 'poll_vote_new', description: 'A user voted in a poll' },
	{
		name: 'Typing State',
		value: 'message_typing_state',
		description: 'A user started or stopped typing',
	},
	{ name: 'User Blocked', value: 'user_block', description: 'A user was blocked' },
	{ name: 'User Unblocked', value: 'user_unblock', description: 'A user was unblocked' },
	{
		name: 'Wall Comment Deleted',
		value: 'wall_reply_delete',
		description: 'A wall comment was deleted',
	},
	{
		name: 'Wall Comment Edited',
		value: 'wall_reply_edit',
		description: 'A wall comment was edited',
	},
	{
		name: 'Wall Comment Restored',
		value: 'wall_reply_restore',
		description: 'A wall comment was restored',
	},
	{ name: 'Wall Repost', value: 'wall_repost', description: 'A wall post was reposted' },
];

export const EVENT_VALUES = EVENTS.map((event) => event.value);

/** Constant-time comparison; strings of different length never match. */
export function secretMatches(expected: string | undefined, received: unknown): boolean {
	if (!expected || typeof received !== 'string') return false;
	const a = Buffer.from(expected);
	const b = Buffer.from(received);
	if (a.length !== b.length) return false;
	return timingSafeEqual(a, b);
}

/** Copy of the VK update without the shared secret. */
export function withoutSecret(body: Record<string, unknown>): Record<string, unknown> {
	const rest = { ...body };
	delete rest.secret;
	return rest;
}
