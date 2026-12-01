/** Pure contracts for the finale. Chart instances never mutate this shared state. */
export const EXPLORE_START = 2004;
export const EXPLORE_END = 2024;
export const MAX_SELECTIONS = 8;

export type ExplorationRow = {
	name: string;
	iso_a3: string;
	iso_numeric: string;
	region: string;
	currency_code: string;
	date: number;
	local_price: number;
	dollar_ex: number;
	GDP_local: number;
};
export type CpiRow = {
	country: string;
	iso_a3: string;
	region: string;
	year: number;
	local_price: number;
	cpi_index: number;
};
export type CountrySelection = { country: string; slot: number };
export type LinkedChartState = {
	startYear: number;
	endYear: number;
	region: string;
	eligibleCountries: string[];
	comparableCountries: string[];
	selections: CountrySelection[];
	activeCountry: string | null;
	hoveredCountry: string | null;
	/** Explicit camera action, including selecting another active country or resetting. */
	cameraVersion: number;
	resetVersion: number;
};

export type ComparisonRow = {
	country: string;
	region: string;
	rankStart: number;
	rankEnd: number;
	rankTotalStart: number;
	rankTotalEnd: number;
	usdStart: number;
	usdEnd: number;
	affordabilityStart: number;
	affordabilityEnd: number;
	affordabilityChange: number;
	bigMacChange: number;
	cpiChange: number;
	realChange: number;
};

const positive = (value: number) => Number.isFinite(value) && value > 0;
export const validPrice = (row: ExplorationRow) => positive(row.local_price) && positive(row.dollar_ex);
export const validAffordability = (row: ExplorationRow) => positive(row.local_price) && positive(row.GDP_local);
export const validCpi = (row: CpiRow) => positive(row.local_price) && positive(row.cpi_index);
export const validWindow = (start: number, end: number) => Number.isInteger(start) && Number.isInteger(end)
	&& start >= EXPLORE_START && end <= EXPLORE_END && start < end;

export function coverage(
	rows: ExplorationRow[], cpi: CpiRow[], start: number, end: number, region = 'All'
): string[] {
	if (!validWindow(start, end)) return [];
	const priceKeys = new Set(rows.filter((r) => validPrice(r) && validAffordability(r)).map((r) => `${r.name}|${r.date}`));
	const cpiKeys = new Set(cpi.filter(validCpi).map((r) => `${r.country}|${r.year}`));
	const names = [...new Set(rows.filter((r) => region === 'All' || r.region === region).map((r) => r.name))];
	return names.filter((name) => {
		for (let year = start; year <= end; year++) {
			if (!priceKeys.has(`${name}|${year}`) || !cpiKeys.has(`${name}|${year}`)) return false;
		}
		return true;
	}).sort((a, b) => a.localeCompare(b));
}

export function exclusions(rows: ExplorationRow[], cpi: CpiRow[], start: number, end: number, region = 'All') {
	const common = new Set(coverage(rows, cpi, start, end, region));
	const candidates = [...new Set(rows.filter((r) => region === 'All' || r.region === region).map((r) => r.name))];
	return candidates.filter((name) => !common.has(name)).sort().map((country) => {
		const ownRows = rows.filter((r) => r.name === country && r.date >= start && r.date <= end);
		const ownCpi = cpi.filter((r) => r.country === country && r.year >= start && r.year <= end);
		const reasons: string[] = [];
		for (const [label, available] of [
			['USD price', new Set(ownRows.filter(validPrice).map((r) => r.date))],
			['affordability', new Set(ownRows.filter(validAffordability).map((r) => r.date))],
			['CPI', new Set(ownCpi.filter(validCpi).map((r) => r.year))]
		] as const) {
			const missing = Array.from({ length: end - start + 1 }, (_, i) => start + i).filter((year) => !available.has(year));
			if (missing.length) reasons.push(`${label} data missing ${missing.length === end - start + 1 ? 'throughout this window' : 'in ' + missing.join(', ')}`);
		}
		return { country, reason: reasons.join('; ') };
	});
}

/** Preserve the full region as the rank reference, then restrict the displayed comparisons. */
export function comparisons(rows: ExplorationRow[], cpi: CpiRow[], start: number, end: number, region = 'All'): ComparisonRow[] {
	const common = coverage(rows, cpi, start, end, region);
	const byKey = new Map(rows.map((r) => [`${r.name}|${r.date}`, r]));
	const cpiByKey = new Map(cpi.map((r) => [`${r.country}|${r.year}`, r]));
	const ranking = (year: number) => rows.filter((r) => r.date === year && validPrice(r) && (region === 'All' || r.region === region))
		.sort((a, b) => b.local_price / b.dollar_ex - a.local_price / a.dollar_ex);
	const firstRanks = ranking(start), lastRanks = ranking(end);
	return common.map((country) => {
		const first = byKey.get(`${country}|${start}`)!, last = byKey.get(`${country}|${end}`)!;
		const firstCpi = cpiByKey.get(`${country}|${start}`)!, lastCpi = cpiByKey.get(`${country}|${end}`)!;
		const affordabilityStart = first.GDP_local / 365 / first.local_price;
		const affordabilityEnd = last.GDP_local / 365 / last.local_price;
		const priceRatio = lastCpi.local_price / firstCpi.local_price;
		const cpiRatio = lastCpi.cpi_index / firstCpi.cpi_index;
		return {
			country, region: first.region,
			rankStart: firstRanks.findIndex((r) => r.name === country) + 1,
			rankEnd: lastRanks.findIndex((r) => r.name === country) + 1,
			rankTotalStart: firstRanks.length, rankTotalEnd: lastRanks.length,
			usdStart: first.local_price / first.dollar_ex, usdEnd: last.local_price / last.dollar_ex,
			affordabilityStart, affordabilityEnd, affordabilityChange: (affordabilityEnd / affordabilityStart - 1) * 100,
			bigMacChange: (priceRatio - 1) * 100, cpiChange: (cpiRatio - 1) * 100,
			realChange: (priceRatio / cpiRatio - 1) * 100
		};
	});
}

export function toggleSelection(selections: CountrySelection[], country: string, active: string | null) {
	if (selections.some((s) => s.country === country)) {
		const next = selections.filter((s) => s.country !== country);
		return { selections: next, activeCountry: active === country ? next.at(-1)?.country ?? null : active, limitReached: false };
	}
	if (selections.length >= MAX_SELECTIONS) return { selections, activeCountry: active, limitReached: true };
	const taken = new Set(selections.map((s) => s.slot));
	const slot = Array.from({ length: MAX_SELECTIONS }, (_, i) => i).find((i) => !taken.has(i))!;
	return { selections: [...selections, { country, slot }], activeCountry: country, limitReached: false };
}

export function retainSelection(selections: CountrySelection[], eligible: string[], active: string | null) {
	const next = selections.filter((s) => eligible.includes(s.country));
	return {
		selections: next,
		activeCountry: next.some((s) => s.country === active) ? active : next.at(-1)?.country ?? null,
		removed: selections.filter((s) => !eligible.includes(s.country)).map((s) => s.country)
	};
}
