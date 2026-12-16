import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class VkApi implements ICredentialType {
	name = 'vkApi';

	displayName = 'VK Community API';

	icon: Icon = { light: 'file:../icons/vk.svg', dark: 'file:../icons/vk.svg' };

	documentationUrl = 'https://github.com/wildbots-dev/n8n-nodes-vk-community#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'Access Token',
			name: 'accessToken',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'Community access token: Community → Manage → API usage → Access tokens → Create token with the rights manage, messages, photos, docs and wall',
		},
		{
			displayName: 'API Version',
			name: 'apiVersion',
			type: 'string',
			default: '5.199',
			description: 'Change only if VK asks you to',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.accessToken}}' } },
	};

	// VK answers every failure with HTTP 200 and an `error` object. n8n fails this rule when the value
	// at `key` EQUALS `value`, so `undefined` means: fail when the answer has no `response.groups`.
	test: ICredentialTestRequest = {
		request: {
			method: 'POST',
			baseURL: 'https://api.vk.ru/method',
			url: '/groups.getById',
			qs: { v: '={{$credentials.apiVersion}}' },
		},
		rules: [
			{
				type: 'responseSuccessBody',
				properties: {
					key: 'response.groups',
					value: undefined,
					message: 'VK rejected the token. Use a community access token with the needed rights.',
				},
			},
		],
	};
}
