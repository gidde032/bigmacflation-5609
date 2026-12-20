
<script lang="ts">
	import { base } from '$app/paths';
	import AffordabilityStory from '$lib/components/AffordabilityStory.svelte';
	import InflationStory from '$lib/components/InflationStory.svelte';
	import PriceStory from '$lib/components/PriceStory.svelte';
	import CombinedExploration from '$lib/components/CombinedExploration.svelte';
	import { PRICE_END, PRICE_START, PRICE_TAKEAWAY } from '$lib/priceStory';
</script>

<svelte:head>
	<title>Big MacFlation | CSCI 5609</title>
	<meta
		name="description"
		content="Follow Big Mac prices across countries and time, with a look at affordability and inflation."
	/>
</svelte:head>

<div class="site-shell">
	<header class="site-header">
		<div class="header-inner">
			<a class="brand" href="#introduction" aria-label="Big MacFlation home">
				<span class="brand-mark" aria-hidden="true">
					<i></i><i></i><i></i><i></i><i></i>
				</span>
				<span>Big Mac<span class="brand-light">Flation</span></span>
			</a>

			<nav class="site-nav" aria-label="Page sections">
				<a href="#price-rankings">Prices</a>
				<a href="#affordability-map">Affordability</a>
				<a href="#inflation-comparison">Inflation</a>
				<a href="#conclusions">Takeaways</a>
				<a href="#explore">Explore</a>
			</nav>

			<a class="nav-cta" href="https://github.com/theeconomist/big-mac-data">
				Explore the data <span aria-hidden="true">↗</span>
			</a>
		</div>
		<div class="bun-seam" aria-hidden="true"></div>
	</header>

	<main id="main-content">
		<section class="intro-section" id="introduction" aria-labelledby="introduction-heading">
			<div class="hero-inner">
				<div class="hero-copy">
					<p class="eyebrow">
						<span class="eyebrow-rule" aria-hidden="true"></span>
						<span>TOP BUN · INTRODUCTION</span>
						<span class="year-tag">{PRICE_START}–{PRICE_END}</span>
					</p>

					<h1 id="introduction-heading">
						One familiar burger.<br />
						<span>Many economic stories.</span>
					</h1>

					<p class="hero-lede">
						Follow Big Mac prices across places and time, then look at what price alone leaves out.
					</p>

					<a class="primary-link" href="#price-rankings">
						Start with the price rankings
						<span aria-hidden="true">↓</span>
					</a>
				</div>

				<div class="hero-art">
					<div class="layer-diagram">
						<svg
							class="hero-burger"
							viewBox="0 0 500 360"
							role="img"
							aria-labelledby="burger-title burger-description"
						>
							<title id="burger-title">Five burger layers map to the five page sections</title>
							<desc id="burger-description">
								A seeded top bun, patty, lettuce, sauce with pickle slices, and bottom bun.
							</desc>
							<ellipse cx="250" cy="339" rx="179" ry="9" fill="#76502f" opacity=".12" />
							<path
								d="M66 121 V94 C66 48 145 22 250 22 C355 22 434 48 434 94 V121 Q434 129 424 129 H76 Q66 129 66 121 Z"
								fill="#e5ad4a"
							/>
							<path
								d="M81 100 C125 72 166 69 205 73 C250 64 310 69 348 76 C384 82 407 93 421 103"
								fill="none"
								stroke="#f4c76f"
								stroke-width="5"
								stroke-linecap="round"
								opacity=".75"
							/>
							<g fill="#fff1c7">
								<ellipse cx="131" cy="72" rx="6" ry="3" transform="rotate(-24 131 72)" />
								<ellipse cx="174" cy="55" rx="6" ry="3" transform="rotate(18 174 55)" />
								<ellipse cx="218" cy="43" rx="6" ry="3" transform="rotate(-14 218 43)" />
								<ellipse cx="264" cy="43" rx="6" ry="3" transform="rotate(20 264 43)" />
								<ellipse cx="310" cy="53" rx="6" ry="3" transform="rotate(-18 310 53)" />
								<ellipse cx="356" cy="70" rx="6" ry="3" transform="rotate(23 356 70)" />
							</g>
							<rect x="73" y="145" width="354" height="42" rx="12" fill="#684332" />
							<path
								d="M88 154 H412 M100 176 H397"
								stroke="#956344"
								stroke-width="2"
								stroke-linecap="round"
								opacity=".8"
							/>
							<g fill="#bd8a62" opacity=".75">
								<circle cx="120" cy="163" r="2.1" />
								<circle cx="163" cy="174" r="1.8" />
								<circle cx="202" cy="158" r="2" />
								<circle cx="249" cy="171" r="2" />
								<circle cx="294" cy="158" r="1.8" />
								<circle cx="337" cy="173" r="2" />
								<circle cx="381" cy="160" r="2" />
							</g>
							<path
								d="M58 204 C76 192 92 213 111 202 C130 191 145 214 165 202 C185 190 200 214 220 202 C240 190 256 214 276 202 C296 190 312 214 331 202 C351 190 367 213 387 202 C407 191 423 210 442 201 L432 227 C415 239 400 218 382 229 C362 240 347 218 328 230 C308 241 292 219 273 230 C253 241 238 219 218 230 C198 241 183 219 164 230 C144 241 128 219 109 230 C90 240 75 223 63 226 Z"
								fill="#789047"
							/>
							<path
								d="M81 211 C111 218 130 204 157 212 M215 212 C242 218 260 204 287 212 M346 211 C369 218 390 205 415 212"
								fill="none"
								stroke="#a2b76f"
								stroke-width="2"
								stroke-linecap="round"
								opacity=".8"
							/>
							<path
								d="M77 246 Q250 238 423 246 L412 272 Q250 279 88 272 Z"
								fill="#e7b24a"
							/>
							<path
								d="M85 253 C125 243 156 266 197 254 S272 243 313 254 S381 265 416 252"
								fill="none"
								stroke="#f8d982"
								stroke-width="4"
								stroke-linecap="round"
							/>
							<g fill="#86a54c" stroke="#617c39" stroke-width="2.5">
								<circle cx="157" cy="259" r="12" />
								<circle cx="250" cy="260" r="12" />
								<circle cx="343" cy="259" r="12" />
							</g>
							<g fill="#e0ecae">
								<circle cx="157" cy="259" r="4" />
								<circle cx="250" cy="260" r="4" />
								<circle cx="343" cy="259" r="4" />
							</g>
							<path
								d="M83 293 H417 V314 C417 329 394 337 370 337 H130 C106 337 83 329 83 314 Z"
								fill="#d28b38"
							/>
							<path
								d="M99 302 H401"
								stroke="#edb753"
								stroke-width="4"
								stroke-linecap="round"
								opacity=".8"
							/>
						</svg>

						<ol class="layer-callouts" aria-label="Page sections mapped to burger layers">
							<li>
								<span class="callout-dot bun-dot" aria-hidden="true"></span>
								<span><b>Top bun</b><small>Introduction</small></span>
							</li>
							<li>
								<span class="callout-dot patty-dot" aria-hidden="true"></span>
								<span><b>Patty</b><small>Price rankings</small></span>
							</li>
							<li>
								<span class="callout-dot leaf-dot" aria-hidden="true"></span>
								<span><b>Lettuce</b><small>Affordability map</small></span>
							</li>
							<li>
								<span class="callout-dot sauce-dot" aria-hidden="true"></span>
								<span><b>Sauce &amp; pickles</b><small>Inflation comparison</small></span>
							</li>
							<li>
								<span class="callout-dot bottom-dot" aria-hidden="true"></span>
								<span><b>Bottom bun</b><small>Conclusions</small></span>
							</li>
						</ol>
					</div>
					<p class="art-footnote">One story per layer <i>·</i> Charts start below</p>
				</div>

				<div class="hero-bottom" aria-hidden="true">
					<span>SCROLL TO FOLLOW THE STORY</span>
					<span class="scroll-mark">⌄</span>
					<span>01 / 05</span>
				</div>
			</div>
		</section>

		<div class="ingredient-transition" aria-hidden="true"></div>

		<section
			class="story-section price-section"
			id="price-rankings"
			aria-labelledby="price-rankings-heading"
		>
			<div class="story-inner price-inner">
				<div class="section-copy">
					<p class="section-label">
						<span class="chapter-number">02</span>
						<span class="chapter-word">PATTY</span>
					</p>
					<h2 id="price-rankings-heading">What does a Big Mac cost around the world?</h2>
					<p class="section-deck">
						Start with the menu price. Compare the same familiar item across countries and over time.
					</p>
					<div class="section-detail">
						<span class="detail-rule" aria-hidden="true"></span>
						<p>Rankings give us an initial view as to how prices differ from country to country.</p>
					</div>
				</div>
				<div class="chart-region" data-chart-region="price-rankings">
					<PriceStory />
				</div>
			</div>
		</section>

		<div class="ingredient-transition" aria-hidden="true"></div>

		<section
			class="story-section map-section"
			id="affordability-map"
			aria-labelledby="affordability-map-heading"
		>
			<div class="story-inner affordability-inner">
				<div class="section-copy">
					<p class="section-label">
						<span class="chapter-number">03</span>
						<span class="chapter-word">LETTUCE</span>
					</p>
					<h2 id="affordability-map-heading">A price means more in some places than others.</h2>
					<p class="section-deck">
						Compare how many Big Macs a day of local GDP per capita can buy across countries and years.
					</p>
					<div class="section-detail">
						<span class="detail-rule" aria-hidden="true"></span>
						<p>Green means the measure rose and Big Macs became easier to afford; pink means harder.</p>
					</div>
				</div>
				<div class="chart-region" data-chart-region="affordability-map">
					<AffordabilityStory />
				</div>
			</div>
		</section>

		<div class="ingredient-transition" aria-hidden="true"></div>

		<section
			class="story-section inflation-section"
			id="inflation-comparison"
			aria-labelledby="inflation-comparison-heading"
		>
			<div class="story-inner inflation-inner">
				<div class="section-copy">
					<p class="section-label">
						<span class="chapter-number">04</span>
						<span class="chapter-word">SAUCE &amp; PICKLES</span>
					</p>

					<h2 id="inflation-comparison-heading">
						Did Big Macs become more expensive than everything else?
					</h2>

					<p class="section-deck">
						We've compared prices and affordability. Now let's see whether Big Mac prices rose
						faster than general inflation.
					</p>

					<div class="section-detail">
						<span class="detail-rule" aria-hidden="true"></span>
						<p>
							Follow the animated comparison from 2004 to 2024.
							Then explore individual countries and their CPI trends.
						</p>
					</div>
				</div>

				<div class="chart-region" data-chart-region="inflation-comparison">
					<InflationStory />
				</div>
			</div>
		</section>

		<div class="ingredient-transition" aria-hidden="true"></div>

		<section class="closing-section" id="conclusions" aria-labelledby="conclusions-heading">
			<div class="closing-inner">
				<div class="closing-heading">
					<p class="section-label">
						<span class="chapter-number">05</span>
						<span class="chapter-word">BOTTOM BUN</span>
					</p>
					<h2 id="conclusions-heading">One product. More than one story.</h2>
					<p>
						Price rankings, purchasing power, and inflation show three different sides of the same burger.
					</p>
				</div>

				<div class="takeaway-grid">
					<article class="takeaway-card">
						<div class="takeaway-inner">
							<span class="takeaway-icon">01</span>
							<h3>Price</h3>
							<p>{PRICE_TAKEAWAY}</p>
						</div>
					</article>

					<article class="takeaway-card">
						<div class="takeaway-inner">
							<span class="takeaway-icon">02</span>
							<h3>Purchasing power</h3>
							<p>
								One day of GDP per capita bought more Big Macs in 25 of 37 places from
								2004 to 2024. China rose from 2.8 to 10.0 (+251%); Japan fell the most
								in Asia-Pacific (−33%).
							</p>
						</div>
					</article>

					<article class="takeaway-card">
						<div class="takeaway-inner">
							<span class="takeaway-icon">03</span>
							<h3>Inflation</h3>
							<p>
								Big Mac prices outpaced general inflation in 29 of 34 countries from
								2004 to 2024. After CPI adjustment, the price change was +38.7% in
								the United States, +117.8% in Uruguay, and −12.8% in Indonesia.
							</p>
						</div>
					</article>
				</div>

				<p class="closing-note">
					SOURCES: THE ECONOMIST BIG MAC INDEX · WORLD BANK CPI · NATURAL EARTH
				</p>
			</div>
		</section>
		<section class="explore-section" id="explore" aria-labelledby="explore-heading">
			<div class="explore-inner">
				<div class="explore-intro">
				<p class="section-label"><span class="chapter-word">YOUR TURN · EXPLORE</span></p>
				<h2 id="explore-heading">Put all three stories side by side.</h2>
				<p class="explore-deck">Compare price rankings, affordability, and inflation for one country at a time.</p>
				</div>
				<CombinedExploration />
			</div>
		</section>
	</main>

	<footer class="site-footer">
		<div class="bun-seam" aria-hidden="true"></div>
		<div class="credits" id="acknowledgments" role="region" aria-labelledby="acknowledgments-heading">
			<h2 id="acknowledgments-heading">Acknowledgments</h2>
			<div class="credits-grid">
				<div>
					<h3>Team</h3>
					<p>Amvi Dwivedi, Ben Pullis, and Finn Gidden. CSCI 5609, University of Minnesota.</p>
				</div>
				<div>
					<h3>Data</h3>
					<ul>
						<li>
							Big Mac prices, exchange rates, and GDP per capita:
							<a href="https://github.com/TheEconomist/big-mac-data">The Economist, Big Mac Index</a>.
						</li>
						<li>
							Consumer price index:
							<a href="https://data.worldbank.org/indicator/FP.CPI.TOTL">World Bank, FP.CPI.TOTL (2010 = 100)</a>,
							CC BY 4.0.
						</li>
						<li>
							Country shapes:
							<a href="https://www.naturalearthdata.com/">Natural Earth</a>, through
							<a href="https://github.com/topojson/world-atlas">world-atlas</a> by Mike Bostock.
						</li>
					</ul>
				</div>
				<div>
					<h3>Code</h3>
					<ul>
						<li>
							Built with <a href="https://svelte.dev/">Svelte</a>, <a href="https://d3js.org/">D3</a>,
							and <a href="https://github.com/topojson/topojson-client">topojson-client</a>.
						</li>
						<li>
							Hand tracking:
							<a href="https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker">MediaPipe Hand Landmarker</a>
							by Google.
						</li>
						<li>
							Scroll container based on the CSCI 5609 lecture's Scroll API and Lea Verou's
							<a href="https://github.com/LeaVerou/svelte-scrolly">svelte-scrolly</a>.
						</li>
					</ul>
				</div>
				<div>
					<h3>Thanks</h3>
					<p>
						The CSCI 5609 course staff for lecture examples and feedback, and the three UMN students who
						tested the site.
					</p>
				</div>
			</div>
		</div>
		<div class="footer-inner">
			<a class="brand footer-brand" href="#introduction" aria-label="Big MacFlation home">
				<span class="brand-mark" aria-hidden="true">
					<i></i><i></i><i></i><i></i><i></i>
				</span>
				<span>Big Mac<span class="brand-light">Flation</span></span>
			</a>
			<span class="footer-course">CSCI 5609 · student data story</span>
			<a class="data-link" href={base + '/data/bigmac_clean.csv'}>
				Download cleaned data (CSV)
			</a>
			<a class="back-to-top" href="#introduction">Back to top ↑</a>
		</div>
	</footer>
</div>

<style>
	.explore-section { scroll-margin-top: -1rem; padding-block: .6rem 2rem; background: var(--canvas); }
	.explore-inner { width: min(100% - 3rem, 96rem); margin-inline: auto; }
	.explore-section h2 { color: var(--ink); font-family: var(--display); font-size: clamp(1.3rem, 2vw, 1.7rem); line-height: 1.15; margin-block: .15rem; }
	.explore-intro { display: flex; align-items: baseline; gap: 1rem; margin-bottom: .4rem; }
	.explore-intro .section-label { display: none; }
	.explore-deck { color: var(--muted); font-size: .75rem; line-height: 1.4; margin-block: .2rem 0; }
	@media (max-width: 650px) { .explore-inner { width: calc(100% - 2rem); } .explore-section { padding-block: 1rem 2rem; scroll-margin-top: 0; } .explore-intro { display: block; } }
	.price-inner,
	.affordability-inner,
	.inflation-inner {
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
	}

	.price-inner .section-copy,
	.affordability-inner .section-copy,
	.inflation-inner .section-copy {
		max-width: 40rem;
	}
</style>
