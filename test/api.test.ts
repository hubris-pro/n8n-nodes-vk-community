import { NodeApiError } from 'n8n-workflow';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getGroupId, vkRequest, encodeForm } from '../nodes/VkCommunity/lib/api';
import { fakeContext, vkError } from './helpers';

const sleepMock = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('n8n-workflow', async (importOriginal) => ({
	...(await importOriginal<typeof import('n8n-workflow')>()),
	sleep: sleepMock,
}));

beforeEach(() => sleepMock.mockClear());

describe('encodeForm', () => {
	it('skips empty values, joins arrays and turns booleans into 1 and 0', () => {
		const form = encodeForm({ a: 'x y', b: '', c: undefined, d: [1, 2], e: true, f: false, g: 0 });
		expect(Object.fromEntries(new URLSearchParams(form))).toEqual({
			a: 'x y',
			d: '1,2',
			e: '1',
			f: '0',
			g: '0',
		});
	});
});

describe('vkRequest', () => {
	it('posts a form with the API version and returns the response', async () => {
		const { ctx, calls } = fakeContext({}, () => ({ response: 42 }));
		await expect(vkRequest(ctx, 'users.get', { user_ids: '1' })).resolves.toBe(42);
		expect(calls[0].credential).toBe('vkApi');
		expect(calls[0].options.method).toBe('POST');
		expect(calls[0].options.url).toBe('https://api.vk.ru/method/users.get');
		expect(calls[0].form).toEqual({ user_ids: '1', v: '5.199' });
	});

	it('turns a VK error into a NodeApiError with the VK message and code', async () => {
		const { ctx } = fakeContext({}, () => vkError(100, 'One of the parameters is invalid'));
		const error = await vkRequest(ctx, 'users.get').catch((e) => e);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe('One of the parameters is invalid');
		expect(error.description).toContain('VK error code: 100');
	});

	it('explains error 912 with the way to enable bot features', async () => {
		const { ctx } = fakeContext({}, () =>
			vkError(912, 'This is a chat bot feature, change this status in settings'),
		);
		const error = await vkRequest(ctx, 'messages.send').catch((e) => e);
		expect(error.description).toContain('Bots capabilities');
		expect(error.description).toContain('Manage → Messages');
	});

	it('retries error 6 with growing delays and then succeeds', async () => {
		let attempts = 0;
		const { ctx, calls } = fakeContext({}, () =>
			++attempts < 3 ? vkError(6, 'Too many requests per second') : { response: 1 },
		);
		await expect(vkRequest(ctx, 'users.get')).resolves.toBe(1);
		expect(calls).toHaveLength(3);
		expect(sleepMock.mock.calls.map((c) => c[0])).toEqual([1000, 2000]);
	});

	it('gives up after 3 retries', async () => {
		const { ctx, calls } = fakeContext({}, () => vkError(9, 'Flood control'));
		await expect(vkRequest(ctx, 'users.get')).rejects.toThrow('Flood control');
		expect(calls).toHaveLength(4);
		expect(sleepMock.mock.calls.map((c) => c[0])).toEqual([1000, 2000, 4000]);
	});

	it('does not retry other errors', async () => {
		const { ctx, calls } = fakeContext({}, () => vkError(15, 'Access denied'));
		await expect(vkRequest(ctx, 'users.get')).rejects.toThrow('Access denied');
		expect(calls).toHaveLength(1);
	});

	it('returns an accepted error instead of throwing', async () => {
		const { ctx } = fakeContext({}, () => vkError(118, 'not found'));
		const result = await vkRequest(ctx, 'x', {}, { acceptCodes: [118] });
		expect(result).toMatchObject({ error_code: 118 });
	});
});

describe('VK ID token', () => {
	it('uses the VK ID credential and does not need the community credential', async () => {
		const { ctx, calls } = fakeContext({}, () => ({ response: { count: 0, items: [] } }));
		(ctx as unknown as { getCredentials: unknown }).getCredentials = async () => {
			throw new Error('community credential must not be read');
		};
		await vkRequest(ctx, 'wall.get', { owner_id: -1 }, { auth: 'vkid' });
		expect(calls[0].credential).toBe('vkIdOAuth2Api');
		expect(calls[0].form.v).toBe('5.199');
	});

	it('refreshes the token through the 404 probe on error 5 and repeats the request once', async () => {
		let wall = 0;
		const { ctx, calls } = fakeContext({}, (call) => {
			if (call.options.url === 'https://api.vk.ru/oauth2/refresh-probe')
				throw new Error('Request failed with status code 404');
			return ++wall === 1 ? vkError(5, 'User authorization failed') : { response: 7 };
		});
		await expect(vkRequest(ctx, 'wall.get', {}, { auth: 'vkid' })).resolves.toBe(7);
		expect(calls.map((c) => c.options.url)).toEqual([
			'https://api.vk.ru/method/wall.get',
			'https://api.vk.ru/oauth2/refresh-probe',
			'https://api.vk.ru/method/wall.get',
		]);
		const probe = (
			ctx.helpers.httpRequestWithAuthentication as unknown as { mock: { calls: unknown[][] } }
		).mock.calls[1];
		expect(probe[2]).toEqual({ oauth2: { tokenExpiredStatusCode: 404 } });
	});

	it('prefers refreshOAuth2Token when n8n provides it', async () => {
		const refresh = vi.fn(async () => undefined);
		let wall = 0;
		const { ctx, calls } = fakeContext(
			{},
			() => (++wall === 1 ? vkError(5, 'bad token') : { response: 1 }),
			{ helpers: { refreshOAuth2Token: refresh } },
		);
		await vkRequest(ctx, 'wall.get', {}, { auth: 'vkid' });
		expect(refresh).toHaveBeenCalledWith('vkIdOAuth2Api');
		expect(calls).toHaveLength(2);
	});

	it('fails if the token is still invalid after the refresh', async () => {
		const { ctx, calls } = fakeContext({}, (call) => {
			if (call.method.startsWith('oauth2')) throw new Error('404');
			return vkError(5, 'bad token');
		});
		await expect(vkRequest(ctx, 'wall.get', {}, { auth: 'vkid' })).rejects.toThrow('bad token');
		expect(calls.filter((c) => c.options.url.toString().includes('/method/'))).toHaveLength(2);
	});

	it('does not refresh a community token on error 5', async () => {
		const { ctx, calls } = fakeContext({}, () => vkError(5, 'bad token'));
		await expect(vkRequest(ctx, 'users.get')).rejects.toThrow('bad token');
		expect(calls).toHaveLength(1);
	});
});

describe('getGroupId', () => {
	it('reads the community from groups.getById once per execution', async () => {
		const { ctx, calls } = fakeContext({}, () => ({
			response: { groups: [{ id: 123, name: 'G' }] },
		}));
		expect(await getGroupId(ctx)).toBe(123);
		expect(await getGroupId(ctx)).toBe(123);
		expect(calls).toHaveLength(1);
	});
});
