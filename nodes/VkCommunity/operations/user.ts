import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { vkRequest } from '../lib/api';
import { requireText } from '../lib/params';
import { toItems } from './types';

export async function get(ctx: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const userIds = requireText(ctx, ctx.getNodeParameter('userIds', i, ''), 'User IDs', i);
	const fields = ctx.getNodeParameter('fields', i, []) as string[];
	const users = await vkRequest<IDataObject[]>(ctx, 'users.get', {
		user_ids: userIds.replace(/\s+/g, ''),
		fields,
	});
	return toItems(users ?? [], i);
}
