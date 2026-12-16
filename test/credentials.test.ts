import { describe, expect, it } from 'vitest';
import { VkApi } from '../credentials/VkApi.credentials';
import { VkIdOAuth2Api } from '../credentials/VkIdOAuth2Api.credentials';

describe('VkApi credential', () => {
	const credential = new VkApi();

	it('sends the token as a Bearer header', () => {
		expect(credential.authenticate).toEqual({
			type: 'generic',
			properties: { headers: { Authorization: '=Bearer {{$credentials.accessToken}}' } },
		});
	});

	it('keeps the token secret and defaults the API version', () => {
		const token = credential.properties.find((p) => p.name === 'accessToken')!;
		expect(token.typeOptions).toEqual({ password: true });
		expect(credential.properties.find((p) => p.name === 'apiVersion')!.default).toBe('5.199');
	});

	it('tests the token against groups.getById and fails when the answer has no groups', () => {
		expect(credential.test.request.url).toBe('/groups.getById');
		const rule = credential.test.rules![0] as {
			type: string;
			properties: { key: string; value: unknown };
		};
		expect(rule.type).toBe('responseSuccessBody');
		expect(rule.properties.key).toBe('response.groups');
		expect(rule.properties.value).toBeUndefined();
	});

	it('accepts a valid token and rejects a VK error under the n8n rule semantics', () => {
		// n8n returns an error when the value found at `key` is strictly equal to `value`.
		const rule = credential.test.rules![0] as { properties: { key: string; value: unknown } };
		const fails = (body: { response?: { groups?: unknown[] }; error?: unknown }) =>
			body.response?.groups === rule.properties.value;
		expect(fails({ response: { groups: [{ id: 1 }] } })).toBe(false);
		expect(fails({ error: { error_code: 5, error_msg: 'User authorization failed' } })).toBe(true);
	});
});

describe('VkIdOAuth2Api credential', () => {
	const credential = new VkIdOAuth2Api();
	const defaults = Object.fromEntries(credential.properties.map((p) => [p.name, p.default]));

	it('extends OAuth2 with PKCE and the VK ID endpoints', () => {
		expect(credential.extends).toEqual(['oAuth2Api']);
		expect(defaults).toMatchObject({
			grantType: 'pkce',
			authUrl: 'https://id.vk.ru/authorize',
			accessTokenUrl: 'https://id.vk.ru/oauth2/auth',
			scope: 'vkid.personal_info offline',
			authQueryParameters: '',
			authentication: 'body',
			clientSecret: '',
		});
	});

	it('shows only the App ID to the user', () => {
		const visible = credential.properties.filter((p) => p.type !== 'hidden' && p.type !== 'notice');
		expect(visible.map((p) => p.name)).toEqual(['clientId']);
	});
});
