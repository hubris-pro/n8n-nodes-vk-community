import { randomBytes } from 'node:crypto';
import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
	JsonObject,
} from 'n8n-workflow';

import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { DEFAULT_API_VERSION, getGroupId, vkRequest } from '../VkCommunity/lib/api';
import { EVENTS, EVENT_VALUES, secretMatches, withoutSecret } from './lib/events';

interface CallbackServer {
	id: number;
	url: string;
	title?: string;
}

interface TriggerStaticData {
	serverId?: number;
	groupId?: number;
	secret?: string;
}

/** VK error "Not found": the Callback API server does not exist (any more). */
const SERVER_NOT_FOUND_CODE = 104;

const TOO_MANY_SERVERS =
	'This community already has 10 Callback API servers. Delete one you do not need in Manage → API usage → Callback API.';

function selectedEvents(ctx: IHookFunctions | IWebhookFunctions): string[] {
	return ctx.getNodeParameter('events', []) as string[];
}

function matches(error: unknown, pattern: RegExp): boolean {
	return pattern.test(String((error as Error)?.message ?? ''));
}

export class VkCommunityTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'VK Community Trigger',
		name: 'vkCommunityTrigger',
		icon: { light: 'file:../../icons/vk.svg', dark: 'file:../../icons/vk.svg' },
		group: ['trigger'],
		version: [1],
		subtitle: '={{ $parameter["events"].join(", ") }}',
		description: 'Starts the workflow when a VK community receives a Callback API event',
		defaults: { name: 'VK Community Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'vkApi', required: true }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName:
					'The trigger registers itself in the Callback API of the community, confirms the address and removes it when the workflow is deactivated. Your n8n instance must be reachable from the internet over HTTPS.',
				name: 'notice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Trigger On',
				name: 'events',
				type: 'multiOptions',
				required: true,
				options: EVENTS,
				default: ['message_new'],
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Enable Bot Features',
						name: 'enableBotFeatures',
						type: 'boolean',
						default: true,
						description:
							'Whether to turn on "Bots capabilities" in the community when the workflow is activated. Without it keyboards do not work.',
					},
				],
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = this.getNodeWebhookUrl('default') as string;
				const staticData = this.getWorkflowStaticData('node') as TriggerStaticData;
				const groupId = staticData.groupId ?? (await getGroupId(this));
				const params: Record<string, string | number> = { group_id: groupId };
				if (staticData.serverId !== undefined) params.server_ids = staticData.serverId;
				const response = await vkRequest<{ items?: CallbackServer[] }>(
					this,
					'groups.getCallbackServers',
					params,
				);
				const servers = response?.items ?? [];
				if (staticData.serverId !== undefined) {
					const own = servers.find((s) => s.id === staticData.serverId);
					if (own?.url === webhookUrl && staticData.secret) return true;
					return false;
				}
				// Not remembered: a server with this URL may be left over from an earlier activation.
				// Its secret is unknown, so it is not reused; create() replaces it.
				return false;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = this.getNodeWebhookUrl('default') as string;
				const staticData = this.getWorkflowStaticData('node') as TriggerStaticData;
				// An empty list used to mean "all events" in 0.1.x; now VK would be subscribed to nothing.
				const events = selectedEvents(this).filter((event) => EVENT_VALUES.includes(event));
				if (events.length === 0) {
					throw new NodeOperationError(this.getNode(), 'Select at least one event in "Trigger On"');
				}
				const groupId = await getGroupId(this);

				// A server with the same URL from an earlier activation would receive every event twice.
				const existing = await vkRequest<{ items?: CallbackServer[] }>(
					this,
					'groups.getCallbackServers',
					{
						group_id: groupId,
					},
				);
				for (const server of existing?.items ?? []) {
					if (server.url === webhookUrl) {
						await vkRequest(
							this,
							'groups.deleteCallbackServer',
							{ group_id: groupId, server_id: server.id },
							{ acceptCodes: [SERVER_NOT_FOUND_CODE] },
						);
					}
				}

				const options = this.getNodeParameter('options', {}) as { enableBotFeatures?: boolean };
				if (options.enableBotFeatures !== false) {
					await vkRequest(this, 'groups.setSettings', {
						group_id: groupId,
						bots_capabilities: true,
						bots_add_to_chat: true,
					});
				}

				const secret = randomBytes(16).toString('hex');
				let serverId: number;
				try {
					const added = await vkRequest<{ server_id: number }>(this, 'groups.addCallbackServer', {
						group_id: groupId,
						url: webhookUrl,
						title: `n8n-${randomBytes(4).toString('hex')}`.slice(0, 14),
						secret_key: secret,
					});
					serverId = added.server_id;
				} catch (error) {
					if (matches(error, /too many|limit/i)) {
						throw new NodeOperationError(this.getNode(), TOO_MANY_SERVERS);
					}
					throw new NodeApiError(this.getNode(), error as JsonObject);
				}

				const settings: Record<string, string | number | boolean> = {
					group_id: groupId,
					server_id: serverId,
					api_version: DEFAULT_API_VERSION,
				};
				for (const event of events) settings[event] = true;
				try {
					await vkRequest(this, 'groups.setCallbackSettings', settings);
				} catch (error) {
					// Do not leave a half-configured server behind.
					await vkRequest(
						this,
						'groups.deleteCallbackServer',
						{ group_id: groupId, server_id: serverId },
						{ acceptCodes: [SERVER_NOT_FOUND_CODE] },
					).catch(() => undefined);
					throw new NodeApiError(this.getNode(), error as JsonObject);
				}

				staticData.serverId = serverId;
				staticData.groupId = groupId;
				staticData.secret = secret;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node') as TriggerStaticData;
				if (staticData.serverId !== undefined) {
					const groupId = staticData.groupId ?? (await getGroupId(this));
					// Already removed by hand: VK answers "not found", and there is nothing left to delete.
					await vkRequest(
						this,
						'groups.deleteCallbackServer',
						{ group_id: groupId, server_id: staticData.serverId },
						{ acceptCodes: [SERVER_NOT_FOUND_CODE] },
					);
				}
				delete staticData.serverId;
				delete staticData.groupId;
				delete staticData.secret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const staticData = this.getWorkflowStaticData('node') as TriggerStaticData;
		const body = this.getBodyData() as IDataObject;
		const res = this.getResponseObject();

		if (body.type === 'confirmation') {
			const groupId = await getGroupId(this);
			if (Number(body.group_id) !== groupId) {
				res.status(403).send('Forbidden');
				return { noWebhookResponse: true };
			}
			const confirmation = await vkRequest<{ code: string }>(
				this,
				'groups.getCallbackConfirmationCode',
				{
					group_id: groupId,
				},
			);
			res.status(200).type('text/plain').send(String(confirmation.code));
			return { noWebhookResponse: true };
		}

		if (!secretMatches(staticData.secret, body.secret)) {
			res.status(403).send('Forbidden');
			return { noWebhookResponse: true };
		}

		// VK retries until it sees exactly "ok", so answer before any filtering.
		res.status(200).type('text/plain').send('ok');
		if (typeof body.type !== 'string' || !selectedEvents(this).includes(body.type)) {
			return { noWebhookResponse: true };
		}
		return {
			noWebhookResponse: true,
			workflowData: [this.helpers.returnJsonArray([withoutSecret(body) as IDataObject])],
		};
	}
}
