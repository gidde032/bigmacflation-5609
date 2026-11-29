<!--
	Scroll.svelte: shared scrollytelling container.
	Matches the API of the CSCI 5609 "Narrative Visualization" lecture component, which is based on
	Lea Verou's svelte-scrolly (https://github.com/LeaVerou/svelte-scrolly).

	Svelte 5 difference: the lecture passes the visualization as <div slot="viz">. Runes components use
	snippets instead, so pass it as {#snippet viz()} ... {/snippet} inside <Scroll>.

	progress: percentage (0–100) of the story column that has scrolled past the reading line.
	The reading line is the middle of the viewport, or 80% of its height in the overlap layout.
	margin: space in px kept between the sticky viz and the bottom of the viewport.

	Optional CSS hook: set --scroll-tail (for example 60vh) on an ancestor to keep the viz pinned for
	that much extra scrolling after the last step, so readers can explore it. Progress ignores the tail.
-->
<script lang="ts">
	import { onMount, type Snippet } from 'svelte';

	type Layout = 'story-first' | 'viz-first' | 'overlap';

	type Props = {
		progress?: number;
		layout?: Layout;
		storyWidth?: string;
		vizWidth?: string;
		gap?: string;
		vizTop?: string;
		margin?: number;
		children?: Snippet;
		viz?: Snippet;
	};

	let {
		progress = $bindable(0),
		layout = 'story-first',
		storyWidth = '1fr',
		vizWidth = '1fr',
		gap = '4rem',
		vizTop = '2em',
		margin = 30,
		children,
		viz
	}: Props = $props();

	let story = $state<HTMLDivElement>();
	let narrow = $state(false);
	let overlap = $derived(layout === 'overlap' || narrow);

	function readingLine(): number {
		return window.innerHeight * (overlap ? 0.8 : 0.5);
	}

	function measure() {
		if (!story) return;
		const box = story.getBoundingClientRect();
		if (box.height <= 0) return;
		const value = ((readingLine() - box.top) / box.height) * 100;
		progress = Math.min(100, Math.max(0, value));
	}

	/** Jump the page so that progress equals target (0–100). */
	export function scrollToProgress(target: number, behavior: ScrollBehavior = 'instant') {
		if (!story) return;
		const box = story.getBoundingClientRect();
		const top = window.scrollY + box.top + (box.height * Math.min(100, Math.max(0, target))) / 100 - readingLine();
		window.scrollTo({ top, behavior });
	}

	onMount(() => {
		const query = window.matchMedia('(max-width: 719.98px)');
		let frame = 0;
		const schedule = () => {
			if (frame) return;
			frame = requestAnimationFrame(() => {
				frame = 0;
				measure();
			});
		};
		const onQuery = () => {
			narrow = query.matches;
			schedule();
		};
		onQuery();
		query.addEventListener('change', onQuery);
		window.addEventListener('scroll', schedule, { passive: true });
		window.addEventListener('resize', schedule);
		const observer = new ResizeObserver(schedule);
		if (story) observer.observe(story);
		measure();

		return () => {
			query.removeEventListener('change', onQuery);
			window.removeEventListener('scroll', schedule);
			window.removeEventListener('resize', schedule);
			observer.disconnect();
			if (frame) cancelAnimationFrame(frame);
		};
	});
</script>

<div
	class="scroll"
	class:viz-first={layout === 'viz-first'}
	class:overlap
	style:--story-width={storyWidth}
	style:--viz-width={vizWidth}
	style:--gap={gap}
	style:--viz-top={vizTop}
	style:--margin="{margin}px"
>
	<div class="story" bind:this={story}>
		{@render children?.()}
	</div>
	<div class="viz">
		{@render viz?.()}
	</div>
</div>

<style>
	.scroll {
		display: grid;
		grid-template-columns: minmax(0, var(--story-width)) minmax(0, var(--viz-width));
		grid-template-rows: auto var(--scroll-tail, 0px);
		column-gap: var(--gap);
	}

	.story {
		grid-column: 1;
		grid-row: 1;
		min-width: 0;
	}

	.viz {
		position: sticky;
		top: var(--viz-top);
		grid-column: 2;
		grid-row: 1 / span 2;
		align-self: start;
		min-width: 0;
		max-height: calc(100svh - var(--viz-top) - var(--margin));
		overflow-x: hidden;
		overflow-y: auto;
	}

	.scroll.viz-first {
		grid-template-columns: minmax(0, var(--viz-width)) minmax(0, var(--story-width));
	}

	.scroll.viz-first .story {
		grid-column: 2;
	}

	.scroll.viz-first .viz {
		grid-column: 1;
	}

	/* Overlap: story steps scroll over the sticky viz. Steps let pointer events through;
	   step cards should set pointer-events: auto and a readable background. */
	.scroll.overlap {
		grid-template-columns: minmax(0, 1fr);
		column-gap: 0;
	}

	.scroll.overlap .story,
	.scroll.overlap .viz {
		grid-column: 1;
	}

	.scroll.overlap .story {
		position: relative;
		z-index: 1;
		pointer-events: none;
	}

	/* Same as overlap below 720px, so the layout is right before hydration. */
	@media (max-width: 719.98px) {
		.scroll,
		.scroll.viz-first {
			grid-template-columns: minmax(0, 1fr);
			column-gap: 0;
		}

		.scroll .story,
		.scroll .viz,
		.scroll.viz-first .story,
		.scroll.viz-first .viz {
			grid-column: 1;
		}

		.scroll .story {
			position: relative;
			z-index: 1;
			pointer-events: none;
		}
	}
</style>
