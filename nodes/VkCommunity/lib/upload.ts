import type { IDataObject, IExecuteFunctions, IHttpRequestOptions, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';
import { vkRequest } from './api';

export type UploadKind = 'photo' | 'doc';

const PHOTO_MIME = new Set(['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/gif']);

/**
 * Attempts per file. VK upload servers (pu.vk.ru) are picked at random and some of them fail:
 * HTTP 500, 504, 405 or 200 with {"error":"no_file"} for a valid file. Another server, from a
 * fresh upload URL, usually accepts the same file.
 */
export const UPLOAD_ATTEMPTS = 4;
/** Pause before the next attempt; tests set it to 0. */
export const uploadRetryDelay = { ms: 1500 };

/**
 * HTTP statuses that are about the file itself; another server would refuse it too. Any other
 * failure (seen live: 404, 405, 500, 504) is a broken upload server and worth a fresh URL.
 */
const FILE_REJECTED_STATUS = new Set([413, 415]);

type PostResult =
	| { ok: true; data: IDataObject }
	| { ok: false; retryable: boolean; error: NodeApiError | NodeOperationError };

/** 5 minutes, or 1 second per megabyte, whichever is longer. */
export function uploadTimeoutMs(size: number): number {
	return Math.max(300_000, Math.ceil(size / 1000));
}

/** Photos go to VK as photos; every other file (and photos of unsupported formats) as a document. */
export function uploadKindFromMime(mimeType: string | undefined): UploadKind {
	const mime = (mimeType ?? '').split(';')[0].trim().toLowerCase();
	return PHOTO_MIME.has(mime) ? 'photo' : 'doc';
}

/** `<type><owner_id>_<id>[_<access_key>]`, the form VK expects in `attachment`. */
export function attachmentString(
	type: string,
	object: { owner_id: number; id: number; access_key?: string },
): string {
	const base = `${type}${object.owner_id}_${object.id}`;
	return object.access_key ? `${base}_${object.access_key}` : base;
}

function parseUploadResponse(raw: unknown): IDataObject | undefined {
	if (raw && typeof raw === 'object' && !Buffer.isBuffer(raw)) return raw as IDataObject;
	const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw ?? '');
	try {
		const parsed = JSON.parse(text) as unknown;
		return parsed && typeof parsed === 'object' ? (parsed as IDataObject) : undefined;
	} catch {
		return undefined;
	}
}

/** POST one file to a VK upload server; the parsed JSON answer or why it failed. */
async function postFile(
	ctx: IExecuteFunctions,
	itemIndex: number,
	url: string,
	field: string,
	buffer: Buffer,
	fileName: string,
	mimeType: string,
): Promise<PostResult> {
	const form = new FormData();
	form.append(
		field,
		new Blob([new Uint8Array(buffer)], { type: mimeType || 'application/octet-stream' }),
		fileName,
	);
	// The upload server is signed by the URL itself, so no credential is attached.
	const request: IHttpRequestOptions = {
		method: 'POST',
		url,
		body: form,
		encoding: 'text',
		json: false,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
		timeout: uploadTimeoutMs(buffer.length),
	};
	let response: { statusCode: number; body: unknown };
	try {
		response = (await ctx.helpers.httpRequest(request)) as { statusCode: number; body: unknown };
	} catch (error) {
		// Network failures (reset, timeout) are worth another server too.
		return {
			ok: false,
			retryable: true,
			error: new NodeApiError(ctx.getNode(), error as JsonObject, { itemIndex }),
		};
	}
	if (response.statusCode >= 400) {
		const error = new NodeApiError(
			ctx.getNode(),
			{ statusCode: response.statusCode, body: String(response.body ?? '') },
			{
				message: `VK upload server answered with HTTP ${response.statusCode}`,
				httpCode: String(response.statusCode),
				itemIndex,
			},
		);
		const retryable = !FILE_REJECTED_STATUS.has(response.statusCode);
		return { ok: false, retryable, error };
	}
	const parsed = parseUploadResponse(response.body);
	if (!parsed || parsed.error) {
		const error = new NodeOperationError(
			ctx.getNode(),
			'VK upload server did not accept the file',
			{
				itemIndex,
				description: `Answer of the upload server: ${String(response.body ?? '').slice(0, 500)}`,
			},
		);
		return { ok: false, retryable: true, error };
	}
	return { ok: true, data: parsed };
}

/**
 * Ask for an upload URL and post the file; on a failure of the upload server, again with a
 * fresh URL. The last failure is reported as is.
 */
async function uploadWithRetry(
	getUploadUrl: () => Promise<string>,
	post: (url: string) => Promise<PostResult>,
): Promise<IDataObject> {
	for (let attempt = 1; ; attempt++) {
		const result = await post(await getUploadUrl());
		if (result.ok) return result.data;
		if (!result.retryable || attempt >= UPLOAD_ATTEMPTS) throw result.error;
		await sleep(uploadRetryDelay.ms * attempt);
	}
}

interface SavedObject {
	id: number;
	owner_id: number;
	access_key?: string;
}

async function uploadPhoto(
	ctx: IExecuteFunctions,
	itemIndex: number,
	peerId: number,
	buffer: Buffer,
	fileName: string,
	mimeType: string,
): Promise<string> {
	const uploaded = await uploadWithRetry(
		async () =>
			(
				await vkRequest<{ upload_url: string }>(ctx, 'photos.getMessagesUploadServer', {
					peer_id: peerId,
				})
			).upload_url,
		async (url) => await postFile(ctx, itemIndex, url, 'photo', buffer, fileName, mimeType),
	);
	const saved = await vkRequest<SavedObject[]>(ctx, 'photos.saveMessagesPhoto', {
		photo: uploaded.photo as string,
		server: uploaded.server as number,
		hash: uploaded.hash as string,
	});
	if (!saved?.[0]) {
		throw new NodeOperationError(ctx.getNode(), 'VK did not save the uploaded photo', {
			itemIndex,
		});
	}
	return attachmentString('photo', saved[0]);
}

async function uploadDoc(
	ctx: IExecuteFunctions,
	itemIndex: number,
	peerId: number,
	buffer: Buffer,
	fileName: string,
	mimeType: string,
): Promise<string> {
	const uploaded = await uploadWithRetry(
		async () =>
			(
				await vkRequest<{ upload_url: string }>(ctx, 'docs.getMessagesUploadServer', {
					peer_id: peerId,
					type: 'doc',
				})
			).upload_url,
		async (url) => await postFile(ctx, itemIndex, url, 'file', buffer, fileName, mimeType),
	);
	const saved = await vkRequest<{ type?: string; doc?: SavedObject }>(ctx, 'docs.save', {
		file: uploaded.file as string,
		title: fileName,
	});
	const doc = saved?.doc;
	if (!doc) {
		throw new NodeOperationError(ctx.getNode(), 'VK did not save the uploaded document', {
			itemIndex,
		});
	}
	return attachmentString('doc', doc);
}

/** Upload a file for a message to `peerId` and return its `attachment` string. */
export async function uploadAttachment(
	ctx: IExecuteFunctions,
	itemIndex: number,
	peerId: number,
	kind: UploadKind,
	buffer: Buffer,
	fileName: string,
	mimeType: string,
): Promise<string> {
	return kind === 'photo'
		? uploadPhoto(ctx, itemIndex, peerId, buffer, fileName, mimeType)
		: uploadDoc(ctx, itemIndex, peerId, buffer, fileName, mimeType);
}
