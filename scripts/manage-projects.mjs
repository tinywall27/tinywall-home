import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { stdin as input, stdout as output } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = path.join(root, 'src/data/projects.json');

const VALID_STATUSES = ['active', 'building', 'maintained', 'paused', 'archived'];
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function printUsage() {
	console.log(`TinyWall 项目管理工具（操作 src/data/projects.json）

用法:
  npm run project:list
  npm run project:add -- [选项]
  npm run project:toggle -- <id> [--show|--hide] [--home <order>|--unhome]
  npm run project:remove -- <id> [--yes]
  node scripts/manage-projects.mjs highlight-add <projectId> --title <标题> --url <URL> [--summary <说明>]
  node scripts/manage-projects.mjs highlight-remove <projectId> --url <URL>

add 选项（不传则进入交互问答）:
  --id <slug>           唯一标识，仅小写字母、数字和连字符
  --title <text>        项目标题
  --description <text>  一句话简介
  --category <id>       分类 ID（如 geography / life / writing / finance）
  --url <http-url>      可选公开访问地址
  --status <status>     状态（active | building | maintained | paused | archived），默认 active
  --tags <a,b,c>        逗号分隔标签
  --keywords <a,b,c>    逗号分隔搜索关键词
  --order <number>      分类内排序，默认 20
  --home-order <number> 首页精选排序（不填则不上首页）
  --repository <url>    可选代码仓库地址
  --hidden              创建为隐藏项目（visible: false）
`);
}

function parseArgs(argv) {
	const positionals = [];
	const flags = new Map();
	for (let index = 0; index < argv.length; index += 1) {
		const token = argv[index];
		if (!token.startsWith('--')) {
			positionals.push(token);
			continue;
		}
		const eqIndex = token.indexOf('=');
		if (eqIndex > 2) {
			flags.set(token.slice(2, eqIndex), token.slice(eqIndex + 1));
			continue;
		}
		const key = token.slice(2);
		const next = argv[index + 1];
		if (next !== undefined && !next.startsWith('--')) {
			flags.set(key, next);
			index += 1;
		} else {
			flags.set(key, true);
		}
	}
	return { positionals, flags };
}

function isValidHttpUrl(value) {
	try {
		const parsed = new URL(value);
		return parsed.protocol === 'http:' || parsed.protocol === 'https:';
	} catch {
		return false;
	}
}

function splitList(raw) {
	if (!raw || typeof raw !== 'string') return [];
	return raw
		.split(/[,，]/)
		.map((item) => item.trim())
		.filter(Boolean);
}

async function loadData() {
	const raw = await readFile(dataPath, 'utf8');
	return JSON.parse(raw);
}

async function saveData(data) {
	await writeFile(dataPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
	console.log('已更新 src/data/projects.json。请运行 `ASTRO_TELEMETRY_DISABLED=1 npm run quality` 验证。');
}

function handleList(data) {
	console.log('=== 分类 ===');
	const categories = [...data.categories].sort((a, b) => a.order - b.order);
	for (const cat of categories) {
		const count = data.projects.filter((project) => project.category === cat.id && project.visible !== false).length;
		console.log(`- ${cat.id} (order=${cat.order}, icon=${cat.icon}, 公开=${count}): ${cat.title}`);
	}

	console.log('\n=== 项目 ===');
	const categoryOrder = new Map(categories.map((cat) => [cat.id, cat.order]));
	const projects = [...data.projects].sort(
		(a, b) =>
			(categoryOrder.get(a.category) ?? 0) - (categoryOrder.get(b.category) ?? 0) ||
			a.order - b.order,
	);
	for (const project of projects) {
		const vis = project.visible === false ? '隐藏' : '公开';
		const home = typeof project.homeOrder === 'number' ? `首页#${project.homeOrder}` : '仅目录';
		const highlights = project.highlights?.length ? ` · 直达:${project.highlights.length}` : '';
		console.log(
			`- [${vis} | ${home}] ${project.id} (${project.category}/${project.status}, order=${project.order}${highlights}) -> ${project.title}`,
		);
	}
}

async function promptField(rl, label, defaultValue = '') {
	const suffix = defaultValue ? ` [${defaultValue}]` : '';
	const answer = (await rl.question(`${label}${suffix}: `)).trim();
	return answer || defaultValue;
}

async function handleAdd(data, flags) {
	const categoryIds = new Set(data.categories.map((cat) => cat.id));
	const existingIds = new Set(data.projects.map((project) => project.id));

	let id = typeof flags.get('id') === 'string' ? flags.get('id').trim() : '';
	let title = typeof flags.get('title') === 'string' ? flags.get('title').trim() : '';
	let description = typeof flags.get('description') === 'string' ? flags.get('description').trim() : '';
	let category = typeof flags.get('category') === 'string' ? flags.get('category').trim() : '';
	let url = typeof flags.get('url') === 'string' ? flags.get('url').trim() : '';
	let status = typeof flags.get('status') === 'string' ? flags.get('status').trim() : '';
	let tagsRaw = typeof flags.get('tags') === 'string' ? flags.get('tags') : '';
	let keywordsRaw = typeof flags.get('keywords') === 'string' ? flags.get('keywords') : '';
	let orderRaw = typeof flags.get('order') === 'string' ? flags.get('order').trim() : '';
	let homeOrderRaw = typeof flags.get('home-order') === 'string' ? flags.get('home-order').trim() : '';
	let repository = typeof flags.get('repository') === 'string' ? flags.get('repository').trim() : '';
	const visible = flags.get('hidden') !== true;

	if (!id || !title || !description || !category) {
		const rl = createInterface({ input, output });
		try {
			console.log(`可用分类: ${[...categoryIds].join(', ')}`);
			if (!id) id = await promptField(rl, '项目 ID（小写字母/数字/连字符）');
			if (!title) title = await promptField(rl, '项目标题');
			if (!description) description = await promptField(rl, '项目简介');
			if (!category) category = await promptField(rl, '所属分类 ID', data.categories[0]?.id ?? 'life');
			if (!flags.has('url')) url = await promptField(rl, '公开 URL（可留空，使用站内锚点）');
			if (!status) status = await promptField(rl, `状态 (${VALID_STATUSES.join('/')})`, 'active');
			if (!flags.has('tags')) tagsRaw = await promptField(rl, '标签（逗号分隔）');
			if (!flags.has('keywords')) keywordsRaw = await promptField(rl, '搜索关键词（逗号分隔，可留空）');
			if (!orderRaw) orderRaw = await promptField(rl, '分类内排序数字', '20');
			if (!flags.has('home-order')) homeOrderRaw = await promptField(rl, '首页精选顺序（留空则不上首页）');
		} finally {
			rl.close();
		}
	}

	status = status || 'active';
	const order = Number(orderRaw || '20');

	if (!SLUG_PATTERN.test(id)) throw new Error(`无效项目 ID: ${id}`);
	if (existingIds.has(id)) throw new Error(`项目 ID 已存在: ${id}`);
	if (!title || !description) throw new Error('项目标题和简介不能为空');
	if (!categoryIds.has(category)) throw new Error(`未知分类: ${category}（可选: ${[...categoryIds].join(', ')}）`);
	if (!VALID_STATUSES.includes(status)) throw new Error(`无效状态: ${status}`);
	if (!Number.isFinite(order)) throw new Error('order 必须是有效数字');
	if (url && !isValidHttpUrl(url)) throw new Error(`无效 HTTP(S) URL: ${url}`);
	if (repository && !isValidHttpUrl(repository)) throw new Error(`无效 repository URL: ${repository}`);

	const tags = splitList(tagsRaw);
	const keywords = splitList(keywordsRaw);

	const newProject = {
		id,
		title,
		description,
		...(url ? { url } : {}),
		category,
		status,
		tags: tags.length > 0 ? tags : [category],
		...(keywords.length > 0 ? { keywords } : {}),
		order,
		...(homeOrderRaw ? { homeOrder: Number(homeOrderRaw) } : {}),
		visible,
		...(repository ? { repository } : {}),
	};

	if (newProject.homeOrder !== undefined && !Number.isFinite(newProject.homeOrder)) {
		throw new Error('home-order 必须是有效数字');
	}

	data.projects.push(newProject);
	await saveData(data);
}

async function handleToggle(data, positionals, flags) {
	const id = positionals[0];
	if (!id) throw new Error('请指定项目 ID，例如: npm run project:toggle -- starlight-music');
	const project = data.projects.find((item) => item.id === id);
	if (!project) throw new Error(`找不到项目: ${id}`);

	if (flags.get('show')) project.visible = true;
	else if (flags.get('hide')) project.visible = false;
	else if (!flags.has('home') && !flags.has('unhome')) {
		project.visible = project.visible === false;
	}

	if (flags.get('unhome')) {
		delete project.homeOrder;
	} else if (typeof flags.get('home') === 'string') {
		const homeOrder = Number(flags.get('home'));
		if (!Number.isFinite(homeOrder)) throw new Error('--home 需要提供数字顺序');
		project.homeOrder = homeOrder;
	}

	await saveData(data);
}

async function handleRemove(data, positionals, flags) {
	const id = positionals[0];
	if (!id) throw new Error('请指定要删除的项目 ID，例如: npm run project:remove -- my-project');
	const index = data.projects.findIndex((item) => item.id === id);
	if (index < 0) throw new Error(`找不到项目: ${id}`);

	if (flags.get('yes') !== true) {
		const rl = createInterface({ input, output });
		try {
			const confirm = (await rl.question(`确认删除项目 "${data.projects[index].title}" (${id})? [y/N]: `))
				.trim()
				.toLowerCase();
			if (confirm !== 'y' && confirm !== 'yes') {
				console.log('已取消删除。');
				return;
			}
		} finally {
			rl.close();
		}
	}

	data.projects.splice(index, 1);
	await saveData(data);
}

async function handleHighlightAdd(data, positionals, flags) {
	const projectId = positionals[0];
	const title = typeof flags.get('title') === 'string' ? flags.get('title').trim() : '';
	const url = typeof flags.get('url') === 'string' ? flags.get('url').trim() : '';
	const summary = typeof flags.get('summary') === 'string' ? flags.get('summary').trim() : '';
	if (!projectId || !title || !url) {
		throw new Error('用法: highlight-add <projectId> --title <标题> --url <URL> [--summary <说明>]');
	}
	if (!isValidHttpUrl(url)) throw new Error(`无效 HTTP(S) URL: ${url}`);
	const project = data.projects.find((item) => item.id === projectId);
	if (!project) throw new Error(`找不到项目: ${projectId}`);
	project.highlights = project.highlights ?? [];
	project.highlights.push({ title, url, ...(summary ? { summary } : {}) });
	await saveData(data);
}

async function handleHighlightRemove(data, positionals, flags) {
	const projectId = positionals[0];
	const url = typeof flags.get('url') === 'string' ? flags.get('url').trim() : '';
	if (!projectId || !url) {
		throw new Error('用法: highlight-remove <projectId> --url <URL>');
	}
	const project = data.projects.find((item) => item.id === projectId);
	if (!project) throw new Error(`找不到项目: ${projectId}`);
	const before = project.highlights?.length ?? 0;
	project.highlights = (project.highlights ?? []).filter((item) => item.url !== url);
	if (project.highlights.length === before) throw new Error(`未在 ${projectId} 找到 URL: ${url}`);
	if (project.highlights.length === 0) delete project.highlights;
	await saveData(data);
}

async function main() {
	const [command, ...rest] = process.argv.slice(2);
	if (!command || command === '--help' || command === '-h') {
		printUsage();
		return;
	}
	const { positionals, flags } = parseArgs(rest);
	const data = await loadData();

	switch (command) {
		case 'list':
			handleList(data);
			break;
		case 'add':
			await handleAdd(data, flags);
			break;
		case 'toggle':
			await handleToggle(data, positionals, flags);
			break;
		case 'remove':
			await handleRemove(data, positionals, flags);
			break;
		case 'highlight-add':
			await handleHighlightAdd(data, positionals, flags);
			break;
		case 'highlight-remove':
			await handleHighlightRemove(data, positionals, flags);
			break;
		default:
			printUsage();
			throw new Error(`未知子命令: ${command}`);
	}
}

main().catch((error) => {
	console.error(`错误: ${error.message}`);
	process.exitCode = 1;
});
