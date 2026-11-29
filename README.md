# Loop Engineering for AI Agents

<p align="center">
  <img src="imgs/cover.jpg" alt="Cover of Loop Engineering for AI Agents by Enrico Papalini" width="320">
</p>

Companion repository for *Loop Engineering for AI Agents* by Enrico Papalini,
published by Packt. Loop engineering turns objectives into bounded, verifiable
work: select a task, supply context, act, check, retain state, and decide whether
to continue, stop, or ask a human.

**[Start here: install and run the companion](docs/guides/getting-started.md).**
The offline examples require Python 3.10+ and use only the standard library.
The optional local-model workflow obtains model weights and native binaries
separately; no sibling repository is required.

## Find material by chapter

| Chapter | Companion material |
| --- | --- |
| 1 — Foundations and critical assessment | [Contract walkthrough](docs/chapters/chapter-1.md) · [Figures](imgs/cph1/) · [Listing 001](Code/listing_001.txt) · [Equations](Equations/equation_1_1.tex) · [Governance templates](examples/governance/) |
| 2 — The organization becomes a loop | [Ownership walkthrough](docs/chapters/chapter-2.md) · [Figures](imgs/cph3/) · [Equation](Equations/equation_2_1.tex) · [Ownership templates](examples/governance/) |
| 3 — Economics of loop engineering | [Economic models and worked case](docs/chapters/chapter-3.md) · [Figures](imgs/cph4/) · [Equations](Equations/equation_3_1.tex) |
| 4 — The Ralph loop | [Controller guide](docs/chapters/chapter-4.md) · [Figures](imgs/cph2/) · [Listings 002–019](Code/) |
| 5 — Building a full local AI loop | [Control policies](docs/chapters/chapter-5.md) · [Kowalski Loop — full stack](https://github.com/popoloni/kowalski_loop) · [Local-model guide](docs/guides/local-model.md) · [Figures](imgs/cph5/) · [Equations](Equations/equation_5_1.tex) · [Listings 020–041](Code/) |
| 6 — Choosing the right loop | [Mechanisms and use cases](docs/chapters/chapter-6.md) · [Figures](imgs/cph6/) · [Equations](Equations/equation_6_1.tex) · [Listings 042–060](Code/) |

## Repository map

Chapter 5's full local stack is developed in **[Kowalski Loop](https://github.com/popoloni/kowalski_loop)**,
by the same author, Enrico Papalini. This companion provides smaller teaching
examples; see the [chapter 5 guide](docs/chapters/chapter-5.md) for the relationship
and installation links.

| Location | Purpose |
| --- | --- |
| [loopeng/](loopeng/) | Canonical Python implementation, organized by domain; run `python -m loopeng` |
| [3-loop/](3-loop/README.md) | Generic three-loop controller (v2) for your own projects: spec, hidden tests and a charter in, governed agent build out; [step-by-step guide](3-loop/GUIDE.md) |
| [examples/](examples/) | Editable scenarios, task inputs, prompts and governance worksheets |
| [tests/](tests/) and [scripts/](scripts/) | Focused tests and the offline integration gate |
| [docs/](docs/README.md) | Guides, chapter explanations, reference maps and validation evidence |
| [Code/](Code/), [Equations/](Equations/), [imgs/](imgs/) | Original numbered book assets with stable publisher-facing filenames |
| [BIBLIOGRAPHY.md](BIBLIOGRAPHY.md) | Clickable citations in manuscript chapter order |

The book's working title was *Non-Deterministic Loop Engineering*. Historical
asset names and figure folders retain that convention; the [asset map](docs/reference/assets.md)
explains their chapter mapping. Numbered listings include pseudocode, shell
fragments, JSON and excerpts: read them alongside the book, not as one application.

## Run the three loops on your own project

[3-loop/](3-loop/README.md) generalizes the controller validated in the article
[*The Three Loops, Tested*](https://popoloni.github.io/articles/read/three-loops-tested/). In that controller:

- **L1:** a headless coding agent builds your software milestone by milestone.
- **L2:** the controller holds the agent to hidden tests. It retries with actionable feedback, keeps the best
  verified state and escalates when progress stalls.
- **L3:** a memory curated between milestones, checked against the spec, makes later work cheaper.

It is driven by one configuration file and works with any test runner that writes JUnit XML. There are two
worked examples: a small Python package, and
[the complete SPARK RUN game from the article](3-loop/examples/example_spark_run/README.md) (2D, 3D and the
endless mode, on desktop and phone), built from an empty folder and then playtested by the agent that built it. The
[guide](3-loop/GUIDE.md) walks through applying the controller to a project step by step:

```bash
cd 3-loop
python3 -B -m unittest discover -s tests -v                          # offline, no model calls
python3 -m threeloop check --config examples/wordfreq/threeloop.json
python3 -m threeloop run --config examples/wordfreq/threeloop.json --run ~/threeloop-runs/wordfreq-1
```

The run needs the Claude Code CLI and costs a few cents with Haiku. Observed results are in
[3-loop/VALIDATION.md](3-loop/VALIDATION.md).

## Check the companion

From the repository root:

```bash
python3 -B scripts/check.py
```

This runs unit tests, duplicate-file detection, local documentation link checks, the asset inventory and
canonical offline demos without installing packages or downloading artifacts.
Live-model runs are separate; see the [refactor validation and limits](docs/validation/refactor.md).
A fixture pass does not establish production readiness or human authorization.

## Attribution and contributions

Chapter 6 draws on Fareed Khan's independent
[*Agentic Loop Engineering: Executed and Measured* course](https://github.com/FareedKhan-dev/agentic-loop-engineering-course).
Its notebooks, datasets, results and runtime are not bundled. See
[relationship and attribution](docs/reference/course-relationship.md) and the
[coverage audit](docs/reference/coverage.md) for evidence boundaries.

See [CONTRIBUTING.md](CONTRIBUTING.md) for architecture, ownership and checks.
The repository contains an [Apache License 2.0](LICENSE); possession of these
assets does not grant a license to reproduce the full book. Packt publishes the
book and does not maintain the independent course.
