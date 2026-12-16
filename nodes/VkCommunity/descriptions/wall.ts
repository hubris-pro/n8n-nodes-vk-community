import type { INodeProperties } from 'n8n-workflow';
import { limitField, offsetField, returnAllField, show } from './shared';

export const wallOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['wall'] } },
	options: [
		{
			name: 'Create Comment',
			value: 'createComment',
			description: 'Comment on a post on behalf of the community',
			action: 'Create a comment',
		},
		{
			name: 'Create Post',
			value: 'createPost',
			description: 'Publish a post on the community wall',
			action: 'Create a post',
		},
		{
			name: 'Delete Post',
			value: 'deletePost',
			description: 'Delete a post (needs a VK ID account)',
			action: 'Delete a post',
		},
		{
			name: 'Get Posts',
			value: 'getPosts',
			description: 'List the posts of a wall (needs a VK ID account)',
			action: 'Get posts',
		},
	],
	default: 'createPost',
};

export const wallFields: INodeProperties[] = [
	{
		displayName: 'Owner ID',
		name: 'ownerId',
		type: 'number',
		default: 0,
		description:
			'ID of the wall owner: a negative community ID. Leave 0 for the community of the access token.',
		displayOptions: show('wall', ['createPost', 'createComment']),
	},
	{
		displayName: 'Owner ID',
		name: 'ownerId',
		type: 'number',
		required: true,
		default: 0,
		description:
			'ID of the wall owner: a negative community ID, e.g. -123456. A VK ID account cannot look the community up, so enter it. Group → Get Info shows the ID',
		displayOptions: show('wall', ['getPosts', 'deletePost']),
	},
	{
		displayName: 'Message',
		name: 'message',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
		description: 'Text of the post or comment',
		displayOptions: show('wall', ['createPost', 'createComment']),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('wall', ['createPost']),
		options: [
			{
				displayName: 'Attachments',
				name: 'attachments',
				type: 'string',
				default: '',
				placeholder: 'photo-123456_457239017,https://example.com',
				description:
					"Comma-separated objects already on VK and a link. A photo from an album looks like photo-123456_457239017: copy it from the photo's address on VK. A link to the photo page does not attach the photo. Community tokens cannot upload new photos or files to the wall.",
			},
			{
				displayName: 'Close Comments',
				name: 'closeComments',
				type: 'boolean',
				default: false,
				description: 'Whether to turn off comments under the post',
			},
			{
				displayName: 'Publish Date',
				name: 'publish_date',
				type: 'dateTime',
				default: '',
				description: 'Schedule the post for this date and time instead of publishing it now',
			},
			{
				displayName: 'Signed',
				name: 'signed',
				type: 'boolean',
				default: false,
				description: 'Whether to add the author name to the post',
			},
		],
	},
	{
		displayName: 'Post ID',
		name: 'postId',
		type: 'number',
		required: true,
		default: 0,
		description: 'ID of the post',
		displayOptions: show('wall', ['createComment', 'deletePost']),
	},
	{
		displayName: 'Additional Fields',
		name: 'commentFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('wall', ['createComment']),
		options: [
			{
				displayName: 'Reply To Comment ID',
				name: 'replyToComment',
				type: 'number',
				default: 0,
				description: 'ID of the comment to reply to',
			},
		],
	},
	returnAllField('wall', ['getPosts']),
	{ ...limitField('wall', ['getPosts'], 'count', 10000), default: 10 },
	offsetField('wall', ['getPosts']),
	{
		displayName: 'Filter',
		name: 'filter',
		type: 'options',
		options: [
			{ name: 'All', value: 'all' },
			{ name: 'By Others', value: 'others' },
			{ name: 'By the Owner', value: 'owner' },
			{ name: 'Scheduled', value: 'postponed' },
			{ name: 'Suggested', value: 'suggests' },
		],
		default: 'all',
		description: 'Which posts to return',
		displayOptions: show('wall', ['getPosts']),
	},
];
