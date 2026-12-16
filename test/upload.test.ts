import { describe, expect, it } from 'vitest';
import {
	attachmentString,
	uploadAttachment,
	uploadKindFromMime,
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

	it('fails clearly when the upload server rejects the file', async () => {
		const { ctx, helpers } = fakeContext(
			{},
			vkAnswers({ 'photos.getMessagesUploadServer': { upload_url: 'https://u.example' } }),
		);
		helpers.httpRequest.mockResolvedValueOnce({ statusCode: 200, body: '{"error":"bad"}' });
		await expect(
			uploadAttachment(ctx, 0, 1, 'photo', Buffer.from('x'), 'a.png', 'image/png'),
		).rejects.toThrow('did not accept the file');
	});
});
