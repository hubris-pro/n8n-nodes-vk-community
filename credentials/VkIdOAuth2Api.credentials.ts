import type { Icon, ICredentialType, INodeProperties } from 'n8n-workflow';

export class VkIdOAuth2Api implements ICredentialType {
	name = 'vkIdOAuth2Api';

	extends = ['oAuth2Api'];

	displayName = 'VK ID OAuth2 API';

	icon: Icon = { light: 'file:../icons/vk.svg', dark: 'file:../icons/vk.svg' };

	documentationUrl = 'https://github.com/wildbots-dev/n8n-nodes-vk-community#credentials';

	properties: INodeProperties[] = [
		{
			displayName:
				'Create an app of type Web at id.vk.ru/about/business/go and add the OAuth Redirect URL shown below to its "Trusted Redirect URL". Paste the App ID here. This account is only needed to read and delete wall posts.',
			name: 'notice',
			type: 'notice',
			default: '',
		},
		{
			displayName: 'Grant Type',
			name: 'grantType',
			type: 'hidden',
			default: 'pkce',
		},
		{
			displayName: 'Authorization URL',
			name: 'authUrl',
			type: 'hidden',
			default: 'https://id.vk.ru/authorize',
		},
		{
			displayName: 'Access Token URL',
			name: 'accessTokenUrl',
			type: 'hidden',
			default: 'https://id.vk.ru/oauth2/auth',
		},
		{
			displayName: 'Scope',
			name: 'scope',
			type: 'hidden',
			// `offline` is what makes the refresh token usable.
			default: 'vkid.personal_info offline',
		},
		{
			displayName: 'Auth URI Query Parameters',
			name: 'authQueryParameters',
			type: 'hidden',
			default: '',
		},
		{
			displayName: 'Authentication',
			name: 'authentication',
			type: 'hidden',
			default: 'body',
		},
		{
			displayName: 'App ID',
			name: 'clientId',
			type: 'string',
			required: true,
			default: '',
			description: 'The App ID of the app in the VK ID business cabinet',
		},
		{
			displayName: 'Client Secret',
			name: 'clientSecret',
			type: 'hidden',
			typeOptions: { password: true },
			default: '',
		},
	];
}
