// VK Community Trigger lifecycle against the real VK API through a real n8n:
// activate → Callback API server registered and confirmed; events arrive (wall post made by the node);
// deactivate → only our server is removed; other servers of the community stay intact.
// Env: see lib.mjs, plus PEER_ID (user who allowed messages from the community) and STAGE:
//   STAGE=up    activate the workflow, check the server, post to the wall and send a message with a callback button
//   STAGE=check list the events the trigger received
//   STAGE=down  deactivate and check that the server is removed
import { api, communityToken, ensureCredential, HOST, login, runChain, vkNode } from './lib.mjs';

const STAGE = process.env.STAGE ?? 'up';
const PEER_ID = process.env.PEER_ID;
const NAME = 'VK trigger e2e';
await login();
const token = communityToken();
const vk = async (method, params = {}) => {
	const res = await fetch(`https://api.vk.ru/method/${method}`, {
		method: 'POST',
		headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({ ...params, v: '5.199' }),
	});
	const json = await res.json();
	if (json.error) throw new Error(`${method}: ${json.error.error_code} ${json.error.error_msg}`);
	return json.response;
};
const group = (await vk('groups.getById')).groups[0];
const servers = async () => (await vk('groups.getCallbackServers', { group_id: group.id })).items;
const ours = (list) => list.filter((s) => s.url.startsWith(`https://${HOST}/`));
const others = (list) => list.filter((s) => !s.url.startsWith(`https://${HOST}/`)).map((s) => `${s.id}:${s.url}`).sort().join('|');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (cond) => {
	let list = [];
	for (let i = 0; i < 30; i++) {
		list = await servers();
		if (cond(list)) return list;
		await sleep(2000);
	}
	return list;
};
const report = [];
const check = (name, ok, info = '') => {
	report.push(ok);
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${info}`);
};

const community = await ensureCredential('VK e2e community', { accessToken: token, apiVersion: '5.199' });
let wf = (await api('GET', '/rest/workflows')).json.data.find((w) => w.name === NAME);

if (STAGE === 'up') {
	const before = await servers();
	console.log('other servers:', others(before) || '(none)');
	if (!wf) {
		const nodes = [
			{
				name: 'VK Trigger',
				type: 'n8n-nodes-vk-community.vkCommunityTrigger',
				typeVersion: 1,
				position: [0, 0],
				webhookId: crypto.randomUUID(),
				parameters: { events: ['message_new', 'message_event', 'message_reply', 'wall_post_new'] },
				credentials: { vkApi: community },
			},
		];
		wf = (await api('POST', '/rest/workflows', { name: NAME, nodes, connections: {}, settings: { executionOrder: 'v1' } })).json.data;
	}
	const act = await api('POST', `/rest/workflows/${wf.id}/activate`, { versionId: wf.versionId });
	check('activate', act.status === 200, `${act.status} ${act.status === 200 ? '' : JSON.stringify(act.json).slice(0, 300)}`);
	const now = await waitFor((l) => ours(l).length === 1 && ours(l)[0].status === 'ok');
	check('server registered', ours(now).length === 1, JSON.stringify(ours(now).map((s) => ({ id: s.id, title: s.title, status: s.status }))));
	check('server confirmed by VK (status ok)', ours(now)[0]?.status === 'ok', ours(now)[0]?.status);
	check('server has a secret', !!ours(now)[0]?.secret_key);
	check('other servers intact', others(now) === others(before));

	const post = await runChain('e2e trigger post', [vkNode('VK', { resource: 'wall', operation: 'createPost', ownerId: 0, message: 'e2e VK trigger: wall post (will be deleted)' }, { vkApi: community })]);
	console.log('posted', JSON.stringify(post.results.VK?.items?.[0]?.json));
	if (PEER_ID) {
		const msg = await runChain('e2e trigger buttons', [
			vkNode(
				'VK',
				{
					resource: 'message',
					operation: 'send',
					peerId: PEER_ID,
					messageText: 'e2e VK trigger: press the button',
					buttons: { button: [{ row: 1, label: 'Нажми меня', type: 'callback', color: 'positive', payload: '{"e2e":1}' }] },
					additionalFields: { inline: true },
				},
				{ vkApi: community },
			),
		]);
		console.log('buttons sent', JSON.stringify(msg.results.VK?.items?.[0]?.json));
	}
}

if (STAGE === 'check') {
	const list = (await api('GET', `/rest/executions?filter=${encodeURIComponent(JSON.stringify({ workflowId: wf.id }))}&limit=20`)).json?.data?.results ?? [];
	console.log(`executions: ${list.length}`);
	const { parse } = await import('flatted');
	for (const e of list) {
		const full = (await api('GET', `/rest/executions/${e.id}`)).json?.data;
		const data = typeof full?.data === 'string' ? parse(full.data) : full?.data;
		const item = data?.resultData?.runData?.['VK Trigger']?.[0]?.data?.main?.[0]?.[0]?.json;
		console.log(e.id, e.status, JSON.stringify(item).slice(0, 400));
	}
}

if (STAGE === 'down') {
	const before = await servers();
	const r = await api('POST', `/rest/workflows/${wf.id}/deactivate`, {});
	check('deactivate', r.status === 200, r.status);
	const now = await waitFor((l) => ours(l).length === 0);
	check('our server removed', ours(now).length === 0);
	check('other servers intact', others(now) === others(before));
}
console.log(`${report.filter(Boolean).length}/${report.length} passed`);
