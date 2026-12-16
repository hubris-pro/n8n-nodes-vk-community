import { describe, expect, it } from 'vitest';
import { randomId, send } from '../nodes/VkCommunity/operations/message';
import { fakeContext, vkAnswers, vkError } from './helpers';

const sendResult = [{ peer_id: 42, message_id: 10, conversation_message_id: 3 }];

describe('randomId', () => {
	it('is a signed 32-bit integer', () => {
		for (let n = 0; n < 200; n++) {
			const id = randomId();
			expect(Number.isInteger(id)).toBe(true);
			expect(id).toBeGreaterThanOrEqual(-2147483648);
			expect(id).toBeLessThan(2147483648);
		}
	});
});

describe('Message → Send', () => {
	it('uses peer_ids even for one peer and returns conversation_message_id', async () => {
		const { ctx, calls } = fakeContext(
			{ peerId: 42, messageText: 'hi' },
			vkAnswers({ 'messages.send': sendResult }),
		);
		const out = await send(ctx, 0);
		expect(calls).toHaveLength(1);
		expect(calls[0].form.peer_ids).toBe('42');
		expect(calls[0].form.peer_id).toBeUndefined();
		expect(calls[0].form.message).toBe('hi');
		expect(Number.isInteger(Number(calls[0].form.random_id))).toBe(true);
		expect(out[0].json).toEqual(sendResult[0]);
		expect(out[0].pairedItem).toEqual({ item: 0 });
	});

	it('sends buttons as a JSON keyboard', async () => {
		const { ctx, calls } = fakeContext(
			{
				peerId: 42,
				messageText: 'pick',
				buttons: { button: [{ row: 1, type: 'callback', label: 'Yes', payload: 'y' }] },
				additionalFields: { inline: true },
			},
			vkAnswers({ 'messages.send': sendResult }),
		);
		await send(ctx, 0);
		expect(JSON.parse(calls[0].form.keyboard)).toEqual({
			one_time: false,
			inline: true,
			buttons: [[{ action: { type: 'callback', label: 'Yes', payload: '"y"' } }]],
		});
	});

	it('uploads binary fields and joins them with existing attachments', async () => {
		const { ctx, calls } = fakeContext(
			{ peerId: 42, additionalFields: { attachment: 'photo1_1', binaryProperties: 'data,doc' } },
			vkAnswers({
				'messages.send': sendResult,
				'photos.getMessagesUploadServer': { upload_url: 'https://u/p' },
				'photos.saveMessagesPhoto': [{ id: 2, owner_id: 1 }],
				'docs.getMessagesUploadServer': { upload_url: 'https://u/d' },
				'docs.save': { type: 'doc', doc: { id: 4, owner_id: 1 } },
			}),
		);
		await send(ctx, 0);
		const sent = calls.find((c) => c.method === 'messages.send')!;
		expect(sent.form.attachment).toBe('photo1_1,photo1_2,doc1_4');
	});

	it('maps reply and link options', async () => {
		const { ctx, calls } = fakeContext(
			{
				peerId: 42,
				messageText: 'x',
				additionalFields: { replyTo: 5, dont_parse_links: true, disableMentions: true },
			},
			vkAnswers({ 'messages.send': sendResult }),
		);
		await send(ctx, 0);
		expect(calls[0].form).toMatchObject({
			reply_to: '5',
			dont_parse_links: '1',
			disable_mentions: '1',
		});
	});

	it('refuses an empty message and buttons together with raw JSON', async () => {
		const empty = fakeContext({ peerId: 42 }, vkAnswers({}));
		await expect(send(empty.ctx, 0)).rejects.toThrow('Add a message text');
		const both = fakeContext(
			{
				peerId: 42,
				messageText: 'x',
				buttons: { button: [{ type: 'text', label: 'a' }] },
				additionalFields: { keyboard: '[[]]' },
			},
			vkAnswers({}),
		);
		await expect(send(both.ctx, 0)).rejects.toThrow('either Buttons or Keyboard JSON');
	});

	it('shows the hint when keyboards are not enabled (error 912)', async () => {
		const { ctx } = fakeContext(
			{ peerId: 42, messageText: 'x', buttons: { button: [{ type: 'text', label: 'a' }] } },
			() => vkError(912, 'This is a chat bot feature, change this status in settings'),
		);
		const error = await send(ctx, 0).catch((e) => e);
		expect(error.description).toContain('Bots capabilities');
	});

	it('raises the per-peer error VK returns inside the array', async () => {
		const { ctx } = fakeContext(
			{ peerId: 42, messageText: 'x' },
			vkAnswers({
				'messages.send': [
					{
						peer_id: 42,
						error: { code: 901, description: "Can't send messages for users without permission" },
					},
				],
			}),
		);
		const error = await send(ctx, 0).catch((e) => e);
		expect(error.message).toContain('without permission');
		expect(error.description).toContain('901');
	});
});
