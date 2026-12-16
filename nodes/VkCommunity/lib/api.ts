import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	INode,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';

export type VkContext =
	| IExecuteFunctions
	| ILoadOptionsFunctions
	| IHookFunctions
	| IWebhookFunctions;

export const COMMUNITY_CREDENTIAL = 'vkApi';
export const VK_ID_CREDENTIAL = 'vkIdOAuth2Api';
export const API_URL = 'https://api.vk.ru/method';
export const DEFAULT_API_VERSION = '5.199';
const USER_AGENT = 'n8n-nodes-vk-community';
const REQUEST_TIMEOUT_MS = 60_000;

/** VK error codes that are worth repeating: 6 too many requests, 9 flood control, 10 internal error. */
export const RETRY_CODES = [6, 9, 10];
export const MAX_RETRIES = 3;
/** VK answers an expired or invalid token with this code (and HTTP 200). */
export const INVALID_TOKEN_CODE = 5;
/** Community token calls need "Bots capabilities" for keyboards. */
export const BOT_FEATURES_CODE = 912;

export type VkAuth = 'community' | 'vkid';

export interface VkError {
	error_code: number;
	error_msg: string;
	request_params?: Array<{ key: string; value: string }>;
}

export type VkParams = Record<
	string,
	string | number | boolean | undefined | null | Array<string | number>
>;

export interface VkRequestOptions {
	/** Which credential signs the request; defaults to the community token. */
	auth?: VkAuth;
	/** VK error codes that count as success; the error object is returned instead of thrown. */
	acceptCodes?: number[];
}

interface VkEnvelope {
	response?: unknown;
	error?: VkError;
}

/** Hints for VK errors whose own text does not tell a workflow author what to do. */
const HINTS: Record<number, string> = {
	[BOT_FEATURES_CODE]:
		'Keyboards need "Bots capabilities" in the community. Enable it in Manage → Messages → Bot settings → Bots capabilities, or use the Group → Enable Bot Features operation (the VK Community Trigger can also do it for you).',
	[INVALID_TOKEN_CODE]:
		'The access token is invalid or has expired. Check the credential, or reconnect the VK ID account.',
	27: 'VK does not allow this method with a community token. Use the operations marked as needing a VK ID account instead.',
	15: 'Access denied. Check that the community token has the rights this operation needs (manage, messages, photos, docs, wall).',
	901: 'The user did not allow messages from the community, or has not written to it first.',
	917: 'The bot has no access to this chat. Make the community an administrator of the chat.',
	1051: 'This method is not available with a VK ID token.',
};

export function toApiError(node: INode, error: VkError, itemIndex?: number): NodeApiError {
	// NodeApiError treats `code` as the HTTP status, so VK's code goes under another name.
	const details: JsonObject = { message: error.error_msg, vkErrorCode: error.error_code };
	return new NodeApiError(node, details, {
		message: error.error_msg || `VK API error ${error.error_code}`,
		description: [`VK error code: ${error.error_code}`, HINTS[error.error_code]]
			.filter(Boolean)
			.join('. '),
		itemIndex,
	});
}

/** Encode parameters as an application/x-www-form-urlencoded body (long texts do not fit in a query). */
export function encodeForm(params: VkParams): string {
	const form = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value === undefined || value === null || value === '') continue;
		if (Array.isArray(value)) {
			if (value.length > 0) form.append(key, value.join(','));
		} else if (typeof value === 'boolean') {
			form.append(key, value ? '1' : '0');
		} else {
			form.append(key, String(value));
		}
	}
	return form.toString();
}

async function apiVersion(ctx: VkContext, auth: VkAuth): Promise<string> {
	// VK ID operations run without the community credential.
	if (auth === 'vkid') return DEFAULT_API_VERSION;
	const credentials = await ctx.getCredentials(COMMUNITY_CREDENTIAL);
	return String(credentials.apiVersion || DEFAULT_API_VERSION);
}

type RefreshHelpers = { refreshOAuth2Token?: (name: string) => Promise<unknown> };

/**
 * Force a refresh of the VK ID access token. VK answers an expired token with HTTP 200 and error 5,
 * so n8n never sees the 401 it needs for its own refresh.
 */
export async function refreshVkIdToken(ctx: VkContext): Promise<void> {
	const helpers = ctx.helpers as unknown as RefreshHelpers;
	if (typeof helpers.refreshOAuth2Token === 'function') {
		// The helper reads the credential through `this`, so it must run in the node context.
		await helpers.refreshOAuth2Token.call(ctx, VK_ID_CREDENTIAL);
		return;
	}
	// Older n8n: ask a URL that answers 404 and declare 404 the "token expired" status. n8n then
	// refreshes and stores the token and retries once; the repeated 404 is expected and ignored.
	try {
		await ctx.helpers.httpRequestWithAuthentication.call(
			ctx,
			VK_ID_CREDENTIAL,
			{
				method: 'GET',
				url: 'https://api.vk.ru/oauth2/refresh-probe',
				ignoreHttpStatusErrors: false,
			},
			{ oauth2: { tokenExpiredStatusCode: 404 } },
		);
	} catch {
		// Expected: the probe URL does not exist.
	}
}

async function send(
	ctx: VkContext,
	credential: string,
	method: string,
	params: VkParams,
	version: string,
): Promise<VkEnvelope> {
	const options: IHttpRequestOptions = {
		method: 'POST',
		url: `${API_URL}/${method}`,
		headers: {
			'User-Agent': USER_AGENT,
			Accept: 'application/json',
			'Content-Type': 'application/x-www-form-urlencoded',
		},
		body: encodeForm({ ...params, v: version }),
		json: true,
		timeout: REQUEST_TIMEOUT_MS,
	};
	try {
		return (await ctx.helpers.httpRequestWithAuthentication.call(
			ctx,
			credential,
			options,
		)) as VkEnvelope;
	} catch (error) {
		throw new NodeApiError(ctx.getNode(), error as JsonObject);
	}
}

/**
 * Call a VK API method and return its `response`. VK answers errors with HTTP 200 and an `error`
 * object: flood and internal errors are retried with backoff, an invalid VK ID token is refreshed once.
 */
export async function vkRequest<T = IDataObject>(
	ctx: VkContext,
	method: string,
	params: VkParams = {},
	options: VkRequestOptions = {},
): Promise<T> {
	const credential = options.auth === 'vkid' ? VK_ID_CREDENTIAL : COMMUNITY_CREDENTIAL;
	const version = await apiVersion(ctx, options.auth ?? 'community');
	let attempt = 0;
	let refreshed = false;
	for (;;) {
		const body = await send(ctx, credential, method, params, version);
		const error = body?.error;
		if (!error) return body?.response as T;
		if (options.acceptCodes?.includes(error.error_code)) return error as unknown as T;
		if (RETRY_CODES.includes(error.error_code) && attempt < MAX_RETRIES) {
			await sleep(1000 * 2 ** attempt);
			attempt++;
			continue;
		}
		if (error.error_code === INVALID_TOKEN_CODE && credential === VK_ID_CREDENTIAL && !refreshed) {
			refreshed = true;
			await refreshVkIdToken(ctx);
			continue;
		}
		throw toApiError(ctx.getNode(), error);
	}
}

const groupIdCache = new WeakMap<object, number>();

/** Numeric ID of the community the token belongs to; cached for one execution. */
export async function getGroupId(ctx: VkContext): Promise<number> {
	const cached = groupIdCache.get(ctx as object);
	if (cached !== undefined) return cached;
	const response = await vkRequest<{ groups?: Array<{ id: number }> } | Array<{ id: number }>>(
		ctx,
		'groups.getById',
	);
	const groups = Array.isArray(response) ? response : response?.groups;
	const id = groups?.[0]?.id;
	if (typeof id !== 'number') {
		throw new NodeOperationError(
			ctx.getNode(),
			'Could not find the community of this token. Use a community access token, not a user token.',
		);
	}
	groupIdCache.set(ctx as object, id);
	return id;
}

/** Drop keys whose value is undefined, null or an empty string. */
export function compact(obj: IDataObject): IDataObject {
	const out: IDataObject = {};
	for (const [key, value] of Object.entries(obj)) {
		if (value === undefined || value === null || value === '') continue;
		out[key] = value;
	}
	return out;
}
