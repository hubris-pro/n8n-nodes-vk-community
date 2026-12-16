import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { getGroupId, vkRequest } from '../lib/api';
import { collectPages, parseId, readLimit } from '../lib/params';
import { toItem, toItems } from './types';

/** Wall owner for community-token operations: the entered ID, or the community of the token when left at 0. */
async function resolveOwner(ctx: IExecuteFunctions, i: number): Promise<number> {
	const value = Number(ctx.getNodeParameter('ownerId', i, 0));
	return value !== 0 ? value : -(await getGroupId(ctx));
}

/** VK ID operations have no community token to look the community up with, so the ID is required. */
function requireOwner(ctx: IExecuteFunctions, i: number): number {
	return parseId(ctx, ctx.getNodeParameter('vkIdOwnerId', i, 0), 'Owner ID', i);
}

export async function createPost(ctx: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const ownerId = await resolveOwner(ctx, i);
	const message = ctx.getNodeParameter('message', i, '') as string;
	const fields = ctx.getNodeParameter('additionalFields', i, {}) as IDataObject;
	const link = String(fields.link ?? '').trim();
	if (message === '' && link === '') {
		throw new NodeOperationError(ctx.getNode(), 'Add a message or a link to the post', {
			itemIndex: i,
		});
	}
	let publishDate: number | undefined;
	if (fields.publishDate) {
		const ms = new Date(String(fields.publishDate)).getTime();
		if (Number.isNaN(ms)) {
			throw new NodeOperationError(ctx.getNode(), 'Publish Date is not a valid date', {
				itemIndex: i,
			});
		}
		publishDate = Math.floor(ms / 1000);
	}
	const result = await vkRequest<{ post_id: number }>(ctx, 'wall.post', {
		owner_id: ownerId,
		from_group: true,
		message,
		attachments: link,
		publish_date: publishDate,
		signed: fields.signed === true ? true : undefined,
		close_comments: fields.closeComments === true ? true : undefined,
	});
	return [toItem({ post_id: result?.post_id, owner_id: ownerId }, i)];
}

export async function createComment(
	ctx: IExecuteFunctions,
	i: number,
): Promise<INodeExecutionData[]> {
	const ownerId = await resolveOwner(ctx, i);
	const postId = parseId(ctx, ctx.getNodeParameter('postId', i), 'Post ID', i);
	const message = String(ctx.getNodeParameter('message', i, '')).trim();
	if (message === '') {
		throw new NodeOperationError(ctx.getNode(), 'Message is required', { itemIndex: i });
	}
	const fields = ctx.getNodeParameter('commentFields', i, {}) as IDataObject;
	const result = await vkRequest<{ comment_id: number }>(ctx, 'wall.createComment', {
		owner_id: ownerId,
		post_id: postId,
		from_group: await getGroupId(ctx),
		message,
		reply_to_comment: (fields.replyToComment as number) || undefined,
	});
	return [toItem({ comment_id: result?.comment_id, owner_id: ownerId, post_id: postId }, i)];
}

export async function getPosts(ctx: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const ownerId = requireOwner(ctx, i);
	const filter = ctx.getNodeParameter('filter', i, 'all') as string;
	const items = await collectPages<IDataObject>(
		ctx,
		'wall.get',
		{ owner_id: ownerId, filter },
		100,
		readLimit(ctx, i, 'count'),
		ctx.getNodeParameter('offset', i, 0) as number,
		'vkid',
	);
	return toItems(items, i);
}

export async function deletePost(ctx: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const ownerId = requireOwner(ctx, i);
	const postId = parseId(ctx, ctx.getNodeParameter('postId', i), 'Post ID', i);
	await vkRequest(ctx, 'wall.delete', { owner_id: ownerId, post_id: postId }, { auth: 'vkid' });
	return [toItem({ success: true, owner_id: ownerId, post_id: postId }, i)];
}
