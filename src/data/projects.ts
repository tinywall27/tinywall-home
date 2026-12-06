import { parentingGuide } from './parenting';
import rawData from './projects.json';
import { siteMetadata } from './site';

export const projectStatuses = {
	active: '持续维护',
	building: '建设中',
	maintained: '稳定运行',
	paused: '暂停',
	archived: '已归档',
} as const;

export type ProjectStatus = keyof typeof projectStatuses;

export type ProjectCategoryIcon = 'globe' | 'spark' | 'pen' | 'chart' | 'folder';

export interface ProjectCategory {
	id: string;
	title: string;
	description: string;
	icon: ProjectCategoryIcon;
	order: number;
}

export interface ProjectHighlight {
	title: string;
	url: string;
	summary?: string;
}

export interface Project {
	id: string;
	title: string;
	description: string;
	url?: string;
	category: string;
	status: ProjectStatus;
	tags: readonly string[];
	keywords?: readonly string[];
	order: number;
	homeOrder?: number;
	visible: boolean;
	repository?: string;
	highlights?: readonly ProjectHighlight[];
}

export interface ProjectGroup {
	category: ProjectCategory;
	projects: readonly Project[];
}

interface RawProjectsFile {
	categories: readonly ProjectCategory[];
	projects: readonly Project[];
}

const VALID_ICONS = new Set<ProjectCategoryIcon>(['globe', 'spark', 'pen', 'chart', 'folder']);
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const parsedData = rawData as RawProjectsFile;
assertProjectData(parsedData);

export const projectCategories: readonly ProjectCategory[] = [...parsedData.categories].sort(
	(a, b) => a.order - b.order || a.id.localeCompare(b.id),
);

export const projectCategoryMap: Record<string, ProjectCategory> = Object.fromEntries(
	projectCategories.map((category) => [category.id, category]),
);

const categoryOrderMap = new Map(projectCategories.map((category) => [category.id, category.order]));

export const allProjects: readonly Project[] = [...parsedData.projects].sort(
	(a, b) =>
		(categoryOrderMap.get(a.category) ?? 0) - (categoryOrderMap.get(b.category) ?? 0) ||
		a.order - b.order ||
		a.id.localeCompare(b.id),
);

export const projects: readonly Project[] = allProjects.filter((project) => project.visible !== false);

export function getTodayProjects(limit = 4): readonly Project[] {
	return projects
		.filter((project) => typeof project.homeOrder === 'number' && Number.isFinite(project.homeOrder))
		.sort((a, b) => (a.homeOrder ?? 0) - (b.homeOrder ?? 0) || a.order - b.order)
		.slice(0, limit);
}

export function getProjectGroups(): readonly ProjectGroup[] {
	return projectCategories
		.map((category) => ({
			category,
			projects: projects
				.filter((project) => project.category === category.id)
				.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
		}))
		.filter((group) => group.projects.length > 0);
}

export function formatProjectHost(url?: string): string {
	if (!url) return '';
	const parsed = new URL(url, siteMetadata.url);
	const siteOrigin = new URL(siteMetadata.url).origin;
	if (parsed.origin === siteOrigin) {
		return parsed.pathname === '/' ? '/' : parsed.pathname;
	}
	return parsed.hostname.replace(/^www\./, '');
}

function assertValidHttpUrl(value: string, label: string) {
	let parsed: URL;
	try {
		parsed = new URL(value);
	} catch {
		throw new Error(`${label} 不是有效 URL：${value}`);
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		throw new Error(`${label} 必须是 HTTP(S) URL：${value}`);
	}
	return parsed;
}

function assertProjectData(data: RawProjectsFile) {
	if (!Array.isArray(data.categories) || !Array.isArray(data.projects)) {
		throw new Error('projects.json 必须包含 categories 与 projects 数组');
	}

	const categoryIds = new Set<string>();
	for (const category of data.categories) {
		if (!category.id || !SLUG_PATTERN.test(category.id)) {
			throw new Error(`项目分类 ID 格式无效：${category.id}`);
		}
		if (categoryIds.has(category.id)) {
			throw new Error(`项目分类 ID 重复：${category.id}`);
		}
		if (!category.title?.trim() || !category.description?.trim()) {
			throw new Error(`项目分类 ${category.id} 缺少 title 或 description`);
		}
		if (!VALID_ICONS.has(category.icon)) {
			throw new Error(`项目分类 ${category.id} 使用了未知图标：${category.icon}`);
		}
		if (typeof category.order !== 'number' || !Number.isFinite(category.order)) {
			throw new Error(`项目分类 ${category.id} 的 order 必须是有限数字`);
		}
		categoryIds.add(category.id);
	}

	const ids = new Set<string>();
	const urls = new Set<string>();

	for (const project of data.projects) {
		if (!project.id || !SLUG_PATTERN.test(project.id)) {
			throw new Error(`项目 ID 格式无效：${project.id}`);
		}
		if (ids.has(project.id)) throw new Error(`项目 ID 重复：${project.id}`);
		if (!project.title?.trim() || !project.description?.trim()) {
			throw new Error(`项目 ${project.id} 缺少 title 或 description`);
		}
		if (!categoryIds.has(project.category)) {
			throw new Error(`项目 ${project.id} 引用了未知分类：${project.category}`);
		}
		if (!(project.status in projectStatuses)) {
			throw new Error(`项目 ${project.id} 使用了未知状态：${project.status}`);
		}
		if (typeof project.visible !== 'boolean') {
			throw new Error(`项目 ${project.id} 的 visible 必须是布尔值`);
		}
		if (typeof project.order !== 'number' || !Number.isFinite(project.order)) {
			throw new Error(`项目 ${project.id} 的 order 必须是有限数字`);
		}
		if (project.homeOrder !== undefined && (typeof project.homeOrder !== 'number' || !Number.isFinite(project.homeOrder))) {
			throw new Error(`项目 ${project.id} 的 homeOrder 必须是有限数字`);
		}

		if (project.url) {
			const parsed = assertValidHttpUrl(project.url, `项目 ${project.id} 的 url`);
			const normalized = parsed.toString().replace(/\/+$/, '');
			if (urls.has(normalized)) throw new Error(`项目 URL 重复：${project.url}`);
			urls.add(normalized);
		}
		if (project.repository) {
			assertValidHttpUrl(project.repository, `项目 ${project.id} 的 repository`);
		}
		if (project.highlights) {
			for (const highlight of project.highlights) {
				if (!highlight.title?.trim()) {
					throw new Error(`项目 ${project.id} 的 highlight 缺少 title`);
				}
				assertValidHttpUrl(highlight.url, `项目 ${project.id} 的 highlight URL`);
			}
		}

		if (project.id === parentingGuide.id && project.url && project.url !== parentingGuide.url) {
			throw new Error(`育儿指南项目 URL 必须与 parentingGuide.url (${parentingGuide.url}) 保持一致`);
		}

		ids.add(project.id);
	}
}
