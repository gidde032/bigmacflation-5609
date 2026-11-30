<script lang="ts">
	import { tick } from 'svelte';
	import Scroll from './Scroll.svelte';
	import AffordabilityMap from './AffordabilityMap.svelte';
	import {
		NOTES,
		STORY_STEPS,
		UNLOCK_ANNOUNCEMENT,
		stageView,
		stepFromProgress,
		superscript
	} from '$lib/affordabilityStory';

	let progress = $state(0);
	let scroller = $state<ReturnType<typeof Scroll>>();

	// Staged animation (slide pattern): the step, its sub-stage, and the unlock flag all derive
	// from scroll progress with fixed thresholds, so scrolling up reverses every stage.
	let storyState = $derived(stepFromProgress(progress));
	let unlocked = $derived(stageView(storyState).controls);
	let announcement = $derived(
		unlocked ? UNLOCK_ANNOUNCEMENT : STORY_STEPS[storyState.step - 1].announce
	);

	async function skipToExplore(event: MouseEvent) {
		if (!scroller) return;
		event.preventDefault();
		scroller.scrollToProgress(94);
		progress = 94;
		await tick();
		// Land on the unlocked controls; the step 5 heading is the fallback.
		const target =
			document.getElementById('affordability-start') ?? document.getElementById('affordability-step-5-heading');
		target?.focus({ preventScroll: true });
	}
</script>

<div class="affordability-story">
	<a class="skip-link" href="#affordability-step-5" onclick={skipToExplore}>Skip to explore the map</a>

	<Scroll
		bind:this={scroller}
		bind:progress
		layout="story-first"
		storyWidth="0.72fr"
		vizWidth="1.28fr"
		gap="clamp(1.5rem, 3vw, 3rem)"
		vizTop="var(--story-viz-top)"
		margin={16}
	>
		<ol class="story-steps" aria-label="Affordability story">
			{#each STORY_STEPS as item (item.key)}
				<li
					class="story-step"
					id="affordability-step-{item.step}"
					aria-current={storyState.step === item.step ? 'step' : undefined}
				>
					<div
						class="story-card"
						class:active={storyState.step === item.step}
						class:resting={item.step === 5 && unlocked}
					>
						<p class="step-count">Step {item.step} of {STORY_STEPS.length}</p>
						<h3 id="affordability-step-{item.step}-heading" tabindex="-1">{item.heading}</h3>
						<p class="step-body">
							{#each item.body as part, index (index)}
								{#if typeof part === 'string'}{part}{:else}<a
										class="note-ref"
										id="affordability-noteref-{part.note}"
										href="#affordability-note-{part.note}"
										aria-label="Note {part.note}"
										>{superscript(part.note)}</a
									>{/if}
							{/each}
						</p>
					</div>
				</li>
			{/each}
		</ol>

		{#snippet viz()}
			<AffordabilityMap storyStep={unlocked ? null : storyState} />
		{/snippet}
	</Scroll>

	<p class="visually-hidden" aria-live="polite">{announcement}</p>

	<div class="story-notes">
		<h3 id="affordability-notes-heading">Notes</h3>
		<ol>
			{#each NOTES as note (note.id)}
				<li id="affordability-note-{note.id}">
					{#each note.parts as part, index (index)}
						{#if typeof part === 'string'}{part}{:else if 'em' in part}<em>{part.em}</em>{:else}<a
								href={part.url}>{part.url}</a
							>{/if}
					{/each}
					<a
						class="note-back"
						href="#affordability-noteref-{note.id}"
						aria-label="Back to reference {note.id}">↩</a
					>
				</li>
			{/each}
		</ol>
	</div>
</div>

<style>
	.affordability-story {
		--story-viz-top: 5.5rem;
		/* Keep the unlocked map pinned after step 5 so readers can explore it. */
		--scroll-tail: 70vh;
		/* One height for every step: 2.5× the first version, so readers see each stage before it passes.
		   The 1600px floor gives each stage at least about 800px of scroll on short screens. */
		--story-step-height: max(200vh, 1600px);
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
		border-left-color: var(--lettuce);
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

	.note-ref {
		padding-inline: 0.1em;
		color: var(--tomato-contrast);
		font-weight: 700;
		text-decoration: none;
	}

	.note-ref:hover {
		text-decoration: underline;
	}

	.story-notes {
		margin-top: 1.5rem;
		padding: 0.9rem 1.15rem;
		border-top: 1px solid var(--line);
		color: var(--text-muted);
		font-size: 0.72rem;
		line-height: 1.5;
	}

	.story-notes h3 {
		margin: 0 0 0.4rem;
		color: #363d35;
		font-size: 0.8rem;
	}

	.story-notes ol {
		margin: 0;
		padding-left: 1.4rem;
	}

	.story-notes li {
		margin-bottom: 0.3rem;
		overflow-wrap: anywhere;
	}

	.note-back {
		margin-left: 0.3rem;
		color: var(--tomato-contrast);
		text-decoration: none;
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	/* Below 720px the cards overlay the sticky map (Scroll overlap mode). Each card waits at the
	   bottom of the viewport while its step is active, so the map above it stays clear. */
	@media (max-width: 719.98px) {
		.affordability-story {
			--story-viz-top: 7.25rem;
		}

		.story-step {
			justify-content: flex-end;
		}

		.story-card {
			top: auto;
			bottom: 0.75rem;
			padding: 0.8rem 0.95rem 0.9rem;
			box-shadow: 0 6px 22px rgb(57 43 35 / 22%);
			transition: opacity 200ms ease;
		}

		/* Only the active card shows over the map, so a leaving card never covers map labels.
		   At unlock the last card steps aside for exploring. Focused cards stay visible. */
		.story-card:not(.active):not(:focus-within),
		.story-card.resting:not(:focus-within) {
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

	/* Short landscape screens: compact cards stay sticky under the header. If a card is still too
	   tall, it scrolls inside itself as a fallback. */
	@media (min-width: 720px) and (max-height: 560px) {
		.affordability-story {
			--story-viz-top: 4.75rem;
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

		.story-step {
			min-height: var(--story-step-height);
		}
	}
</style>
