import type { IDataObject } from 'n8n-workflow';

export const BUTTON_TYPES = ['text', 'callback', 'open_link', 'location'] as const;
export type ButtonType = (typeof BUTTON_TYPES)[number];
export const BUTTON_COLORS = ['primary', 'secondary', 'positive', 'negative'] as const;

/** One row of the "Buttons" fixed collection in the node UI. */
export interface ButtonInput {
	row?: number;
	type: ButtonType;
	label?: string;
	payload?: string;
	link?: string;
	color?: string;
}

export interface KeyboardOptions {
	inline?: boolean;
	oneTime?: boolean;
}

export const MAX_BUTTONS_PER_ROW = 5;
export const MAX_ROWS = 10;
export const MAX_INLINE_ROWS = 6;
export const MAX_LABEL_LENGTH = 40;
export const MAX_PAYLOAD_LENGTH = 255;

/** Reports a validation problem; the caller decides which n8n error to raise. */
export type Fail = (message: string) => never;

/** VK wants the payload as a JSON string: valid JSON is kept as it is, any other text becomes a JSON string. */
export function payloadString(payload: string): string {
	try {
		JSON.parse(payload);
		return payload;
	} catch {
		return JSON.stringify(payload);
	}
}

function buildButton(input: ButtonInput, fail: Fail): IDataObject {
	const label = (input.label ?? '').trim();
	const payload = (input.payload ?? '').trim();
	if (payload.length > 0 && payloadString(payload).length > MAX_PAYLOAD_LENGTH) {
		fail(`Payload of button "${label}" is longer than ${MAX_PAYLOAD_LENGTH} characters`);
	}
	if (input.type === 'location') {
		return {
			action: { type: 'location', ...(payload ? { payload: payloadString(payload) } : {}) },
		};
	}
	if (label.length === 0 || label.length > MAX_LABEL_LENGTH) {
		fail(`Button text must be 1–${MAX_LABEL_LENGTH} characters long (got "${label}")`);
	}
	const color = input.color && input.color !== 'default' ? input.color : undefined;
	switch (input.type) {
		case 'text':
		case 'callback': {
			if (input.type === 'callback' && payload.length === 0) {
				fail(`Button "${label}" of type callback needs a payload`);
			}
			const action: IDataObject = { type: input.type, label };
			if (payload) action.payload = payloadString(payload);
			return color ? { action, color } : { action };
		}
		case 'open_link': {
			const link = (input.link ?? '').trim();
			if (!/^https?:\/\//i.test(link)) {
				fail(`Button "${label}" needs a link that starts with http:// or https://`);
			}
			const action: IDataObject = { type: 'open_link', link, label };
			if (payload) action.payload = payloadString(payload);
			return { action };
		}
		default:
			return fail(`Unknown button type: ${String((input as ButtonInput).type)}`);
	}
}

/**
 * Turn the flat list of buttons from the UI into a VK keyboard object.
 * Buttons are grouped by row number (rows ascend, buttons keep input order).
 */
export function buildKeyboard(
	inputs: ButtonInput[],
	options: KeyboardOptions,
	fail: Fail,
): IDataObject | undefined {
	if (inputs.length === 0) return undefined;
	const rows = new Map<number, ButtonInput[]>();
	for (const input of inputs) {
		const row = Math.max(1, Math.floor(Number(input.row) || 1));
		if (!rows.has(row)) rows.set(row, []);
		rows.get(row)!.push(input);
	}
	const ordered = [...rows.keys()].sort((a, b) => a - b).map((row) => rows.get(row)!);
	return keyboardFromRows(
		ordered.map((row) => row.map((button) => buildButton(button, fail))),
		options,
		fail,
	);
}

/** Validate a keyboard given as JSON: a full keyboard object or just its `buttons` rows. */
export function keyboardFromJson(
	value: unknown,
	options: KeyboardOptions,
	fail: Fail,
): IDataObject | undefined {
	let parsed = value;
	if (typeof parsed === 'string') {
		const trimmed = parsed.trim();
		if (trimmed === '') return undefined;
		try {
			parsed = JSON.parse(trimmed);
		} catch {
			fail('Keyboard JSON is not valid JSON');
		}
	}
	if (Array.isArray(parsed)) {
		if (parsed.length === 0) return undefined;
		return keyboardFromRows(parsed as IDataObject[][], options, fail, true);
	}
	if (parsed && typeof parsed === 'object') {
		const obj = parsed as IDataObject;
		if (!Array.isArray(obj.buttons)) fail('Keyboard JSON needs a "buttons" array of rows');
		// A complete keyboard object is passed through; its own inline / one_time flags win.
		return { one_time: false, inline: false, ...obj };
	}
	return fail('Keyboard JSON must be a keyboard object or an array of rows of buttons');
}

function keyboardFromRows(
	rows: IDataObject[][],
	options: KeyboardOptions,
	fail: Fail,
	skipRowChecks = false,
): IDataObject {
	const inline = options.inline === true;
	if (inline && options.oneTime) fail('An inline keyboard cannot be One Time');
	const maxRows = inline ? MAX_INLINE_ROWS : MAX_ROWS;
	if (rows.length > maxRows) {
		fail(
			`${inline ? 'An inline' : 'A'} keyboard can have at most ${maxRows} rows (got ${rows.length})`,
		);
	}
	if (!skipRowChecks) {
		rows.forEach((row, index) => {
			if (row.length > MAX_BUTTONS_PER_ROW) {
				fail(`Row ${index + 1} has ${row.length} buttons; the limit is ${MAX_BUTTONS_PER_ROW}`);
			}
			const hasLocation = row.some((b) => (b.action as IDataObject)?.type === 'location');
			if (hasLocation && row.length > 1) {
				fail(`Row ${index + 1}: a location button must be alone in its row`);
			}
		});
	}
	return { one_time: inline ? false : options.oneTime === true, inline, buttons: rows };
}
