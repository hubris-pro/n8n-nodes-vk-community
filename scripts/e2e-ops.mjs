// End-to-end run of the VK Community node operations against the real VK API through a real n8n.
// Env: N8N_URL, N8N_E2E_EMAIL, N8N_E2E_PASSWORD, VK_TOKEN_FILE (see lib.mjs),
// PEER_ID (user who allowed messages from the community), VKID_CRED (name of a connected VK ID OAuth2 credential, optional).
import { communityToken, ensureCredential, login, runChain, vkNode, api } from './lib.mjs';

const PEER_ID = process.env.PEER_ID;
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
if (!PEER_ID) throw new Error('PEER_ID is required');

await login();
const community = await ensureCredential('VK e2e community', { accessToken: communityToken(), apiVersion: '5.199' });
const creds = { vkApi: community };
let vkid;
if (process.env.VKID_CRED) {
	const list = await api('GET', '/rest/credentials');
	const found = (list.json?.data ?? []).find((c) => c.name === process.env.VKID_CRED);
	if (!found) throw new Error(`credential ${process.env.VKID_CRED} not found`);
	vkid = { vkIdOAuth2Api: { id: found.id, name: found.name } };
}

const FILES = '/home/node/.n8n-files';
const readFile = (name, file, field) => ({
	name,
	type: 'n8n-nodes-base.readWriteFile',
	typeVersion: 1,
	parameters: { operation: 'read', fileSelector: `${FILES}/${file}`, options: { dataPropertyName: field } },
});

const report = [];
async function check(name, chain, expect) {
	if (ONLY && !ONLY.test(name)) return undefined;
	const r = await runChain(`e2e ${name}`, chain);
	const last = chain[chain.length - 1].name;
	const res = r.results[last];
	let ok = false;
	let note = '';
	try {
		const verdict = expect(res, r);
		ok = verdict === true;
		if (typeof verdict === 'string') note = verdict;
	} catch (e) {
		note = `assert threw: ${e.message}`;
	}
	const detail = res?.error
		? `ERR ${res.error.message} | ${res.error.description ?? ''}`
		: JSON.stringify(res?.items?.map((i) => i.json) ?? r.error ?? null).slice(0, 260);
	report.push({ name, ok, note, detail });
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${note}\n      ${detail}`);
	return res;
}
const first = (res) => res?.items?.[0]?.json ?? {};
const isOk = (res) => !res?.error && res?.status === 'success';
const failsWith = (pattern) => (res) =>
	(!!res?.error && pattern.test(`${res.error.message} ${res.error.description ?? ''}`)) || 'expected an error';

const msg = (operation, extra = {}) => ({ resource: 'message', operation, peerId: PEER_ID, ...extra });
const cmids = [];
const remember = (res) => {
	const id = first(res).conversation_message_id;
	if (id) cmids.push(id);
	return id;
};

// ---------- Group ----------
let res = await check('group get info', [vkNode('VK', { resource: 'group', operation: 'getInfo' }, creds)], (r) => isOk(r) && !!first(r).id);
const GROUP_ID = first(res).id;
await check('group enable bot features', [vkNode('VK', { resource: 'group', operation: 'enableBotFeatures' }, creds)], isOk);
await check('group is member', [vkNode('VK', { resource: 'group', operation: 'isMember', userId: PEER_ID }, creds)], isOk);
await check('group get members (all)', [vkNode('VK', { resource: 'group', operation: 'getMembers', returnAll: true }, creds)], (r) => isOk(r) && r.items.length >= 1);

// ---------- User ----------
await check('user get', [vkNode('VK', { resource: 'user', operation: 'get', userIds: PEER_ID, fields: ['screen_name', 'photo_100'] }, creds)], (r) => isOk(r) && !!first(r).screen_name);

// ---------- Message ----------
await check('message check allowed', [vkNode('VK', msg('checkAllowed', { userId: PEER_ID }), creds)], isOk);
await check('message send typing', [vkNode('VK', msg('sendTyping'), creds)], isOk);
res = await check('message send text', [vkNode('VK', msg('send', { messageText: 'e2e VK node: plain text (will be deleted)' }), creds)], (r) => isOk(r) && !!remember(r));
const editId = first(res).conversation_message_id;
// non-ASCII on purpose: checks UTF-8 in the form body
const longText = Array.from({ length: 60 }, (_, i) => `Line ${i + 1}: \u043f\u0440\u043e\u0432\u0435\u0440\u043a\u0430 \u0434\u043b\u0438\u043d\u043d\u043e\u0433\u043e \u0442\u0435\u043a\u0441\u0442\u0430 \u0432 \u0442\u0435\u043b\u0435 \u0444\u043e\u0440\u043c\u044b.`).join('\n');
res = await check('message send long text', [vkNode('VK', msg('send', { messageText: longText }), creds)], (r) => isOk(r) && !!remember(r));
res = await check(
	'message send buttons (inline)',
	[
		vkNode(
			'VK',
			msg('send', {
				messageText: 'e2e VK node: buttons',
				buttons: {
					button: [
						{ row: 1, label: 'Callback', type: 'callback', color: 'positive', payload: '{"a":1}' },
						{ row: 1, label: 'Text', type: 'text', color: 'primary' },
						{ row: 2, label: 'Site', type: 'open_link', link: 'https://wildbots.ru' },
					],
				},
				additionalFields: { inline: true },
			}),
			creds,
		),
	],
	(r) => isOk(r) && !!remember(r),
);
res = await check(
	'message send photo (binary)',
	[readFile('Photo', 'e2e.png', 'photo'), vkNode('VK', msg('send', { messageText: 'e2e VK node: photo', additionalFields: { binaryProperties: 'photo' } }), creds)],
	(r) => isOk(r) && !!remember(r),
);
res = await check(
	'message send document (binary)',
	[readFile('Doc', 'e2e.txt', 'doc'), vkNode('VK', msg('send', { messageText: 'e2e VK node: document', additionalFields: { binaryProperties: 'doc' } }), creds)],
	(r) => isOk(r) && !!remember(r),
);
await check(
	'message edit',
	[vkNode('VK', msg('edit', { conversationMessageId: editId, messageText: 'e2e VK node: edited (will be deleted)' }), creds)],
	isOk,
);
await check('message get', [vkNode('VK', msg('get', { conversationMessageIds: String(editId) }), creds)], (r) => isOk(r) && /edited/.test(JSON.stringify(first(r))) || 'edited text not found');
await check('message get history', [vkNode('VK', msg('getHistory', { returnAll: false, count: 3 }), creds)], (r) => isOk(r) && r.items.length === 3 || `items=${r?.items?.length}`);
await check('message get conversations', [vkNode('VK', { resource: 'message', operation: 'getConversations', returnAll: false, limit: 2 }, creds)], (r) => isOk(r) && r.items.length >= 1);
await check('message mark as read', [vkNode('VK', msg('markAsRead'), creds)], isOk);
await check('message pin (personal dialog → VK error)', [vkNode('VK', msg('pin', { conversationMessageId: editId }), creds)], failsWith(/peer_id/i));
await check(
	'message delete (all sent)',
	[vkNode('VK', msg('delete', { conversationMessageIds: cmids.join(','), deleteForAll: true }), creds)],
	(r) => isOk(r) || 'delete failed',
);

// ---------- Wall (community token) ----------
res = await check('wall create post', [vkNode('VK', { resource: 'wall', operation: 'createPost', ownerId: 0, message: 'e2e VK node: wall post (will be deleted)' }, creds)], (r) => isOk(r) && !!first(r).post_id);
const POST_ID = first(res).post_id;
await check('wall create comment', [vkNode('VK', { resource: 'wall', operation: 'createComment', ownerId: 0, postId: POST_ID, message: 'e2e comment' }, creds)], (r) => isOk(r) && !!first(r).comment_id);

// ---------- Wall (VK ID) ----------
if (vkid) {
	await check('wall get posts (VK ID)', [vkNode('VK', { resource: 'wall', operation: 'getPosts', ownerId: -GROUP_ID, returnAll: false, count: 2 }, vkid)], (r) => isOk(r) && r.items.length === 2 || `items=${r?.items?.length}`);
	await check('wall delete post (VK ID)', [vkNode('VK', { resource: 'wall', operation: 'deletePost', ownerId: -GROUP_ID, postId: POST_ID }, vkid)], isOk);
} else if (POST_ID) {
	console.log(`VKID_CRED not set: delete post ${POST_ID} by hand`);
}

const failed = report.filter((r) => !r.ok);
console.log(`\n${report.length - failed.length}/${report.length} passed`);
if (failed.length) process.exitCode = 1;
