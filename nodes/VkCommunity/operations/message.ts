import { randomInt } from 'node:crypto';
import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { getGroupId, toApiError, vkRequest, type VkParams } from '../lib/api';
import type { ButtonInput } from '../lib/keyboard';
import { buildKeyboard, keyboardFromJson } from '../lib/keyboard';
import { collectPages, parseId, parseIdList, readLimit } from '../lib/params';
import { uploadAttachment, uploadKindFromMime } from '../lib/upload';
import { toItem, toItems } from './types';

/** `random_id` makes VK drop a repeated send; a fresh signed 32-bit number per call. */
export function randomId(): number {
	return randomInt(-2147483648, 2147483647);
}

function failWith(ctx: IExecuteFunctions, itemIndex: number) {
	return (message: string): never => {
		throw new NodeOperationError(ctx.getNode(), message, { itemIndex });
	};
}

/** Keyboard from the Buttons collection or the raw JSON field; both at once is an error. */
function readKeyboard(
	ctx: IExecuteFunctions,
	itemIndex: number,
	fields: IDataObject,
): string | undefined {
	const fail = failWith(ctx, itemIndex);
	const buttons = (ctx.getNodeParameter('buttons', itemIndex, {}) as { button?: ButtonInput[] })
		.button;
	const raw = fields.keyboard;
	const hasRaw = raw !== undefined && String(raw).trim() !== '';
	if (buttons?.length && hasRaw) fail('Use either Buttons or Keyboard JSON, not both');
	const options = { inline: fields.inline !== false, oneTime: fields.oneTime === true };
	const keyboard = buttons?.length
		? buildKeyboard(buttons, options, fail)
		: hasRaw
			? keyboardFromJson(raw, options, fail)
			: undefined;
	return keyboard ? JSON.stringify(keyboard) : undefined;
}

async function uploadBinaries(
	ctx: IExecuteFunctions,
	itemIndex: number,
	peerId: number,
	names: string,
): Promise<string[]> {
	const out: string[] = [];
	for (const name of names
		.split(',')
		.map((n) => n.trim())
		.filter(Boolean)) {
		const binary = ctx.helpers.assertBinaryData(itemIndex, name);
		const buffer = await ctx.helpers.getBinaryDataBuffer(itemIndex, name);
		const fileName = binary.fileName || `${name}.${binary.fileExtension ?? 'bin'}`;
		const kind = uploadKindFromMime(binary.mimeType);
		out.push(
			await uploadAttachment(ctx, itemIndex, peerId, kind, buffer, fileName, binary.mimeType),
		);
	}
	return out;
}

interface SendResult {
	peer_id: number;
	message_id?: number;
	conversation_message_id?: number;
	error?: { code?: number; description?: string } | string;
}

export async function send(ctx: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const peerId = parseId(ctx, ctx.getNodeParameter('peerId', i), 'Peer ID', i);
	const text = ctx.getNodeParameter('messageText', i, '') as string;
	const fields = ctx.getNodeParameter('additionalFields', i, {}) as IDataObject;

	const attachments: string[] = [];
	if (fields.attachment) attachments.push(String(fields.attachment));
	if (fields.binaryProperties) {
		attachments.push(...(await uploadBinaries(ctx, i, peerId, String(fields.binaryProperties))));
	}
	const keyboard = readKeyboard(ctx, i, fields);
	if (text === '' && attachments.length === 0 && !keyboard) {
		throw new NodeOperationError(ctx.getNode(), 'Add a message text, an attachment or a keyboard', {
			itemIndex: i,
		});
	}

	// peer_ids (even for one peer) is the form that returns conversation_message_id.
	const params: VkParams = {
		peer_ids: String(peerId),
		random_id: randomId(),
		message: text,
		attachment: attachments.join(','),
		keyboard,
		reply_to: (fields.replyTo as number) || undefined,
		dont_parse_links: fields.dont_parse_links === true ? true : undefined,
		disable_mentions: fields.disableMentions === true ? true : undefined,
	};
	const results = await vkRequest<SendResult[] | number>(ctx, 'messages.send', params);
	const result: SendResult = Array.isArray(results)
		? results[0]
		: { peer_id: peerId, message_id: results };
	if (result?.error) {
		const detail =
			typeof result.error === 'string' ? { code: 0, description: result.error } : result.error;
		throw toApiError(
			ctx.getNode(),
			{
				error_code: detail.code ?? 0,
				error_msg: detail.description ?? 'VK did not send the message',
			},
			i,
		);
	}
	return [toItem(result as unknown as IDataObject, i)];
}

export async function edit(ctx: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const peerId = parseId(ctx, ctx.getNodeParameter('peerId', i), 'Peer ID', i);
	const cmid = parseId(
		ctx,
		ctx.getNodeParameter('conversationMessageId', i),
		'Conversation Message ID',
		i,
	);
	const fields = ctx.getNodeParameter('editFields', i, {}) as IDataObject;
	await vkRequest(ctx, 'messages.edit', {
		peer_id: peerId,
		conversation_message_id: cmid,
		message: ctx.getNodeParameter('messageText', i, '') as string,
		attachment: fields.attachment as string,
		keyboard: readKeyboard(ctx, i, fields),
	});
	return [toItem({ success: true, peer_id: peerId, conversation_message_id: cmid }, i)];
}

export async function remove(ctx: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const peerId = parseId(ctx, ctx.getNodeParameter('peerId', i), 'Peer ID', i);
	const cmids = parseIdList(
		ctx,
		ctx.getNodeParameter('conversationMessageIds', i),
		'Conversation Message IDs',
		i,
	);
	const groupId = await getGroupId(ctx);
	const result = await vkRequest<IDataObject | IDataObject[]>(ctx, 'messages.delete', {
		peer_id: peerId,
		cmids,
		delete_for_all: ctx.getNodeParameter('deleteForAll', i, true) as boolean,
		group_id: groupId,
	});
	return Array.isArray(result) ? toItems(result, i) : [toItem(result ?? { success: true }, i)];
}

export async function get(ctx: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const peerId = parseId(ctx, ctx.getNodeParameter('peerId', i), 'Peer ID', i);
	const cmids = parseIdList(
		ctx,
		ctx.getNodeParameter('conversationMessageIds', i),
		'Conversation Message IDs',
		i,
	);
	const groupId = await getGroupId(ctx);
	const result = await vkRequest<{ items?: IDataObject[] }>(
		ctx,
		'messages.getByConversationMessageId',
		{
			peer_id: peerId,
			conversation_message_ids: cmids,
			group_id: groupId,
		},
	);
	return toItems(result?.items ?? [], i);
}

export async function getHistory(ctx: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const peerId = parseId(ctx, ctx.getNodeParameter('peerId', i), 'Peer ID', i);
	const items = await collectPages<IDataObject>(
		ctx,
		'messages.getHistory',
		{ peer_id: peerId },
		200,
		readLimit(ctx, i, 'count'),
		ctx.getNodeParameter('offset', i, 0) as number,
	);
	return toItems(items, i);
}

export async function getConversations(
	ctx: IExecuteFunctions,
	i: number,
): Promise<INodeExecutionData[]> {
	const groupId = await getGroupId(ctx);
	const filter = ctx.getNodeParameter('filter', i, 'all') as string;
	const items = await collectPages<IDataObject>(
		ctx,
		'messages.getConversations',
		{ group_id: groupId, filter },
		200,
		readLimit(ctx, i, 'limit'),
		ctx.getNodeParameter('offset', i, 0) as number,
	);
	return toItems(items, i);
}

export async function sendTyping(ctx: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const peerId = parseId(ctx, ctx.getNodeParameter('peerId', i), 'Peer ID', i);
	await vkRequest(ctx, 'messages.setActivity', {
		peer_id: peerId,
		type: 'typing',
		group_id: await getGroupId(ctx),
	});
	return [toItem({ success: true, peer_id: peerId }, i)];
}

export async function markAsRead(ctx: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const peerId = parseId(ctx, ctx.getNodeParameter('peerId', i), 'Peer ID', i);
	await vkRequest(ctx, 'messages.markAsRead', { peer_id: peerId, group_id: await getGroupId(ctx) });
	return [toItem({ success: true, peer_id: peerId }, i)];
}

async function pinOrUnpin(
	ctx: IExecuteFunctions,
	i: number,
	method: 'messages.pin' | 'messages.unpin',
): Promise<INodeExecutionData[]> {
	const peerId = parseId(ctx, ctx.getNodeParameter('peerId', i), 'Peer ID', i);
	const params: VkParams = { peer_id: peerId, group_id: await getGroupId(ctx) };
	if (method === 'messages.pin') {
		params.conversation_message_id = parseId(
			ctx,
			ctx.getNodeParameter('conversationMessageId', i),
			'Conversation Message ID',
			i,
		);
	}
	const result = await vkRequest(ctx, method, params);
	return [
		toItem(
			typeof result === 'object' && result
				? (result as IDataObject)
				: { success: true, peer_id: peerId },
			i,
		),
	];
}

export const pin = (ctx: IExecuteFunctions, i: number) => pinOrUnpin(ctx, i, 'messages.pin');
export const unpin = (ctx: IExecuteFunctions, i: number) => pinOrUnpin(ctx, i, 'messages.unpin');

export async function checkAllowed(
	ctx: IExecuteFunctions,
	i: number,
): Promise<INodeExecutionData[]> {
	const userId = parseId(ctx, ctx.getNodeParameter('userId', i), 'User ID', i);
	const result = await vkRequest<{ is_allowed?: number | boolean }>(
		ctx,
		'messages.isMessagesFromGroupAllowed',
		{
			group_id: await getGroupId(ctx),
			user_id: userId,
		},
	);
	return [toItem({ user_id: userId, is_allowed: Boolean(result?.is_allowed) }, i)];
}

export async function answerCallback(
	ctx: IExecuteFunctions,
	i: number,
): Promise<INodeExecutionData[]> {
	const peerId = parseId(ctx, ctx.getNodeParameter('peerId', i), 'Peer ID', i);
	const userId = parseId(ctx, ctx.getNodeParameter('userId', i), 'User ID', i);
	const eventId = String(ctx.getNodeParameter('eventId', i, '')).trim();
	if (eventId === '') {
		throw new NodeOperationError(ctx.getNode(), 'Event ID is required', { itemIndex: i });
	}
	const action = ctx.getNodeParameter('answerAction', i, 'none') as string;
	const params: VkParams = { event_id: eventId, user_id: userId, peer_id: peerId };
	if (action === 'show_snackbar') {
		const text = String(ctx.getNodeParameter('snackbarText', i, ''));
		params.event_data = JSON.stringify({ type: 'show_snackbar', text });
	} else if (action === 'open_link') {
		const link = String(ctx.getNodeParameter('link', i, ''));
		params.event_data = JSON.stringify({ type: 'open_link', link });
	}
	await vkRequest(ctx, 'messages.sendMessageEventAnswer', params);
	return [toItem({ success: true, event_id: eventId }, i)];
}
