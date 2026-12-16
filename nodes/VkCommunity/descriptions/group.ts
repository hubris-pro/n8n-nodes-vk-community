import type { INodeProperties } from 'n8n-workflow';
import { limitField, returnAllField, show } from './shared';
import { USER_FIELDS } from './user';

export const groupOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['group'] } },
	options: [
		{
			name: 'Enable Bot Features',
			value: 'enableBotFeatures',
			description: 'Turn on "Bots capabilities" (needed for keyboards) and adding the bot to chats',
			action: 'Enable bot features',
		},
		{
			name: 'Get Info',
			value: 'getInfo',
			description: 'Get information about the community of the token',
			action: 'Get community info',
		},
		{
			name: 'Get Members',
			value: 'getMembers',
			description: 'List the members of the community',
			action: 'Get community members',
		},
		{
			name: 'Is Member',
			value: 'isMember',
			description: 'Check whether a user is a member of the community',
			action: 'Check membership',
		},
	],
	default: 'getInfo',
};

const GROUP_INFO_FIELDS = [
	'activity',
	'can_post',
	'contacts',
	'counters',
	'description',
	'members_count',
	'site',
	'status',
	'verified',
].map((value) => ({ name: value, value }));

export const groupFields: INodeProperties[] = [
	{
		displayName: 'Fields',
		name: 'fields',
		type: 'multiOptions',
		options: GROUP_INFO_FIELDS,
		default: ['members_count', 'description'],
		description: 'Extra fields to return besides the name',
		displayOptions: show('group', ['getInfo']),
	},
	returnAllField('group', ['getMembers']),
	{ ...limitField('group', ['getMembers']), default: 100 },
	{
		displayName: 'Filter',
		name: 'filter',
		type: 'options',
		options: [
			{ name: 'All', value: 'all' },
			{ name: 'Donut Subscribers', value: 'donut' },
			{ name: 'Managers', value: 'managers' },
		],
		default: 'all',
		description: 'Which members to list',
		displayOptions: show('group', ['getMembers']),
	},
	{
		displayName: 'Fields',
		name: 'memberFields',
		type: 'multiOptions',
		options: USER_FIELDS,
		default: [],
		description:
			'Profile fields to return for every member. Without fields only user IDs are returned.',
		displayOptions: show('group', ['getMembers']),
	},
	{
		displayName: 'User ID',
		name: 'userId',
		type: 'number',
		required: true,
		default: 0,
		description: 'ID of the user to check',
		displayOptions: show('group', ['isMember']),
	},
];
