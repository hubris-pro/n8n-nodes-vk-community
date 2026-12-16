import type { INodeProperties } from 'n8n-workflow';

/** displayOptions for a field that belongs to the given operations of one resource. */
export function show(resource: string, operations: string[]): INodeProperties['displayOptions'] {
	return { show: { resource: [resource], operation: operations } };
}

export const returnAllField = (resource: string, operations: string[]): INodeProperties => ({
	displayName: 'Return All',
	name: 'returnAll',
	type: 'boolean',
	default: false,
	description: 'Whether to return all results or only up to a given limit',
	displayOptions: show(resource, operations),
});

export const limitField = (
	resource: string,
	operations: string[],
	name = 'limit',
	max = 1000,
): INodeProperties => ({
	displayName: 'Limit',
	name,
	type: 'number',
	typeOptions: { minValue: 1, maxValue: max },
	default: 50,
	description: 'Max number of results to return',
	displayOptions: { show: { resource: [resource], operation: operations, returnAll: [false] } },
});

export const offsetField = (resource: string, operations: string[]): INodeProperties => ({
	displayName: 'Offset',
	name: 'offset',
	type: 'number',
	typeOptions: { minValue: 0 },
	default: 0,
	description: 'Number of results to skip from the start of the list',
	displayOptions: show(resource, operations),
});

export const peerIdField = (operations: string[]): INodeProperties => ({
	displayName: 'Peer ID',
	name: 'peerId',
	type: 'number',
	required: true,
	default: 0,
	description:
		'Where the message goes: a user ID, 2000000000 + the chat number for a group chat, or a negative community ID',
	displayOptions: show('message', operations),
});
