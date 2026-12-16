import { beforeEach, describe, expect, it } from 'vitest';
import {
	attachmentString,
	uploadAttachment,
	uploadKindFromMime,
	uploadRetryDelay,
	UPLOAD_ATTEMPTS,
} from '../nodes/VkCommunity/lib/upload';
import { fakeContext, vkAnswers } from './helpers';

describe('attachmentString', () => {
	it('adds the access key only when VK returned one', () => {
		expect(attachmentString('photo', { owner_id: -5, id: 7, access_key: 'abc' })).toBe(
			'photo-5_7_abc',
		);
		expect(attachmentString('doc', { owner_id: 5, id: 7 })).toBe('doc5_7');
	});
});

describe('uploadKindFromMime', () => {
	it('sends supported images as photos and everything else as documents', () => {
		expect(uploadKindFromMime('image/png')).toBe('photo');
		expect(uploadKindFromMime('image/jpeg; charset=x')).toBe('photo');
		expect(uploadKindFromMime('image/webp')).toBe('doc');
		expect(uploadKindFromMime('application/pdf')).toBe('doc');
		expect(uploadKindFromMime(undefined)).toBe('doc');
	});
});

describe('uploadAttachment', () => {
	it('runs the photo flow: upload server, multipart "photo" field, save', async () => {
		const { ctx, calls, uploads } = fakeContext(
			{},
			vkAnswers({
				'photos.getMessagesUploadServer': { upload_url: 'https://upload.example/p' },
				'photos.saveMessagesPhoto': [{ id: 9, owner_id: 1, access_key: 'k' }],
			}),
		);
		const attachment = await uploadAttachment(
			ctx,
			0,
			42,
			'photo',
			Buffer.from('x'),
			'a.png',
			'image/png',
		);
		expect(attachment).toBe('photo1_9_k');
		expect(calls[0].form).toMatchObject({ peer_id: '42' });
		expect(calls[1].form).toMatchObject({ photo: 'p', server: '1', hash: 'h' });
		expect(uploads[0].url).toBe('https://upload.example/p');
		const form = uploads[0].body as FormData;
		expect(form.get('photo')).toBeInstanceOf(Blob);
		expect((form.get('photo') as File).name).toBe('a.png');
	});

	it('runs the document flow: type=doc, multipart "file" field, docs.save with the title', async () => {
		const { ctx, calls, uploads } = fakeContext(
			{},
			vkAnswers({
				'docs.getMessagesUploadServer': { upload_url: 'https://upload.example/d' },
				'docs.save': { type: 'doc', doc: { id: 3, owner_id: 2 } },
			}),
		);
		const attachment = await uploadAttachment(
			ctx,
			0,
			42,
			'doc',
			Buffer.from('x'),
			'r.pdf',
			'application/pdf',
		);
		expect(attachment).toBe('doc2_3');
		expect(calls[0].form).toMatchObject({ peer_id: '42', type: 'doc' });
		expect(calls[1].form).toMatchObject({ file: 'f', title: 'r.pdf' });
		expect((uploads[0].body as FormData).get('file')).toBeInstanceOf(Blob);
	});

	it('fails clearly when every upload server rejects the file', async () => {
		uploadRetryDelay.ms = 0;
		const { ctx, helpers } = fakeContext(
			{},
			vkAnswers({ 'photos.getMessagesUploadServer': { upload_url: 'https://u.example' } }),
		);
		helpers.httpRequest.mockResolvedValue({ statusCode: 200, body: '{"error":"no_file"}' });
		await expect(
			uploadAttachment(ctx, 0, 1, 'photo', Buffer.from('x'), 'a.png', 'image/png'),
		).rejects.toThrow('did not accept the file');
	});

	describe('when the upload server answers 5xx', () => {
		beforeEach(() => {
			uploadRetryDelay.ms = 0;
		});

		it('asks for a fresh upload URL and posts the file again', async () => {
			const { ctx, calls, helpers, uploads } = fakeContext(
				{},
				vkAnswers({
					'docs.getMessagesUploadServer': { upload_url: 'https://upload.example/d' },
					'docs.save': { type: 'doc', doc: { id: 3, owner_id: 2 } },
				}),
			);
			helpers.httpRequest.mockResolvedValueOnce({ statusCode: 504, body: 'Gateway Timeout' });
			const attachment = await uploadAttachment(
				ctx,
				0,
				42,
				'doc',
				Buffer.from('x'),
				'r.txt',
				'text/plain',
			);
			expect(attachment).toBe('doc2_3');
			expect(calls.filter((c) => c.method === 'docs.getMessagesUploadServer')).toHaveLength(2);
			expect(uploads).toHaveLength(1);
		});

		it('gives up after the last attempt with the HTTP status in the error', async () => {
			const { ctx, helpers } = fakeContext(
				{},
				vkAnswers({ 'photos.getMessagesUploadServer': { upload_url: 'https://u.example' } }),
			);
			helpers.httpRequest.mockResolvedValue({ statusCode: 500, body: 'down' });
			await expect(
				uploadAttachment(ctx, 0, 1, 'photo', Buffer.from('x'), 'a.png', 'image/png'),
			).rejects.toThrow('HTTP 500');
			expect(helpers.httpRequest).toHaveBeenCalledTimes(UPLOAD_ATTEMPTS);
		});

		it('treats 404 and 405 of a broken upload server as retryable', async () => {
			const { ctx, helpers } = fakeContext(
				{},
				vkAnswers({
					'photos.getMessagesUploadServer': { upload_url: 'https://u.example' },
					'photos.saveMessagesPhoto': [{ id: 9, owner_id: 1 }],
				}),
			);
			helpers.httpRequest
				.mockResolvedValueOnce({ statusCode: 404, body: 'Not Found' })
				.mockResolvedValueOnce({ statusCode: 405, body: 'Not Allowed' });
			await expect(
				uploadAttachment(ctx, 0, 1, 'photo', Buffer.from('x'), 'a.png', 'image/png'),
			).resolves.toBe('photo1_9');
		});

		it('does not retry a 4xx answer about the file', async () => {
			const { ctx, helpers } = fakeContext(
				{},
				vkAnswers({ 'photos.getMessagesUploadServer': { upload_url: 'https://u.example' } }),
			);
			helpers.httpRequest.mockResolvedValue({ statusCode: 413, body: 'too large' });
			await expect(
				uploadAttachment(ctx, 0, 1, 'photo', Buffer.from('x'), 'a.png', 'image/png'),
			).rejects.toThrow('HTTP 413');
			expect(helpers.httpRequest).toHaveBeenCalledTimes(1);
		});
	});
});
