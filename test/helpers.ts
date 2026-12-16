import type { IDataObject, IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { vi } from 'vitest';

export interface Call {
	credential: string;
	method: string;
	/** Decoded form body of the VK request. */
	form: Record<string, string>;
	options: IHttpRequestOptions;
}

export type Responder = (call: Call) => unknown;

/** Fake n8n context: parameters from a map, VK replaced by `respond` (returns the HTTP body). */
export function fakeContext(
	params: IDataObject,
	respond: Responder,
	extra: Partial<Record<string, unknown>> = {},
) {
	const calls: Call[] = [];
	const uploads: IHttpRequestOptions[] = [];
	const helpers = {
		httpRequestWithAuthentication: vi.fn(
			async (credential: string, options: IHttpRequestOptions) => {
				const method = String(options.url).split('/method/')[1] ?? String(options.url);
				const form = Object.fromEntries(new URLSearchParams(String(options.body ?? '')));
				const call = { credential, method, form, options };
				calls.push(call);
				return respond(call);
			},
		),
		httpRequest: vi.fn(async (options: IHttpRequestOptions) => {
			uploads.push(options);
			return {
				statusCode: 200,
				body: JSON.stringify({ server: 1, photo: 'p', hash: 'h', file: 'f' }),
			};
		}),
		assertBinaryData: vi.fn((_i: number, name: string) => ({
			fileName: `${name}.png`,
			mimeType: name === 'doc' ? 'application/pdf' : 'image/png',
		})),
		getBinaryDataBuffer: vi.fn(async () => Buffer.from('bytes')),
		...((extra.helpers as object) ?? {}),
	};
	const { helpers: _ignored, ...rest } = extra;
	void _ignored;
	const ctx = {
		getNode: () => ({
			id: '1',
			name: 'VK',
			type: 'vkCommunity',
			typeVersion: 1,
			position: [0, 0],
			parameters: {},
		}),
		getNodeParameter: (name: string, _i: number, fallback?: unknown) => {
			const value = params[name];
			return value === undefined ? fallback : value;
		},
		getTimezone: () => 'UTC',
		getCredentials: async () => ({ accessToken: 't', apiVersion: '5.199' }),
		helpers,
		...rest,
	};
	return { ctx: ctx as unknown as IExecuteFunctions, calls, uploads, helpers };
}

/** The usual VK answers keyed by method name; unknown methods fail the test. */
export function vkAnswers(map: Record<string, unknown | ((call: Call) => unknown)>): Responder {
	return (call) => {
		const entry = map[call.method];
		if (entry === undefined) throw new Error(`Unexpected VK method ${call.method}`);
		const value = typeof entry === 'function' ? (entry as (c: Call) => unknown)(call) : entry;
		return { response: value };
	};
}

export const vkError = (error_code: number, error_msg: string) => ({
	error: { error_code, error_msg },
});
