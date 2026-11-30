<!--
	PriceStory.svelte: the price-rankings scrollytelling story (Viz 1). Story cards scroll beside a
	pinned PriceGuidedChart; the full interactive BumpChart follows the story with the story
	countries preselected. Built on the shared Scroll component, like AffordabilityStory.
-->
<script lang="ts">
	import Scroll from './Scroll.svelte';
	import PriceGuidedChart from './PriceGuidedChart.svelte';
	import BumpChart from './BumpChart.svelte';
	import { EXPLORE_INTRO, FEATURED, PRICE_STEPS, stepFromProgress } from '$lib/priceStory';

	let progress = $state(0);

	// The step derives from scroll progress with fixed thresholds, so scrolling up reverses it.
	let step = $derived(stepFromProgress(progress));
	let announcement = $derived(PRICE_STEPS[step - 1].announce);

	// Focus without scrolling, then scroll once: letting the fragment jump and the focus each scroll
	// races them, and the focus scroll centres the tall explore block instead of showing its top.
	function skipToExplore(event: MouseEvent) {
		const target = document.getElementById('price-explore');
		if (!target) return;
		event.preventDefault();
		target.focus({ preventScroll: true });
		target.scrollIntoView({ block: 'start' });
	}
</script>

<div class="price-story">
	<a class="skip-link" href="#price-explore" onclick={skipToExplore}>Skip to explore the chart</a>

	<Scroll
		bind:progress
		layout="story-first"
		storyWidth="0.72fr"
		vizWidth="1.28fr"
		gap="clamp(1.5rem, 3vw, 3rem)"
		vizTop="var(--story-viz-top)"
		margin={16}
	>
		<ol class="story-steps" aria-label="Price rankings story">
			{#each PRICE_STEPS as item (item.key)}
				<li class="story-step" id="price-step-{item.step}" aria-current={step === item.step ? 'step' : undefined}>
					<div class="story-card" class:active={step === item.step}>
						<p class="step-count">Step {item.step} of {PRICE_STEPS.length}</p>
						<h3 id="price-step-{item.step}-heading" tabindex="-1">{item.heading}</h3>
						<p class="step-body">{item.body}</p>
					</div>
				</li>
			{/each}
		</ol>

		{#snippet viz()}
			<PriceGuidedChart {step} />
		{/snippet}
	</Scroll>

	<p class="visually-hidden" aria-live="polite">{announcement}</p>

	<div class="price-explore" id="price-explore" tabindex="-1">
		<p class="explore-intro">{EXPLORE_INTRO}</p>
		<BumpChart featured={FEATURED} />
	</div>
</div>

<style>
	.price-story {
		--story-viz-top: 5.5rem;
		/* Same step height as the affordability story, so both stories scroll at the same pace. */
		--story-step-height: max(120vh, 960px);
		/* The guided plot fills the pinned column below the frame head, between 8rem and 34rem. */
		--guided-plot-height: clamp(8rem, calc(100svh - var(--story-viz-top) - 9rem), 34rem);
		min-width: 0;
	}

	.skip-link {
		display: inline-block;
		margin: 0 0 1rem;
		padding: 0.45rem 0.8rem;
		border: 1px solid var(--control-border);
		border-radius: 8px;
		background: var(--surface);
		color: var(--tomato-contrast);
		font-size: 0.78rem;
		font-weight: 700;
		text-decoration: none;
	}

	.skip-link:hover {
		background: #f4efe5;
	}

	.story-steps {
		display: grid;
		/* Equal rows keep the fixed progress thresholds aligned with the steps. */
		grid-auto-rows: 1fr;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.story-step {
		display: flex;
		flex-direction: column;
		justify-content: flex-start;
		min-height: var(--story-step-height);
	}

	.story-card {
		position: sticky;
		top: max(var(--story-viz-top), calc(50vh - 8rem));
		padding: 1rem 1.15rem 1.1rem;
		border: 1px solid var(--line);
		border-left: 4px solid var(--line);
		border-radius: 12px;
		background: var(--surface);
		box-shadow: 0 4px 14px rgb(57 43 35 / 9%);
		pointer-events: auto;
	}

	.story-card.active {
		border-left-color: var(--patty);
	}

	.step-count {
		margin: 0 0 0.35rem;
		color: var(--text-muted);
		font-size: 0.62rem;
		font-weight: 800;
		letter-spacing: 0.12em;
		text-transform: uppercase;
	}

	.story-card h3 {
		margin: 0 0 0.5rem;
		color: #252720;
		font-family: var(--display);
		font-size: 1.05rem;
		line-height: 1.25;
	}

	.story-card h3:focus {
		outline: none;
	}

	.story-card h3:focus-visible {
		outline: 3px solid var(--tomato-contrast);
		outline-offset: 2px;
	}

	.step-body {
		margin: 0;
		color: #3f4239;
		font-size: 0.86rem;
		line-height: 1.55;
	}

	/* Keep the full chart near its old column width; its 720-unit viewBox gets oversized labels
	   across the whole page width. */
	.price-explore {
		max-width: 58rem;
		margin: 2.5rem auto 0;
	}

	.price-explore:focus {
		outline: none;
	}

	.price-explore:focus-visible {
		outline: 3px solid var(--tomato-contrast);
		outline-offset: 4px;
	}

	.explore-intro {
		max-width: 40rem;
		margin: 0 0 1rem;
		color: #3f4239;
		font-size: 0.86rem;
		line-height: 1.55;
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	/* Below 720px the cards overlay the sticky chart (Scroll overlap mode). The chart keeps the
	   top of the screen and each card waits in the space below it, so cards never cover lines. */
	@media (max-width: 719.98px) {
		.price-story {
			--story-viz-top: 7.25rem;
			--guided-plot-height: calc(45svh - 5rem);
		}

		.story-step {
			justify-content: flex-end;
		}

		.story-card {
			top: auto;
			bottom: 0.75rem;
			max-height: calc(55svh - var(--story-viz-top) - 1.5rem);
			overflow-y: auto;
			padding: 0.8rem 0.95rem 0.9rem;
			box-shadow: 0 6px 22px rgb(57 43 35 / 22%);
			transition: opacity 200ms ease;
		}

		/* Only the active card shows, so a leaving card never covers the chart. Focused cards stay. */
		.story-card:not(.active):not(:focus-within) {
			opacity: 0;
			pointer-events: none;
		}

		.step-body {
			font-size: 0.82rem;
			line-height: 1.5;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.story-card {
			transition: none;
		}
	}

	/* Short landscape screens: compact cards stay sticky under the header and the plot uses the
	   height the shortened frame head frees up. A card still too tall scrolls inside itself. */
	@media (min-width: 720px) and (max-height: 560px) {
		.price-story {
			--guided-plot-height: calc(100svh - var(--story-viz-top) - 5.5rem);
		}

		.story-card {
			top: var(--story-viz-top);
			max-height: calc(100svh - var(--story-viz-top) - 0.75rem);
			overflow-y: auto;
			padding: 0.6rem 0.8rem;
		}

		.step-count {
			margin-bottom: 0.25rem;
			font-size: 0.58rem;
		}

		.story-card h3 {
			margin-bottom: 0.35rem;
			font-size: 0.92rem;
		}

		.step-body {
			font-size: 0.75rem;
			line-height: 1.4;
		}
	}
</style>
