import { describe, expect, it } from 'vitest';
import * as group from '../nodes/VkCommunity/operations/group';
import * as message from '../nodes/VkCommunity/operations/message';
import * as wall from '../nodes/VkCommunity/operations/wall';
import { fakeContext, vkAnswers } from './helpers';

const groupInfo = { 'groups.getById': { groups: [{ id: 5 }] } };

describe('Wall', () => {
	it('createPost posts as the community and converts the publish date to unix time', async () => {
		const { ctx, calls } = fakeContext(
			{
				ownerId: 0,
				message: 'hello',
				additionalFields: {
					publish_date: '2030-01-01T00:00:00Z',
					signed: true,
					attachments: 'https://x.io',
				},
			},
			vkAnswers({ ...groupInfo, 'wall.post': { post_id: 9 } }),
		);
		const out = await wall.createPost(ctx, 0);
		expect(out[0].json).toEqual({ post_id: 9, owner_id: -5 });
		expect(calls[1].form).toMatchObject({
			owner_id: '-5',
			from_group: '1',
			message: 'hello',
			attachments: 'https://x.io',
			publish_date: '1893456000',
			signed: '1',
		});
	});

	describe('createPost publish date', () => {
		const publishDateSent = async (publish_date: unknown, timezone = 'UTC') => {
			const { ctx, calls } = fakeContext(
				{ ownerId: 0, message: 'hello', additionalFields: { publish_date } },
				vkAnswers({ ...groupInfo, 'wall.post': { post_id: 9 } }),
				{ getTimezone: () => timezone },
			);
			await wall.createPost(ctx, 0);
			return calls[1].form.publish_date;
		};
		const utc = (...args: [number, number, number, number, number]) =>
			String(Date.UTC(args[0], args[1] - 1, args[2], args[3], args[4]) / 1000);

		it('reads a date without an offset in the workflow time zone', async () => {
			expect(await publishDateSent('2030-01-01T12:00:00', 'Europe/Moscow')).toBe(
				utc(2030, 1, 1, 9, 0),
			);
			expect(await publishDateSent('2030-07-01T12:00:00', 'America/New_York')).toBe(
				utc(2030, 7, 1, 16, 0),
			);
		});

		it('keeps an explicit offset whatever the workflow time zone is', async () => {
			expect(await publishDateSent('2030-01-01T12:00:00+03:00', 'America/New_York')).toBe(
				utc(2030, 1, 1, 9, 0),
			);
			expect(await publishDateSent('2030-01-01T09:00:00Z', 'Europe/Moscow')).toBe(
				utc(2030, 1, 1, 9, 0),
			);
		});

		it('treats a number as unix seconds, as 0.1.x did', async () => {
			expect(await publishDateSent(1893456000, 'Europe/Moscow')).toBe('1893456000');
			expect(await publishDateSent('1893456000', 'Europe/Moscow')).toBe('1893456000');
		});

		it('leaves the post unscheduled for 0 or an empty value', async () => {
			expect(await publishDateSent(0)).toBeUndefined();
			expect(await publishDateSent('')).toBeUndefined();
		});

		it('rejects text that is not a date', async () => {
			await expect(publishDateSent('someday')).rejects.toThrow('Publish Date is not a valid date');
		});
	});

	it('createComment writes as the community', async () => {
		const { ctx, calls } = fakeContext(
			{ ownerId: 0, postId: 3, message: 'hi', commentFields: { replyToComment: 8 } },
			vkAnswers({ ...groupInfo, 'wall.createComment': { comment_id: 4 } }),
		);
		await wall.createComment(ctx, 0);
		expect(calls[1].form).toMatchObject({
			owner_id: '-5',
			post_id: '3',
			from_group: '5',
			reply_to_comment: '8',
		});
	});

	it('getPosts pages by 100 with the VK ID credential', async () => {
		const page = (n: number) => Array.from({ length: n }, (_, k) => ({ id: k }));
		const { ctx, calls } = fakeContext(
			{ ownerId: -5, returnAll: true, filter: 'owner', offset: 0 },
			vkAnswers({
				'wall.get': (call) => ({ count: 150, items: page(call.form.offset === '0' ? 100 : 50) }),
			}),
		);
		const out = await wall.getPosts(ctx, 0);
		expect(out).toHaveLength(150);
		expect(calls.map((c) => c.credential)).toEqual(['vkIdOAuth2Api', 'vkIdOAuth2Api']);
		expect(calls[0].form).toMatchObject({ owner_id: '-5', count: '100', filter: 'owner' });
		expect(calls[1].form.offset).toBe('100');
	});

	it('deletePost uses the VK ID credential', async () => {
		const { ctx, calls } = fakeContext(
			{ ownerId: -5, postId: 3 },
			vkAnswers({ 'wall.delete': 1 }),
		);
		await wall.deletePost(ctx, 0);
		expect(calls[0].credential).toBe('vkIdOAuth2Api');
		expect(calls[0].form).toMatchObject({ owner_id: '-5', post_id: '3' });
	});
});

describe('Message', () => {
	it('getHistory stops at the limit', async () => {
		const { ctx, calls } = fakeContext(
			{ peerId: 42, returnAll: false, count: 3, offset: 0 },
			vkAnswers({ 'messages.getHistory': { count: 50, items: [{ id: 1 }, { id: 2 }, { id: 3 }] } }),
		);
		const out = await message.getHistory(ctx, 0);
		expect(out).toHaveLength(3);
		expect(calls).toHaveLength(1);
		expect(calls[0].form).toMatchObject({ peer_id: '42', count: '3' });
	});

	it('answerCallback builds event_data for a snackbar', async () => {
		const { ctx, calls } = fakeContext(
			{ peerId: 42, userId: 7, eventId: 'ev', answerAction: 'show_snackbar', snackbarText: 'Done' },
			vkAnswers({ 'messages.sendMessageEventAnswer': 1 }),
		);
		await message.answerCallback(ctx, 0);
		expect(calls[0].form).toMatchObject({ event_id: 'ev', user_id: '7', peer_id: '42' });
		expect(JSON.parse(calls[0].form.event_data)).toEqual({ type: 'show_snackbar', text: 'Done' });
	});

	it('edit sends the conversation message ID', async () => {
		const { ctx, calls } = fakeContext(
			{ peerId: 42, conversationMessageId: 3, messageText: 'new', editFields: {} },
			vkAnswers({ 'messages.edit': 1 }),
		);
		await message.edit(ctx, 0);
		expect(calls[0].form).toMatchObject({
			peer_id: '42',
			conversation_message_id: '3',
			message: 'new',
		});
	});

	it('delete asks for everyone with the community ID', async () => {
		const { ctx, calls } = fakeContext(
			{ peerId: 42, conversationMessageIds: '3, 4', deleteForAll: true },
			vkAnswers({ ...groupInfo, 'messages.delete': [{ response: 1 }] }),
		);
		await message.remove(ctx, 0);
		expect(calls[1].form).toMatchObject({
			peer_id: '42',
			cmids: '3,4',
			delete_for_all: '1',
			group_id: '5',
		});
	});
});

describe('Group', () => {
	it('getMembers turns bare IDs into items', async () => {
		const { ctx } = fakeContext(
			{ returnAll: false, limit: 2, filter: 'all', memberFields: [] },
			vkAnswers({ ...groupInfo, 'groups.getMembers': { count: 2, items: [11, 12] } }),
		);
		const out = await group.getMembers(ctx, 0);
		expect(out.map((o) => o.json)).toEqual([{ id: 11 }, { id: 12 }]);
	});

	it('enableBotFeatures turns on both settings', async () => {
		const { ctx, calls } = fakeContext({}, vkAnswers({ ...groupInfo, 'groups.setSettings': 1 }));
		await group.enableBotFeatures(ctx, 0);
		expect(calls[1].form).toMatchObject({
			group_id: '5',
			bots_capabilities: '1',
			bots_add_to_chat: '1',
		});
	});
});
