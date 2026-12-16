import type { IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { vkRequest, type VkParams } from './api';

/** Validate an integer ID given as a number or text; VK IDs of communities and chats can be negative. */
export function parseId(
	ctx: IExecuteFunctions,
	value: unknown,
	label: string,
	itemIndex: number,
): number {
	const text = String(value ?? '').trim();
	if (!/^-?\d+$/.test(text) || Number(text) === 0) {
		throw new NodeOperationError(
			ctx.getNode(),
			`${label} must be a non-zero whole number, got "${text}"`,
			{
				itemIndex,
			},
		);
	}
	return Number(text);
}

/** Validate a comma-separated list of integer IDs, e.g. "12, 13". */
export function parseIdList(
	ctx: IExecuteFunctions,
	value: unknown,
	label: string,
	itemIndex: number,
): number[] {
	const parts = String(value ?? '')
		.split(',')
		.map((part) => part.trim())
		.filter((part) => part !== '');
	if (parts.length === 0) {
		throw new NodeOperationError(ctx.getNode(), `${label} is required`, { itemIndex });
	}
	return parts.map((part) => parseId(ctx, part, label, itemIndex));
}

/** Validate a non-empty text parameter. */
export function requireText(
	ctx: IExecuteFunctions,
	value: unknown,
	label: string,
	itemIndex: number,
): string {
	const text = String(value ?? '').trim();
	if (text === '') {
		throw new NodeOperationError(ctx.getNode(), `${label} is required`, { itemIndex });
	}
	return text;
}

interface Page<T> {
	count?: number;
	items?: T[];
}

/**
 * Read a VK list method (`{ count, items }`) page by page until `limit` items are collected,
 * or until the list ends when `limit` is undefined.
 */
export async function collectPages<T>(
	ctx: IExecuteFunctions,
	method: string,
	params: VkParams,
	pageSize: number,
	limit: number | undefined,
	startOffset: number,
	auth: 'community' | 'vkid' = 'community',
): Promise<T[]> {
	const out: T[] = [];
	let offset = startOffset;
	for (;;) {
		const remaining = limit === undefined ? pageSize : limit - out.length;
		if (remaining <= 0) break;
		const count = Math.min(pageSize, remaining);
		const page = await vkRequest<Page<T>>(ctx, method, { ...params, count, offset }, { auth });
		const items = page?.items ?? [];
		out.push(...items);
		offset += items.length;
		const total = page?.count;
		if (items.length === 0 || (total !== undefined && offset >= total)) break;
	}
	return limit === undefined ? out : out.slice(0, limit);
}

/** Read `returnAll` / limit parameters: undefined limit means "everything". */
export function readLimit(
	ctx: IExecuteFunctions,
	itemIndex: number,
	limitName: string,
): number | undefined {
	const returnAll = ctx.getNodeParameter('returnAll', itemIndex, false) as boolean;
	return returnAll ? undefined : (ctx.getNodeParameter(limitName, itemIndex, 20) as number);
}

const NAIVE_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/;

/** Offset (ms) of a time zone from UTC at the given instant. */
function zoneOffsetMs(instant: number, timeZone: string): number {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
	}).formatToParts(new Date(instant));
	const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
	const local = Date.UTC(
		get('year'),
		get('month') - 1,
		get('day'),
		get('hour'),
		get('minute'),
		get('second'),
	);
	return local - Math.floor(instant / 1000) * 1000;
}

/**
 * Unix seconds for a date that is a number (already unix seconds), or text. Text with an offset
 * (`Z`, `+03:00`) is an exact moment; text without one is wall-clock time in `timeZone`.
 * Returns undefined for an empty value or 0, and NaN for text that is not a date.
 */
export function toUnixSeconds(value: unknown, timeZone: string): number | undefined {
	if (value === undefined || value === null || value === '' || value === 0) return undefined;
	const text = String(value).trim();
	if (typeof value === 'number' || /^\d+$/.test(text)) return Number(text) || undefined;
	const naive = NAIVE_DATE.exec(text);
	if (!naive) return Math.floor(new Date(text).getTime() / 1000);
	const [, y, mo, d, h = '0', mi = '0', s = '0'] = naive;
	const wallClock = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
	// The offset depends on the instant, so correct the first guess once (matters near DST changes).
	const guess = wallClock - zoneOffsetMs(wallClock, timeZone);
	return Math.floor((wallClock - zoneOffsetMs(guess, timeZone)) / 1000);
}
