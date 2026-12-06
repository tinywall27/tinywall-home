const filterRoot = document.querySelector('[data-project-browser]');

if (filterRoot) {
	const buttons = [...filterRoot.querySelectorAll('[data-category-filter]')];
	const sections = [...filterRoot.querySelectorAll('[data-category-section]')];
	const statusNode = filterRoot.querySelector('[data-filter-status]');

	const totalProjects = sections.reduce(
		(sum, section) => sum + Number(section.dataset.projectCount ?? '0'),
		0,
	);

	const applyCategoryFilter = (categoryId) => {
		const normalized = categoryId || 'all';
		let visibleProjects = 0;
		let visibleGroups = 0;

		sections.forEach((section) => {
			const match = normalized === 'all' || section.dataset.categorySection === normalized;
			section.hidden = !match;
			if (match) {
				visibleGroups += 1;
				visibleProjects += Number(section.dataset.projectCount ?? '0');
			}
		});

		buttons.forEach((button) => {
			const isActive = (button.dataset.categoryFilter || 'all') === normalized;
			button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
		});

		if (statusNode) {
			statusNode.textContent =
				normalized === 'all'
					? `显示全部 ${totalProjects} 个项目 · ${sections.length} 个分类`
					: `当前分类显示 ${visibleProjects} 个项目 · ${visibleGroups} 个分组`;
		}
	};

	buttons.forEach((button) => {
		button.addEventListener('click', () => {
			const target = button.dataset.categoryFilter || 'all';
			applyCategoryFilter(target);
		});
	});

	const syncFromHash = () => {
		const rawHash = window.location.hash.replace(/^#/, '');
		if (!rawHash) return;
		if (rawHash.startsWith('category-')) {
			const categoryId = rawHash.slice('category-'.length);
			if (sections.some((section) => section.dataset.categorySection === categoryId)) {
				applyCategoryFilter(categoryId);
				return;
			}
		}
		applyCategoryFilter('all');
	};

	window.addEventListener('hashchange', syncFromHash);
	syncFromHash();
}
