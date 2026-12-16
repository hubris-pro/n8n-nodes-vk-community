import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { groupFields, groupOperations } from './descriptions/group';
import { messageFields, messageOperations } from './descriptions/message';
import { userFields, userOperations } from './descriptions/user';
import { wallFields, wallOperations } from './descriptions/wall';
import * as group from './operations/group';
import * as message from './operations/message';
import type { OperationHandler } from './operations/types';
import * as user from './operations/user';
import * as wall from './operations/wall';

const operations: Record<string, OperationHandler> = {
	'group.enableBotFeatures': group.enableBotFeatures,
	'group.getInfo': group.getInfo,
	'group.getMembers': group.getMembers,
	'group.isMember': group.isMember,
	'message.answerCallback': message.answerCallback,
	'message.checkAllowed': message.checkAllowed,
	'message.delete': message.remove,
	'message.edit': message.edit,
	'message.get': message.get,
	'message.getConversations': message.getConversations,
	'message.getHistory': message.getHistory,
	'message.markAsRead': message.markAsRead,
	'message.pin': message.pin,
	'message.send': message.send,
	'message.sendTyping': message.sendTyping,
	'message.unpin': message.unpin,
	'user.get': user.get,
	'wall.createComment': wall.createComment,
	'wall.createPost': wall.createPost,
	'wall.deletePost': wall.deletePost,
	'wall.getPosts': wall.getPosts,
};

export class VkCommunity implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'VK Community',
		name: 'vkCommunity',
		icon: { light: 'file:../../icons/vk.svg', dark: 'file:../../icons/vk.svg' },
		group: ['transform'],
		version: [1],
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Send messages, publish posts and manage a VK (VKontakte) community',
		defaults: { name: 'VK Community' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'vkApi',
				required: true,
				// Wall reading and deleting work only with a VK ID user token; every other operation uses the community token.
				displayOptions: {
					show: {
						operation: [
							'answerCallback',
							'checkAllowed',
							'delete',
							'edit',
							'get',
							'getConversations',
							'getHistory',
							'markAsRead',
							'pin',
							'send',
							'sendTyping',
							'unpin',
							'createComment',
							'createPost',
							'enableBotFeatures',
							'getInfo',
							'getMembers',
							'isMember',
						],
					},
				},
			},
			{
				name: 'vkIdOAuth2Api',
				required: true,
				displayOptions: { show: { operation: ['getPosts', 'deletePost'] } },
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Group', value: 'group' },
					{ name: 'Message', value: 'message' },
					{ name: 'User', value: 'user' },
					{ name: 'Wall', value: 'wall' },
				],
				default: 'message',
			},
			messageOperations,
			...messageFields,
			wallOperations,
			...wallFields,
			userOperations,
			...userFields,
			groupOperations,
			...groupFields,
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;
		const handler = operations[`${resource}.${operation}`];
		if (!handler) {
			throw new NodeOperationError(
				this.getNode(),
				`Unsupported operation: ${resource}.${operation}`,
			);
		}

		const returnData: INodeExecutionData[] = [];
		for (let i = 0; i < items.length; i++) {
			try {
				returnData.push(...(await handler(this, i)));
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				const known = error instanceof NodeApiError || error instanceof NodeOperationError;
				const wrapped = known
					? (error as NodeApiError | NodeOperationError)
					: new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
				if (wrapped.context.itemIndex === undefined) wrapped.context.itemIndex = i;
				throw wrapped;
			}
		}
		return [returnData];
	}
}
