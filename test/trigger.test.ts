import type { IDataObject, IHookFunctions, IWebhookFunctions } from 'n8n-workflow';
import { describe, expect, it, vi } from 'vitest';
import { VkCommunityTrigger } from '../nodes/VkCommunityTrigger/VkCommunityTrigger.node';
import { secretMatches, withoutSecret } from '../nodes/VkCommunityTrigger/lib/events';
import { fakeContext, vkAnswers, vkError, type Responder } from './helpers';

const URL = 'https://n8n.example/webhook/abc/webhook';
const trigger = new VkCommunityTrigger();
const hooks = trigger.webhookMethods.default;

/** Hook context: the VK fake plus workflow static data and the webhook URL. */
function hookContext(params: IDataObject, respond: Responder, staticData: IDataObject = {}) {
	const made = fakeContext(params, respond, {
		getNodeWebhookUrl: () => URL,
		getWorkflowStaticData: () => staticData,
	});
	return { ...made, ctx: made.ctx as unknown as IHookFunctions, staticData };
}

function webhookContext(
	body: IDataObject,
	params: IDataObject,
	respond: Responder,
	staticData: IDataObject,
) {
	const res = {
		status: vi.fn().mockReturnThis(),
		type: vi.fn().mockReturnThis(),
		send: vi.fn().mockReturnThis(),
	};
	const made = fakeContext(params, respond, {
		getBodyData: () => body,
		getResponseObject: () => res,
		getWorkflowStaticData: () => staticData,
	});
	(made.helpers as unknown as IDataObject).returnJsonArray = (items: IDataObject[]) =>
		items.map((json) => ({ json }));
	return { ...made, ctx: made.ctx as unknown as IWebhookFunctions, res };
}

const noVk: Responder = () => {
	throw new Error('VK must not be called');
};

describe('helpers', () => {
	it('compares secrets in constant time and rejects different lengths', () => {
		expect(secretMatches('abcd', 'abcd')).toBe(true);
		expect(secretMatches('abcd', 'abce')).toBe(false);
		expect(secretMatches('abcd', 'abcde')).toBe(false);
		expect(secretMatches('abcd', undefined)).toBe(false);
		expect(secretMatches(undefined, 'abcd')).toBe(false);
	});

	it('removes the secret from the update', () => {
		expect(withoutSecret({ type: 'x', secret: 's', object: {} })).toEqual({
			type: 'x',
			object: {},
		});
	});
});

describe('webhook', () => {
	const update = {
		type: 'message_new',
		event_id: 'e',
		group_id: 5,
		v: '5.199',
		secret: 'S3CRET',
		object: { message: { text: 'hi' } },
	};

	it('answers a confirmation with the code requested from VK and starts nothing', async () => {
		const { ctx, res, calls } = webhookContext(
			{ type: 'confirmation', group_id: 5 },
			{ events: ['message_new'] },
			vkAnswers({
				'groups.getById': { groups: [{ id: 5 }] },
				'groups.getCallbackConfirmationCode': { code: 'a1b2c3' },
			}),
			{},
		);
		const result = await trigger.webhook.call(ctx);
		expect(res.status).toHaveBeenCalledWith(200);
		expect(res.type).toHaveBeenCalledWith('text/plain');
		expect(res.send).toHaveBeenCalledWith('a1b2c3');
		expect(result.workflowData).toBeUndefined();
		expect(calls.map((c) => c.method)).toEqual([
			'groups.getById',
			'groups.getCallbackConfirmationCode',
		]);
	});

	it('refuses a confirmation for another community', async () => {
		const { ctx, res } = webhookContext(
			{ type: 'confirmation', group_id: 99 },
			{ events: [] },
			vkAnswers({ 'groups.getById': { groups: [{ id: 5 }] } }),
			{},
		);
		const result = await trigger.webhook.call(ctx);
		expect(res.status).toHaveBeenCalledWith(403);
		expect(result.workflowData).toBeUndefined();
	});

	it('rejects a wrong secret with 403 and does not start the workflow', async () => {
		const { ctx, res } = webhookContext(
			{ ...update, secret: 'WRONG' },
			{ events: ['message_new'] },
			noVk,
			{ secret: 'S3CRET' },
		);
		const result = await trigger.webhook.call(ctx);
		expect(res.status).toHaveBeenCalledWith(403);
		expect(result.workflowData).toBeUndefined();
	});

	it('rejects a secret of another length and a missing stored secret', async () => {
		const longer = webhookContext(
			{ ...update, secret: 'S3CRET-and-more' },
			{ events: ['message_new'] },
			noVk,
			{ secret: 'S3CRET' },
		);
		await trigger.webhook.call(longer.ctx);
		expect(longer.res.status).toHaveBeenCalledWith(403);
		const none = webhookContext(update, { events: ['message_new'] }, noVk, {});
		await trigger.webhook.call(none.ctx);
		expect(none.res.status).toHaveBeenCalledWith(403);
	});

	it('answers ok and emits the update without the secret for a selected event', async () => {
		const { ctx, res } = webhookContext(update, { events: ['message_new'] }, noVk, {
			secret: 'S3CRET',
		});
		const result = await trigger.webhook.call(ctx);
		expect(res.status).toHaveBeenCalledWith(200);
		expect(res.send).toHaveBeenCalledWith('ok');
		const emitted = result.workflowData![0][0].json;
		expect(emitted).toEqual({
			type: 'message_new',
			event_id: 'e',
			group_id: 5,
			v: '5.199',
			object: update.object,
		});
		expect(emitted.secret).toBeUndefined();
	});

	it('answers ok but starts nothing for an event that was not selected', async () => {
		const { ctx, res } = webhookContext(
			{ ...update, type: 'group_join' },
			{ events: ['message_new'] },
			noVk,
			{ secret: 'S3CRET' },
		);
		const result = await trigger.webhook.call(ctx);
		expect(res.send).toHaveBeenCalledWith('ok');
		expect(result.workflowData).toBeUndefined();
	});
});

describe('webhook registration', () => {
	const baseAnswers = (extra: Record<string, unknown> = {}) =>
		vkAnswers({
			'groups.getById': { groups: [{ id: 5 }] },
			'groups.getCallbackServers': { count: 0, items: [] },
			'groups.setSettings': 1,
			'groups.addCallbackServer': { server_id: 77 },
			'groups.setCallbackSettings': 1,
			...extra,
		});

	it('create: enables bot features, adds the server with a secret, subscribes to the chosen events', async () => {
		const { ctx, calls, staticData } = hookContext(
			{ events: ['message_new', 'group_join'], options: {} },
			baseAnswers(),
		);
		await expect(hooks.create.call(ctx)).resolves.toBe(true);
		const byMethod = (name: string) => calls.find((c) => c.method === name)!;
		expect(byMethod('groups.setSettings').form).toMatchObject({
			group_id: '5',
			bots_capabilities: '1',
			bots_add_to_chat: '1',
		});
		const add = byMethod('groups.addCallbackServer').form;
		expect(add.url).toBe(URL);
		expect(add.title.length).toBeLessThanOrEqual(14);
		expect(add.secret_key).toMatch(/^[0-9a-f]{32}$/);
		expect(byMethod('groups.setCallbackSettings').form).toEqual({
			group_id: '5',
			server_id: '77',
			api_version: '5.199',
			message_new: '1',
			group_join: '1',
			v: '5.199',
		});
		expect(staticData).toEqual({ serverId: 77, groupId: 5, secret: add.secret_key });
	});

	it('create: refuses to start without any event and calls nothing on VK', async () => {
		const { ctx, calls } = hookContext({ events: [], options: {} }, baseAnswers());
		await expect(hooks.create.call(ctx)).rejects.toThrow('Select at least one event in "Trigger On"');
		expect(calls).toHaveLength(0);
	});

	it('create: skips bot features when the option is off', async () => {
		const { ctx, calls } = hookContext(
			{ events: ['message_new'], options: { enableBotFeatures: false } },
			baseAnswers(),
		);
		await hooks.create.call(ctx);
		expect(calls.some((c) => c.method === 'groups.setSettings')).toBe(false);
	});

	it('create: replaces a leftover server with the same URL', async () => {
		const { ctx, calls } = hookContext(
			{ events: ['message_new'], options: {} },
			baseAnswers({
				'groups.getCallbackServers': {
					items: [
						{ id: 3, url: URL },
						{ id: 4, url: 'https://other' },
					],
				},
				'groups.deleteCallbackServer': 1,
			}),
		);
		await hooks.create.call(ctx);
		const deleted = calls.filter((c) => c.method === 'groups.deleteCallbackServer');
		expect(deleted).toHaveLength(1);
		expect(deleted[0].form.server_id).toBe('3');
	});

	it('create: explains the limit of 10 servers', async () => {
		const { ctx } = hookContext({ events: ['message_new'], options: {} }, (call) =>
			call.method === 'groups.addCallbackServer'
				? vkError(100, 'Too many callback servers')
				: baseAnswers()(call),
		);
		await expect(hooks.create.call(ctx)).rejects.toThrow('already has 10 Callback API servers');
	});

	it('create: removes the server again when the settings cannot be saved', async () => {
		const { ctx, calls, staticData } = hookContext(
			{ events: ['message_new'], options: {} },
			(call) => {
				if (call.method === 'groups.setCallbackSettings') return vkError(100, 'bad');
				return baseAnswers({ 'groups.deleteCallbackServer': 1 })(call);
			},
		);
		await expect(hooks.create.call(ctx)).rejects.toThrow('bad');
		expect(
			calls.some((c) => c.method === 'groups.deleteCallbackServer' && c.form.server_id === '77'),
		).toBe(true);
		expect(staticData.serverId).toBeUndefined();
	});

	it('checkExists: true when the remembered server has this URL', async () => {
		const { ctx, calls } = hookContext(
			{ events: [] },
			baseAnswers({ 'groups.getCallbackServers': { items: [{ id: 77, url: URL }] } }),
			{ serverId: 77, groupId: 5, secret: 's' },
		);
		await expect(hooks.checkExists.call(ctx)).resolves.toBe(true);
		expect(calls[0].form).toMatchObject({ group_id: '5', server_ids: '77' });
	});

	it('checkExists: false when the server is gone, has another URL, or nothing is remembered', async () => {
		const gone = hookContext({ events: [] }, baseAnswers(), {
			serverId: 77,
			groupId: 5,
			secret: 's',
		});
		await expect(hooks.checkExists.call(gone.ctx)).resolves.toBe(false);
		const moved = hookContext(
			{ events: [] },
			baseAnswers({ 'groups.getCallbackServers': { items: [{ id: 77, url: 'https://x' }] } }),
			{ serverId: 77, groupId: 5, secret: 's' },
		);
		await expect(hooks.checkExists.call(moved.ctx)).resolves.toBe(false);
		const fresh = hookContext(
			{ events: [] },
			baseAnswers({ 'groups.getCallbackServers': { items: [{ id: 1, url: URL }] } }),
		);
		await expect(hooks.checkExists.call(fresh.ctx)).resolves.toBe(false);
	});

	it('delete: removes the server and clears the static data', async () => {
		const { ctx, calls, staticData } = hookContext(
			{ events: [] },
			baseAnswers({ 'groups.deleteCallbackServer': 1 }),
			{
				serverId: 77,
				groupId: 5,
				secret: 's',
			},
		);
		await expect(hooks.delete.call(ctx)).resolves.toBe(true);
		expect(calls[0].form).toMatchObject({ group_id: '5', server_id: '77' });
		expect(staticData).toEqual({});
	});

	it('delete: a server that is already gone counts as success', async () => {
		const { ctx, staticData } = hookContext(
			{ events: [] },
			(call) =>
				call.method === 'groups.deleteCallbackServer'
					? vkError(104, 'Not found')
					: baseAnswers()(call),
			{ serverId: 77, groupId: 5, secret: 's' },
		);
		await expect(hooks.delete.call(ctx)).resolves.toBe(true);
		expect(staticData).toEqual({});
	});

	it('delete: other errors are raised', async () => {
		const { ctx } = hookContext({ events: [] }, () => vkError(15, 'Access denied'), {
			serverId: 77,
			groupId: 5,
			secret: 's',
		});
		await expect(hooks.delete.call(ctx)).rejects.toThrow('Access denied');
	});
});
