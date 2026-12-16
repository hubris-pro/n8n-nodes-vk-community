import type { INodeProperties } from 'n8n-workflow';
import { limitField, offsetField, peerIdField, returnAllField, show } from './shared';

export const messageOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['message'] } },
	options: [
		{
			name: 'Answer Button Press',
			value: 'answerCallback',
			description: 'Answer the press of a callback button (a Message Event)',
			action: 'Answer a button press',
		},
		{
			name: 'Check If Messages Allowed',
			value: 'checkAllowed',
			description: 'Check whether a user allowed messages from the community',
			action: 'Check if messages are allowed',
		},
		{ name: 'Delete', value: 'delete', description: 'Delete messages', action: 'Delete a message' },
		{
			name: 'Edit',
			value: 'edit',
			description: 'Edit a message the community sent',
			action: 'Edit a message',
		},
		{
			name: 'Get',
			value: 'get',
			description: 'Get messages by their ID inside a conversation',
			action: 'Get a message',
		},
		{
			name: 'Get Conversations',
			value: 'getConversations',
			description: 'List the conversations of the community',
			action: 'Get conversations',
		},
		{
			name: 'Get History',
			value: 'getHistory',
			description: 'Get the messages of a conversation',
			action: 'Get message history',
		},
		{
			name: 'Mark as Read',
			value: 'markAsRead',
			description: 'Mark a conversation as read',
			action: 'Mark a conversation as read',
		},
		{
			name: 'Pin',
			value: 'pin',
			description: 'Pin a message in a group chat',
			action: 'Pin a message',
		},
		{
			name: 'Send',
			value: 'send',
			description: 'Send a message, optionally with a keyboard and files',
			action: 'Send a message',
		},
		{
			name: 'Send Typing',
			value: 'sendTyping',
			description: 'Show "typing…" in a conversation',
			action: 'Send typing status',
		},
		{
			name: 'Unpin',
			value: 'unpin',
			description: 'Unpin the pinned message of a group chat',
			action: 'Unpin a message',
		},
	],
	default: 'send',
};

const PEER_OPS = [
	'send',
	'edit',
	'delete',
	'get',
	'getHistory',
	'markAsRead',
	'sendTyping',
	'answerCallback',
];

export const messageFields: INodeProperties[] = [
	{
		...peerIdField(PEER_OPS),
	},
	{
		...peerIdField(['pin', 'unpin']),
		description:
			'The group chat: 2000000000 + the chat number. VK pins messages only in group chats; a personal dialog answers "peer_id is invalid"',
	},

	// Send
	{
		displayName: 'Message Text',
		name: 'messageText',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
		description:
			'Text of the message, up to 4096 characters. May be empty if there is an attachment.',
		displayOptions: show('message', ['send']),
	},
	{
		displayName: 'Buttons',
		name: 'buttons',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Button',
		default: {},
		description:
			'Keyboard buttons. Keyboards work only when "Bots capabilities" is enabled in the community.',
		displayOptions: show('message', ['send', 'edit']),
		options: [
			{
				displayName: 'Button',
				name: 'button',
				values: [
					{
						displayName: 'Color',
						name: 'color',
						type: 'options',
						options: [
							{
								name: 'Default',
								value: 'default',
							},
							{
								name: 'Negative (Red)',
								value: 'negative',
							},
							{
								name: 'Positive (Green)',
								value: 'positive',
							},
							{
								name: 'Primary (Blue)',
								value: 'primary',
							},
							{
								name: 'Secondary (White)',
								value: 'secondary',
							},
						],
						default: 'default',
						description: 'Button color. Applies to text and callback buttons.',
					},
					{
						displayName: 'Link',
						name: 'link',
						type: 'string',
						default: '',
						placeholder: 'https://example.com',
						description: 'URL to open',
					},
					{
						displayName: 'Payload',
						name: 'payload',
						type: 'string',
						default: '',
						description:
							'Data sent back when the button is pressed. JSON is sent as it is, other text becomes a JSON string. Required for callback buttons',
					},
					{
						displayName: 'Row',
						name: 'row',
						type: 'number',
						default: 1,
						description: 'Buttons with the same row number share a row',
					},
					{
						displayName: 'Text',
						name: 'label',
						type: 'string',
						default: '',
						description: 'Button text, up to 40 characters',
					},
					{
						displayName: 'Type',
						name: 'type',
						type: 'options',
						options: [
							{
								name: 'Callback',
								value: 'callback',
								description: 'Sends a Message Event to the bot, no chat message',
							},
							{
								name: 'Location',
								value: 'location',
								description: 'Asks the user to share a location',
							},
							{
								name: 'Open Link',
								value: 'open_link',
								description: 'Opens a link',
							},
							{
								name: 'Text',
								value: 'text',
								description: 'Sends the button text as a message from the user',
							},
						],
						default: 'text',
					},
				],
			},
		],
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('message', ['send']),
		options: [
			{
				displayName: 'Attachment',
				name: 'attachment',
				type: 'string',
				default: '',
				placeholder: 'photo-1_2_abc,doc1_2',
				description:
					'Comma-separated attachments that already exist on VK, as type + owner ID + _ + object ID, e.g. photo1_2_accesskey',
			},
			{
				displayName: 'Binary Fields',
				name: 'binaryProperties',
				type: 'string',
				default: 'data',
				description:
					'Comma-separated names of binary fields of the input item to upload. Photos (JPEG, PNG, GIF) are sent as photos, any other file as a document.',
			},
			{
				displayName: 'Disable Mentions',
				name: 'disableMentions',
				type: 'boolean',
				default: false,
				description: 'Whether mentions in the text do not notify the mentioned users',
			},
			{
				displayName: 'Do Not Parse Links',
				name: 'dont_parse_links',
				type: 'boolean',
				default: false,
				description: 'Whether to turn off link previews for links in the text',
			},
			{
				displayName: 'Inline Keyboard',
				name: 'inline',
				type: 'boolean',
				default: true,
				description:
					'Whether the buttons are shown under the message instead of replacing the input field',
			},
			{
				displayName: 'Keyboard JSON',
				name: 'keyboard',
				type: 'json',
				default: '',
				description:
					'Keyboard as raw JSON: a full keyboard object, or an array of rows of buttons. Use either this or Buttons.',
			},
			{
				displayName: 'One-Time Keyboard',
				name: 'oneTime',
				type: 'boolean',
				default: false,
				description:
					'Whether the keyboard hides after a button is pressed. Not for inline keyboards.',
			},
			{
				displayName: 'Reply To Message ID',
				name: 'replyTo',
				type: 'number',
				default: 0,
				description: 'ID of the message to reply to',
			},
		],
	},

	// Edit
	{
		displayName: 'Conversation Message ID',
		name: 'conversationMessageId',
		type: 'number',
		required: true,
		default: 0,
		description:
			'ID of the message inside the conversation, as returned in conversation_message_id by Send',
		displayOptions: show('message', ['edit', 'pin']),
	},
	{
		displayName: 'Text',
		name: 'messageText',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
		description: 'New text of the message',
		displayOptions: show('message', ['edit']),
	},
	{
		displayName: 'Additional Fields',
		name: 'editFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('message', ['edit']),
		options: [
			{
				displayName: 'Attachment',
				name: 'attachment',
				type: 'string',
				default: '',
				description: 'Comma-separated attachments that already exist on VK',
			},
			{
				displayName: 'Inline Keyboard',
				name: 'inline',
				type: 'boolean',
				default: true,
				description: 'Whether the buttons are shown under the message',
			},
			{
				displayName: 'Keyboard JSON',
				name: 'keyboard',
				type: 'json',
				default: '',
				description: 'Keyboard as raw JSON. Use either this or Buttons.',
			},
		],
	},

	// Delete / Get
	{
		displayName: 'Conversation Message IDs',
		name: 'conversationMessageIds',
		type: 'string',
		required: true,
		default: '',
		placeholder: '12, 13',
		description: 'Comma-separated IDs of messages inside the conversation',
		displayOptions: show('message', ['delete', 'get']),
	},
	{
		displayName: 'Delete For Everyone',
		name: 'deleteForAll',
		type: 'boolean',
		default: true,
		description: 'Whether to delete the messages for the recipient too',
		displayOptions: show('message', ['delete']),
	},

	// Get History / Conversations
	returnAllField('message', ['getHistory', 'getConversations']),
	{
		...limitField('message', ['getHistory'], 'count', 10000),
		default: 20,
	},
	limitField('message', ['getConversations']),
	offsetField('message', ['getHistory', 'getConversations']),
	{
		displayName: 'Filter',
		name: 'filter',
		type: 'options',
		options: [
			{ name: 'All', value: 'all' },
			{ name: 'Important', value: 'important' },
			{ name: 'Unanswered', value: 'unanswered' },
			{ name: 'Unread', value: 'unread' },
		],
		default: 'all',
		description: 'Which conversations to list',
		displayOptions: show('message', ['getConversations']),
	},

	// Answer callback
	{
		displayName: 'Event ID',
		name: 'eventId',
		type: 'string',
		required: true,
		default: '',
		description: 'The event_id of the Message Event, from the trigger output (object.event_id)',
		displayOptions: show('message', ['answerCallback']),
	},
	{
		displayName: 'User ID',
		name: 'userId',
		type: 'number',
		required: true,
		default: 0,
		description: 'ID of the user who pressed the button, from the trigger output (object.user_id)',
		displayOptions: show('message', ['answerCallback', 'checkAllowed']),
	},
	{
		displayName: 'Action',
		name: 'answerAction',
		type: 'options',
		options: [
			{
				name: 'Do Nothing',
				value: 'none',
				description: 'Only stop the loading indicator on the button',
			},
			{ name: 'Open Link', value: 'open_link', description: 'Open a link for the user' },
			{
				name: 'Show Snackbar',
				value: 'show_snackbar',
				description: 'Show a short text to the user',
			},
		],
		default: 'none',
		displayOptions: show('message', ['answerCallback']),
	},
	{
		displayName: 'Snackbar Text',
		name: 'snackbarText',
		type: 'string',
		default: '',
		description: 'Text shown to the user, up to 90 characters',
		displayOptions: {
			show: {
				resource: ['message'],
				operation: ['answerCallback'],
				answerAction: ['show_snackbar'],
			},
		},
	},
	{
		displayName: 'Link',
		name: 'link',
		type: 'string',
		default: '',
		placeholder: 'https://example.com',
		description: 'URL to open for the user',
		displayOptions: {
			show: { resource: ['message'], operation: ['answerCallback'], answerAction: ['open_link'] },
		},
	},
];
