
<script lang="ts">
	import Scroll from './Scroll.svelte';
	import InflationGuidedChart from './InflationGuidedChart.svelte';
	import InflationComparison from './InflationComparison.svelte';

	let progress = $state(0);

	const steps = [
		{
			title: 'A cheaper burger does not tell the whole story',
			text: 'In Viz 1 we saw countries move up and down the price rankings. Viz 2 showed us that affordability can tell a different story. But there is still another question. Did Big Mac prices change because everything became more expensive or did burgers become more expensive on their own?'
		},
		{
			title: 'Uruguay climbed the rankings. What about inflation?',
			text: 'Uruguay rose 36 places in Viz 1. Now we can look at its prices after accounting for inflation. Between 2004 and 2024 its Big Mac price increased by 117.8% in real terms. This means Big Macs became much more expensive compared with general consumer prices.'
		},
		{
			title: 'The same region can tell different stories',
			text: 'In Viz 1 we saw several Asia-Pacific countries fall in the rankings. In Viz 2 many became easier to afford. But their inflation results are not all the same. Look at Japan compared with Indonesia. Their Big Mac prices followed very different paths after accounting for inflation.'
		},
		{
			title: 'Big Macs often beat inflation',
			text: 'When we look at all the countries with enough data we find that Big Mac prices rose faster than general inflation in 29 out of 34 countries. Watch the bars move into their inflation rankings. The order looks different from the affordability comparison we started with.'
		},
		{
			title: 'One burger. Three different answers.',
			text: 'Price rankings show where Big Macs cost more in US dollars. Affordability shows what those prices mean compared with GDP per person. Inflation tells us whether Big Mac prices are rising faster than other consumer prices. Now you can explore the inflation data yourself.'
		}
	];

	let currentStep = $derived(
		Math.min(5, Math.max(1, Math.floor(progress / 20) + 1))
	);
</script>

<div class="inflation-story">
	<a class="skip-link" href="#inflation-explore">
		Skip to explore the inflation chart
	</a>

	<Scroll
		bind:progress
		layout="story-first"
		storyWidth="0.72fr"
		vizWidth="1.28fr"
		gap="clamp(1.5rem, 3vw, 3rem)"
		vizTop="var(--story-viz-top)"
		margin={16}
	>
		<ol class="story-steps">
			{#each steps as item, index}
				<li
					class="story-step"
					aria-current={currentStep === index + 1 ? 'step' : undefined}
				>
					<div class="story-card" class:active={currentStep === index + 1}>
						<p class="step-number">Step {index + 1} of 5</p>
						<h3>{item.title}</h3>
						<p>{item.text}</p>
					</div>
				</li>
			{/each}
		</ol>

		{#snippet viz()}
			<InflationGuidedChart step={currentStep} />
		{/snippet}
	</Scroll>

	<div class="explore" id="inflation-explore">
		<h2>Now it's your turn to explore</h2>
		<p>
			Choose your own countries and years. Click any bar to compare
			Big Mac prices with general inflation over time.
		</p>
		<InflationComparison />
	</div>
</div>

<style>
	.inflation-story {
		--story-viz-top: 5.5rem;
		min-width: 0;
	}

	.skip-link {
		display: inline-block;
		margin-bottom: 1rem;
		padding: 0.5rem 0.8rem;
		border: 1px solid #d4c7ac;
		border-radius: 8px;
		background: #fffdf8;
		color: #a33e29;
		font-size: 0.8rem;
		font-weight: bold;
		text-decoration: none;
	}

	.story-steps {
		display: grid;
		grid-auto-rows: 1fr;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.story-step {
		display: flex;
		flex-direction: column;
		justify-content: flex-start;
		min-height: max(120vh, 960px);
	}

	.story-card {
		position: sticky;
		top: max(var(--story-viz-top), calc(50vh - 8rem));
		box-sizing: border-box;
		width: 100%;
		padding: 1.2rem;
		border: 1px solid #e6dcc6;
		border-left: 4px solid #e6dcc6;
		border-radius: 12px;
		background: #fffdf8;
		box-shadow: 0 4px 14px rgb(57 43 35 / 9%);
		transition: border-color 250ms ease;
		pointer-events: auto;
	}

	.story-card.active {
		border-left-color: #c93935;
	}

	.step-number {
		margin: 0 0 0.5rem;
		color: #a33e29;
		font-size: 0.7rem;
		font-weight: bold;
		text-transform: uppercase;
	}

	.story-card h3 {
		margin: 0 0 0.8rem;
		color: #392b23;
		font-size: 1.15rem;
		line-height: 1.35;
	}

	.story-card p:last-child {
		margin: 0;
		color: #49443b;
		font-size: 0.9rem;
		line-height: 1.7;
	}

	.explore {
		max-width: 60rem;
		margin: 3rem auto 0;
		scroll-margin-top: 6rem;
	}

	.explore h2 {
		margin: 0 0 0.5rem;
		color: #392b23;
		font-size: 1.7rem;
	}

	.explore > p {
		margin: 0 0 1.2rem;
		color: #6b665c;
		font-size: 0.9rem;
		line-height: 1.6;
	}

	@media (max-width: 719.98px) {
		.inflation-story {
			--story-viz-top: 7.25rem;
		}

		.story-step {
			justify-content: flex-end;
		}

		.story-card {
			top: auto;
			bottom: 0.75rem;
			max-height: calc(45svh - 1.5rem);
			overflow-y: auto;
			padding: 0.9rem;
			transition: opacity 200ms ease;
		}

		.story-card:not(.active):not(:focus-within) {
			opacity: 0;
			pointer-events: none;
		}

		.story-card h3 {
			font-size: 1rem;
		}

		.story-card p:last-child {
			font-size: 0.8rem;
		}
	}

	@media (min-width: 720px) and (max-height: 560px) {
		.story-card {
			top: var(--story-viz-top);
			max-height: calc(100svh - var(--story-viz-top) - 0.75rem);
			overflow-y: auto;
			padding: 0.6rem 0.8rem;
		}

		.step-number {
			margin-bottom: 0.25rem;
			font-size: 0.58rem;
		}

		.story-card h3 {
			margin-bottom: 0.35rem;
			font-size: 0.92rem;
		}

		.story-card p:last-child {
			font-size: 0.75rem;
			line-height: 1.4;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.story-card {
			transition: none;
		}
	}
</style>
