import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { getGroupId, vkRequest } from '../lib/api';
import { collectPages, parseId, readLimit } from '../lib/params';
import { toItem, toItems } from './types';

export async function getInfo(ctx: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const fields = ctx.getNodeParameter('fields', i, []) as string[];
	const response = await vkRequest<{ groups?: IDataObject[] } | IDataObject[]>(
		ctx,
		'groups.getById',
		{
			fields,
		},
	);
	const groups = Array.isArray(response) ? response : (response?.groups ?? []);
	return toItems(groups, i);
}

export async function getMembers(ctx: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const filter = ctx.getNodeParameter('filter', i, 'all') as string;
	const fields = ctx.getNodeParameter('memberFields', i, []) as string[];
	const items = await collectPages<IDataObject | number>(
		ctx,
		'groups.getMembers',
		{ group_id: await getGroupId(ctx), fields, filter: filter === 'all' ? undefined : filter },
		1000,
		readLimit(ctx, i, 'limit'),
		0,
	);
	// Without profile fields VK returns bare IDs.
	return toItems(
		items.map((member) => (typeof member === 'number' ? { id: member } : member)),
		i,
	);
}

export async function isMember(ctx: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const userId = parseId(ctx, ctx.getNodeParameter('userId', i), 'User ID', i);
	const result = await vkRequest<number | boolean>(ctx, 'groups.isMember', {
		group_id: await getGroupId(ctx),
		user_id: userId,
	});
	return [toItem({ user_id: userId, is_member: Boolean(result) }, i)];
}

export async function enableBotFeatures(
	ctx: IExecuteFunctions,
	i: number,
): Promise<INodeExecutionData[]> {
	const groupId = await getGroupId(ctx);
	await vkRequest(ctx, 'groups.setSettings', {
		group_id: groupId,
		bots_capabilities: true,
		bots_add_to_chat: true,
	});
	return [toItem({ success: true, group_id: groupId }, i)];
}
