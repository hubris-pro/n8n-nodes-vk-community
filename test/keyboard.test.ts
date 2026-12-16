import { describe, expect, it } from 'vitest';
import {
	buildKeyboard,
	keyboardFromJson,
	payloadString,
	type ButtonInput,
} from '../nodes/VkCommunity/lib/keyboard';

const fail = (message: string): never => {
	throw new Error(message);
};

describe('payloadString', () => {
	it('keeps valid JSON and quotes other text', () => {
		expect(payloadString('{"a":1}')).toBe('{"a":1}');
		expect(payloadString('yes')).toBe('"yes"');
	});
});

describe('buildKeyboard', () => {
	it('groups buttons by row and builds VK actions', () => {
		const buttons: ButtonInput[] = [
			{ row: 2, type: 'open_link', label: 'Site', link: 'https://example.com' },
			{ row: 1, type: 'callback', label: 'Yes', payload: 'yes', color: 'positive' },
			{ row: 1, type: 'text', label: 'No', color: 'default' },
		];
		expect(buildKeyboard(buttons, { inline: true }, fail)).toEqual({
			one_time: false,
			inline: true,
			buttons: [
				[
					{ action: { type: 'callback', label: 'Yes', payload: '"yes"' }, color: 'positive' },
					{ action: { type: 'text', label: 'No' } },
				],
				[{ action: { type: 'open_link', link: 'https://example.com', label: 'Site' } }],
			],
		});
	});

	it('supports a location button and one-time keyboards', () => {
		expect(buildKeyboard([{ type: 'location' }], { oneTime: true }, fail)).toEqual({
			one_time: true,
			inline: false,
			buttons: [[{ action: { type: 'location' } }]],
		});
	});

	it('returns nothing for an empty list', () => {
		expect(buildKeyboard([], {}, fail)).toBeUndefined();
	});

	it.each([
		[{ type: 'text', label: '' }, 'Button text'],
		[{ type: 'text', label: 'x'.repeat(41) }, 'Button text'],
		[{ type: 'callback', label: 'Go' }, 'needs a payload'],
		[{ type: 'open_link', label: 'Go', link: 'ftp://x' }, 'http'],
	] as Array<[ButtonInput, string]>)('rejects an invalid button %#', (button, message) => {
		expect(() => buildKeyboard([button], {}, fail)).toThrow(message);
	});

	it('rejects rows with too many buttons, lonely-location rows and too many rows', () => {
		const six = Array.from({ length: 6 }, (): ButtonInput => ({ type: 'text', label: 'a' }));
		expect(() => buildKeyboard(six, {}, fail)).toThrow('limit is 5');
		expect(() =>
			buildKeyboard([{ type: 'location' }, { type: 'text', label: 'a' }], {}, fail),
		).toThrow('alone');
		const rows = Array.from(
			{ length: 7 },
			(_, i): ButtonInput => ({ row: i + 1, type: 'text', label: 'a' }),
		);
		expect(() => buildKeyboard(rows, { inline: true }, fail)).toThrow('at most 6 rows');
		expect(() => buildKeyboard(rows.slice(0, 1), { inline: true, oneTime: true }, fail)).toThrow(
			'One Time',
		);
	});
});

describe('keyboardFromJson', () => {
	it('accepts a keyboard object as it is', () => {
		const keyboard = { inline: true, buttons: [[{ action: { type: 'text', label: 'a' } }]] };
		expect(keyboardFromJson(JSON.stringify(keyboard), {}, fail)).toMatchObject(keyboard);
	});

	it('wraps an array of rows', () => {
		const rows = [[{ action: { type: 'text', label: 'a' } }]];
		expect(keyboardFromJson(rows, { inline: true }, fail)).toEqual({
			one_time: false,
			inline: true,
			buttons: rows,
		});
	});

	it('rejects bad JSON and shapes; empty means no keyboard', () => {
		expect(keyboardFromJson('', {}, fail)).toBeUndefined();
		expect(() => keyboardFromJson('{oops', {}, fail)).toThrow('not valid JSON');
		expect(() => keyboardFromJson('{"a":1}', {}, fail)).toThrow('"buttons"');
		expect(() => keyboardFromJson('5', {}, fail)).toThrow('keyboard object');
	});
});
