/** What the phone top bar calls each page. Detail pages show art there instead. */
const TITLES: [prefix: string, title: string][] = [
	['/movies', 'Movies'],
	['/tv', 'TV shows'],
	['/books', 'Books'],
	['/audiobooks', 'Audiobooks'],
	['/authors', 'Authors'],
	['/series', 'Series'],
	['/people', 'People'],
	['/discover/new', 'New releases'],
	['/discover/popular', 'Popular'],
	['/discover/upcoming', 'Upcoming'],
	['/discover/trending', 'Trending'],
	['/discover', 'Discover'],
	['/shelves', 'Shelves'],
	['/sports', 'Sports'],
	['/livetv/iptv', 'IPTV'],
	['/livetv/channels', 'Antenna channels'],
	['/livetv/recordings', 'Recordings'],
	['/livetv', 'Live TV'],
	['/watchlist', 'Watchlist'],
	['/calendar', 'Calendar'],
	['/library', 'Library'],
	['/more', 'More'],
	['/profile', 'Your profile'],
	['/manage/downloads', 'Downloads'],
	['/manage/sort', 'To sort'],
	['/manage/wanted', 'Wanted'],
	['/manage/activity', 'Jobs and activity'],
	['/manage/health', 'Server health'],
	['/settings', 'Settings']
];

export function pageTitle(path: string): string {
	if (path.includes('[')) return '';
	return TITLES.find(([p]) => path === p || path.startsWith(p + '/'))?.[1] ?? '';
}
