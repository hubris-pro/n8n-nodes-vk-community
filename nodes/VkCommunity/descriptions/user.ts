import type { INodeProperties } from 'n8n-workflow';
import { show } from './shared';

export const USER_FIELDS = [
	'bdate',
	'can_write_private_message',
	'city',
	'domain',
	'last_seen',
	'online',
	'photo_100',
	'screen_name',
	'sex',
].map((value) => ({ name: value, value }));

export const userOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['user'] } },
	options: [
		{ name: 'Get', value: 'get', description: 'Get information about users', action: 'Get users' },
	],
	default: 'get',
};

export const userFields: INodeProperties[] = [
	{
		displayName: 'User IDs',
		name: 'userIds',
		type: 'string',
		required: true,
		default: '',
		placeholder: '1, 2, durov',
		description: 'Comma-separated user IDs or screen names',
		displayOptions: show('user', ['get']),
	},
	{
		displayName: 'Fields',
		name: 'fields',
		type: 'multiOptions',
		options: USER_FIELDS,
		default: [],
		description: 'Extra fields to return besides the name',
		displayOptions: show('user', ['get']),
	},
];
